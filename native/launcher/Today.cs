using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

sealed partial class NativeHome
{
    string weatherCity="",marketSymbol="";
    TodayData.Week forecast;
    TodayData.Series prices;
    DateTime weatherExpiry,marketExpiry;
    JArray publishers;
    void Today()
    {
        Begin("Today","Choose a forecast, headlines or market prices.");
        if(!string.IsNullOrWhiteSpace(prefs.city))
            Add("Weather     "+prefs.city.Split('|')[0],TodayWeather);
        Add(string.IsNullOrWhiteSpace(prefs.city)?"Choose a city":"Change city",TodaySearch);
        Add("News     Latest headlines",()=>OpenNews());
        Add("Markets     "+prefs.ticker,TodayMarket);
        Add("Stock watchlist     "+prefs.watch.Count,Watchlist);
        Render();
    }
    async void TodayLoad<T>(string title,Func<CancellationToken,Task<T>> load,Action<T> show,Action retry,Action back=null)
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
                parentPage=back??Today;
                Add("Try again",retry);Add(back==null?"Back to Today":"Back",parentPage);Render();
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
        if(forecast!=null&&weatherCity==city&&DateTime.Now<weatherExpiry){WeekPage();return;}
        TodayLoad(city.Split('|')[0],ct=>TodayData.Weather(city,ct,prefs.weatherModel),rows=>{
            CacheWeather(city,rows);WeekPage();
        },TodayWeather);
    }
    void CacheWeather(string city, TodayData.Week rows){
        weatherCity=city;forecast=rows;weatherExpiry=DateTime.Now.AddMinutes(15);
        lastWeather=WeatherSummary(rows);
        UpdateHomeWeather();
    }
    void Watchlist(){
        Begin("Stock watchlist","Each saved symbol gets a Home widget. Choose one to open or remove.");
        parentPage=Today;
        Add("Find a company or symbol",TodaySymbol);
        foreach(string symbol in prefs.watch){
            Add(symbol,()=>{
                Begin(symbol,"Watchlist");parentPage=Watchlist;
                Add("Open chart",()=>LoadSymbol(symbol));
                if(prefs.watch.Count>1)Add("Remove from watchlist",()=>{
                    prefs.watch.Remove(symbol);
                    if(prefs.ticker==symbol)prefs.ticker=prefs.watch[0];
                    Save();Watchlist();
                });
                Add("Back",Watchlist);Render();
            });
        }
        Add("Done",Home);Render();
    }
    void TodaySymbol(){
        Enter("Company or symbol","ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789^.-= &",false,query=>{
            query=query.Trim();
            if(query.Length==0||query.Length>55){TodaySymbol();notice.Text="Enter up to 55 characters.";return;}
            TodayLoad("Search stocks",ct=>TodayData.SearchStocks(query,ct),matches=>{
                Begin("Search stocks","Select a result to follow it and open its chart.");parentPage=Watchlist;
                foreach(var item in matches)Add(item.Id+"     "+item.Name+"     "+item.Exchange,()=>LoadSymbol(item.Id));
                if(TodayData.ValidSymbol(query)&&!matches.Any(item=>item.Id==query))Add("Try symbol     "+query,()=>LoadSymbol(query));
                Add("Search again",TodaySymbol);Add("Done",Watchlist);Render();
            },TodayData.ValidSymbol(query)?(Action)(()=>LoadSymbol(query)):TodaySymbol,Watchlist);
        });
    }
    void TodayMarket(){
        if(prices!=null&&marketSymbol==prefs.ticker&&marketExpiry>DateTime.Now){ChartPage();return;}
        LoadSymbol(prefs.ticker);
    }
    void LoadSymbol(string ticker){
        if(!prefs.watch.Contains(ticker)&&prefs.watch.Count>=15){Watchlist();notice.Text="Remove a symbol before adding another.";return;}
        TodayLoad(ticker,ct=>TodayData.Market(ticker,ct),rows=>{
            if(rows.Count==0){Today();notice.Text="No prices available for "+ticker;return;}
            if(!prefs.watch.Contains(ticker))prefs.watch.Add(ticker);
            prefs.ticker=ticker;Save();
            CacheMarket(ticker,rows);ChartPage();
        },TodaySymbol);
    }
    string NewsGroup(string id){
        if(id.Length==2)return RegionLabel(id);
        if(id=="tech")return "Technology";
        return char.ToUpperInvariant(id[0])+id.Substring(1);
    }
    HashSet<string> draftNews;
    Action newsBack;
    void OpenNews(bool refresh=false){
        if(!ReadCatalogue()){notice.Text="News sources unavailable.";return;}
        if(!refresh&&newsRows.Count>0&&DateTime.Now<newsRefresh){CombinedNews(2);return;}
        var urls=NewsUrls();
        TodayLoad("News",ct=>NewsFeed.Load(urls,ct),rows=>{
            CacheNews(rows);CombinedNews(rows.Count==0?0:2,rows.Count==0);
        },()=>OpenNews(true),Home);
    }
    void CombinedNews(int selected,bool failed=false){
        Begin("News",failed?(newsRows.Count==0?"No recent headlines. Check your sources or retry.":"Refresh failed. Showing saved headlines."):
            "Last 24 hours     •     "+prefs.newsIds.Count+" selected");
        parentPage=Home;
        Add("Edit news",()=>TodaySources(()=>CombinedNews(0)));
        Add("Refresh headlines",()=>OpenNews(true));
        foreach(var story in newsRows){
            int pos=entries.Count;
            string publisher=(string)publishers.FirstOrDefault(x=>(string)x["url"]==story.Feed)?["name"]??"News";
            Add(story.Time.LocalDateTime.ToString("HH:mm")+"     "+story.Title,
                ()=>OpenArticle(publisher,story,()=>CombinedNews(pos)));
        }
        Render(selected);
    }
    void TodaySources(Action back=null){
        if(!ReadCatalogue()){notice.Text="News sources unavailable.";return;}
        draftNews=new HashSet<string>(prefs.newsIds);
        newsBack=back??(()=>Settings(1,3));
        EditSources(0);
    }
    void EditSources(int selected){
        Begin("Edit news","Choose topics and countries. Save to update News and the Home bar.");
        parentPage=newsBack;
        Add("Save changes     •     "+draftNews.Count+" selected",()=>{
            if(draftNews.Count==0){subtitle.Text="Select at least one publisher.";return;}
            prefs.newsIds=publishers.Select(x=>(string)x["id"]).Where(draftNews.Contains).ToList();
            prefs.newsIndex=publishers.IndexOf(publishers.First(x=>(string)x["id"]==prefs.newsIds[0]));
            Save();newsRows.Clear();headlines=new string[0];newsRefresh=DateTime.MinValue;
            OpenNews(true);
        });
        var groups=publishers.Select(x=>(string)x["group"]).Where(x=>!string.IsNullOrEmpty(x)).Distinct()
            .OrderBy(x=>x=="world"?0:x==prefs.region?1:x.Length==2?3:2).ThenBy(NewsGroup);
        foreach(var group in groups){
            int pos=entries.Count;
            var sources=publishers.Where(x=>(string)x["group"]==group).ToArray();
            int enabled=sources.Count(x=>draftNews.Contains((string)x["id"]));
            Add(NewsGroup(group)+"     •     "+enabled+" / "+sources.Length,()=>SourceList(group,pos,sources,0));
        }
        Add("Cancel",newsBack);Render(selected);
    }
    void SourceList(string group,int pos,JToken[] sources,int selected){
        Begin(NewsGroup(group),"OK toggles a publisher. Back returns to topics.");
        parentPage=()=>EditSources(pos);
        foreach(var publisher in sources){
            string id=(string)publisher["id"];
            int row=entries.Count;
            Add((draftNews.Contains(id)?"✓    ":"      ")+(string)publisher["name"]+"     •     "+((string)publisher["lang"]??"").ToUpperInvariant(),
                ()=>{
                    if(!draftNews.Remove(id))draftNews.Add(id);
                    SourceList(group,pos,sources,row);
                });
        }
        Add("Done",()=>EditSources(0));Render(selected);
    }
}
