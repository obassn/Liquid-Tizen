using System;
using System.Linq;
using System.Diagnostics;
using System.Threading;
using Tizen.Multimedia;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    View center,centerHighlight,shade;
    readonly TextLabel[] centerRows=new TextLabel[6], readings=new TextLabel[2];
    readonly View[] fills=new View[2];
    readonly Stopwatch countdown=new Stopwatch();
    CloudDevices.Device confirmedTV;
    CancellationTokenSource pendingOff;
    Tizen.System.Display display;
    int secondsLeft=-1,volume=-1,maxVolume=100,brightness,hdmiChoice;
    DateTime nextMeter;
    void InitCenter(){
        center=Surface(root,"center",1050,77,780,622);
        Text(center,"Control Center",52,28,44,660,65);
        centerHighlight=Surface(center,"center-focus",40,105,700,74);
        string[] names={"Volume","Home brightness","Sleep timer","Inputs","Spotify","TV settings"};
        for(int i=0;i<names.Length;i++){
            int y=105+i*82;
            centerRows[i]=Text(center,names[i],66,y,26,i<2?248:644,74);
            if(i<2){
                Place(center,new View{BackgroundColor=new Color(.39f,.48f,.63f,.58f)},325,y+33,278,8);
                fills[i]=Place(center,new View(),325,y+33,1,8);
                readings[i]=Text(center,"",610,y,25,100,74,true);
            }
        }
        center.Hide();
        shade=Place(root,new View{BackgroundColor=Color.Black},0,0,1920,1080);
        prefs.homeLight=Math.Max(20,Math.Min(100,prefs.homeLight));
        shade.Opacity=1-prefs.homeLight/100f;
        if(!new[]{15,30,45,60,90,120}.Contains(prefs.sleepMinutes))prefs.sleepMinutes=30;
    }
    void Center(){Menu(1);}
    void ShowCenter(){
        panel.Hide();center.Show();hdmiChoice=prefs.hdmi;line=0;
        display=null;volume=-1;ReadVolume();brightness=prefs.homeLight;
        try{
            var screens=Tizen.System.Display.Displays;
            if(screens.Count==1&&screens[0].MaxBrightness>1){
                display=screens[0];brightness=(int)Math.Round(100.0*display.Brightness/display.MaxBrightness);
            }
        }catch{display=null;}
        DrawCenter();
    }
    void ReadVolume(){
        try{
            var media=AudioVolumeType.Media;
            var a=AudioManager.VolumeController;
            maxVolume=Math.Max(1,(int)a.MaxLevel[media]);volume=a.Level[media];
        }catch{volume=-1;}
    }
    void DrawCenter(){
        centerHighlight.Position=new Position(40*scale,(105+82*line)*scale,0);
        centerRows[1].Text=display==null?"Home brightness":"TV brightness";
        centerRows[2].Text=pendingOff!=null?"Sleep timer     •     Checking TV…":
            countdown.IsRunning?"Cancel sleep timer      "+(secondsLeft/60)+":"+(secondsLeft%60).ToString("00"):
            "Sleep timer      ‹   "+prefs.sleepMinutes+" minutes   ›";
        centerRows[3].Text="Input      ‹   HDMI "+hdmiChoice+"   ›";
        for(int i=0;i<centerRows.Length;i++){
            centerRows[i].TextColor=line==i?Color.Black:Color.White;
            if(i>1)continue;
            int value=i==0?volume:brightness;
            readings[i].Text=value<0?"—":value+(i==1?"%":"");
            readings[i].TextColor=centerRows[i].TextColor;
            fills[i].Size=new Tizen.NUI.Size(Math.Max(1,278f*value/(i==0?maxVolume:100))*scale,8*scale,0);
            fills[i].BackgroundColor=i==line?new Color(.06f,.34f,.78f,1):Color.White;
        }
    }
    void CenterKey(string key,int dx,bool ok){
        if(key=="Down"||key=="Up")line=Math.Max(0,Math.Min(5,line+(key=="Down"?1:-1)));
        if(line==0&&dx!=0&&volume>=0){
            try{
                var a=AudioManager.VolumeController;
                a.Level[AudioVolumeType.Media]=Math.Max(0,Math.Min(maxVolume,volume+dx));
                ReadVolume();
            }catch{notice.Text="Use the TV volume keys.";}
        }
        if(line==1&&dx!=0){
            if(display!=null){
                try{
                    int step=Math.Max(1,display.MaxBrightness/20);
                    display.Brightness=Math.Max(1,Math.Min(display.MaxBrightness,display.Brightness+dx*step));
                    brightness=(int)Math.Round(100.0*display.Brightness/display.MaxBrightness);
                    prefs.homeLight=100;shade.Opacity=0;
                }catch{display=null;brightness=prefs.homeLight;}
            }
            if(display==null){
                prefs.homeLight=brightness=Math.Max(20,Math.Min(100,brightness+5*dx));
                shade.Opacity=1-brightness/100f;
            }
        }
        if(line==2&&dx!=0&&!countdown.IsRunning&&pendingOff==null){
            int[] choices={15,30,45,60,90,120};
            prefs.sleepMinutes=choices[(Array.IndexOf(choices,prefs.sleepMinutes)+dx+choices.Length)%choices.Length];
        }
        if(line==3&&dx!=0)hdmiChoice=(hdmiChoice-1+dx+4)%4+1;
        if(ok){
            Save();
            if(line==2){
                if(countdown.IsRunning||pendingOff!=null){SuspendCenter();notice.Text="Sleep timer cancelled.";}
                else {ChooseTV();return;}
            }else if(line==3){Launch(null,hdmiChoice);return;}
            else if(line==4){SpotifyMenu();return;}
            else if(line==5||line==1||line==0){Launch("com.samsung.tv.coba.setting");return;}
        }
        DrawCenter();
    }
    async void ChooseTV(){
        Begin("Sleep timer","Searching SmartThings for TVs…");parentPage=Center;Render();
        int expected=version;
        try{
            var list=await CloudDevices.ListAsync(true);
            jobs.Enqueue(()=>{
                if(version!=expected)return;
                subtitle.Text="Choose this TV. The timer only runs while Clean Home is active.";
                foreach(var tv in list.Where(d=>d.CanSwitch&&d.On)){
                    string label=tv.Name+"     •     "+tv.Id.Substring(Math.Max(0,tv.Id.Length-6));
                    Add(label,()=>{
                        Begin("Confirm this TV",label);
                        parentPage=Center;Add("Cancel",Center);
                        Add("Turn off this TV in "+prefs.sleepMinutes+" minutes",()=>{
                            confirmedTV=tv;secondsLeft=prefs.sleepMinutes*60;countdown.Restart();Center();line=2;DrawCenter();
                        });Render();
                    });
                }
                if(entries.Count==0)Add("No controllable TVs on. Check SmartThings",Connect);
                Add("Back",Center);Render();
            });
        }catch{jobs.Enqueue(()=>{if(version==expected){subtitle.Text="A SmartThings connection with TV control is required.";Add("Manage connection",Connect);Add("Back",Center);Render();}});}
    }
    void SuspendCenter(){
        countdown.Reset();confirmedTV=null;pendingOff?.Cancel();pendingOff=null;
    }
    void CenterTick(){
        bool dirty=false;
        if(countdown.IsRunning){
            int remain=prefs.sleepMinutes*60-(int)countdown.Elapsed.TotalSeconds;
            if(remain!=secondsLeft){secondsLeft=remain;dirty=true;}
            if(remain<=0){
                countdown.Reset();
                if(remain>=-2)FinishTimer();else notice.Text="Timer skipped while inactive.";
            }
        }
        if(page!="Control Center")return;
        if(DateTime.UtcNow>=nextMeter){
            nextMeter=DateTime.UtcNow.AddMilliseconds(450);
            int old=volume;ReadVolume();dirty|=old!=volume;
        }
        if(dirty)DrawCenter();
    }
    async void FinishTimer(){
        var guard=pendingOff=new CancellationTokenSource(TimeSpan.FromSeconds(25));
        string result;
        try{await CloudDevices.PowerOffAsync(confirmedTV,guard.Token);result="SmartThings accepted the power-off request.";}
        catch{result="TV unavailable or changed. Power off could not be confirmed.";}
        jobs.Enqueue(()=>{
            guard.Dispose();
            if(guard!=pendingOff)return;
            pendingOff=null;confirmedTV=null;notice.Text=result;if(page=="Control Center")DrawCenter();
        });
    }
}
