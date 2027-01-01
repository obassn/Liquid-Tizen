using System;
using System.Collections.Concurrent;
using Tizen.NUI.BaseComponents;
sealed partial class NativeHome {
    readonly TextLabel header=new TextLabel(),notice=new TextLabel();
    readonly ConcurrentQueue<Action> jobs=new ConcurrentQueue<Action>();
    TodayData.Series prices;
    DateTime marketExpiry;
    string marketSymbol,lastPrice;
    int widgetIndex;
    View Place(View parent,View child,int x,int y,int w,int h)=>child;
    void Today(){}
    void OpenArticle(string symbol,TodayData.Story story,Action back){Begin("Reader","");parentPage=back;}
    public static void CheckMarketKeys(){
        var tv=new NativeHome();
        void Check(bool success){if(!success)throw new Exception("Market remote test failed");}
        void Press(string key){Check(tv.MarketKey(key,key=="Right"?1:key=="Left"?-1:0,key=="OK"));}
        var data=new TodayData.Series();
        for(int i=0;i<500;i++)data.Points.Add(new TodayData.Bar{Time=i*60,Session=2,Close=i,Open=i});
        tv.CacheMarket("TEST",data);
        tv.annual=data;tv.yearSymbol=tv.newsSymbol="TEST";tv.newsUntil=tv.yearUntil=DateTime.Now.AddHours(1);
        tv.finance.Add(new TodayData.Story{Title="News"});
        tv.widgetIndex=1;tv.ShowSpark();Check(tv.spark.Shown&&tv.lastPrice.Contains("499"));
        tv.ChartPage();Check(!tv.spark.Shown&&tv.marketView.Shown);
        Press("Left");Press("OK");Press("Left");
        Check(tv.inspect==498&&tv.hair.Shown&&tv.graphBars.Count<=110);
        Press("OK");Press("Left");Check(tv.rangeIndex==10&&tv.inspect==-1);
        Press("Down");Check(tv.hours==1&&tv.visibleBars.Count==0);
        Press("Down");Check(tv.hours==2&&tv.visibleBars.Count==100);
        Press("Up");Press("OK");Check(tv.page=="Reader"&&!tv.marketView.Shown&&tv.marketWork==null);
        tv.parentPage();Check(tv.page=="Markets"&&tv.storyIndex==0&&tv.hours==2);
        Press("Left");Check(tv.storyIndex==-1);
        tv.HideMarket();Check(!tv.marketView.Shown&&!tv.MarketKey("Right",1,false));
        Console.WriteLine("Passed native widget, cursor, range wrap, sessions, story return and market cleanup.");
    }
}
