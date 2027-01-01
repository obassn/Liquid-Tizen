using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;
using Path = System.IO.Path;
using File = System.IO.File;

sealed partial class NativeHome
{
    TextLabel greeting,count,widgetName,widgetHint;
    View rowFocus,grid;
    readonly List<ImageView> gridIcons=new List<ImageView>();
    readonly List<TextLabel> gridNames=new List<TextLabel>();
    readonly List<View> gridCells=new List<View>();
    int gridIndex,gridPage=-1,selectedCell=-1,widgetIndex;
    bool gridMode,editGrid,widgetFocus;
    DateTime changeWidget=DateTime.MinValue;
    Action parentPage;
    string lastWeather="",lastPrice="";
    string Asset(string id){return Path.Combine(assets,id+".svg");}
    string IconFor(Tile app){
        switch(app.Name.ToLowerInvariant()){
            case "apple tv":return Asset("appletv");
            case "youtube":return Asset("youtube-card");
            case "prime video":return Asset("primevideo-card");
        }
        var file=app.Name.ToLowerInvariant()+".png";
        if(file==Path.GetFileName(file)){
            var local=Path.Combine(assets,file);
            if(File.Exists(local))return local;
        }
        return app.Icon;
    }
    View Surface(View parent,string id,int x,int y,int w,int h){
        return Place(parent,new View{BackgroundImage=Asset(id)},x,y,w,h);
    }

    View deck,consolePlate;
    int dockSize,dockStart;
    int DockLeft(int slot)=>HomeLayout.Left(dock.Count,slot);
    void Box(View node,int x,int y,int w,int h){
        node.Position=new Position(x*scale,y*scale,0);
        node.Size=new Tizen.NUI.Size(w*scale,h*scale,0);
    }
    void LayoutDock(){
        int n=dock.Count;
        dockSize=HomeLayout.CardSize(n);
        dockStart=DockLeft(0)-24;
        int y=94-dockSize/2;
        Box(consolePlate,dockStart,y-24,dockSize+48,dockSize+48);
        if(n==1)deck.Hide();
        else{
            deck.Show();
            Box(deck,DockLeft(1)-24,y-24,(n-1)*(dockSize+24)+24,dockSize+48);
        }
        Box(focus,0,y-7,dockSize+14,dockSize+14);
        for(int i=0;i<n;i++){
            Box(cards[i],DockLeft(i),y,dockSize,dockSize);
            int size=i==0?dockSize*3/5:dockSize-8;
            Box(icons[i],(dockSize-size)/2,i==0?8:4,size,size);
            Box(captions[i],4,i==0?dockSize*2/3:0,dockSize-8,i==0?dockSize/3:dockSize);
            captions[i].PixelSize=Math.Min(23,dockSize/7)*scale;
        }
    }

    void CreateShell(){
        widgetName=Text(root,"",1280,393,21,570);widgetName.TextColor=muted;
        widget=Text(root,"",1280,439,38,575);
        widgetHint=Text(root,"",1280,507,23,580);widgetHint.TextColor=muted;
        CreateNavigation();
        ticker=Text(root,"",839,163,24,982,42);ticker.TextColor=muted;
        title=Text(root,"",100,673,51,1550);
        notice=Text(root,"",96,978,23,1740);
        dockBar=Place(root,new View(),92,776,1736,188);
        consolePlate=Surface(dockBar,"console",0,0,214,188);
        deck=Surface(dockBar,"deck",254,0,1480,188);
        focus=Surface(dockBar,"active",0,11,214,166);
        for(int i=0;i<cards.Length;i++){
            var card=cards[i]=Surface(dockBar,"dock-card",0,0,1,1);
            icons[i]=Place(card,new ImageView(),0,0,1,1);
            captions[i]=Text(card,"",0,0,22,1,1,true);
        }
        panel=Surface(root,"shell",185,98,1550,840);
        header=Text(panel,"",72,30,50,1230);
        subtitle=Text(panel,"",75,103,25,1420);subtitle.TextColor=muted;
        count=Text(panel,"",1320,51,23,160,40,true);count.TextColor=muted;
        rowFocus=Surface(panel,"focus-row",70,174,1410,72);
        for(int i=0;i<7;i++)labels.Add(Text(panel,"",70,174+i*86,28,1410,72));
        panel.Hide();
    }

    void ResetPanel(){
        StopSaver();editSheet?.Hide();settingsLayer?.Hide();
        parentPage=null;
        if(grid!=null)grid.Hide();storeLabel?.Hide();
        HideMarket();HideWeather();
        if(gridMode)foreach(var row in labels)row.Show();
        gridMode=false;
        count.Text="";rowFocus.Hide();
        foreach(var l in labels){l.Text="";l.BackgroundColor=Color.Transparent;}
    }
    bool ReturnPanel(){
        if(page==""&&widgetEditFocus){widgetEditFocus=false;ShowWidget();return true;}
        if(widgetFocus&&page==""){Home();return true;}
        if(completing!=null||parentPage==null)return false;
        var go=parentPage;parentPage=null;go();return true;
    }

    bool storeSelected;
    TextLabel storeLabel;
    void OpenGrid(bool edit){
        Begin(edit?"Pin to dock":"All apps",edit?"Select an app to move it to the front of the dock.":"Select an app to launch. Up on the first row returns home.");
        if(apps.Count==0){Add("Refresh apps",Discover);Render();return;}
        storeSelected=false;
        if(edit){
            parentPage=AppOptions;
            header.Text="Edit Home";
            if(storeLabel==null)storeLabel=Text(panel,"App Store",1000,36,26,260,60,true);
            storeLabel.Show();
        }
        gridMode=true;editGrid=edit;gridIndex=0;gridPage=-1;
        foreach(var row in labels)row.Hide();
        if(grid==null){
            grid=Place(panel,new View(),70,165,1410,645);
            for(int i=0;i<18;i++){
                var cell=Surface(grid,"grid-tile",i%6*237,i/6*216,222,186);
                gridCells.Add(cell);
                gridIcons.Add(Place(cell,new ImageView(),49,10,124,124));
                gridNames.Add(Text(cell,"",6,135,22,210,41,true));
            }
        }
        grid.Show();DrawGrid();
    }
    void DrawGrid(){
        int columns=prefs.theme==2?6:5;
        int capacity=columns*3;
        int start=gridIndex/capacity*capacity;
        if(start!=gridPage){
            gridPage=start;
            for(int i=0;i<18;i++){
                if(i>=capacity||i+start>=apps.Count){gridCells[i].Hide();continue;}
                int stride=1410/columns;
                Box(gridCells[i],i%columns*stride+(stride-222)/2,i/columns*216,222,186);
                var tile=apps[start+i];gridCells[i].Show();
                var icon=IconFor(tile);
                if(!string.IsNullOrEmpty(icon)&&File.Exists(icon)){
                    gridIcons[i].ResourceUrl=icon;gridIcons[i].Show();
                }else gridIcons[i].Hide();
                gridNames[i].Text=(editGrid&&dock.Contains(tile)?"✓  ":"")+tile.Name;
            }
        }
        if(editGrid){
            storeLabel.BackgroundColor=storeSelected?Color.White:Color.Transparent;
            storeLabel.TextColor=storeSelected?Color.Black:Color.White;
        }
        var chosen=storeSelected?-1:gridIndex-start;
        if(selectedCell!=chosen){
            if(selectedCell>=0){
                gridCells[selectedCell].BackgroundImage=Asset("grid-tile");
                gridNames[selectedCell].TextColor=Color.White;
            }
            selectedCell=chosen;
            if(chosen>=0){
                gridCells[chosen].BackgroundImage=Asset("active");
                gridNames[chosen].TextColor=Color.Black;
            }
        }
        count.Text=(gridIndex+1)+" / "+apps.Count;
        subtitle.Text=storeSelected?"Open Samsung App Store":apps[gridIndex].Name+(editGrid?
            (dock.Contains(apps[gridIndex])?"     •     Remove from Home":"     •     Add to Home")+"     "+(dock.Count-1)+" / 9":"");
    }
    void GridKey(string key,int dx,bool ok){
        if(apps.Count==0){Home();return;}
        if(storeSelected){
            if(key=="Down"){storeSelected=false;DrawGrid();}
            if(ok){
                var ids=new[]{"com.samsung.tv.store","com.samsung.tv.coba.apps","org.volt.apps"};
                Launch(ids.FirstOrDefault(id=>apps.Any(a=>a.Id==id))??ids[0]);
            }
            return;
        }
        if(ok){
            string id=apps[gridIndex].Id;
            if(!editGrid){Launch(id);return;}
            var order=dock.Skip(1).Select(a=>a.Id).ToList();
            if(!order.Remove(id)){
                if(order.Count>=cards.Length-1){subtitle.Text="Home is full. Remove an app first.";return;}
                order.Add(id);prefs.hiddenApps.Remove(id);
            }
            prefs.manualDock=true;prefs.dock=order;Save();Rebuild();DrawGrid();return;
        }
        int columns=prefs.theme==2?6:5;
        if(key=="Up"&&gridIndex<columns){if(editGrid){storeSelected=true;DrawGrid();}else if(!ReturnPanel())Home();return;}
        int next=gridIndex+dx+(key=="Down"?columns:key=="Up"?-columns:0);
        if(next>=apps.Count&&key=="Down"&&gridIndex/columns<(apps.Count-1)/columns)next=apps.Count-1;
        if(next>=0&&next<apps.Count&&next!=gridIndex){gridIndex=next;DrawGrid();}
    }

    void RotateWidget(DateTime now){
        if(now>=checkWidget){
            checkWidget=now.AddSeconds(15);
            if(!widgetBusy)UpdateWidget();
        }
        if(changeWidget!=DateTime.MinValue && (widgetFocus||prefs.widgetSeconds==0||now<changeWidget))return;
        if(changeWidget!=DateTime.MinValue){widgetIndex=NextWidget(1);checkWidget=now.AddSeconds(1);}
        ShowWidget();
    }
    void ShowWidget(bool resetRotation=true){
        WidgetControls();
        ShowSpark();
        if(resetRotation)changeWidget=DateTime.Now.AddSeconds(Math.Max(1,prefs.widgetSeconds));
        widgetName.Text=(widgetFocus?"‹    ":"")+new[]{"FORECAST","MARKETS","PHOTOS","WORLD CLOCK","TIMER"}[widgetIndex]+(widgetFocus?"    ›":"");
        widgetName.TextColor=widgetFocus?Color.White:muted;
        widget.Text=widgetIndex==0?(string.IsNullOrEmpty(prefs.city)?"Choose a city":prefs.city.Split('|')[0]):
            widgetIndex==1?prefs.ticker:widgetIndex==3?DateTime.Now.ToString(prefs.use12Hour?"h:mm tt":"HH:mm"):widgetIndex==4?TimerLabel():prefs.backdrop=="daily"?"Daily":photoNames.ContainsKey(prefs.backdrop??"")?photoNames[prefs.backdrop]:photos.Length==0?"Backgrounds":"Photo "+(prefs.photo+1)+" of "+photos.Length;
        widgetHint.Text=widgetIndex==0?(prefs.city==weatherCity?lastWeather:"Open forecast"):widgetIndex==1?(prefs.ticker==marketSymbol?lastPrice:"Open chart"):widgetIndex==3?"Local time":widgetIndex==4?"Countdown":prefs.backdrop=="daily"?"New photo every day":prefs.wallMinutes==0?"Rotation off":"Rotation every "+prefs.wallMinutes+" min";
    }
    bool WidgetKey(string key,int dx,bool ok){
        if(!widgetFocus&&key=="Down"&&top>=0){FocusWidget();return true;}
        if(!widgetFocus)return false;
        if(ok){
            if(widgetEditFocus){WidgetEditor();return true;}
            widgetFocus=false;WidgetControls();
            if(widgetIndex==0){if(string.IsNullOrEmpty(prefs.city))TodaySearch();else TodayWeather();}
            else if(widgetIndex==1)TodayMarket();else if(widgetIndex==3)WorldClock();else if(widgetIndex==4)TimerPage();else Menu(3);
        }else if(dx!=0){widgetEditFocus=false;widgetIndex=NextWidget(dx);checkWidget=DateTime.Now.AddMilliseconds(450);ShowWidget();}
        else if(key=="Down"&&!widgetEditFocus){widgetEditFocus=true;WidgetControls();}
        else if(key=="Up"&&widgetEditFocus){widgetEditFocus=false;WidgetControls();}
        else if(key=="Down"||key=="Up"){widgetFocus=false;top=key=="Up"?4:-1;ShowWidget();Paint(false);}
        return true;
    }

    DateTime checkWidget=DateTime.Now.AddSeconds(4);
    bool widgetBusy;
    async void UpdateWidget(){
        var city=prefs.city;
        var ticker=prefs.ticker;
        var model=prefs.weatherModel;
        var loadWeather=(widgetIndex==0||prefs.showWeather||prefs.live>0)&&!string.IsNullOrEmpty(city)&&(weatherCity!=city||DateTime.Now>=weatherExpiry);
        var loadPrice=widgetIndex==1&&(marketSymbol!=ticker||DateTime.Now>=marketExpiry);
        if(loadPrice)loadWeather=false;
        if(!loadWeather&&!loadPrice)return;
        widgetBusy=true;
        var token=new System.Threading.CancellationTokenSource();
        widgetCancel=token;
        try{
            if(loadWeather){
                var data=await Task.Run(()=>TodayData.Weather(city,token.Token,model),token.Token).ConfigureAwait(false);
                jobs.Enqueue(()=>{if(!token.IsCancellationRequested&&prefs.city==city&&model==prefs.weatherModel){
                    CacheWeather(city,data);
                    if(page==""){ApplySky();if(widgetIndex==0)ShowWidget(false);else checkWidget=DateTime.Now;}
                }});
            }else{
                var data=await Task.Run(()=>TodayData.Market(ticker,token.Token),token.Token).ConfigureAwait(false);
                jobs.Enqueue(()=>{if(!token.IsCancellationRequested&&prefs.ticker==ticker&&data.Count>0){CacheMarket(ticker,data);if(page==""&&widgetIndex==1)ShowWidget(false);}});
            }
        }catch{
            jobs.Enqueue(()=>{
                if(token.IsCancellationRequested)return;
                checkWidget=DateTime.Now.AddMinutes(2);
                if(page==""&&widgetIndex==(loadWeather?0:1))widgetHint.Text="Unavailable    •    OK to retry";
            });
        }finally{
            jobs.Enqueue(()=>{widgetBusy=false;widgetCancel=null;token.Dispose();});
        }
    }
    System.Threading.CancellationTokenSource widgetCancel;

}
