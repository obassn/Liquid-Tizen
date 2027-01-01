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
        Add("News     Choose a source",()=>TodaySources());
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
        TodayLoad(city.Split('|')[0],ct=>TodayData.Weather(city,ct),rows=>{
            CacheWeather(city,rows);WeekPage();
        },TodayWeather);
    }
    void CacheWeather(string city, TodayData.Week rows){
        weatherCity=city;forecast=rows;weatherExpiry=DateTime.Now.AddMinutes(15);
        lastWeather=rows[0];
    }
    void WeekPage(int day=0){
        Begin(weatherCity.Split('|')[0],forecast[0]+"     •     Open-Meteo     •     Select a day for hours");
        parentPage=Today;
        for(int i=1;i<forecast.Count;i++){
            int selected=i-1;
            Add(forecast[i],()=>HourPage(selected));
        }
        Add("Change city",TodaySearch);Add("Back to Today",Today);Render(day);
    }
    void HourPage(int day){
        Begin(weatherCity.Split('|')[0],forecast[day+1]+"     •     Local time");
        parentPage=()=>WeekPage(day);
        foreach(string row in forecast.Hours[day])Add(row,parentPage);
        Add("Back to forecast",parentPage);Render();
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
    void TodaySources(int selected=0)
    {
        Begin("News","Choose a topic or country. Stories appear in the publisher’s language.");
        parentPage=Today;
        try{
            if(publishers==null)publishers=JArray.Parse(File.ReadAllText(Path.Combine(assets,"news-sources.json")));
            int saved=Math.Max(0,Math.Min(prefs.newsIndex,publishers.Count-1));
            Add("Home feed     "+(string)publishers[saved]["name"],()=>ChooseFeed(saved));
            var groups=publishers.Select(x=>(string)x["group"]).Where(x=>!string.IsNullOrEmpty(x)).Distinct()
                .OrderBy(x=>x=="world"?0:x==prefs.region?1:x.Length==2?3:2).ThenBy(NewsGroup).ToArray();
            for(int i=0;i<groups.Length;i++){
                string group=groups[i];int pos=i+1;
                var sources=Enumerable.Range(0,publishers.Count).Where(n=>(string)publishers[n]["group"]==group).ToArray();
                Add(NewsGroup(group)+"     •     "+sources.Length+(sources.Length==1?" publisher":" publishers"),
                    ()=>SourceList(group,pos,sources));
            }
        }catch{subtitle.Text="News sources unavailable.";}
        Add("Back to Today",Today);Render(selected);
    }
    void SourceList(string group,int pos,int[] sources,int selected=0)
    {
        Begin(NewsGroup(group),"Choose a publisher for the last 24 hours.");
        parentPage=()=>TodaySources(pos);
        for(int i=0;i<sources.Length;i++){
            int index=sources[i],row=i;
            var publisher=publishers[index];
            Add((string)publisher["name"]+"     •     "+((string)publisher["lang"]??"").ToUpperInvariant(),
                ()=>ChooseFeed(index,()=>SourceList(group,pos,sources,row)));
        }
        Add("All topics and countries",parentPage);Render(selected);
    }
    Action newsBack;
    void ChooseFeed(int index,Action back=null){
        newsBack=back??(()=>TodaySources());
        TodayFeed((string)publishers[index]["name"],(string)publishers[index]["url"],index);
    }
    void TodayFeed(string name,string url,int source)
    {
        TodayLoad(name,ct=>TodayData.News(url,ct),rows=>TodayStories(name,source,rows,0),()=>TodayFeed(name,url,source),newsBack);
    }
    void TodayStories(string name,int source,List<TodayData.Story> rows,int selected)
    {
        Begin(name,rows.Count==0?"No headlines from the last 24 hours.":"Open a headline to read it here.");
        parentPage=newsBack;
        Add("Choose a different source",parentPage);
        Add("Use this publisher on Home",()=>{
            prefs.showNews=true;prefs.newsIndex=source;Save();
            currentStory=0;headlines=rows.Select(story=>story.Title).ToArray();
            newsRefresh=rows.Count==0?DateTime.MinValue:DateTime.Now.AddMinutes(10);Home();
        });
        int i=1;
        foreach(var story in rows){
            int pos=++i;
            Add(story.Time.LocalDateTime.ToString("HH:mm")+"     "+story.Title,
                ()=>OpenArticle(name,story,()=>TodayStories(name,source,rows,pos)));
        }
        Add("Back to Today",Today);Render(rows.Count>0&&selected==0?2:selected);
    }
}
