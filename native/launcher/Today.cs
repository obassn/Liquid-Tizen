using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

sealed partial class NativeHome
{
    string lastTicker="^GSPC";
    JArray publishers;
    void Today()
    {
        Begin("Today","Choose a forecast, headlines or market prices.");
        if(!string.IsNullOrWhiteSpace(prefs.city))
            Add("Weather     "+prefs.city.Split('|')[0],TodayWeather);
        Add(string.IsNullOrWhiteSpace(prefs.city)?"Choose a city":"Change city",TodaySearch);
        Add("News     Choose a source",()=>TodaySources());
        Add("Markets     "+lastTicker,TodayMarket);
        Add("Look up a symbol",TodaySymbol);
        Render();
    }
    async void TodayLoad<T>(string title,Func<CancellationToken,Task<T>> load,Action<T> show,Action retry)
    {
        Begin(title,"Loading…");
        Render();
        int expected=version;
        var source=cancel=new CancellationTokenSource();
        try{
            T data=await Task.Run(()=>load(source.Token),source.Token).ConfigureAwait(false);
            jobs.Enqueue(()=>{if(expected==version)show(data);});
        }catch{
            jobs.Enqueue(()=>{
                if(expected!=version)return;
                Begin(title,"Data unavailable. Check your connection or try again later.");
                Add("Try again",retry);Add("Back to Today",Today);Render();
            });
        }finally{
            jobs.Enqueue(()=>{if(cancel==source)cancel=null;source.Dispose();});
        }
    }
    void TodaySearch()
    {
        Enter("City or postal code","ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -",false,query=>
            TodayLoad("City",ct=>TodayData.Cities(query,ct),matches=>{
                Begin("Choose a city",matches.Length==0?"No results. Try a nearby city.":"Open-Meteo");
                foreach(var result in matches)
                    Add(result.Split('|')[0],()=>{prefs.city=result;Save();TodayWeather();});
                Add("Search again",TodaySearch);Add("Back to Today",Today);Render();
            },TodaySearch));
    }
    void TodayWeather()
    {
        string city=prefs.city;
        TodayLoad(city.Split('|')[0],ct=>TodayData.Weather(city,ct),rows=>{
            Begin(city.Split('|')[0],rows[0]+"     •     Open-Meteo");
            foreach(string row in rows.Skip(1))Add(row,Today);
            Add("Change city",TodaySearch);Add("Back to Today",Today);Render();
        },TodayWeather);
    }
    void TodaySymbol()
    {
        Enter("Stock or index symbol","ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789^.-=",false,ticker=>{
            lastTicker=ticker;TodayMarket();
        });
    }
    void TodayMarket()
    {
        string ticker=lastTicker;
        TodayLoad(ticker,ct=>TodayData.Market(ticker,ct),rows=>{
            Begin(ticker,rows.Count==0?"No trading data.":"Daily prices      •      One month      •      Quotes may be delayed");
            Add("Look up another symbol",TodaySymbol);
            foreach(string row in rows)Add(row,Today);
            Add("Back to Today",Today);Render();
        },TodayMarket);
    }
    void TodaySources(int selected=0)
    {
        Begin("News","Choose a publisher for the last 24 hours.");
        try{
            if(publishers==null)publishers=JArray.Parse(File.ReadAllText(Path.Combine(assets,"news-sources.json")));
            int n=0;
            foreach(var publisher in publishers){
                string name=(string)publisher["name"],url=(string)publisher["url"];
                int idx=n++;
                Add(name+"     "+((string)publisher["group"]??"").ToUpperInvariant(),()=>TodayFeed(name,url,idx));
            }
        }catch{subtitle.Text="News sources unavailable.";}
        Add("Back to Today",Today);Render(selected);
    }
    void TodayFeed(string name,string url,int source)
    {
        TodayLoad(name,ct=>TodayData.News(url,ct),rows=>TodayStories(name,source,rows,0),()=>TodayFeed(name,url,source));
    }
    void TodayStories(string name,int source,List<TodayData.Story> rows,int selected)
    {
        Begin(name,rows.Count==0?"No headlines from the last 24 hours.":"OK opens the publisher’s summary.");
        Add("Choose a different source",()=>TodaySources(source));
        int i=0;
        foreach(var story in rows){
            int pos=++i;
            Add(story.Time.LocalDateTime.ToString("HH:mm")+"     "+story.Title,()=>{
                Begin(name,story.Time.LocalDateTime.ToString("f"));
                Action back=()=>TodayStories(name,source,rows,pos);
                foreach(var text in new[]{story.Title,story.Summary}){
                    string part="";
                    foreach(string word in text.Split(' ')){
                        if(part.Length>0&&part.Length+word.Length>57){Add(part,back);part="";}
                        part+=part.Length==0?word:" "+word;
                    }
                    if(part.Length>0)Add(part,back);
                }
                Add("Back to headlines",back);Render();
            });
        }
        Add("Back to Today",Today);Render(selected);
    }
}
