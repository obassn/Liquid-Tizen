using System;
using System.Linq;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    View weatherLayer,weatherBadge;
    TextLabel homeReading,homeRange;
    ImageView homeWeatherIcon;
    void CreateHomeWeather(){
        weatherBadge=Place(root,new View(),88,290,660,98);
        homeWeatherIcon=Place(weatherBadge,new ImageView(),0,3,84,84);
        homeReading=Text(weatherBadge,"",96,0,31,550,48);
        homeRange=Text(weatherBadge,"",96,49,22,540,37);
        homeRange.TextColor=muted;weatherBadge.Hide();
    }
    void UpdateHomeWeather(){
        if(!prefs.showWeather||forecast==null||weatherCity!=prefs.city){weatherBadge.Hide();return;}
        homeReading.Text=WeatherSummary(forecast);
        homeRange.Text="High "+Degrees(forecast.Days[0].High)+"    Low "+Degrees(forecast.Days[0].Low);
        homeWeatherIcon.ResourceUrl=Asset("wx-"+forecast.Now.Icon);
        weatherBadge.Show();
    }
    TextLabel placeName,weatherHeading,weatherReading,weatherCaption,weatherDates,weatherNav,weatherCredit,weatherSection;
    ImageView weatherIcon;
    readonly TextLabel[] weatherStats=new TextLabel[3];
    readonly WeatherTile[] dayTiles=new WeatherTile[7];
    TodayData.WeatherCursor weatherCursor;
    class WeatherTile {
        public View Body,Track,Fill;
        public ImageView Icon;
        public TextLabel Name,Description,Low,High,Rain,Wind;
        public bool Selected;
    }
    string Degrees(double? temp)=>TodayData.Degree(temp,prefs.fahrenheit);
    string Reading(double? n,string unit)=>n.HasValue?n.Value.ToString("0")+unit:"–";
    string WeatherSummary(TodayData.Week week){
        return Degrees(week.Now.Temperature)+(prefs.fahrenheit?"F":"C")+"    "+week.Now.Description;
    }
    void CreateWeather(){
        weatherLayer=Place(root,new View{BackgroundColor=new Color(.04f,.12f,.25f,1)},0,0,1920,1080);
        weatherSky=Place(weatherLayer,new View(),0,0,1920,1080);
        weatherClouds=Place(weatherSky,new View(),0,0,1920,640);
        Place(weatherLayer,new View{BackgroundColor=new Color(.015f,.065f,.16f,.31f)},0,0,1920,1080);
        placeName=Text(weatherLayer,"",93,61,46,1270,78);
        weatherHeading=Text(weatherLayer,"",1350,69,28,477,60);
        weatherHeading.HorizontalAlignment=HorizontalAlignment.End;
        weatherIcon=Place(weatherLayer,new ImageView(),78,180,212,212);
        weatherReading=Text(weatherLayer,"",310,167,108,650,145);
        weatherCaption=Text(weatherLayer,"",318,316,37,710,68);
        string[] labels={"Feels like","Wind","Humidity"};
        for(int i=0;i<3;i++){
            int left=1060+260*i;
            Text(weatherLayer,labels[i],left,240,26,240,44,true).TextColor=muted;
            weatherStats[i]=Text(weatherLayer,"",left,291,39,240,64,true);
        }
        weatherSection=Text(weatherLayer,"",94,449,35,630,65);
        weatherDates=Text(weatherLayer,"",715,455,25,1110,56);
        weatherDates.HorizontalAlignment=HorizontalAlignment.End;
        for(int i=0;i<7;i++){
            var t=dayTiles[i]=new WeatherTile();
            t.Body=Surface(weatherLayer,"wx-card",94+i*250,544,232,340);
            t.Name=Text(t.Body,"",8,15,28,216,52,true);
            t.Icon=Place(t.Body,new ImageView(),66,72,100,100);
            t.Description=Text(t.Body,"",6,174,22,220,40,true);
            t.Low=Text(t.Body,"",8,222,25,66,42,true);
            t.High=Text(t.Body,"",158,222,25,66,42,true);
            t.Track=Place(t.Body,new View{BackgroundColor=new Color(.74f,.85f,.97f,.38f)},74,239,84,7);
            t.Fill=Place(t.Track,new View{BackgroundColor=new Color(1,.82f,.42f,1)},0,0,84,7);
            t.Rain=Text(t.Body,"",8,274,22,216,43,true);
            t.Wind=Text(t.Body,"",8,293,20,216,36,true);
        }
        weatherCredit=Text(weatherLayer,"",96,946,23,830,54);
        weatherNav=Text(weatherLayer,"",935,946,23,890,54);
        weatherNav.HorizontalAlignment=HorizontalAlignment.End;
    }
    void HideWeather(){
        weatherCursor=null;weatherLayer?.Hide();StopSky();
    }
    void WeekPage(){
        Begin("Weather","");panel.Hide();
        if(weatherLayer==null)CreateWeather();
        weatherCursor=new TodayData.WeatherCursor();
        weatherLayer.Show();ApplySky(true);
        var c=forecast.Now;
        placeName.Text=weatherCity.Split('|')[0];
        weatherIcon.ResourceUrl=Asset("wx-"+c.Icon);
        weatherReading.Text=Degrees(c.Temperature)+(prefs.fahrenheit?"F":"C");
        weatherCaption.Text=c.Description;
        weatherStats[0].Text=Degrees(forecast.Apparent);
        weatherStats[1].Text=Reading(c.Wind," km/h");
        weatherStats[2].Text=Reading(forecast.Humidity,"%");
        weatherCredit.Text="Open-Meteo     •     "+TodayData.ModelNames[prefs.weatherModel]+"     •     "+c.Time.ToString("HH:mm")+" local";
        PaintForecast(true);
    }
    void PaintForecast(bool populate){
        int selected=weatherCursor.Selected,pageNo=weatherCursor.Page;
        bool hours=pageNo>=0;
        var days=forecast.Days;
        var day=days[selected];
        weatherHeading.Text=hours?"Hourly forecast":"Weather";
        weatherSection.Text=hours?day.Time.ToString("dddd, d MMMM"):days.Count+"-day forecast";
        weatherDates.Text=(hours?"High "+Degrees(day.High)+"     Low "+Degrees(day.Low):day.Time.ToString("dddd, d MMM"))+
            "        Sunrise   "+(day.Rise?.ToString("HH:mm")??"–")+"        Sunset   "+(day.Set?.ToString("HH:mm")??"–");
        weatherNav.Text=hours?"‹   "+(pageNo+1)+" / "+((day.Hours.Count+5)/6)+"   ›          ← →   More hours       Back   Week":
            "← →   Day        "+(day.Hours.Count>0?"OK   Hourly":"Hours unavailable")+"        Back   Home";
        double lo=days.Min(d=>d.Low)??0,hi=days.Max(d=>d.High)??0;
        for(int i=0;i<7;i++){
            var t=dayTiles[i];
            int pos=hours?pageNo*6+i:i;
            if(hours?(i>=6||pos>=day.Hours.Count):i>=days.Count){t.Body.Hide();continue;}
            TodayData.Conditions point=hours?day.Hours[pos]:days[i];
            bool picked=hours?point.Time.Date==forecast.Now.Time.Date&&point.Time.Hour==forecast.Now.Time.Hour:i==selected;
            if(t.Selected!=picked){t.Body.BackgroundImage=Asset(picked?"wx-focus":"wx-card");t.Selected=picked;}
            if(!populate)continue;
            t.Body.Position=new Position((hours?219:94)*scale+i*250*scale,544*scale,0);
            t.Body.Show();
            t.Name.Text=hours?point.Time.ToString("HH:mm"):i==0?"Today":point.Time.ToString("ddd d");
            t.Icon.ResourceUrl=Asset("wx-"+point.Icon);
            t.Description.Text=point.Description;
            t.Rain.Text=Reading(point.Precipitation,"%")+" precip.";
            t.Rain.Position=new Position(8*scale,(hours?254:274)*scale,0);
            if(hours){
                t.Track.Hide();t.High.Hide();t.Wind.Show();
                t.Low.Position=new Position(83*scale,214*scale,0);
                t.Low.Text=Degrees(point.Temperature);
                t.Wind.Text="Wind "+Reading(point.Wind," km/h");
            }else{
                var d=days[i];t.Wind.Hide();t.High.Show();
                t.Low.Position=new Position(8*scale,222*scale,0);
                t.Low.Text=Degrees(d.Low);t.High.Text=Degrees(d.High);
                if(d.Low.HasValue&&d.High.HasValue){
                    int start=(int)(78*(d.Low.Value-lo)/Math.Max(1,hi-lo));
                    int width=Math.Max(6,(int)(84*(d.High.Value-d.Low.Value)/Math.Max(1,hi-lo)));
                    t.Fill.Position=new Position(start*scale,0,0);
                    t.Fill.Size=new Tizen.NUI.Size(Math.Min(84-start,width)*scale,7*scale,0);
                    t.Track.Show();
                }else t.Track.Hide();
            }
        }
    }
    bool WeatherKey(string key,bool ok){
        if(weatherCursor==null)return false;
        int previous=weatherCursor.Page;
        if(!weatherCursor.Step(forecast,key,key=="Right"?1:key=="Left"?-1:0,ok)){
            if(!ReturnPanel())Home();
        }else PaintForecast(previous!=weatherCursor.Page);
        return true;
    }
}
