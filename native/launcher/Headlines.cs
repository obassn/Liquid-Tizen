using System;
using System.IO;
using System.Linq;
using System.Threading;
using Tizen.NUI.BaseComponents;
using Newtonsoft.Json.Linq;

sealed partial class NativeHome
{
    TextLabel ticker;
    string[] headlines=new string[0];
    int currentStory;
    DateTime newsRefresh=DateTime.Now.AddSeconds(6),nextStory;
    CancellationTokenSource newsLoad;
    void PauseNews(){
        newsLoad?.Cancel();
        if(ticker!=null){ticker.EnableAutoScroll=false;ticker.Hide();}
    }
    void PaintNews(){
        if(ticker==null||page!=""||paused)return;
        if(!prefs.showNews||headlines.Length==0){ticker.Hide();return;}
        string text=headlines[currentStory%headlines.Length];
        ticker.Text=text;
        ticker.Show();
        if(!prefs.reduceMotion){
            ticker.AutoScrollSpeed=85;ticker.AutoScrollGap=75;ticker.AutoScrollLoopCount=1;
            ticker.EnableAutoScroll=true;
        }
        nextStory=DateTime.Now.AddSeconds(prefs.reduceMotion?12:Math.Max(12,4+text.Length*.18));
    }
    async void CheckNews(DateTime now){
        if(!prefs.showNews)return;
        if(now>=nextStory&&headlines.Length>0){currentStory++;PaintNews();}
        if(newsLoad!=null||now<newsRefresh)return;
        newsRefresh=now.AddMinutes(5);
        var source=new CancellationTokenSource();
        newsLoad=source;
        try{
            if(publishers==null)publishers=JArray.Parse(File.ReadAllText(Path.Combine(assets,"news-sources.json")));
            int pos=Math.Max(0,Math.Min(prefs.newsIndex,publishers.Count-1));
            string url=(string)publishers[pos]["url"];
            var news=await System.Threading.Tasks.Task.Run(()=>TodayData.News(url,source.Token),source.Token).ConfigureAwait(false);
            jobs.Enqueue(()=>{
                if(source.IsCancellationRequested||news.Count==0)return;
                headlines=news.Select(s=>s.Title).Take(20).ToArray();
                currentStory=0;newsRefresh=DateTime.Now.AddMinutes(10);PaintNews();
            });
        }catch{}finally{
            jobs.Enqueue(()=>{
                if(source.IsCancellationRequested&&headlines.Length==0)newsRefresh=DateTime.Now.AddSeconds(5);
                newsLoad=null;source.Dispose();
            });
        }
    }
}
