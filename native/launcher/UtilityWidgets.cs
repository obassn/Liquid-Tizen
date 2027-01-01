using System;
using System.Collections.Generic;
using System.Linq;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    readonly string[] cities={"Local","London","New York","Dubai","Tokyo","Sydney"};
    readonly string[] zones={null,"Europe/London","America/New_York","Asia/Dubai","Asia/Tokyo","Australia/Sydney"};
    int clockOffset,timerMinutes=10,timerFocus=1;
    DateTime timerEnd=DateTime.MinValue;
    TimeSpan timerLeft=TimeSpan.FromMinutes(10);
    bool timerRunning;
    int NormalizeWidget()
    {
        var kinds=(prefs.widgetKinds??new System.Collections.Generic.List<int>())
            .Distinct().Where(k=>k>=0&&k<5).ToList();
        if(kinds.Count==0){kinds.Add(0);prefs.widgetKinds=kinds;}
        if(kinds.Contains(widgetIndex))return widgetIndex;
        widgetIndex=kinds[0];
        return widgetIndex;
    }
    int NextWidget(int dx){
        // Keep stock symbols together between forecast and photos.
        var kinds=(prefs.widgetKinds??new System.Collections.Generic.List<int>()).Distinct().Where(k=>k>=0&&k<5).ToList();
        if(kinds.Count==0){kinds.Add(0);prefs.widgetKinds=kinds;}
        int count=prefs.watch.Count,total=kinds.Sum(k=>k==1?Math.Max(1,count):1);
        int pos=0;
        foreach(var kind in kinds){
            if(kind==1){if(widgetIndex==1)pos+=1+Math.Max(0,prefs.watch.IndexOf(prefs.ticker));else pos+=count;}
            else {if(widgetIndex==kind)break;pos++;}
        }
        pos=(pos+dx+total)%total;
        int cursor=0;
        foreach(var kind in kinds){
            int width=kind==1?Math.Max(1,count):1;
            if(pos<cursor+width){
                if(kind==1&&count>0){prefs.ticker=prefs.watch[pos-cursor];return 1;}
                return kind;
            }
            cursor+=width;
        }
        return kinds[0];
    }
    string TimerLabel(){
        var left=timerRunning?timerEnd-DateTime.UtcNow:timerLeft;
        if(left<TimeSpan.Zero)left=TimeSpan.Zero;
        return ((int)left.TotalMinutes).ToString("00")+":"+left.Seconds.ToString("00");
    }
    void WorldClock(){
        Begin("World clocks","Left and right compare hours. OK resets to now.");
        parentPage=Home;
        var now=DateTimeOffset.UtcNow.AddHours(clockOffset);
        for(int i=0;i<cities.Length;i++){
            var local=now;
            try{if(zones[i]!=null)local=TimeZoneInfo.ConvertTime(now,TimeZoneInfo.FindSystemTimeZoneById(zones[i]));else local=now.ToLocalTime();}
            catch(TimeZoneNotFoundException){continue;}
            Add(cities[i]+"     "+local.ToString(prefs.use12Hour?"h:mm tt":"HH:mm")+"     "+local.ToString("ddd d MMM"),()=>{clockOffset=0;WorldClock();});
        }
        Render();
    }
    void TimerPage(){
        Begin("Countdown timer","Left and right select a control. OK activates it.");
        parentPage=Home;
        Add("− 1 minute",()=>{timerRunning=false;timerMinutes=Math.Max(1,timerMinutes-1);timerLeft=TimeSpan.FromMinutes(timerMinutes);TimerPage();});
        Add((timerRunning?"Pause":"Start or resume")+"     "+TimerLabel(),()=>{
            if(timerRunning){timerLeft=timerEnd-DateTime.UtcNow;if(timerLeft<TimeSpan.Zero)timerLeft=TimeSpan.Zero;timerRunning=false;}
            else{timerEnd=DateTime.UtcNow+timerLeft;timerRunning=true;}
            TimerPage();
        });
        Add("+ 1 minute",()=>{timerRunning=false;timerMinutes=Math.Min(180,timerMinutes+1);timerLeft=TimeSpan.FromMinutes(timerMinutes);TimerPage();});
        Add("Reset",()=>{timerRunning=false;timerLeft=TimeSpan.FromMinutes(timerMinutes);TimerPage();});
        Render(Math.Min(3,timerFocus));
    }
    void UtilityTick(){
        if(timerRunning&&DateTime.UtcNow>=timerEnd){
            timerRunning=false;timerLeft=TimeSpan.Zero;notice.Text="Countdown finished.";
            if(page=="Countdown timer")TimerPage();
        }
        if(page=="Countdown timer"&&timerRunning){
            entries[1]="Pause     "+TimerLabel();
            int start=Math.Max(0,Math.Min(line-3,entries.Count-7));
            if(1-start>=0&&1-start<labels.Count)labels[1-start].Text="    "+entries[1];
        }
    }
    bool UtilityKey(string key,int dx,bool ok){
        if(page=="World clocks"){
            if(dx!=0){clockOffset=Math.Max(-24,Math.Min(24,clockOffset+dx));WorldClock();}
            else if(ok){clockOffset=0;WorldClock();}
            return true;
        }
        if(page!="Countdown timer")return false;
        if(dx!=0){timerFocus=Math.Max(0,Math.Min(3,line+dx));Render(timerFocus);}
        else if(ok&&line<actions.Count){timerFocus=line;actions[line]();}
        return true;
    }
}
