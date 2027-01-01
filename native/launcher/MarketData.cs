using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

static partial class TodayData
{
    internal sealed class Bar {
        public long Time;
        public double Open,High,Low,Close,Volume;
        public int Session;
    }
    internal sealed class Period {
        public int Session;
        public long Start,End;
    }
    internal sealed class Series {
        public readonly List<Bar> Points=new List<Bar>();
        public readonly List<Period> Sessions=new List<Period>();
        public string Currency;
        public int Offset;
        public int Count=>Points.Count;
        public DateTime Local(long stamp)=>DateTimeOffset.FromUnixTimeSeconds(stamp).UtcDateTime.AddSeconds(Offset);
        public Period At(long time)=>Sessions.FirstOrDefault(s=>s.Start<=time&&time<s.End);
        public List<Bar> Bars(int range,int filter){
            if(Count==0)return new List<Bar>();
            if(range>6){
                var end=Local(Points.Last().Time);
                var cut=range==7?end.AddDays(-7):range==8?end.AddMonths(-1):range==9?end.AddMonths(-3):DateTime.MinValue;
                return Points.Where(p=>Local(p.Time)>=cut).ToList();
            }
            int seconds=Steps[range]*60;
            var result=new List<Bar>();
            Bar current=null;
            foreach(var p in Points){
                if(filter!=0&&p.Session!=filter)continue;
                long start=At(p.Time)?.Start??Points[0].Time;
                long slot=p.Time-(p.Time-start)%seconds;
                if(current==null||current.Session!=p.Session||slot!=current.Time){
                    current=new Bar{Time=slot,Session=p.Session,Open=p.Open,High=p.High,Low=p.Low};
                    result.Add(current);
                }
                current.Close=p.Close;
                current.High=Math.Max(current.High,p.High);
                current.Low=Math.Min(current.Low,p.Low);
                current.Volume+=p.Volume;
            }
            return result;
        }
        static readonly int[] Steps={1,5,15,30,60,240,1};
    }
    internal sealed class Listing {
        public string Id,Name,Exchange;
    }
    internal static bool ValidSymbol(string ticker)=>Regex.IsMatch(ticker??"", @"^[A-Z0-9^][A-Z0-9.^=-]{0,21}\z");
    internal static List<Listing> Listings(string raw){
        return (Parse(raw)["quotes"] as JArray??new JArray()).OfType<JObject>()
            .Where(item=>ValidSymbol((string)item["symbol"])&&new[]{"EQUITY","ETF","INDEX"}.Contains((string)item["quoteType"]))
            .Select(item=>new Listing{Id=(string)item["symbol"],Name=Plain((string)item["shortname"]??(string)item["longname"]),
                Exchange=Plain((string)item["exchDisp"]??(string)item["exchange"])})
            .GroupBy(item=>item.Id).Select(g=>g.First()).Take(6).ToList();
    }
    internal static async Task<List<Listing>> SearchStocks(string query,CancellationToken ct){
        if(query.Length<1||query.Length>55)throw new FormatException();
        string url="https://query1.finance.yahoo.com/v1/finance/search?newsCount=0&quotesCount=12&q="+Uri.EscapeDataString(query);
        return Listings(await Fetch(url,ct).ConfigureAwait(false));
    }
    internal static int WidgetStep(int widget,List<string> watch,ref string ticker,int dx){
        int total=watch.Count+2;
        int pos=widget==0?0:widget==2?total-1:Math.Max(0,watch.IndexOf(ticker))+1;
        int next=(pos+dx+total)%total;
        if(next==0)return 0;
        if(next==total-1)return 2;
        ticker=watch[next-1];return 1;
    }
    static string Symbol(string ticker){
        if(!ValidSymbol(ticker))throw new FormatException();
        return Uri.EscapeDataString(ticker);
    }
    public static async Task<Series> Market(string ticker,CancellationToken ct,bool day=true){
        string query=day?"interval=1m&range=5d&includePrePost=true":"interval=1d&range=1y";
        return Prices(await Fetch("https://query1.finance.yahoo.com/v8/finance/chart/"+Symbol(ticker)+"?"+query,ct).ConfigureAwait(false),day);
    }
    static double? Number(JToken array,int index){
        var a=array as JArray;
        if(a==null||index>=a.Count)return null;
        var value=a[index];
        if(value.Type!=JTokenType.Integer&&value.Type!=JTokenType.Float)return null;
        double n=(double)value;
        return double.IsNaN(n)||double.IsInfinity(n)?(double?)null:n;
    }
    public static Series Prices(string raw,bool day=false){
        var chart=Parse(raw)["chart"]["result"][0];
        var q=chart["indicators"]["quote"][0];
        var times=(JArray)chart["timestamp"];
        var meta=chart["meta"];
        var result=new Series{Currency=(string)meta?["currency"]??"",Offset=(int?)meta?["gmtoffset"]??0};
        if(times==null||times.Count>20000||Math.Abs((long)result.Offset)>86400)throw new FormatException();
        DateTime? latest=null;
        for(int i=times.Count-1;i>=0;i--){
            double? close=Number(q["close"],i);
            if(!close.HasValue||times[i].Type!=JTokenType.Integer)continue;
            long time=(long)times[i];
            if(result.Count>0&&time>=result.Points.Last().Time)continue;
            var date=result.Local(time).Date;
            if(latest==null)latest=date;
            if(day&&date!=latest)break;
            double c=close.Value;
            result.Points.Add(new Bar{Time=time,Close=c,Open=Number(q["open"],i)??c,
                High=Number(q["high"],i)??c,Low=Number(q["low"],i)??c,Volume=Number(q["volume"],i)??0});
        }
        result.Points.Reverse();
        if(!day||result.Count==0)return result;
        var periods=meta?["tradingPeriods"];
        int session=0;
        foreach(string name in new[]{"pre","regular","post"}){
            session++;
            var rows=periods is JArray?(session==2?periods:null):(periods as JObject)?[name];
            var candidates=rows is JArray list?list.Descendants().OfType<JObject>():Enumerable.Empty<JObject>();
            var fallback=meta?["currentTradingPeriod"]?[name] as JObject;
            if(fallback!=null)candidates=candidates.Concat(new[]{fallback});
            foreach(var row in candidates){
                long start=(long?)row["start"]??0,end=(long?)row["end"]??0;
                if(start>=end||result.Local(start).Date!=latest||result.Sessions.Any(s=>s.Start==start&&s.End==end))continue;
                result.Sessions.Add(new Period{Session=session,Start=start,End=end});
            }
        }
        int unknown=(bool?)meta?["hasPrePostMarketData"]==true?0:2;
        foreach(var p in result.Points)p.Session=result.At(p.Time)?.Session??unknown;
        return result;
    }
    public static async Task<List<Story>> MarketNews(string symbol,CancellationToken ct){
        string key=Symbol(symbol);
        string feed="https://feeds.finance.yahoo.com/rss/2.0/headline?s="+key+"&region=US&lang=en-US";
        var news=new List<Story>();
        try{news.AddRange(await News(feed,ct).ConfigureAwait(false));}
        catch when(!ct.IsCancellationRequested){}
        try{
            var json=Parse(await Fetch("https://query1.finance.yahoo.com/v1/finance/search?quotesCount=0&newsCount=16&q="+key,ct).ConfigureAwait(false));
            foreach(var n in (json["news"] as JArray??new JArray())){
                if(n["relatedTickers"]?.Values<string>().Contains(symbol)!=true||string.IsNullOrWhiteSpace((string)n["title"]))continue;
                news.Add(new Story{Title=Plain((string)n["title"]),Link=(string)n["link"],Feed=feed,Summary="",
                    Time=DateTimeOffset.FromUnixTimeSeconds((long)n["providerPublishTime"])});
            }
        }catch when(!ct.IsCancellationRequested&&news.Count>0){}
        return news.GroupBy(s=>s.Title,StringComparer.OrdinalIgnoreCase).Select(g=>g.First()).OrderByDescending(s=>s.Time).Take(20).ToList();
    }
}
