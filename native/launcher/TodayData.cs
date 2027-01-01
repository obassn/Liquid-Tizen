using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Xml;
using System.Xml.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

static class TodayData
{
    static readonly CultureInfo Inv = CultureInfo.InvariantCulture;
    static readonly HttpClient Http = new HttpClient(new HttpClientHandler { UseCookies=false, AllowAutoRedirect=false })
        { Timeout=TimeSpan.FromSeconds(10), MaxResponseContentBufferSize=2*1024*1024 };
    internal sealed class Story
    {
        public string Title, Summary, Link, Feed;
        public DateTimeOffset Time;
    }

    static async Task<string> Fetch(string url,CancellationToken cancel)
    {
        using(var req = new HttpRequestMessage(HttpMethod.Get,url))
        {
            req.Headers.UserAgent.ParseAdd("CleanHome/1.0");
            using(var res = await Http.SendAsync(req,cancel).ConfigureAwait(false))
            {
                res.EnsureSuccessStatusCode();
                return await res.Content.ReadAsStringAsync().ConfigureAwait(false);
            }
        }
    }

    static JToken Parse(string data)
    {
        using(var reader=new JsonTextReader(new StringReader(data)){ DateParseHandling=DateParseHandling.None })
            return JToken.Load(reader);
    }

    public static async Task<string[]> Cities(string query,CancellationToken ct)
    {
        var rows=Parse(await Fetch("https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name="+Uri.EscapeDataString(query.Trim()),ct).ConfigureAwait(false));
        return (rows["results"] as JArray ?? new JArray()).Select(r=>
            string.Join(", ",new[]{(string)r["name"],(string)r["admin1"],(string)r["country_code"]}.Where(v=>!string.IsNullOrEmpty(v)).Distinct()).Replace("|","")+"|"+(string)r["latitude"]+"|"+(string)r["longitude"]).ToArray();
    }
    internal sealed class Week : List<string>
    {
        public readonly List<List<string>> Hours=new List<List<string>>();
    }
    internal sealed class Series : List<string>
    {
        // Oldest to newest for the chart, while labels are shown most recent first.
        public readonly List<double> Values=new List<double>();
    }
    public static async Task<Week> Weather(string city,CancellationToken ct)
    {
        var place=city.Split('|');
        if(place.Length!=3)place=(await Cities(city,ct).ConfigureAwait(false)).First().Split('|');
        string lat=double.Parse(place[1],Inv).ToString(Inv),lon=double.Parse(place[2],Inv).ToString(Inv);
        string url="https://api.open-meteo.com/v1/forecast?latitude="+lat+"&longitude="+lon+
            "&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,is_day,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7";
        return Forecast(await Fetch(url,ct).ConfigureAwait(false));
    }
    static string WeatherText(int code,bool day=true)
    {
        return code==0?(day?"Sunny":"Clear"):code==1?"Mainly clear":code==2?"Partly cloudy":code==3?"Overcast":
            code<=48?"Fog":code<=57?"Drizzle":code<=67?"Rain":code<=77?"Snow":code<=82?"Showers":code<=86?"Snow showers":"Thunderstorms";
    }
    public static Week Forecast(string raw)
    {
        var weather=Parse(raw);
        var now=weather["current"];var days=weather["daily"];
        var result=new Week{"Now    "+((double)now["temperature_2m"]).ToString("0")+" °C    "+WeatherText((int)now["weather_code"],(int)now["is_day"]!=0)};
        for(int i=0;i<Math.Min(7,days["time"].Count());i++){
            var date=DateTime.ParseExact((string)days["time"][i],"yyyy-MM-dd",Inv);
            result.Hours.Add(new List<string>());
            int? rain=(int?)days["precipitation_probability_max"]?[i];
            result.Add(date.ToString("ddd d",Inv)+"     "+WeatherText((int)days["weather_code"][i])+"     "+
                ((double)days["temperature_2m_min"][i]).ToString("0")+"° – "+((double)days["temperature_2m_max"][i]).ToString("0")+"°"+
                (rain.HasValue?"     "+rain+"% precip.":""));
        }
        var hourly=weather["hourly"];
        if(hourly?["time"] is JArray times){
            var dates=days["time"].Values<string>().ToList();
            for(int j=0;j<times.Count;j++){
                string time=(string)times[j];
                if(string.IsNullOrEmpty(time)||time.Length<16)continue;
                int index=dates.IndexOf(time.Substring(0,10));
                if(index<0||index>=result.Hours.Count)continue;
                double? temp=(double?)hourly["temperature_2m"]?[j];
                int? code=(int?)hourly["weather_code"]?[j];
                if(!temp.HasValue||!code.HasValue)continue;
                int? rain=(int?)hourly["precipitation_probability"]?[j];
                result.Hours[index].Add(time.Substring(11,5)+"      "+temp.Value.ToString("0")+" °C      "+
                    WeatherText(code.Value,(int?)hourly["is_day"]?[j]!=0)+(rain.HasValue?"       "+rain+"% precip.":""));
            }
        }
        return result;
    }

    static string Plain(string text)
    {
        if(string.IsNullOrEmpty(text))return "";
        if(text.Length>1800)text=text.Substring(0,1800)+"…";
        return Regex.Replace(WebUtility.HtmlDecode(Regex.Replace(text,"<[^>]*>"," ",RegexOptions.None,TimeSpan.FromMilliseconds(100))),@"\s+"," ").Trim();
    }
    public static List<Story> Headlines(string raw,DateTimeOffset now)
    {
        var result=new List<Story>();
        using(var reader=XmlReader.Create(new StringReader(raw),new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=2097152}))
        {
            var doc=XDocument.Load(reader);
            foreach(var item in doc.Descendants().Where(x=>x.Name.LocalName=="item"||x.Name.LocalName=="entry").Take(120)){
                string Get(params string[] fields)=>item.Elements().FirstOrDefault(n=>fields.Contains(n.Name.LocalName))?.Value;
                DateTimeOffset stamp;
                if(!DateTimeOffset.TryParse(Get("pubDate","published","date","updated"),Inv,DateTimeStyles.AssumeUniversal,out stamp)||
                   stamp>now.AddMinutes(5)||stamp<now.AddDays(-1))continue;
                string title=Plain(Get("title"));
                var link=item.Elements().FirstOrDefault(n=>n.Name.LocalName=="link"&&
                    ((string)n.Attribute("rel")==null||(string)n.Attribute("rel")=="alternate"));
                string href=(string)link?.Attribute("href")??link?.Value;
                if(title.Length!=0)result.Add(new Story{Title=title,Summary=Plain(Get("description","summary")),Time=stamp,Link=href});
            }
        }
        return result.OrderByDescending(x=>x.Time).Take(24).ToList();
    }
    public static async Task<List<Story>> News(string url,CancellationToken ct)
    {
        if(!url.StartsWith("https://",StringComparison.Ordinal))throw new FormatException();
        var stories=Headlines(await Fetch(url,ct).ConfigureAwait(false),DateTimeOffset.UtcNow);
        foreach(var story in stories)story.Feed=url;
        return stories;
    }
    public static async Task<Series> Market(string ticker,CancellationToken ct)
    {
        if(!Regex.IsMatch(ticker,@"^[A-Z0-9^][A-Z0-9.^=-]{0,21}$"))throw new FormatException();
        return Prices(await Fetch("https://query1.finance.yahoo.com/v8/finance/chart/"+Uri.EscapeDataString(ticker)+"?interval=1d&range=1mo",ct).ConfigureAwait(false));
    }
    public static Series Prices(string raw)
    {
        var chart=Parse(raw)["chart"]["result"][0];
        var closes=(JArray)chart["indicators"]["quote"][0]["close"];
        var timestamps=(JArray)chart["timestamp"];
        double offset=(double?)chart["meta"]["gmtoffset"]??0;
        var result=new Series();
        double? prior=null;
        for(int i=0;i<Math.Min(closes.Count,timestamps.Count);i++){
            double? close=(double?)closes[i];
            if(!close.HasValue)continue;
            var date=DateTimeOffset.FromUnixTimeSeconds((long)timestamps[i]).AddSeconds(offset);
            var pct=prior.HasValue&&prior>0?"      "+(close.Value/prior.Value-1).ToString("+0.00%;-0.00%;0.00%"):"";
            result.Add(date.ToString("ddd d MMM",Inv)+"      "+close.Value.ToString("N2")+" "+(string)chart["meta"]["currency"]+pct);
            result.Values.Add(close.Value);prior=close;
        }
        result.Reverse();
        return result;
    }
}
