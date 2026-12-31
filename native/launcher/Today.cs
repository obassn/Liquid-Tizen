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
        Add("Look up a symbol",TodaySymbol);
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
                Add("Try again",retry);Add(back==null?"Back to Today":"Back to search",parentPage);Render();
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
    void TodaySymbol()
    {
        Enter("Stock or index symbol","ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789^.-=",false,ticker=>{
            LoadSymbol(ticker);
        });
    }
    void TodayMarket(){
        if(prices!=null&&marketSymbol==prefs.ticker&&marketExpiry>DateTime.Now){ChartPage();return;}
        LoadSymbol(prefs.ticker);
    }
    void LoadSymbol(string ticker){
        TodayLoad(ticker,ct=>TodayData.Market(ticker,ct),rows=>{
            if(rows.Count==0){Today();notice.Text="No prices available for "+ticker;return;}
            if(prefs.ticker!=ticker){prefs.ticker=ticker;Save();}
            CacheMarket(ticker,rows);ChartPage();
        },TodaySymbol);
    }
    void CacheMarket(string ticker,TodayData.Series rows){
        prices=rows;marketSymbol=ticker;marketExpiry=DateTime.Now.AddMinutes(5);
        lastPrice=rows.FirstOrDefault()??"No trading data";
    }
    void ChartPage(){
        Begin(marketSymbol,"One month     •     Daily prices     •     Quotes may be delayed");
        parentPage=Today;
        Add("Latest     "+lastPrice,MarketHistory);
        Add("Daily history",MarketHistory);
        Add("Look up another symbol",TodaySymbol);
        Render();DrawChart(prices.Values);
    }
    void MarketHistory(){
        Begin(marketSymbol,"Daily prices     •     Newest first");
        parentPage=ChartPage;
        foreach(var row in prices)Add(row,ChartPage);
        Render();
    }
    void TodaySources(int selected=0)
    {
        Begin("News","Choose a publisher for the last 24 hours.");parentPage=Today;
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
        parentPage=()=>TodaySources(source);
        Add("Choose a different source",parentPage);
        Add("Use this publisher on Home",()=>{
            prefs.showNews=true;prefs.newsIndex=source;Save();
            headlines=rows.Select(story=>story.Title).ToArray();
            newsRefresh=rows.Count==0?DateTime.MinValue:DateTime.Now.AddMinutes(10);Home();
        });
        int i=1;
        foreach(var story in rows){
            int pos=++i;
            Add(story.Time.LocalDateTime.ToString("HH:mm")+"     "+story.Title,()=>{
                Begin(name,story.Time.LocalDateTime.ToString("f"));
                Action back=()=>TodayStories(name,source,rows,pos);parentPage=back;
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
