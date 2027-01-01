using System;
using System.Linq;
static class MarketTests {
    public static void Run(){
        var series=TodayData.Prices(@"{
            'chart':{'result':[{'meta':{'currency':'USD','gmtoffset':-3600,'hasPrePostMarketData':true,
            'tradingPeriods':{'pre':[[{'start':100000,'end':100060}]],'regular':[[{'start':100060,'end':101000}]],
            'post':[[{'start':101000,'end':102000}]]}},
            'timestamp':[10000,100000,100060,100120,100360,101000,101060,200000],
            'indicators':{'quote':[{'close':[2,10,11,12,8,7,9,null],'open':[2,10,9,10],
            'high':[3,10,14,13],'low':[2,9,8,10],'volume':[1,1,7,9]}]}}]}}",true);
        void Check(bool valid){if(!valid)throw new Exception("Market aggregation failed");}
        Check(series.Points.Count==6&&series.Local(100000).Hour==2);
        var stocks=TodayData.Listings(@"{'quotes':[{'symbol':'A','quoteType':'EQUITY'},{'symbol':'A','quoteType':'EQUITY'},
            {'symbol':'B','quoteType':'OPTION'},{'symbol':'../bad','quoteType':'ETF'},{'symbol':'^C','quoteType':'INDEX'}]}");
        Check(stocks.Count==2);
        var watch=stocks.Select(item=>item.Id).ToList();
        string ticker="A";
        int pos=0;
        foreach(int next in new[]{1,1,2,0}){pos=HomeLayout.Step(pos,new[]{0,1,2},watch,ref ticker,1);Check(pos==next);}
        Check(ticker=="^C"&&HomeLayout.Step(2,new[]{0,1,2},watch,ref ticker,-1)==1&&ticker=="^C");
        Check(HomeLayout.Step(1,new[]{1,4},watch,ref ticker,1)==4);
        Check(HomeLayout.Step(4,new[]{1,4},watch,ref ticker,1)==1&&ticker=="A");
        var regular=series.Bars(1,2);
        Check(regular.Count==2&&regular[0].Open==9&&regular[0].Close==12&&regular[0].Volume==16);
        Check(regular[0].Low==8&&regular[0].High==14&&regular[1].Time==100360);
        Check(series.Bars(4,0).Count==3&&series.Bars(6,1).Count==1&&series.Bars(0,3).Count==2);
        Check(series.At(101000).Session==3&&series.At(102000)==null);
        var year=new TodayData.Series();
        foreach(int day in new[]{0,150,300,340,359,365})year.Points.Add(new TodayData.Bar{Time=day*86400});
        Check(year.Bars(7,0).Count==2&&year.Bars(8,0).Count==3&&year.Bars(9,0).Count==4&&year.Bars(10,0).Count==6);
        if(Environment.GetEnvironmentVariable("CLEANHOME_MARKET_SMOKE")=="1"){
            var ct=System.Threading.CancellationToken.None;
            var matches=TodayData.SearchStocks("APPLE",ct).GetAwaiter().GetResult();
            Check(matches.Any(i=>i.Id=="AAPL"));
            Console.WriteLine("Live company search returned "+matches.Count+" listings.");
            foreach(bool day in new[]{true,false}){
                var data=TodayData.Market("^GSPC",ct,day).GetAwaiter().GetResult();
                Check(data.Count>0);
                Console.WriteLine("Live public index: {0} points, {1} periods, {2} hourly/monthly samples",data.Count,data.Sessions.Count,data.Bars(day?4:8,0).Count);
            }
            Console.WriteLine("Live news items: "+TodayData.MarketNews("^GSPC",ct).GetAwaiter().GetResult().Count);
        }
        Console.WriteLine("Passed session boundaries, missing quotes, time offset, OHLCV aggregation and history windows.");
    }
}
