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
    void NormalizeWidget()
    {
        var kinds=(prefs.widgetKinds??new System.Collections.Generic.List<int>())
            .Distinct().Where(k=>k>=0&&k<5).ToList();
        if(kinds.Count==0)kinds.Add(0);
        prefs.widgetKinds=kinds;
        if(!kinds.Contains(widgetIndex))widgetIndex=kinds[0];
    }
    int NextWidget(int dx)=>HomeLayout.Step(widgetIndex,prefs.widgetKinds,prefs.watch,ref prefs.ticker,dx);
    string TimerLabel(){
        var left=timerRunning?timerEnd-DateTime.UtcNow:timerLeft;
        int seconds=Math.Max(0,(int)Math.Ceiling(left.TotalSeconds));
        return (seconds/60).ToString("00")+":"+(seconds%60).ToString("00");
    }
    void WorldClock(){
        Begin("World clocks","Left and right compare hours. OK resets to now.");
        parentPage=Home;
        var now=DateTimeOffset.UtcNow.AddHours(clockOffset);
        for(int i=0;i<cities.Length;i++){
            var local=now;
            try{if(zones[i]!=null)local=TimeZoneInfo.ConvertTime(now,TimeZoneInfo.FindSystemTimeZoneById(zones[i]));else local=now.ToLocalTime();}
            catch(TimeZoneNotFoundException){continue;}
            catch(InvalidTimeZoneException){continue;}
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
            else{if(timerLeft<=TimeSpan.Zero)timerLeft=TimeSpan.FromMinutes(timerMinutes);timerEnd=DateTime.UtcNow+timerLeft;timerRunning=true;}
            TimerPage();
        });
        Add("+ 1 minute",()=>{timerRunning=false;timerMinutes=Math.Min(180,timerMinutes+1);timerLeft=TimeSpan.FromMinutes(timerMinutes);TimerPage();});
        Add("Reset",()=>{timerRunning=false;timerLeft=TimeSpan.FromMinutes(timerMinutes);TimerPage();});
        Render(Math.Min(3,timerFocus));
    }
    long utilitySecond=-1;
    void UtilityTick(){
        long second=DateTime.UtcNow.Ticks/TimeSpan.TicksPerSecond;
        if(second==utilitySecond)return;
        bool minuteChanged=second/60!=utilitySecond/60;
        utilitySecond=second;
        if(minuteChanged&&page=="World clocks")WorldClock();
        if(minuteChanged&&page==""&&widgetIndex==3)widget.Text=DateTime.Now.ToString(prefs.use12Hour?"h:mm tt":"HH:mm");
        if(page==""&&widgetIndex==4&&timerRunning)widget.Text=TimerLabel();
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
        if(key=="Up"||key=="Down")dx=key=="Up"?-1:1;
        if(dx!=0){timerFocus=Math.Max(0,Math.Min(3,line+dx));Render(timerFocus);}
        else if(ok&&line<actions.Count){timerFocus=line;actions[line]();}
        return true;
    }
}
