using System;
using System.Globalization;
using System.IO;
using System.Xml;

class TodayTests
{
    static void Check(bool ok){if(!ok)throw new Exception("Unexpected data result.");}
    static void Main(){
        CultureInfo.CurrentCulture=CultureInfo.InvariantCulture;
        var weather=TodayData.Forecast(@"{
            'current':{'temperature_2m':12.1,'weather_code':0,'is_day':0},
            'hourly':{'time':['2026-03-01T04:00','2026-03-02T05:00'],'temperature_2m':[10,2],'weather_code':[0,73],'is_day':[0,1],'precipitation_probability':[0,30]},
            'daily':{'time':['2026-03-01','2026-03-02'],'weather_code':[61,71],
              'temperature_2m_min':[3,1],'temperature_2m_max':[6,5],'precipitation_probability_max':[87,null]}}");
        Check(weather.Count==3 && weather[0].Contains("Clear") && weather[1].Contains("87%") &&
            weather[1].Contains("Rain") && weather[2].Contains("Snow") && !weather[2].Contains("%"));
        Check(weather.Hours.Count==2 && weather.Hours[0][0].Contains("Clear") && weather.Hours[1][0].Contains("05:00") && weather.Hours[1][0].Contains("30%"));
        var now=DateTimeOffset.Parse("2026-03-08T11:00:00Z");
        var rss=TodayData.Headlines(@"<rss><channel>
            <item><title>Fresh &amp; local</title><pubDate>Sun, 08 Mar 2026 10:00:00 GMT</pubDate>
            <description><![CDATA[<p>First</p> <b>story</b>]]></description></item>
            <item><title>Stale</title><pubDate>2026-03-05T00:00:00Z</pubDate></item>
            <item><title>Missing date</title></item></channel></rss>",now);
        Check(rss.Count==1 && rss[0].Summary=="First story" && rss[0].Title=="Fresh & local");
        var atom=TodayData.Headlines(@"<feed xmlns='http://www.w3.org/2005/Atom'>
            <entry><title>One</title><updated>2026-03-08T10:59:00Z</updated></entry></feed>",now);
        Check(atom.Count==1 && atom[0].Title=="One");
        try{TodayData.Headlines("<!DOCTYPE rss><rss/>",now);Check(false);}catch(XmlException){}
        var prices=TodayData.Prices(@"{'chart':{'result':[{'meta':{'currency':'USD','gmtoffset':0},
          'timestamp':[10000,96400,182800],'indicators':{'quote':[{'close':[100,null,102]}]}}]}}");
        Check(prices.Values.Count==2 && prices.Values[0]==100 && prices.Values[1]==102 && prices.Count==2 && prices[0].Contains("+2.00%") && prices[1].Contains("100.00 USD"));
        var titles=WatchData.Parse(@"{'data':{'popularTitles':{'edges':[{'node':{'objectType':'SHOW','content':{'title':'Demo','shortDescription':'Other'},'english':{'shortDescription':'English'},'offers':[
          {'package':{'clearName':'Netflix'},'monetizationType':'FLATRATE','standardWebURL':'https://www.netflix.com/title/12345678'},
          {'package':{'clearName':'Unsafe'},'monetizationType':'RENT','standardWebURL':'file:///not-allowed'}
        ]}}]}}}");
        Check(titles.Count==1&&titles[0].Kind=="Series"&&titles[0].Description=="English"&&titles[0].Offers.Count==1);
        bool resume;
        Check(WatchData.Payload(titles[0].Offers[0],"org.tizen.netflix-app",out resume).Contains("12345678")&&resume);
        Check(WatchData.Provider("Prime Video")=="prime"&&WatchData.Provider("Unknown")=="");
        Console.WriteLine("Passed streaming offers, forecast, RSS, Atom, date filtering, XML safety and stock data checks.");
    }
}
