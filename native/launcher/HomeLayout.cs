using System;
using System.Collections.Generic;

static class HomeLayout
{
    internal static int CardSize(int count)=>Math.Min(160,(1736-50-24*(count+1))/count);
    internal static int Left(int count,int slot){
        int size=CardSize(count);
        int width=count*(size+24)+24+(count>1?50:0);
        return (1736-width)/2+24+slot*(size+24)+(slot==0?0:50);
    }
    internal static int Tab(int active,int slot)=>active<0?22+108*slot:10+90*slot+(slot>active?180:0);
    internal static int Step(int current,IList<int> kinds,List<string> watch,ref string ticker,int dx){
        if(current==1){
            int symbol=watch.IndexOf(ticker)+dx;
            if(symbol>=0&&symbol<watch.Count){ticker=watch[symbol];return 1;}
        }
        int next=kinds[(kinds.IndexOf(current)+dx+kinds.Count)%kinds.Count];
        if(next==1&&watch.Count>0)ticker=watch[dx>0?0:watch.Count-1];
        return next;
    }
}
