using System;
using System.Diagnostics;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    static readonly int[] saverDelays={0,60,120,180,300,600,900,1800};
    static readonly float[] saverShade={.38f,.60f,.82f};
    static readonly string[] saverShades={"Slightly dimmed","Dimmed","Very dark"};
    readonly Stopwatch saverIdle=Stopwatch.StartNew();
    View saverLayer,saverCover,saverBlock;
    ImageView saverPhoto,saverIcon;
    TextLabel saverClock,saverDate,saverWeather;
    Animation saverFade;
    bool saverActive,saverPreview;
    int saverSide;
    long saverMinute,saverDrift,saverMove;
    string wakeKey;

    int SaverDelay()=>Array.IndexOf(saverDelays,prefs.saver)<0?120:prefs.saver;
    int SaverDim()=>prefs.saverDim>=0&&prefs.saverDim<saverShade.Length?prefs.saverDim:1;
    string SaverLabel()=>SaverDelay()==0?"Off":"After "+(SaverDelay()/60)+" min";
    void SaverSettings(){SaverOptions(0);}
    void SaverOptions(int row){
        Begin("Screensaver","The clock moves every five minutes. Press a key to wake Home.");
        parentPage=()=>Settings(2,5);
        Add("Screensaver     "+SaverLabel(),()=>{
            int current=Array.IndexOf(saverDelays,SaverDelay());
            prefs.saver=saverDelays[(current+1)%saverDelays.Length];
            Save();SaverOptions(0);
        });
        Add("Screensaver wallpaper     "+saverShades[SaverDim()],()=>{
            prefs.saverDim=(SaverDim()+1)%saverShade.Length;
            Save();SaverOptions(1);
        });
        Add("Start screensaver     Preview",()=>StartSaver(true));
        Render(row);
    }

    void CreateSaver(){
        saverLayer=Place(root,new View{BackgroundColor=Color.Black},0,0,1920,1080);
        saverPhoto=Place(saverLayer,new ImageView(),0,0,1920,1080);
        saverCover=Place(saverLayer,new View{BackgroundColor=Color.Black},0,0,1920,1080);
        saverBlock=Place(saverLayer,new View(),96,570,900,414);
        saverClock=Text(saverBlock,"",0,0,158,900,196);
        saverDate=Text(saverBlock,"",4,201,45,890,69);
        saverIcon=Place(saverBlock,new ImageView(),0,295,99,99);
        saverWeather=Text(saverBlock,"",114,301,39,776,83);
    }

    void StartSaver(bool preview){
        if(saverActive||paused||done)return;
        if(page!="")Home();
        Begin("Screensaver","");
        panel.Hide();
        if(saverLayer==null)CreateSaver();
        saverActive=true;saverPreview=preview;saverIdle.Restart();
        // Reuse the displayed image URI, even if a different one is still loading.
        saverPhoto.ResourceUrl=background[active].ResourceUrl;
        saverCover.Opacity=saverShade[SaverDim()];
        saverMinute=-1;saverDrift=300000;saverMove=0;
        UpdateSaverTime(DateTime.Now);
        PlaceSaverClock();
        saverLayer.Show();
    }
    void UpdateSaverTime(DateTime now){
        long minute=now.Ticks/TimeSpan.TicksPerMinute;
        if(minute==saverMinute)return;
        saverMinute=minute;
        saverClock.Text=now.ToString(prefs.use12Hour?"h:mm tt":"HH:mm");
        saverDate.Text=now.ToString("dddd, d MMMM");
        if(prefs.showWeather&&forecast!=null&&weatherCity==prefs.city){
            saverIcon.ResourceUrl=Asset("wx-"+forecast.Now.Icon);
            saverWeather.Text=WeatherSummary(forecast);
            saverWeather.Show();saverIcon.Show();
        }else{saverWeather.Hide();saverIcon.Hide();}
    }
    void FadeSaverClock(float from,float to){
        saverFade?.Stop();saverFade?.Dispose();saverFade=null;
        if(prefs.reduceMotion){saverBlock.Opacity=to;return;}
        saverBlock.Opacity=from;
        saverFade=new Animation(480);
        saverFade.AnimateTo(saverBlock,"Opacity",to);
        saverFade.Play();
    }
    void PlaceSaverClock(){
        saverBlock.Position=new Position((saverSide%2==0?96:924)*scale,(570-14*(saverSide%3))*scale,0);
        saverSide=(saverSide+1)%6;
        FadeSaverClock(0,.85f);
    }
    bool SaverTick(DateTime now){
        long elapsed=saverIdle.ElapsedMilliseconds;
        if(!saverActive){
            int delay=SaverDelay();
            if(delay==0||elapsed<delay*1000L)return false;
            // Give readers at least ten minutes. Do not interrupt an active transfer,
            // a credential entry, or a TV confirmation dialog.
            if(page!=""&&(elapsed<600000||readerBack==null&&weatherCursor==null&&!gridMode&&page!="Markets"))return false;
            if(completing!=null||cancel!=null||pendingInbox!=null||musicAuth!=null)return false;
            StartSaver(false);
            return saverActive;
        }
        UpdateSaverTime(now);
        if(elapsed>=saverDrift){
            saverDrift=elapsed+300000;
            if(prefs.reduceMotion)PlaceSaverClock();
            else{FadeSaverClock(.85f,0);saverMove=elapsed+550;}
        }
        if(saverMove!=0&&elapsed>=saverMove){saverMove=0;PlaceSaverClock();}
        return true;
    }
    bool SaverKey(string key){
        if(!saverActive){
            bool repeat=key==wakeKey&&saverIdle.ElapsedMilliseconds<250;
            if(!repeat)wakeKey=null;
            saverIdle.Restart();
            return repeat;
        }
        bool preview=saverPreview;
        StopSaver();
        if(preview&&key!="Home"&&key!="XF86Home")SaverOptions(2);
        else Home();
        wakeKey=key;
        return true;
    }
    void StopSaver(){
        saverIdle.Restart();
        if(!saverActive)return;
        saverActive=false;
        saverFade?.Stop();saverFade?.Dispose();saverFade=null;
        saverLayer.Hide();saverPhoto.ResourceUrl="";
    }
}
