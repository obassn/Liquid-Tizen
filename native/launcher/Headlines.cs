using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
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
    List<TodayData.Story> newsRows=new List<TodayData.Story>();
    bool ReadCatalogue(){
        try{
            if(publishers==null)publishers=JArray.Parse(File.ReadAllText(Path.Combine(assets,"news-sources.json")));
            if(publishers.Count==0)return false;
            var known=new HashSet<string>(publishers.Select(x=>(string)x["id"]));
            prefs.newsIds=(prefs.newsIds??new List<string>()).Where(known.Contains).Distinct().ToList();
            if(prefs.newsIds.Count==0)prefs.newsIds.Add((string)publishers[Math.Max(0,Math.Min(prefs.newsIndex,publishers.Count-1))]["id"]);
            return true;
        }catch{return false;}
    }
    string[] NewsUrls()=>publishers.Where(x=>prefs.newsIds.Contains((string)x["id"])).Select(x=>(string)x["url"]).ToArray();
    void CacheNews(List<TodayData.Story> rows){
        bool failed=rows.Count==0;
        newsRows=failed?newsRows.Where(s=>s.Time>DateTimeOffset.UtcNow.AddDays(-1)).ToList():rows;
        headlines=newsRows.Take(24).Select(s=>s.Title).ToArray();
        currentStory=0;newsRefresh=DateTime.Now.AddMinutes(failed?1:5);
        PaintNews();
    }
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
            ticker.AutoScrollSpeed=prefs.newsPace==122?122:prefs.newsPace==54?54:85;ticker.AutoScrollGap=75;ticker.AutoScrollLoopCount=1;
            ticker.EnableAutoScroll=true;
        }
        nextStory=DateTime.Now.AddSeconds(prefs.reduceMotion?12:Math.Max(12,4+text.Length*15.3/ticker.AutoScrollSpeed));
    }
    async void CheckNews(DateTime now){
        if(!prefs.showNews)return;
        if(now>=nextStory&&headlines.Length>0){currentStory++;PaintNews();}
        if(newsLoad!=null||now<newsRefresh)return;
        newsRefresh=now.AddMinutes(5);
        var source=new CancellationTokenSource();
        newsLoad=source;
        try{
            if(!ReadCatalogue())return;
            var urls=NewsUrls();
            var news=await System.Threading.Tasks.Task.Run(()=>NewsFeed.Load(urls,source.Token),source.Token).ConfigureAwait(false);
            jobs.Enqueue(()=>{
                if(!source.IsCancellationRequested)CacheNews(news);
            });
        }catch{}finally{
            jobs.Enqueue(()=>{
                if(source.IsCancellationRequested&&headlines.Length==0&&newsRefresh>DateTime.Now)newsRefresh=DateTime.Now.AddSeconds(5);
                newsLoad=null;source.Dispose();
            });
        }
    }
}
