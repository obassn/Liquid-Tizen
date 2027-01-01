using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;
using Tizen.Multimedia;
using App = Tizen.Applications;
using Path = System.IO.Path;
using File = System.IO.File;

// Independent test application. No write access to the production launcher's data.
sealed partial class NativeHome : NUIApplication
{
    class Tile { public string Id, Name, Icon; }
    class Preferences {
        public List<string> watch=new List<string>();
        public int saver=120,saverDim=1,newsPace=85;
        public List<string> newsIds=new List<string>();
        [JsonProperty(ObjectCreationHandling=ObjectCreationHandling.Replace)]
        public List<int> widgetKinds=new List<int>{0,1,2,3,4};
        public string city="", ticker="^GSPC", region="DE";
        public bool reduceMotion, use12Hour, fahrenheit,showWeather=true;
        public int weatherModel,theme,live=1;
        public int widgetSeconds=30, homeLight=100, sleepMinutes=30;
        public bool showNews=true,manualDock;
        public int newsIndex, console;
        public int schema=1, hdmi=1, wallMinutes=15, photo=0;
        public List<string> dock=new List<string>(), hiddenApps=new List<string>();
        public string backdrop="", rotation="Favorites";
        public List<string> favorites=new List<string>();
    }
    Preferences prefs=new Preferences();
    readonly List<Tile> apps=new List<Tile>(), dock=new List<Tile>();
    readonly List<TextLabel> labels=new List<TextLabel>();
    readonly List<Action> actions=new List<Action>();
    readonly ConcurrentQueue<Action> jobs=new ConcurrentQueue<Action>();
    readonly string[] nav={"All apps","Control Center","Smart home","Backgrounds","Settings","Today","Where to Watch"};
    readonly View[] cards=new View[10];
    readonly ImageView[] icons=new ImageView[10];
    readonly TextLabel[] captions=new TextLabel[10],tabs=new TextLabel[9];
    readonly ImageView[] background=new ImageView[2];
    readonly Color glass=new Color(.065f,.10f,.20f,.83f);
    readonly Color muted=new Color(.79f,.84f,.94f,1);
    View root,panel,focus,dockBar;
    TextLabel clock,date,title,header,subtitle,notice,widget;
    Animation motion,fade;
    Timer pulse;
    int index=1,top=-1,line,active,version,lastMinute=-1;
    float scale;
    string folder,assets,page="",lastPhoto;
    string[] photos=new string[0];
    DateTime nextPhoto=DateTime.MaxValue;
    bool paused,done;
    public static void Main(string[] args){new NativeHome().Run(args);}
    T Place<T>(View parent,T node,int x,int y,int w,int h) where T:View {
        node.ParentOrigin=ParentOrigin.TopLeft;node.PivotPoint=PivotPoint.TopLeft;
        node.Position=new Position(x*scale,y*scale,0);node.Size=new Tizen.NUI.Size(w*scale,h*scale,0);
        parent.Add(node);return node;
    }
    TextLabel Text(View parent,string value,int x,int y,int size,int width,int height=0,bool center=false) {
        var label=Place(parent,new TextLabel{Text=value,PixelSize=size*scale,TextColor=Color.White,
            VerticalAlignment=VerticalAlignment.Center},x,y,width,height==0?size+20:height);
        if(center)label.HorizontalAlignment=HorizontalAlignment.Center;
        return label;
    }
    protected override void OnCreate(){
        base.OnCreate();
        folder=App.Application.Current.DirectoryInfo.Data;
        assets=App.Application.Current.DirectoryInfo.Resource;
        try{prefs=JsonConvert.DeserializeObject<Preferences>(File.ReadAllText(Path.Combine(folder,"preferences.json")))??prefs;}catch{}
        if(!TodayData.ValidSymbol(prefs.ticker))prefs.ticker="^GSPC";
        prefs.watch=(prefs.watch??new List<string>()).Where(TodayData.ValidSymbol).Distinct().Take(15).ToList();
        if(!prefs.watch.Contains(prefs.ticker))prefs.watch.Insert(0,prefs.ticker);
        prefs.watch=prefs.watch.Take(15).ToList();
        NormalizeWidget();
        if(prefs.weatherModel<0||prefs.weatherModel>=TodayData.ModelNames.Length)prefs.weatherModel=0;
        var window=Window.Instance;
        scale=Math.Min(window.Size.Width/1920f,window.Size.Height/1080f);
        root=new View{Size=new Tizen.NUI.Size(1920*scale,1080*scale,0),BackgroundColor=glass};
        window.Add(root);
        for(int i=0;i<2;i++){
            int slot=i;
            var img=background[i]=Place(root,new ImageView(),0,0,1920,1080);
            img.Opacity=i==0?1:0;
            img.ResourceReady+=(s,e)=>Reveal(slot);
        }
        background[0].ResourceUrl=Path.Combine(assets,"default.jpg");
        Place(root,new View{BackgroundColor=new Color(.02f,.04f,.12f,.29f)},0,0,1920,1080);
        InitSky();
        greeting=Text(root,"",96,55,21,650);
        clock=Text(root,"",90,92,104,550);
        date=Text(root,"",96,221,31,680);
        CreateHomeWeather();CreateShell();
        InitCenter();
        ApplySky();LoadLibrary();LoadInbox();photos=PhotoImport.Load(folder);ShowPhoto();Rebuild();Tick();
        window.KeyEvent+=Key;
        pulse=new Timer(100);pulse.Tick+=(s,e)=>{Tick();return !done;};pulse.Start();
        Discover();
    }
    void Tick(){
        while(jobs.TryDequeue(out var job))job();
        if(paused)return;
        var now=DateTime.Now;
        CenterTick();MarketTick();UtilityTick();if(SaverTick(now))return;
        if(lastMinute!=now.Minute){
            if(page=="")ApplySky();
            lastMinute=now.Minute;clock.Text=now.ToString(prefs.use12Hour?"h:mm tt":"HH:mm");date.Text=now.ToString("dddd, d MMMM");
            greeting.Text=now.Hour<12?"G O O D   M O R N I N G":now.Hour<18?"G O O D   A F T E R N O O N":"G O O D   E V E N I N G";
        }
        if(page==""){RotateWidget(now);CheckNews(now);}
        if(inboxAddress!=null&&now>=nextInbox&&phoneServer==null&&cancel==null)CheckForPhotos();
        if(page==""&&now>=nextPhoto)AdvancePhoto();
    }
    void Save(){
        try{File.WriteAllText(Path.Combine(folder,"preferences.json"),JsonConvert.SerializeObject(prefs));}
        catch{notice.Text="Could not save your preferences.";}
    }
    void ShowPhoto(){
        prefs.photo=photos.Length==0?0:Math.Max(0,prefs.photo)%photos.Length;
        if(!string.IsNullOrEmpty(prefs.backdrop)){if(widgetIndex==2)ShowWidget();OnlinePhoto();return;}
        var path=photos.Length==0?Path.Combine(assets,"default.jpg"):photos[prefs.photo];
        nextPhoto=photos.Length>1&&prefs.wallMinutes>0?DateTime.Now.AddMinutes(prefs.wallMinutes):DateTime.MaxValue;
        lastMinute=-1;
        if(widgetIndex==2)ShowWidget();
        SetPhoto(path);
    }
    void SetPhoto(string path){
        if(lastPhoto==path)return;
        lastPhoto=path;
        if(background[active].ResourceUrl!=path)background[1-active].ResourceUrl=path;
    }
    void Reveal(int slot){
        if(slot==active||done||background[slot].ResourceUrl!=lastPhoto)return;
        fade?.Stop();fade?.Dispose();fade=new Animation(prefs.reduceMotion?1:540);
        fade.AnimateTo(background[slot],"Opacity",1f);
        fade.AnimateTo(background[active],"Opacity",0f);active=slot;fade.Play();
    }
    async void Discover(){
        try{
            var found=await App.ApplicationManager.GetInstalledApplicationsAsync();
            var items=found.Where(a=>!a.IsNoDisplay&&!string.IsNullOrEmpty(a.Label)&&a.ApplicationId!="ClnNui0001.Launcher")
                .Select(a=>new Tile{Id=a.ApplicationId,Name=a.Label,Icon=a.IconPath}).OrderBy(t=>t.Name).ToList();
            jobs.Enqueue(()=>{apps.Clear();apps.AddRange(items);Rebuild();if(page=="Edit Home")EditDock();else if(page=="All apps"||page=="Pin to dock")OpenGrid(page=="Pin to dock");});
        }catch{jobs.Enqueue(()=>notice.Text="This firmware did not provide an app list.");}
    }
    void Rebuild(){
        gridPage=-1;
        dock.Clear();dock.Add(new Tile{Name=ConsoleLabel()});
        foreach(var id in prefs.dock){var t=apps.Find(a=>a.Id==id);if(t!=null&&dock.Count<cards.Length&&!dock.Contains(t))dock.Add(t);}
        if(!prefs.manualDock)foreach(var key in new[]{"Netflix","YouTube","Prime Video","Spotify","Plex","Internet","Clean Home"}){
            var t=apps.Find(a=>a.Name.Equals(key,StringComparison.OrdinalIgnoreCase));
            if(t!=null&&!prefs.hiddenApps.Contains(t.Id)&&!dock.Contains(t)&&dock.Count<cards.Length)dock.Add(t);
        }
        if(!prefs.manualDock)foreach(var t in apps)if(dock.Count<cards.Length&&!prefs.hiddenApps.Contains(t.Id)&&!dock.Contains(t))dock.Add(t);
        LayoutDock();
        for(int i=0;i<cards.Length;i++){
            if(i>=dock.Count){cards[i].Hide();continue;}
            BindCard(i);
        }
        index=Math.Min(index,dock.Count-1);Paint(false);
    }
    void BindCard(int i){
        cards[i].Show();var t=dock[i];
        string icon=i==0?Asset(consoleIcons[prefs.console]):IconFor(t);
        bool valid=!string.IsNullOrEmpty(icon)&&File.Exists(icon);
        captions[i].Text=valid&&i!=0?"":t.Name;
        if(valid){icons[i].ResourceUrl=icon;icons[i].Show();}else icons[i].Hide();
    }
    void Paint(bool animate){
        PaintNavigation();
        title.Text=page!=""?"":widgetFocus?"Today":top<0?dock[index].Name:"";
        if(top>=0||widgetFocus){focus.Hide();return;}
        focus.Show();motion?.Stop();motion?.Dispose();motion=null;
        var target=new Position((DockLeft(index)-7)*scale,(87-dockSize/2)*scale,0);
        if(!animate||prefs.reduceMotion){focus.Position=target;return;}
        motion=new Animation(115);motion.AnimateTo(focus,"Position",target);motion.Play();
    }
    void Launch(string id,int? input=null){
        try{
            var request=new App.AppControl{ApplicationId=id??"org.tizen.tv-viewer",Operation="http://tizen.org/appcontrol/operation/default"};
            if(id==null){
                int port=input??prefs.hdmi;
                string source=(12+port).ToString();
                request.ExtraData.Add("change_source",source);request.ExtraData.Add("sourceType",source);
                request.ExtraData.Add("sourceName","HDMI "+port);request.ExtraData.Add("mbrIndex","-2");
            }
            App.AppControl.SendLaunchRequest(request);
        }catch{notice.Text="This TV could not open that app or input.";}
    }
    void Begin(string name,string hint){
        if(page=="Control Center"||(page=="Edit Home"&&moving))Save();
        if(page=="Upload from phone")StopPhone();
        center?.Hide();editWidgetButton?.Hide();PauseNews();
        widgetCancel?.Cancel();version++;page=name;line=0;header.Text=name;subtitle.Text=hint;actions.Clear();entries.Clear();
        ResetPanel();
        float zoom=name=="Smart home"?.81f:1f;
        panel.Scale=new Vector3(zoom,zoom,1);
        panel.Position=new Position((960-775*zoom)*scale,(name=="Smart home"?55:98)*scale,0);
        panel.Show();title.Text="";
    }
    readonly List<string> entries=new List<string>();
    void Add(string name,Action action){entries.Add(name);actions.Add(action);}
    void Render(int wanted=0){
        line=Math.Max(0,Math.Min(wanted,entries.Count-1));int start=Math.Max(0,Math.Min(line-3,entries.Count-7));
        for(int i=0;i<7;i++){
            int n=i+start;var l=labels[i];
            l.Text=n<entries.Count?"    "+entries[n]:"";
            l.BackgroundColor=Color.Transparent;l.TextColor=n==line?Color.Black:Color.White;
        }
        if(entries.Count>0){
            rowFocus.Position=new Position(70*scale,(174+86*(line-start))*scale,0);rowFocus.Show();
        }else rowFocus.Hide();
        count.Text=entries.Count>7?(line+1)+" / "+entries.Count:"";
    }
    void Library(){OpenGrid(false);}
    void Home(){
        if(panel==null)return;
        if(page=="Control Center"||(page=="Edit Home"&&moving))Save();
        SpotifyPause();CloseArticle();center?.Hide();StopPhone();widgetFocus=false;ResetPanel();ShowWidget();
        version++;page="";top=-1;completing=null;input="";cancel?.Cancel();panel.Hide();Paint(false);PaintNews();UpdateHomeWeather();ApplySky();
    }
    void Menu(int n,int at=0){
        if(n==6){Watch();return;}
        if(n==5){Today();return;}
        if(n==4){Settings(at);return;}
        if(n==0){Library();return;}
        if(n==2){Devices();return;}
        Begin(nav[n],"Use the arrows to browse and OK to select. Back returns home.");
        if(n==1){ShowCenter();return;}
        if(n==3){
            Add("Wallpaper library",LibraryCategories);
            Add("Upload from phone",PhoneUpload);
            Add("Import backgrounds",()=>Enter("PC address and port","0123456789.:",false,address=>
                Enter("Transfer code","ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",true,code=>Import(address,code))));
            if(photos.Length>0)Add("My photos     "+photos.Length,()=>{prefs.backdrop="";prefs.photo++;ShowPhoto();Save();Home();});
            Add("Rotate    "+(prefs.wallMinutes==0?"Off":prefs.wallMinutes+" min"),()=>{
                int[] values={0,1,5,15,30,60,180,360,720,1440};
                prefs.wallMinutes=values[(Array.IndexOf(values,prefs.wallMinutes)+1)%values.Length];ShowPhoto();Save();Menu(3,line);});
        }
        Render(at);
    }
    void Key(object sender,Window.KeyEventArgs args){
        if(args.Key.State!=Tizen.NUI.Key.StateType.Down)return;
        var key=args.Key.KeyPressedName;
        if(SaverKey(key))return;
        bool ok=key=="Return"||key=="Enter"||key=="KP_Enter"||key=="Select";
        if(key=="XF86Home"||key=="Home"){Home();return;}
        if(WeatherKey(key,ok)||ArticleKey(key,ok))return;
        if(key=="Back"||key=="XF86Back"||key=="Escape"){if(ReturnPanel())return;if(page=="")Exit();else Home();return;}
        int dx=key=="Right"?1:key=="Left"?-1:0;
        if(completing!=null){Type(key,dx,ok);return;}
        if(page=="Settings"){SettingsKey(key,dx,ok);return;}
        if(page=="Control Center"){CenterKey(key,dx,ok);return;}
        if(UtilityKey(key,dx,ok)||MarketKey(key,dx,ok)||SpotifyKey(key,dx)||EditDockKey(key,dx,ok)||DeviceKey(key,dx))return;
        if(gridMode){GridKey(key,dx,ok);return;}
        if(page!=""){
            if(key=="Down"||key=="Up")Render(line+(key=="Down"?1:-1));
            if(ok&&line<actions.Count)actions[line]();
            return;
        }
        if(WidgetKey(key,dx,ok))return;
        if(ok){if(top>=0)OpenTab(top);else Launch(dock[index].Id);return;}
        if(key=="Down"&&top<0){Library();return;}
        if(top<0&&dx>0&&index==dock.Count-1){FocusWidget();return;}
        if(key=="Up")top=0;else if(key=="Down")top=-1;
        else if(top>=0)top=Math.Min(tabs.Length-1,Math.Max(0,top+dx));
        else index=Math.Max(0,Math.Min(dock.Count-1,index+dx));
        Paint(dx!=0);
    }
    protected override void OnAppControlReceived(App.AppControlReceivedEventArgs e){base.OnAppControlReceived(e);Home();}
    protected override void OnPause(){StopSaver();StopSky();HideMarket();if(page=="Edit Home"&&moving)Save();articleLoad?.Cancel();SpotifyPause();SuspendCenter();PauseNews();pendingInbox?.Cancel();widgetCancel?.Cancel();cancel?.Cancel();StopPhone();paused=true;pulse?.Stop();base.OnPause();}
    protected override void OnResume(){base.OnResume();nextInbox=DateTime.MinValue;paused=false;pulse?.Start();Home();}
    protected override void OnTerminate(){StopSaver();StopSky();HideMarket();articleLoad?.Cancel();SpotifyStop();SuspendCenter();PauseNews();pendingInbox?.Cancel();widgetCancel?.Cancel();StopPhone();done=true;cancel?.Cancel();pulse?.Stop();pulse?.Dispose();motion?.Dispose();fade?.Dispose();base.OnTerminate();}
}
