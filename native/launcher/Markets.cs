using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    static readonly string[] ranges={"1min","5min","15min","30min","1h","4h","1D","1W","1M","3M","1Y"};
    static readonly string[] sessions={"All hours","Pre-market","Regular","After-hours"};
    readonly Color gain=new Color(.39f,.94f,.78f,1),loss=new Color(1,.52f,.61f,1);
    View marketView,plot,spark,hair,headlineFocus;
    TextLabel quote,detail,stats,help,firstStamp,lastStamp;
    readonly TextLabel[] intervalLabels=new TextLabel[11],sessionLabels=new TextLabel[4],rail=new TextLabel[6];
    readonly List<View> graphBars=new List<View>(),sparkBars=new List<View>();
    List<TodayData.Bar> visibleBars=new List<TodayData.Bar>();
    List<TodayData.Story> finance=new List<TodayData.Story>();
    TodayData.Series annual,sparkData;
    string newsSymbol="",yearSymbol="";
    int rangeIndex=1,hours,inspect=-1,storyIndex=-1;
    DateTime newsUntil,yearUntil;
    bool yearBusy,newsBusy,dayBusy,newsError,yearError;
    CancellationTokenSource marketWork;

    void CacheMarket(string ticker,TodayData.Series rows){
        prices=rows;marketSymbol=ticker;
        marketExpiry=DateTime.Now.AddSeconds(rows.At(DateTimeOffset.UtcNow.ToUnixTimeSeconds())==null?180:55);
        var latest=rows.Points.Last();
        string session=latest.Session==0?"": "    "+sessions[latest.Session];
        lastPrice=latest.Close.ToString("N2")+" "+rows.Currency+session;
    }
    void HideMarket(){
        marketView?.Hide();spark?.Hide();
        marketWork?.Cancel();marketWork?.Dispose();marketWork=null;
        yearBusy=newsBusy=dayBusy=false;
    }
    void ShowSpark(){
        if(widgetIndex!=1||marketSymbol!=prefs.ticker||prices==null){spark?.Hide();return;}
        if(spark==null)spark=Place(root,new View(),1280,565,540,95);
        spark.Show();
        if(sparkData==prices)return;
        sparkData=prices;
        var regular=prices.Sessions.FirstOrDefault(p=>p.Session==2);
        var data=prices.Bars(4,regular==null?0:2);
        if(data.Count==0){regular=null;data=prices.Bars(4,0);}
        int width=540;
        if(regular!=null){
            long end=Math.Min(regular.End,prices.Points.Last().Time+60);
            width=Math.Max(4,(int)(540.0*(end-regular.Start)/(regular.End-regular.Start)));
        }
        Plot(spark,sparkBars,data,width,86,42);
    }
    void Plot(View parent,List<View> pool,List<TodayData.Bar> data,int width,int height,int cap){
        int n=Math.Min(cap,data.Count);
        for(int i=n;i<pool.Count;i++)pool[i].Hide();
        if(n==0)return;
        while(pool.Count<n)pool.Add(Place(parent,new View(),0,0,1,1));
        double lo=data.Min(p=>p.Close),hi=data.Max(p=>p.Close);
        float step=width/(float)n;
        for(int i=0;i<n;i++){
            int at=(i+1)*data.Count/n-1;
            var point=data[at];
            float h=(float)(hi==lo?height*.5:4+(height-4)*(point.Close-lo)/(hi-lo));
            var bar=pool[i];
            bar.Position=new Position(i*step*scale,(height-h)*scale,0);
            bar.Size=new Tizen.NUI.Size(Math.Max(1,step-2)*scale,h*scale,0);
            bar.BackgroundColor=point.Close>=data[0].Open?gain:loss;
            bar.Show();
        }
    }
    void CreateMarket(){
        marketView=Place(panel,new View(),65,132,1420,690);
        quote=Text(marketView,"",0,10,49,880,70);
        detail=Text(marketView,"",0,86,23,890,42);
        for(int i=0;i<11;i++)intervalLabels[i]=Text(marketView,ranges[i],i*80,153,22,78,50,true);
        plot=Place(marketView,new View(),0,225,880,235);
        hair=Place(marketView,new View{BackgroundColor=Color.White},0,224,3,238);
        firstStamp=Text(marketView,"",0,466,20,400,37);
        lastStamp=Text(marketView,"",480,466,20,400,37);
        lastStamp.HorizontalAlignment=HorizontalAlignment.End;
        stats=Text(marketView,"",0,510,21,890,48);
        for(int i=0;i<4;i++)sessionLabels[i]=Text(marketView,sessions[i],i*220,572,23,214,54,true);
        Place(marketView,new View{BackgroundColor=new Color(1,1,1,.18f)},908,16,2,600);
        Text(marketView,"Latest news",944,8,30,460,55);
        headlineFocus=Surface(marketView,"settings-current",927,75,488,85);
        for(int i=0;i<6;i++){
            rail[i]=Text(marketView,"",944,75+i*91,21,454,84);
            rail[i].MultiLine=true;
        }
        help=Text(marketView,"",0,639,21,1410,44);help.TextColor=muted;
    }
    void ChartPage(){rangeIndex=1;hours=0;inspect=storyIndex=-1;OpenMarket();}
    void OpenMarket(){
        Begin("Markets","");header.Text=marketSymbol;parentPage=Today;
        if(marketView==null)CreateMarket();
        marketView.Show();
        marketWork=new CancellationTokenSource();
        if(yearSymbol!=marketSymbol)annual=null;
        if(newsSymbol!=marketSymbol)finance.Clear();
        yearError=false;
        if(newsSymbol!=marketSymbol||DateTime.Now>=newsUntil)LoadFinancialNews();
        PaintRail();RefreshBars();
    }
    async void LoadFinancialNews(){
        if(newsBusy)return;
        var token=marketWork.Token;
        newsBusy=true;newsError=false;
        var symbol=marketSymbol;
        List<TodayData.Story> rows=null;
        try{rows=await Task.Run(()=>TodayData.MarketNews(symbol,token),token).ConfigureAwait(false);}catch{}
        jobs.Enqueue(()=>{
            if(token.IsCancellationRequested)return;
            newsBusy=false;newsError=rows==null;
            if(rows!=null){newsSymbol=symbol;newsUntil=DateTime.Now.AddMinutes(5);finance=rows;}
            PaintRail();
        });
    }
    void PaintRail(){
        if(storyIndex>=finance.Count)storyIndex=Math.Max(0,finance.Count-1);
        int start=Math.Max(0,storyIndex-5);
        for(int i=0;i<rail.Length;i++){
            int j=i+start;
            rail[i].Text=j<finance.Count?finance[j].Title:j==0?(newsBusy?"Loading headlines…":newsError?"News unavailable. OK retries.":"No recent headlines. OK refreshes."):"";
            rail[i].TextColor=storyIndex==j?Color.White:muted;
        }
        if(storyIndex<0)headlineFocus.Hide();
        else{headlineFocus.Position=new Position(927*scale,(75+(storyIndex-start)*91)*scale,0);headlineFocus.Show();}
    }
    void MarketTick(){
        if(marketWork==null||inspect>=0)return;
        if(DateTime.Now>=marketExpiry&&!dayBusy)RefreshQuote(false);
        if(rangeIndex>6&&DateTime.Now>=yearUntil&&!yearBusy&&!yearError)RefreshQuote(true);
    }
    async void RefreshQuote(bool year){
        if(year)yearBusy=true;else dayBusy=true;
        string symbol=marketSymbol;
        var token=marketWork.Token;
        TodayData.Series data=null;
        try{data=await Task.Run(()=>TodayData.Market(symbol,token,!year),token).ConfigureAwait(false);}catch{}
        jobs.Enqueue(()=>{
            if(token.IsCancellationRequested)return;
            if(year){
                yearBusy=false;yearError=data==null||data.Count==0;
                if(!yearError){annual=data;yearSymbol=symbol;yearUntil=DateTime.Now.AddMinutes(5);}
            }else{
                dayBusy=false;
                if(data!=null&&data.Count>0)CacheMarket(symbol,data);
                else {marketExpiry=DateTime.Now.AddMinutes(1);notice.Text="Refresh unavailable. Showing previous prices.";}
            }
            if(inspect<0&&year==(rangeIndex>6))RefreshBars();
        });
    }
    void RefreshBars(){
        bool year=rangeIndex>6;
        if(year&&annual==null&&!yearBusy&&!yearError)RefreshQuote(true);
        visibleBars=(year?annual:prices)?.Bars(rangeIndex,hours)??new List<TodayData.Bar>();
        Plot(plot,graphBars,visibleBars,880,235,110);
        for(int i=0;i<11;i++)Highlight(intervalLabels[i],i==rangeIndex);
        for(int i=0;i<4;i++)Highlight(sessionLabels[i],!year&&i==hours);
        firstStamp.Text=visibleBars.Count==0?"":Stamp(visibleBars.First());
        lastStamp.Text=visibleBars.Count==0?"":Stamp(visibleBars.Last());
        PaintQuote();
    }
    void Highlight(TextLabel label,bool active){
        label.BackgroundColor=active?Color.White:Color.Transparent;
        label.TextColor=active?Color.Black:muted;
    }
    string Stamp(TodayData.Bar point){
        return rangeIndex>6?annual.Local(point.Time).ToString("d MMM yyyy"):prices.Local(point.Time).ToString("HH:mm");
    }
    void PaintQuote(){
        help.Text=storyIndex>=0?"↑ ↓   Headlines      OK   Read      ←   Chart":inspect>=0?"← →   Inspect prices      OK   Finish":
            "← →   Interval      ↓   Session      ↑   News      OK   Inspect      •      Quotes may be delayed";
        hair.Hide();
        if(visibleBars.Count==0){
            quote.Text=yearBusy&&rangeIndex>6?"Loading…":"No prices";
            detail.Text=rangeIndex>6?"OK to retry":"Choose another session";stats.Text="";return;
        }
        int at=inspect<0?visibleBars.Count-1:inspect;
        var p=visibleBars[at];
        var first=visibleBars.First();
        var series=rangeIndex>6?annual:prices;
        double delta=p.Close-first.Open;
        quote.Text=p.Close.ToString("N2")+" "+series.Currency;
        detail.TextColor=delta>=0?gain:loss;
        detail.Text=delta.ToString("+0.00;-0.00;0.00")+(first.Open==0?"":"    "+(delta/first.Open).ToString("+0.00%;-0.00%;0.00%"))+
            "      "+Stamp(p)+(p.Session==0?"":"    "+sessions[p.Session]);
        stats.Text=string.Format("Open  {0:N2}     High  {1:N2}     Low  {2:N2}     Volume  {3:N0}",p.Open,p.High,p.Low,p.Volume);
        if(inspect>=0){hair.Position=new Position((at+.5f)*880/visibleBars.Count*scale,224*scale,0);hair.Show();}
    }
    bool MarketKey(string key,int dx,bool ok){
        if(marketWork==null)return false;
        if(storyIndex>=0){
            if(dx<0)storyIndex=-1;
            else if(key=="Up")storyIndex=Math.Max(0,storyIndex-1);
            else if(key=="Down"&&storyIndex+1<finance.Count)storyIndex++;
            else if(ok&&finance.Count>0){OpenArticle(marketSymbol,finance[storyIndex],OpenMarket);return true;}
            else if(ok)LoadFinancialNews();
            PaintRail();PaintQuote();
        }else if(inspect>=0){
            inspect=ok?-1:Math.Max(0,Math.Min(visibleBars.Count-1,inspect+dx));
            if(inspect<0)RefreshBars();else PaintQuote();
        }else if(key=="Up"){storyIndex=0;PaintRail();PaintQuote();}
        else if(dx!=0){
            rangeIndex=(rangeIndex+11+dx)%11;
            if(rangeIndex>=6)hours=0;
            RefreshBars();
        }else if(key=="Down"){
            if(rangeIndex>6)rangeIndex=1;
            hours=(hours+1)%4;RefreshBars();
        }else if(ok){
            if(visibleBars.Count==0){if(rangeIndex>6){yearError=false;RefreshBars();}else{hours=0;RefreshBars();}}
            else{inspect=visibleBars.Count-1;PaintQuote();}
        }
        return true;
    }
}
