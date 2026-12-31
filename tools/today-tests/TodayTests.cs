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
            'daily':{'time':['2026-03-01','2026-03-02'],'weather_code':[61,71],
              'temperature_2m_min':[3,1],'temperature_2m_max':[6,5],'precipitation_probability_max':[87,null]}}");
        Check(weather.Count==3 && weather[0].Contains("Clear") && weather[1].Contains("87%") &&
            weather[1].Contains("Rain") && weather[2].Contains("Snow") && !weather[2].Contains("%"));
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
        Check(prices.Count==2 && prices[0].Contains("+2.00%") && prices[1].Contains("100.00 USD"));
        Console.WriteLine("Passed forecast, RSS, Atom, date filtering, XML safety and stock data checks.");
    }
}
