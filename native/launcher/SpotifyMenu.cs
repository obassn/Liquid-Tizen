using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using App = Tizen.Applications;

sealed partial class NativeHome
{
    SpotifyRemote spotify;
    CancellationTokenSource musicWork, musicAuth;
    bool musicBusy;
    int musicSeek=-1, musicVolume=-1;
    Action<int> musicSeekBy, musicVolumeBy;
    Action musicSkip, musicPrevious, musicToggle;

    void SpotifyPause()
    {
        musicWork?.Cancel(); musicBusy=false;
    }
    void SpotifyStop()
    {
        SpotifyPause(); musicAuth?.Cancel();
    }
    bool SpotifyKey(string key,int dx)
    {
        if(page!="Spotify"||musicBusy)return false;
        if(key=="XF86AudioNext" && musicSkip!=null){musicSkip();return true;}
        if(key=="XF86AudioPrev" && musicPrevious!=null){musicPrevious();return true;}
        if(key=="XF86AudioPlayPause" && musicToggle!=null){musicToggle();return true;}
        if(dx!=0 && line==musicSeek){musicSeekBy(dx);return true;}
        if(dx!=0 && line==musicVolume){musicVolumeBy(dx);return true;}
        return false;
    }
    void SpotifyMenu()
    {
        if(spotify==null)spotify=new SpotifyRemote();
        if(musicAuth!=null){SpotifyPending();return;}
        if(spotify.Connected)MusicLoad();
        else SpotifyConnect();
    }
    void SpotifyPending()
    {
        Begin("Spotify sign-in","Finish in the TV browser, then return to Clean Home.");
        Add("Cancel sign-in",()=>{musicAuth?.Cancel();SpotifyConnect();});Render();
    }
    void SpotifyConnect()
    {
        SpotifyPause();
        Begin("Connect Spotify","Add this redirect URI to your Spotify developer app");
        Add(SpotifyRemote.Redirect,SpotifyEnter);
        Add("Enter Client ID and sign in",SpotifyEnter);
        Add("Back",Home);
        Render(1);
    }
    void SpotifyEnter()
    {
        Enter("Spotify Client ID","0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",false,SpotifyLogin);
    }
    async void SpotifyLogin(string client)
    {
        var signIn = new CancellationTokenSource();
        musicAuth?.Cancel();musicAuth=signIn;
        SpotifyPending();
        string result=null;
        try
        {
            await spotify.SignInAsync(client,url=>App.AppControl.SendLaunchRequest(new App.AppControl{
                ApplicationId="org.tizen.browser",Operation="http://tizen.org/appcontrol/operation/view",Uri=url
            }),signIn.Token).ConfigureAwait(false);
        }
        catch(SpotifyRemote.Problem e){result=e.Message;}
        catch{result="Could not sign in. Check the redirect URI and TV browser support.";}
        jobs.Enqueue(()=>{
            if(musicAuth!=signIn)return;
            musicAuth=null;
            if(signIn.IsCancellationRequested)return;
            if(page=="Spotify sign-in"||page=="")
            {
                if(result==null)SpotifyMenu();
                else{SpotifyConnect();subtitle.Text=result;}
            }
            else notice.Text=result??"Spotify connected.";
        });
    }
    async void SpotifyForget()
    {
        SpotifyPause();
        Begin("Spotify","Disconnecting…");Render();
        int v=version;
        string message=null;
        try{await spotify.ForgetAsync().ConfigureAwait(false);}
        catch(SpotifyRemote.Problem e){message=e.Message;}
        jobs.Enqueue(()=>{if(version==v){SpotifyConnect();if(message!=null)subtitle.Text=message;}});
    }

    // One operation at a time. Never poll on Home, when paused, or after
    // switching to another menu. Only a deliberate user action sends a command.
    async void MusicLoad(string action=null,int value=0,string target=null,bool devices=false,int focus=0)
    {
        if(page=="Spotify"&&musicBusy)return;
        musicWork?.Cancel();
        var job=musicWork=new CancellationTokenSource();
        var token=job.Token;
        musicBusy=true;musicSeek=musicVolume=-1;musicSkip=musicPrevious=musicToggle=null;
        Begin(devices?"Spotify devices":"Spotify",action==null?"Checking Spotify Connect…":"Updating Spotify…");Render();
        int v=version;
        try
        {
            if(action!=null)
            {
                await spotify.CommandAsync(action,value,target,token).ConfigureAwait(false);
                await Task.Delay(650,token).ConfigureAwait(false);
            }
            var data=await (devices?spotify.DevicesAsync(token):spotify.ReadAsync(token)).ConfigureAwait(false);
            jobs.Enqueue(()=>{
                if(job!=musicWork)return;
                musicBusy=false;
                if(token.IsCancellationRequested||v!=version)return;
                if(devices)MusicDevices(data);else MusicRows(data,focus,token,v);
            });
        }
        catch(Exception ex)
        {
            jobs.Enqueue(()=>{
                if(job!=musicWork)return;
                musicBusy=false;
                if(token.IsCancellationRequested||v!=version)return;
                subtitle.Text=(ex as SpotifyRemote.Problem)?.Message??"Could not check Spotify. Check the TV connection.";
                Add("Refresh",SpotifyMenu);Add("Reconnect Spotify",SpotifyConnect);
                Add("Disconnect",SpotifyForget);Render();
            });
        }
    }
    void MusicDevices(JObject data)
    {
        subtitle.Text="Choose a Spotify Connect device to play on.";
        foreach(var d in (data?["devices"] as JArray??new JArray()).OfType<JObject>())
        {
            string id=(string)d["id"];
            if(string.IsNullOrEmpty(id)||(bool?)d["is_restricted"]==true)continue;
            Add(((bool?)d["is_active"]==true?"✓   ":"")+(string)d["name"],()=>MusicLoad("transfer",0,id));
        }
        if(entries.Count==0)subtitle.Text="Open Spotify on a phone or speaker, then refresh.";
        Add("Refresh devices",()=>MusicLoad(devices:true));
        Add("Now playing",SpotifyMenu);Render();
    }
    static string MusicTime(int ms) => (ms/60000)+":"+((ms/1000)%60).ToString("00");

    void MusicRows(JObject data,int focus,CancellationToken token,int v)
    {
        entries.Clear();actions.Clear();
        musicSeek=musicVolume=-1;musicSkip=musicPrevious=musicToggle=null;
        var item=data?["item"] as JObject;
        var device=data?["device"] as JObject;
        var title=(string)item?["name"];
        var artists=item?["artists"] as JArray;
        string by=artists!=null?string.Join(", ",artists.OfType<JObject>().Select(a=>(string)a["name"])):(string)(item?["show"] as JObject)?["name"];
        bool playing=(bool?)data?["is_playing"]==true;
        subtitle.Text=string.IsNullOrEmpty(title)?"Open Spotify on a device and choose something to play.":title+"    "+by;
        string id=(string)device?["id"];
        if(item!=null&&(bool?)device?["is_restricted"]!=true)
        {
            Add(playing?"Pause":"Play",musicToggle=()=>MusicLoad(playing?"pause":"play",0,id));
            Add("Previous",musicPrevious=()=>MusicLoad("previous",0,id,focus:line));
            Add("Next",musicSkip=()=>MusicLoad("next",0,id,focus:line));
            int position=(int?)data["progress_ms"]??0,length=(int?)item["duration_ms"]??0;
            if(length>1000)
            {
                musicSeek=entries.Count;
                musicSeekBy=dx=>MusicLoad("seek",Math.Max(0,Math.Min(length-1000,position+dx*10000)),id,focus:line);
                Add("←   "+MusicTime(position)+" / "+MusicTime(length)+"   →     10 seconds",()=>musicSeekBy(1));
            }
            if((bool?)device?["supports_volume"]!=false&&device?["volume_percent"]?.Type==JTokenType.Integer)
            {
                int volume=(int)device["volume_percent"];
                musicVolume=entries.Count;
                musicVolumeBy=dx=>MusicLoad("volume",volume+dx*4,id,focus:line);
                Add("←   Volume   "+volume+"%   →",()=>musicVolumeBy(1));
            }
            bool shuffle=(bool?)data["shuffle_state"]==true;
            Add("Shuffle     "+(shuffle?"On":"Off"),()=>MusicLoad("shuffle",shuffle?0:1,id,focus:line));
        }
        Add("Devices     "+(string)device?["name"],()=>MusicLoad(devices:true));
        Add("Refresh",SpotifyMenu);
        Add(spotify.Stored?"Disconnect":"Disconnect   ·   Session only",SpotifyForget);
        Render(focus);
        PollMusic(playing,token,v);
    }
    async void PollMusic(bool playing,CancellationToken token,int v)
    {
        try { await Task.Delay(playing?8000:20000,token).ConfigureAwait(false); }
        catch(OperationCanceledException){return;}
        jobs.Enqueue(()=>{
            if(!token.IsCancellationRequested&&!paused&&!done&&v==version&&!musicBusy)RefreshMusic(token,v);
        });
    }
    async void RefreshMusic(CancellationToken token,int v)
    {
        try{
            var data=await spotify.ReadAsync(token).ConfigureAwait(false);
            jobs.Enqueue(()=>{
                if(!token.IsCancellationRequested&&!paused&&!done&&v==version&&!musicBusy)
                    MusicRows(data,line,token,v);
            });
        }
        catch(OperationCanceledException) when(token.IsCancellationRequested){}
        catch{
            jobs.Enqueue(()=>{
                if(!token.IsCancellationRequested&&!paused&&!done&&v==version&&!musicBusy)
                    subtitle.Text="Playback changed or unavailable. Choose Refresh.";
            });
        }
    }
}
