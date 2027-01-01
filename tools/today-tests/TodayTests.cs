using System;
using System.Globalization;
using System.IO;
using System.Xml;

class TodayTests
{
    static void Check(bool ok){if(!ok)throw new Exception("Unexpected data result.");}
    static void Main(){
        CultureInfo.CurrentCulture=CultureInfo.InvariantCulture;
        for(int count=1;count<=10;count++){
            int size=HomeLayout.CardSize(count);
            Check(HomeLayout.Left(count,0)>=24&&HomeLayout.Left(count,count-1)+size<=1736-24);
            for(int i=1;i<count;i++)Check(HomeLayout.Left(count,i)-HomeLayout.Left(count,i-1)>=size+24);
        }
        for(int active=0;active<9;active++){
            int end=0;
            for(int i=0;i<9;i++){
                int x=HomeLayout.Tab(active,i);
                Check(x>=end);end=x+(active==i?270:90);
            }
            Check(end<=1010);
        }
        var a=new TodayData.Story{Title="First",Link="https://example.com/a"};
        var b=new TodayData.Story{Title="Second"};
        var c=new TodayData.Story{Title="Third"};
        var merged=NewsFeed.Merge(new[]{new System.Collections.Generic.List<TodayData.Story>{a,c},
            new System.Collections.Generic.List<TodayData.Story>{b,a,new TodayData.Story{Title="FIRST"}}});
        Check(merged.Count==3&&merged[0]==a&&merged[1]==b&&merged[2]==c);
        Console.WriteLine("Passed dock dimensions, navigation bounds and interleaved news deduplication.");
        NativeHome.CheckEditor();
        WatchTests.CheckCatalogue();
        ArticleTests.CheckReader();
        var weather=TodayData.Forecast(@"{
            'current':{'temperature_2m':12.1,'weather_code':0,'is_day':0},
            'hourly':{'time':['2026-03-01T04:00','2026-03-02T05:00'],'temperature_2m':[10,2],'weather_code':[0,73],'is_day':[0,1],'precipitation_probability':[0,30]},
            'daily':{'time':['2026-03-01','2026-03-02'],'weather_code':[61,71],
              'temperature_2m_min':[3,1],'temperature_2m_max':[6,5],'precipitation_probability_max':[87,null]}}");
        Check(weather.Days.Count==2 && weather.Now.Description=="Clear" && weather.Days[0].Precipitation==87 &&
            weather.Days[0].Description=="Rain" && weather.Days[1].Precipitation==null);
        Check(weather.Days[0].Hours[0].Time.Hour==4 && weather.Days[1].Hours[0].Description=="Snow" && weather.Days[1].Hours[0].Precipitation==30);
        WeatherTests.Run();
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
        Check(prices.Count==2&&prices.Points[0].Close==100&&prices.Points[1].Close==102&&prices.Currency=="USD");
        MarketTests.Run();NativeHome.CheckMarketKeys();
        Check(WatchData.Provider("Prime Video")=="prime"&&WatchData.Provider("Unknown")=="");
        Console.WriteLine("Passed streaming offers, forecast, RSS, Atom, date filtering, XML safety and stock data checks.");
    }
}
