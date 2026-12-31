using System;
using System.Diagnostics;
using System.Net.Http;
using File = System.IO.File;
using Path = System.IO.Path;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

// Standalone, offline focus benchmark. Never launches, signs into or controls another app.
sealed class CleanBench : NUIApplication
{
    static readonly Stopwatch Clock = new Stopwatch();
    static double Now => Clock.Elapsed.TotalMilliseconds;
    static void Write(string line) => Tizen.Log.Info("CleanBench", line + "\n");
    static readonly string[] Names = { "HDMI 1", "Netflix", "DStv", "Spotify", "Plex", "Internet", "TV" };
    static readonly string[] Files = { "", "netflix", "dstv", "spotify", "plex", "internet", "" };
    readonly double[] delays = new double[64];
    int index = 1, steps, count, changes, samples, skipped;
    float scale, lastX;
    double start, first, lastChange, elapsed, setup, ready, longest;
    View root, focus;
    TextLabel selected, result;
    Animation motion;
    Timer poll, sequence;
    string callback;
    bool running;
    string Resources => Tizen.Applications.Application.Current.DirectoryInfo.Resource;
    public static void Main(string[] args)
    {
        Clock.Start();
        new CleanBench().Run(args);
    }

    T Place<T>(T node, int x, int y, int w, int h) where T : View
    {
        node.ParentOrigin = ParentOrigin.TopLeft;
        node.PivotPoint = PivotPoint.TopLeft;
        node.Position = new Position(x * scale, y * scale, 0);
        node.Size = new Size(w * scale, h * scale, 0);
        root.Add(node);
        return node;
    }
    TextLabel Label(string text, int x, int y, int size, int width = 1680)
    {
        return Place(new TextLabel { Text = text, PixelSize = scale * size, TextColor = Color.White,
            VerticalAlignment = VerticalAlignment.Center }, x, y, width, size + 22);
    }
    int TileX(int i) => 151 + i * 236;
    protected override void OnCreate()
    {
        base.OnCreate();
        var window = Window.Instance;
        scale = Math.Min(window.Size.Width / 1920f, window.Size.Height / 1080f);
        root = new View { Size = new Size(1920 * scale, 1080 * scale, 0),
            ParentOrigin = ParentOrigin.Center, PivotPoint = PivotPoint.Center };
        window.Add(root);
        var photo = Place(new ImageView(), 0, 0, 1920, 1080);
        photo.ResourceReady += (s, e) => {
            ready = Now;
            Write($"wallpaper_ms={ready:F1} status={photo.LoadingStatus}");
        };
        photo.ResourceUrl = Path.Combine(Resources, "default.jpg");
        Place(new View { BackgroundColor = new Color(.02f,.04f,.12f,.32f) },0,0,1920,1080);
        Label("CLEAN HOME     /     NATIVE BENCHMARK", 114, 76, 26);
        Label("Dock performance", 110, 126, 67);
        result = Label("Press OK for a 48-step test", 114, 238, 31);
        Label("Left and right   Browse      •      OK   Run or stop      •      Back   Exit", 114, 302, 26);
        selected = Label(Names[index], 113, 610, 56);
        Place(new View { BackgroundColor = new Color(.04f,.08f,.16f,.74f) },110,722,1700,288);
        focus = Place(new View { BackgroundColor = Color.White },TileX(index)-9,757,218,218);
        for(int i=0;i<Names.Length;i++){
            int x = TileX(i);
            Place(new View { BackgroundColor = new Color(.10f,.18f,.34f,1) },x,766,200,200);
            if(Files[i].Length > 0)
                Place(new ImageView { ResourceUrl = Path.Combine(Resources, Files[i]+".png") },x,766,200,200);
            else Label(Names[i],x,831,36,200).HorizontalAlignment = HorizontalAlignment.Center;
        }
        poll = new Timer(8);
        poll.Tick += Sample;
        window.KeyEvent += HandleKey;
        setup = Now;
        Write($"scene_ms={setup:F1} size={window.Size.Width}x{window.Size.Height}");
        var config = Path.Combine(Resources,"benchmark.txt");
        if(File.Exists(config)){
            callback = File.ReadAllText(config).Trim();
            Later(1800, () => { if(!running)Begin(); });
        }
    }

    void Later(uint ms, Action callbackAction)
    {
        sequence?.Stop();
        sequence?.Dispose();
        sequence = new Timer(ms);
        sequence.Tick += (s,e) => { callbackAction();return false; };
        sequence.Start();
    }

    async void Report(string line)
    {
        try{
            using(var handler=new HttpClientHandler {AllowAutoRedirect=false,UseProxy=false})
            using(var http=new HttpClient(handler){Timeout=TimeSpan.FromMilliseconds(1400)})
            using(var body=new StringContent("engine=nui "+line))
            using(var response=await http.PostAsync(callback,body))
                Write("post_status="+(int)response.StatusCode);
        }catch(Exception e){Write("post_failed="+e.GetType().Name);}
    }

    void Begin()
    {
        StopMotion();
        running=true;
        steps=count=changes=samples=skipped=0;
        elapsed=longest=0;
        result.Text="Testing 48 focus transitions…";
        Advance();
    }

    void HandleKey(object sender, Window.KeyEventArgs args)
    {
        var key = args.Key;
        if(key.State != Key.StateType.Down)return;
        var name = key.KeyPressedName;
        if(name=="XF86Back" || name=="Back" || name=="Escape"){Exit();return;}
        if(name=="Return" || name=="Enter" || name=="KP_Enter" || name=="Select"){
            if(running){End("Stopped");return;}
            Begin();
        }
        else if(name=="Left" || name=="Right"){
            if(running)End("Stopped");
            Move(name=="Right"?1:-1);
        }
    }

    void Advance()
    {
        steps++;
        Move((steps-1)/6%2==0?1:-1);
    }

    void Move(int direction)
    {
        start=Now;
        if(motion!=null){motion.Stop();motion.Dispose();}
        index=(index+direction+Names.Length)%Names.Length;
        selected.Text=Names[index];
        first=0;
        lastChange=start;
        lastX=focus.CurrentPosition.X;
        motion=new Animation(145);
        motion.AnimateTo(focus,"Position",new Position((TileX(index)-9)*scale,757*scale,0));
        motion.Play();
        if(!running||steps==1)poll.Start();
    }

    bool Sample(object sender, Timer.TickEventArgs args)
    {
        if(motion==null)return false;
        double now=Now;
        float x=focus.CurrentPosition.X;
        if(Math.Abs(lastX-x)>.01f){
            if(first==0)first=now;
            else if(running){
                changes++;
                elapsed+=now-lastChange;
                longest=Math.Max(longest,now-lastChange);
            }
            lastX=x;
            lastChange=now;
        }
        if(now-start<215)return true;
        double delay=first-start;
        bool valid=first>0 && Math.Abs(x-(TileX(index)-9)*scale)<1;
        if(!running){
            Write(valid?$"manual_first_motion_ms={delay:F1}":"manual_no_motion");
            StopMotion();return false;
        }
        if(valid)delays[count++]=delay;else skipped++;
        samples++;
        if(steps>=48){End("Complete");return false;}
        Advance();
        return true;
    }

    void StopMotion()
    {
        if(motion==null)return;
        poll.Stop();
        motion.Stop();
        motion.Dispose();
        motion=null;
    }

    void End(string status)
    {
        running=false;
        StopMotion();
        Array.Sort(delays,0,count);
        double p95=count>0?delays[(int)Math.Ceiling(count*.95)-1]:-1;
        double fps=elapsed>0?changes*1000/elapsed:0;
        result.Text=$"{status}   •   {count}/{samples}   •   {fps:F1} sampled FPS   •   Motion p95 {p95:F1} ms   •   Setup {setup:F0} ms";
        string line=FormattableString.Invariant($"status={status} samples={samples} missed={skipped} motion_p95_ms={p95:F1} sampled_fps={fps:F1} max_gap_ms={longest:F1} scene_ms={setup:F1} wallpaper_ms={ready:F1}");
        Write(line);
        if(status=="Complete"&&callback!=null){
            Later(2000,()=>Exit());
            Report(line);
        }
    }
    protected override void OnPause(){End("Paused");base.OnPause();}
    protected override void OnTerminate(){StopMotion();poll?.Dispose();sequence?.Dispose();base.OnTerminate();}
}
