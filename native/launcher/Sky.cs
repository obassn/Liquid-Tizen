using System;
using System.Linq;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    View homeSky,homeTint,themeTint,homeHaze,weatherSky,weatherClouds;
    View particleLayer,particleParent;
    readonly View[] strips=new View[3];
    Animation weatherMotion;
    string skyKey="";
    void InitSky(){
        homeSky=Place(root,new View(),0,0,1920,1080);
        themeTint=Place(homeSky,new View(),0,0,1920,1080);
        homeTint=Place(homeSky,new View(),0,0,1920,1080);
        homeHaze=Place(homeSky,new View{BackgroundColor=new Color(.16f,.28f,.42f,.22f)},0,0,1920,1080);
        homeHaze.Hide();
    }
    void StopSky(){
        weatherMotion?.Stop();weatherMotion?.Dispose();weatherMotion=null;
        particleLayer?.Hide();skyKey="";
    }
    void ApplySky(bool fullScreen=false){
        if(paused||done)return;
        var week=weatherCity==prefs.city?forecast:null;
        var now=week?.Local(DateTimeOffset.UtcNow)??DateTime.Now;
        var day=week?.Days.FirstOrDefault(d=>d.Time.Date==now.Date);
        string phase=TodayData.Phase(now,day);
        int code=week?.Now.Code??0;
        bool night=fullScreen?(week?.Now.Day==false):phase=="Night";
        string effect=TodayData.Effect(code,night);
        bool animate=!prefs.reduceMotion&&(fullScreen||prefs.live==2);
        string key=phase+effect+code+night+fullScreen+prefs.theme+prefs.live+animate;
        if(skyKey==key)return;
        StopSky();skyKey=key;
        if(fullScreen){
            string sky=night?"night":code<=2?"day":effect=="storm"||effect=="snow"?effect:"cloud";
            weatherSky.BackgroundImage=Asset("sky-"+sky);
            if(code==0)weatherClouds.Hide();
            else{
                weatherClouds.BackgroundImage=Asset(effect=="storm"||effect=="rain"||night?"sky-overcast":"sky-clouds");
                weatherClouds.Opacity=code<=2?.58f:1f;weatherClouds.Show();
            }
        }else{
            if(prefs.theme==0)themeTint.Hide();
            else {themeTint.BackgroundImage=Asset(prefs.theme==1?"tint-Aurora":prefs.theme==3?"tint-Night":"tint-Sunset");themeTint.Show();}
            if(prefs.live==0){homeTint.Hide();homeHaze.Hide();return;}
            homeTint.BackgroundImage=Asset("tint-"+phase);homeTint.Show();
            if(effect=="cloud"||effect=="rain"||effect=="storm"||effect=="mist")homeHaze.Show();else homeHaze.Hide();
        }
        if(!animate||effect=="clear")return;
        var parent=fullScreen?weatherSky:homeSky;
        if(particleLayer==null){
            particleLayer=Place(parent,new View(),0,0,1920,1620);
            particleParent=parent;
            for(int i=0;i<3;i++)strips[i]=Place(particleLayer,new View(),0,540*i,1920,540);
        }else if(parent!=particleParent){
            particleParent.Remove(particleLayer);parent.Add(particleLayer);particleParent=parent;
        }
        bool cloud=effect=="cloud"||effect=="mist",stars=effect=="stars";
        string texture=Asset(cloud?"sky-clouds":"fx-"+(effect=="storm"?"rain":effect));
        for(int i=0;i<3;i++){
            if(i!=0&&(cloud||stars)){strips[i].Hide();continue;}
            strips[i].BackgroundImage=texture;strips[i].Show();
        }
        particleLayer.Opacity=cloud?.25f:1f;
        particleLayer.Position=new Position((cloud?-1920:0)*scale,cloud||stars?0:-540*scale,0);
        particleLayer.Show();
        weatherMotion=new Animation(cloud?48000:stars?5500:effect=="snow"?6200:620);
        weatherMotion.Looping=true;
        if(stars){
            particleLayer.Opacity=.2f;
            weatherMotion.AnimateTo(particleLayer,"Opacity",.95f,0,2750);
            weatherMotion.AnimateTo(particleLayer,"Opacity",.2f,2750,5500);
        }else weatherMotion.AnimateTo(particleLayer,"Position",new Position(cloud?1920*scale:0,0,0));
        weatherMotion.Play();
    }
}
