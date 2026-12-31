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
        public string city="";
        public int schema=1, hdmi=1, wallMinutes=15, photo=0;
        public List<string> dock=new List<string>();
    }
    Preferences prefs=new Preferences();
    readonly List<Tile> apps=new List<Tile>(), dock=new List<Tile>();
    readonly List<TextLabel> labels=new List<TextLabel>();
    readonly List<Action> actions=new List<Action>();
    readonly ConcurrentQueue<Action> jobs=new ConcurrentQueue<Action>();
    readonly string[] nav={"All apps","Control Center","Smart home","Backgrounds","Settings","Today"};
    readonly View[] cards=new View[7];
    readonly ImageView[] icons=new ImageView[7];
    readonly TextLabel[] captions=new TextLabel[7],tabs=new TextLabel[6];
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
        Text(root,"C L E A N   H O M E     /     N A T I V E   L A B",96,55,21,650);
        clock=Text(root,"",90,92,104,550);
        date=Text(root,"",96,221,31,680);
        widget=Text(root,"",1280,465,33,570);
        var bar=Place(root,new View{BackgroundColor=glass},535,65,1290,86);
        for(int i=0;i<nav.Length;i++)tabs[i]=Text(bar,nav[i],10+i*212,9,26,212,68,true);
        title=Text(root,"",100,667,55,1550);
        notice=Text(root,"",96,976,24,1740);
        dockBar=Place(root,new View{BackgroundColor=glass},92,776,1736,188);
        focus=Place(dockBar,new View{BackgroundColor=Color.White},21,11,214,166);
        for(int i=0;i<7;i++){
            var card=cards[i]=Place(dockBar,new View{BackgroundColor=new Color(.09f,.14f,.24f,1)},28+i*245,18,200,152);
            icons[i]=Place(card,new ImageView(),24,0,152,152);
            captions[i]=Text(card,"",4,15,24,192,122,true);
        }
        panel=Place(root,new View{BackgroundColor=new Color(.045f,.076f,.145f,.97f)},412,58,1415,681);
        header=Text(panel,"",56,25,48,1310);
        subtitle=Text(panel,"",58,105,24,1290);subtitle.TextColor=muted;
        for(int i=0;i<7;i++)labels.Add(Text(panel,"",55,166+i*69,28,1305,62));
        panel.Hide();
        photos=PhotoImport.Load(folder);ShowPhoto();Rebuild();Tick();
        window.KeyEvent+=Key;
        pulse=new Timer(100);pulse.Tick+=(s,e)=>{Tick();return !done;};pulse.Start();
        Discover();
    }
    void Tick(){
        while(jobs.TryDequeue(out var job))job();
        if(paused)return;
        var now=DateTime.Now;
        if(lastMinute!=now.Minute){
            lastMinute=now.Minute;clock.Text=now.ToString("HH:mm");date.Text=now.ToString("dddd, d MMMM");
            widget.Text=photos.Length>0?"My photos    "+(prefs.photo+1)+" / "+photos.Length:"";
        }
        if(page==""&&now>=nextPhoto){prefs.photo++;ShowPhoto();}
    }
    void Save(){
        try{File.WriteAllText(Path.Combine(folder,"preferences.json"),JsonConvert.SerializeObject(prefs));}
        catch{notice.Text="Could not save your preferences.";}
    }
    void ShowPhoto(){
        prefs.photo=photos.Length==0?0:Math.Max(0,prefs.photo)%photos.Length;
        var path=photos.Length==0?Path.Combine(assets,"default.jpg"):photos[prefs.photo];
        nextPhoto=photos.Length>1&&prefs.wallMinutes>0?DateTime.Now.AddMinutes(prefs.wallMinutes):DateTime.MaxValue;
        lastMinute=-1;
        if(lastPhoto==path)return;
        lastPhoto=path;
        if(background[active].ResourceUrl!=path)background[1-active].ResourceUrl=path;
    }
    void Reveal(int slot){
        if(slot==active||done||background[slot].ResourceUrl!=lastPhoto)return;
        fade?.Stop();fade?.Dispose();fade=new Animation(540);
        fade.AnimateTo(background[slot],"Opacity",1f);
        fade.AnimateTo(background[active],"Opacity",0f);active=slot;fade.Play();
    }
    async void Discover(){
        try{
            var found=await App.ApplicationManager.GetInstalledApplicationsAsync();
            var items=found.Where(a=>!a.IsNoDisplay&&!string.IsNullOrEmpty(a.Label)&&a.ApplicationId!="ClnNui0001.Launcher")
                .Select(a=>new Tile{Id=a.ApplicationId,Name=a.Label,Icon=a.IconPath}).OrderBy(t=>t.Name).ToList();
            jobs.Enqueue(()=>{apps.Clear();apps.AddRange(items);Rebuild();if(page=="All apps")Library();});
        }catch{jobs.Enqueue(()=>notice.Text="This firmware did not provide an app list.");}
    }
    void Rebuild(){
        dock.Clear();dock.Add(new Tile{Name="HDMI "+prefs.hdmi});
        foreach(var id in prefs.dock){var t=apps.Find(a=>a.Id==id);if(t!=null&&!dock.Contains(t))dock.Add(t);}
        foreach(var key in new[]{"Netflix","YouTube","Prime Video","Spotify","Plex","Internet","Clean Home"}){
            var t=apps.Find(a=>a.Name.Equals(key,StringComparison.OrdinalIgnoreCase));
            if(t!=null&&!dock.Contains(t)&&dock.Count<7)dock.Add(t);
        }
        foreach(var t in apps)if(dock.Count<7&&!dock.Contains(t))dock.Add(t);
        for(int i=0;i<7;i++){
            if(i>=dock.Count){cards[i].Hide();continue;}
            cards[i].Show();var t=dock[i];
            string logo=Path.Combine(assets,t.Name.ToLowerInvariant()+".png");
            string icon=File.Exists(logo)?logo:t.Icon;
            bool valid=!string.IsNullOrEmpty(icon)&&File.Exists(icon);
            captions[i].Text=valid?"":t.Name;
            if(valid){icons[i].ResourceUrl=icon;icons[i].Show();}else icons[i].Hide();
        }
        index=Math.Min(index,dock.Count-1);Paint(false);
    }
    void Paint(bool animate){
        for(int i=0;i<tabs.Length;i++){tabs[i].TextColor=i==top?Color.Black:Color.White;tabs[i].BackgroundColor=i==top?Color.White:Color.Transparent;}
        title.Text=top<0?dock[index].Name:nav[top];
        if(top>=0){focus.Hide();return;}
        focus.Show();motion?.Stop();motion?.Dispose();motion=null;
        var target=new Position((21+245*index)*scale,11*scale,0);
        if(!animate){focus.Position=target;return;}
        motion=new Animation(115);motion.AnimateTo(focus,"Position",target);motion.Play();
    }
    void Launch(string id){
        try{
            var request=new App.AppControl{ApplicationId=id??"org.tizen.tv-viewer",Operation="http://tizen.org/appcontrol/operation/default"};
            if(id==null){
                string source=(12+prefs.hdmi).ToString();
                request.ExtraData.Add("change_source",source);request.ExtraData.Add("sourceType",source);
                request.ExtraData.Add("sourceName","HDMI "+prefs.hdmi);request.ExtraData.Add("mbrIndex","-2");
            }
            App.AppControl.SendLaunchRequest(request);
        }catch{notice.Text="This TV could not open that app or input.";}
    }
    void Begin(string name,string hint){
        version++;page=name;line=0;header.Text=name;subtitle.Text=hint;actions.Clear();entries.Clear();
        panel.Show();title.Text="";
    }
    readonly List<string> entries=new List<string>();
    void Add(string name,Action action){entries.Add(name);actions.Add(action);}
    void Render(int wanted=0){
        line=Math.Max(0,Math.Min(wanted,entries.Count-1));int start=Math.Max(0,Math.Min(line-3,entries.Count-7));
        for(int i=0;i<7;i++){
            int n=i+start;var l=labels[i];
            l.Text=n<entries.Count?"    "+entries[n]:"";
            l.BackgroundColor=n==line&&n<entries.Count?Color.White:Color.Transparent;l.TextColor=n==line?Color.Black:Color.White;
        }
    }
    void Library(){
        Begin("All apps","OK opens an app. Right pins it to the front of the dock.");
        foreach(var tile in apps)Add(tile.Name,()=>Launch(tile.Id));
        if(apps.Count==0)Add("Refresh app list",Discover);Render();
    }
    void Home(){
        if(panel==null)return;
        version++;page="";top=-1;completing=null;input="";cancel?.Cancel();panel.Hide();Paint(false);
    }
    void Menu(int n,int at=0){
        if(n==5){Today();return;}
        if(n==0){Library();return;}
        if(n==2){Devices();return;}
        Begin(nav[n],"Use the arrows to browse and OK to select. Back returns home.");
        if(n==1){
            try{
                var a=AudioManager.VolumeController;var media=AudioVolumeType.Media;
                Add("Volume     "+a.Level[media]+"    /    "+a.MaxLevel[media]+"      ‹   ›",()=>{});
            }catch{Add("Use your TV remote for volume",()=>{});}
            for(int i=1;i<=4;i++){int port=i;Add("HDMI "+port,()=>{prefs.hdmi=port;Save();Rebuild();Launch(null);});}
            Add("TV settings",()=>Launch("com.samsung.tv.coba.setting"));
        }else if(n==3){
            Add("Import backgrounds",()=>Enter("PC address and port","0123456789.:",false,address=>
                Enter("Transfer code","ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",true,code=>Import(address,code))));
            if(photos.Length>0)Add("Next photo",()=>{prefs.photo++;ShowPhoto();Save();Home();});
            Add("Rotate    "+(prefs.wallMinutes==0?"Off":prefs.wallMinutes+" min"),()=>{
                int[] values={0,1,5,15,30,60,180,360,720,1440};
                prefs.wallMinutes=values[(Array.IndexOf(values,prefs.wallMinutes)+1)%values.Length];ShowPhoto();Save();Menu(3,line);});
        }else{
            Add("Console input     HDMI "+prefs.hdmi,()=>{prefs.hdmi=prefs.hdmi%4+1;Save();Rebuild();Menu(4);});
            Add("Refresh apps",()=>{Discover();Home();});
            Add("Smart home",Connect);
            Add("Open Clean Home web launcher",()=>Launch("ClnHome001.Launcher"));
            Add("About    •    Native Lab 0.1.1    •    "+apps.Count+" apps",()=>{});
        }
        Render(at);
    }
    void Key(object sender,Window.KeyEventArgs args){
        if(args.Key.State!=Tizen.NUI.Key.StateType.Down)return;
        var key=args.Key.KeyPressedName;
        bool ok=key=="Return"||key=="Enter"||key=="KP_Enter"||key=="Select";
        if(key=="XF86Home"||key=="Home"){Home();return;}
        if(key=="Back"||key=="XF86Back"||key=="Escape"){if(page=="")Exit();else Home();return;}
        int dx=key=="Right"?1:key=="Left"?-1:0;
        if(completing!=null){Type(key,dx,ok);return;}
        if(page!=""){
            if(key=="Down"||key=="Up")Render(line+(key=="Down"?1:-1));
            if(ok&&line<actions.Count)actions[line]();
            else if(dx>0&&page=="All apps"&&line<apps.Count){
                string id=apps[line].Id;prefs.dock.Remove(id);prefs.dock.Insert(0,id);prefs.dock=prefs.dock.Take(6).ToList();
                index=1;Save();Rebuild();Home();
            }else if(dx!=0&&page=="Control Center"&&line==0){
                try{var a=AudioManager.VolumeController;var m=AudioVolumeType.Media;
                    a.Level[m]=Math.Max(0,Math.Min(a.MaxLevel[m],a.Level[m]+dx));Menu(1);
                }catch{notice.Text="Use the TV volume keys.";}
            }
            return;
        }
        if(ok){if(top>=0)Menu(top);else Launch(dock[index].Id);return;}
        if(key=="Down"&&top<0){Library();return;}
        if(key=="Up")top=0;else if(key=="Down")top=-1;
        else if(top>=0)top=Math.Min(tabs.Length-1,Math.Max(0,top+dx));
        else index=Math.Max(0,Math.Min(dock.Count-1,index+dx));
        Paint(dx!=0);
    }
    protected override void OnAppControlReceived(App.AppControlReceivedEventArgs e){base.OnAppControlReceived(e);Home();}
    protected override void OnPause(){paused=true;pulse?.Stop();base.OnPause();}
    protected override void OnResume(){base.OnResume();paused=false;pulse?.Start();Home();}
    protected override void OnTerminate(){done=true;cancel?.Cancel();pulse?.Stop();pulse?.Dispose();motion?.Dispose();fade?.Dispose();base.OnTerminate();}
}
