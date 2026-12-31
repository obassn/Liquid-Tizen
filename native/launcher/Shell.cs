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
    View rowFocus,grid,trend;
    readonly List<ImageView> gridIcons=new List<ImageView>();
    readonly List<TextLabel> gridNames=new List<TextLabel>();
    readonly List<View> gridCells=new List<View>(),bars=new List<View>();
    int gridIndex,gridPage=-1,selectedCell=-1,widgetIndex;
    bool gridMode,editGrid,widgetFocus;
    DateTime changeWidget=DateTime.MinValue;
    Action parentPage;
    string lastWeather="",lastPrice="";
    string Asset(string id){return Path.Combine(assets,id+".svg");}
    string IconFor(Tile app){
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

    void CreateShell(){
        widgetName=Text(root,"",1280,393,21,570);widgetName.TextColor=muted;
        widget=Text(root,"",1280,439,38,575);
        widgetHint=Text(root,"",1280,507,23,580);widgetHint.TextColor=muted;
        CreateNavigation();
        ticker=Text(root,"",839,163,24,982,42);ticker.TextColor=muted;
        title=Text(root,"",100,673,51,1550);
        notice=Text(root,"",96,978,23,1740);
        dockBar=Place(root,new View(),92,776,1736,188);
        Surface(dockBar,"console",0,0,214,188);
        Surface(dockBar,"deck",254,0,1480,188);
        focus=Surface(dockBar,"active",0,11,214,166);
        for(int i=0;i<7;i++){
            int left=i==0?7:275+245*(i-1);
            var card=cards[i]=Place(dockBar,new View{BackgroundColor=new Color(.095f,.14f,.23f,.88f)},left,18,200,152);
            icons[i]=Place(card,new ImageView(),i==0?57:24,i==0?12:0,i==0?86:152,i==0?86:152);
            captions[i]=Text(card,"",4,i==0?98:15,24,192,i==0?44:122,true);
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
        parentPage=null;
        if(grid!=null)grid.Hide();
        if(trend!=null)trend.Hide();
        if(gridMode)foreach(var row in labels)row.Show();
        gridMode=false;
        count.Text="";rowFocus.Hide();
        foreach(var l in labels){l.Text="";l.BackgroundColor=Color.Transparent;}
    }
    bool ReturnPanel(){
        if(widgetFocus&&page==""){Home();return true;}
        if(completing!=null||parentPage==null)return false;
        var go=parentPage;parentPage=null;go();return true;
    }

    void OpenGrid(bool edit){
        Begin(edit?"Pin to dock":"All apps",edit?"Select an app to move it to the front of the dock.":"Select an app to launch. Up on the first row returns home.");
        if(apps.Count==0){Add("Refresh apps",Discover);Render();return;}
        if(edit)parentPage=AppOptions;
        gridMode=true;editGrid=edit;gridIndex=0;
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
        int start=gridIndex/18*18;
        if(start!=gridPage){
            gridPage=start;
            for(int i=0;i<18;i++){
                if(i+start>=apps.Count){gridCells[i].Hide();continue;}
                var tile=apps[start+i];gridCells[i].Show();
                var icon=IconFor(tile);
                if(!string.IsNullOrEmpty(icon)&&File.Exists(icon)){
                    gridIcons[i].ResourceUrl=icon;gridIcons[i].Show();
                }else gridIcons[i].Hide();
                gridNames[i].Text=tile.Name;
            }
        }
        var chosen=gridIndex-start;
        if(selectedCell!=chosen){
            if(selectedCell>=0){
                gridCells[selectedCell].BackgroundImage=Asset("grid-tile");
                gridNames[selectedCell].TextColor=Color.White;
            }
            selectedCell=chosen;
            gridCells[chosen].BackgroundImage=Asset("active");
            gridNames[chosen].TextColor=Color.Black;
        }
        count.Text=(gridIndex+1)+" / "+apps.Count;
        subtitle.Text=apps[gridIndex].Name+(editGrid?"     •     OK to pin first":"");
    }
    void GridKey(string key,int dx,bool ok){
        if(apps.Count==0){Home();return;}
        if(ok){
            string id=apps[gridIndex].Id;
            if(!editGrid){Launch(id);return;}
            prefs.dock.Remove(id);prefs.dock.Insert(0,id);prefs.dock=prefs.dock.Take(6).ToList();
            index=1;Save();Rebuild();Home();return;
        }
        if(key=="Up"&&gridIndex<6){if(!ReturnPanel())Home();return;}
        int next=gridIndex+dx+(key=="Down"?6:key=="Up"?-6:0);
        if(next>=apps.Count&&key=="Down"&&gridIndex/6<(apps.Count-1)/6)next=apps.Count-1;
        if(next>=0&&next<apps.Count&&next!=gridIndex){gridIndex=next;DrawGrid();}
    }

    void Settings(int selected=0){
        Begin("Settings","Clean Home    /    Native Lab");
        Add("Appearance & widgets",Appearance);
        Add("Apps & dock",AppOptions);
        Add("Console & inputs",Inputs);
        Add("Backgrounds",()=>{Menu(3);parentPage=()=>Settings(3);});
        Add("Weather & markets",()=>{Today();parentPage=()=>Settings(4);});
        Add("Smart home",()=>{Connect();parentPage=()=>Settings(5);});
        Add("About",About);
        Render(selected);
    }
    void Appearance(){AppearanceAt(0);}
    void AppearanceAt(int at){
        Begin("Appearance & widgets","Settings    /    Display");
        parentPage=()=>Settings();
        Add("Clock     "+(prefs.use12Hour?"12-hour":"24-hour"),()=>{prefs.use12Hour=!prefs.use12Hour;lastMinute=-1;Save();AppearanceAt(0);});
        Add("Reduce motion     "+(prefs.reduceMotion?"On":"Off"),()=>{prefs.reduceMotion=!prefs.reduceMotion;Save();AppearanceAt(1);});
        Add("Rotate widgets     "+(prefs.widgetSeconds==0?"Off":prefs.widgetSeconds+" s"),()=>{
            int[] intervals={0,10,30,60,120,300};
            prefs.widgetSeconds=intervals[(Array.IndexOf(intervals,prefs.widgetSeconds)+1)%intervals.Length];
            changeWidget=DateTime.MinValue;Save();AppearanceAt(2);
        });
        Add("Weather location",TodaySearch);
        Add("Stock symbol",TodaySymbol);
        Add("News on Home     "+(prefs.showNews?"On":"Off"),()=>{
            prefs.showNews=!prefs.showNews;Save();newsRefresh=DateTime.MinValue;AppearanceAt(5);
        });
        Render(at);
    }
    void AppOptions(){
        Begin("Apps & dock","Settings    /    Launcher");
        parentPage=()=>Settings(1);
        Add("Pin an app",()=>OpenGrid(true));Add("All apps",Library);
        Add("Refresh apps",()=>{Discover();Home();});
        if(prefs.dock.Count>0)Add("Restore default dock",()=>{prefs.dock.Clear();Save();Rebuild();Home();});
        Render();
    }
    void Inputs(){
        Begin("Console & inputs","Select the HDMI port for the dock shortcut.");
        parentPage=()=>Settings(2);
        for(int i=1;i<=4;i++){
            int port=i;
            Add("HDMI "+i+(prefs.hdmi==i?"      •     Pinned":""),()=>{prefs.hdmi=port;Save();Rebuild();Inputs();});
        }
        Add("Console     "+consoleNames[prefs.console],()=>{
            prefs.console=(prefs.console+1)%consoleNames.Length;Save();Rebuild();Inputs();Render(4);
        });
        Add("Open HDMI "+prefs.hdmi,()=>Launch(null));
        Render(prefs.hdmi-1);
    }
    void About(){
        Begin("About","Clean Home Native Lab     •     Version 0.2.0");
        parentPage=()=>Settings(6);
        Add("Installed apps     "+apps.Count,Library);
        Add("Local backgrounds     "+photos.Length,()=>Menu(3));
        Add("Open Clean Home web launcher",()=>Launch("ClnHome001.Launcher"));
        Add("Back to Settings",()=>Settings(6));
        Render();
    }
    void RotateWidget(DateTime now){
        if(now>=checkWidget){
            checkWidget=now.AddSeconds(15);
            if(!widgetBusy)UpdateWidget();
        }
        if(changeWidget!=DateTime.MinValue && (widgetFocus||prefs.widgetSeconds==0||now<changeWidget))return;
        if(changeWidget!=DateTime.MinValue){widgetIndex=(widgetIndex+1)%3;checkWidget=now.AddSeconds(1);}
        ShowWidget();
    }
    void ShowWidget(){
        changeWidget=DateTime.Now.AddSeconds(Math.Max(1,prefs.widgetSeconds));
        widgetName.Text=(widgetFocus?"‹    ":"")+new[]{"FORECAST","MARKETS","PHOTOS"}[widgetIndex]+(widgetFocus?"    ›":"");
        widgetName.TextColor=widgetFocus?Color.White:muted;
        widget.Text=widgetIndex==0?(string.IsNullOrEmpty(prefs.city)?"Choose a city":prefs.city.Split('|')[0]):
            widgetIndex==1?prefs.ticker:prefs.backdrop=="daily"?"Daily":photoNames.ContainsKey(prefs.backdrop??"")?photoNames[prefs.backdrop]:photos.Length==0?"Backgrounds":"Photo "+(prefs.photo+1)+" of "+photos.Length;
        widgetHint.Text=widgetIndex==0?(prefs.city==weatherCity?lastWeather:"Open forecast"):widgetIndex==1?(prefs.ticker==marketSymbol?lastPrice:"Open chart"):prefs.backdrop=="daily"?"New photo every day":prefs.wallMinutes==0?"Rotation off":"Rotation every "+prefs.wallMinutes+" min";
    }
    bool WidgetKey(string key,int dx,bool ok){
        if(!widgetFocus&&key=="Down"&&top>=0){widgetFocus=true;top=-1;ShowWidget();Paint(false);return true;}
        if(!widgetFocus)return false;
        if(ok){
            if(widgetIndex==0){if(string.IsNullOrEmpty(prefs.city))TodaySearch();else TodayWeather();}
            else if(widgetIndex==1)TodayMarket();else Menu(3);
        }else if(dx!=0){widgetIndex=(widgetIndex+dx+3)%3;checkWidget=DateTime.Now.AddMilliseconds(450);ShowWidget();}
        else if(key=="Down"||key=="Up"){widgetFocus=false;top=key=="Up"?0:-1;ShowWidget();Paint(false);}
        return true;
    }

    DateTime checkWidget=DateTime.Now.AddSeconds(4);
    bool widgetBusy;
    async void UpdateWidget(){
        var city=prefs.city;
        var ticker=prefs.ticker;
        var loadWeather=widgetIndex==0&&!string.IsNullOrEmpty(city)&&(weatherCity!=city||DateTime.Now>=weatherExpiry);
        var loadPrice=widgetIndex==1&&(marketSymbol!=ticker||DateTime.Now>=marketExpiry);
        if(!loadWeather&&!loadPrice)return;
        widgetBusy=true;
        var token=new System.Threading.CancellationTokenSource();
        widgetCancel=token;
        try{
            if(loadWeather){
                var data=await Task.Run(()=>TodayData.Weather(city,token.Token),token.Token).ConfigureAwait(false);
                jobs.Enqueue(()=>{if(!token.IsCancellationRequested&&prefs.city==city){CacheWeather(city,data);if(page=="")ShowWidget();}});
            }else{
                var data=await Task.Run(()=>TodayData.Market(ticker,token.Token),token.Token).ConfigureAwait(false);
                jobs.Enqueue(()=>{if(!token.IsCancellationRequested&&prefs.ticker==ticker&&data.Count>0){CacheMarket(ticker,data);if(page=="")ShowWidget();}});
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

    void DrawChart(List<double> values){
        if(values.Count==0)return;
        if(trend==null)trend=Place(panel,new View(),75,461,1400,320);
        trend.Show();
        double min=values.Min(),max=values.Max(),span=Math.Max(.000001,max-min);
        int n=Math.Min(31,values.Count),step=1360/n;
        while(bars.Count<n)bars.Add(Place(trend,new View(),0,0,1,1));
        for(int i=0;i<bars.Count;i++){
            var bar=bars[i];
            if(i>=n){bar.Hide();continue;}
            bar.Show();
            int j=i+values.Count-n;
            double v=values[j];
            float height=(float)(40+235*(v-min)/span);
            bar.Position=new Position((16+step*i)*scale,(285-height)*scale,0);
            bar.Size=new Tizen.NUI.Size((step-6)*scale,height*scale,0);
            bar.BackgroundColor=j==0||v>=values[j-1]?new Color(.44f,.92f,.82f,.92f):new Color(1f,.57f,.68f,.88f);
        }
    }
}
