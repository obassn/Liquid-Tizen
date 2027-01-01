using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

static partial class TodayData
{
    internal static readonly string[] ModelNames={"Automatic","ECMWF","DWD ICON","NOAA GFS","Météo-France","MET Norway","UK Met Office","KNMI","JMA","Environment Canada"};
    static readonly string[] Models={"","ecmwf_ifs025","icon_seamless","gfs_seamless","meteofrance_seamless","metno_seamless","ukmo_seamless","knmi_seamless","jma_seamless","gem_seamless"};
    internal class Conditions {
        public int Code;
        public bool Day;
        public DateTime Time;
        public double? Temperature,Wind,Precipitation;
        public string Description=>WeatherText(Code,Day);
        public string Icon=>Code==0?(Day?"sun":"moon"):Code<=2?(Day?"partly":"mooncloud"):Code==3?"cloud":Effect(Code,false);
    }
    internal sealed class ForecastDay:Conditions {
        public double? Low,High;
        public DateTime? Rise,Set;
        public readonly List<Conditions> Hours=new List<Conditions>();
    }
    internal sealed class Week {
        public Conditions Now;
        public double? Apparent,Humidity;
        public int? Offset;
        public readonly List<ForecastDay> Days=new List<ForecastDay>();
        public DateTime Local(DateTimeOffset utc)=>Offset.HasValue?utc.UtcDateTime.AddSeconds(Offset.Value):utc.LocalDateTime;
    }
    internal static string Degree(double? value,bool f){
        return value.HasValue?Math.Round(f?value.Value*1.8+32:value.Value,MidpointRounding.AwayFromZero).ToString("0",Inv)+"°":"–";
    }
    internal static string Phase(DateTime now,ForecastDay day){
        double minutes=now.TimeOfDay.TotalMinutes;
        double rise=day?.Rise?.TimeOfDay.TotalMinutes??420,set=day?.Set?.TimeOfDay.TotalMinutes??1110;
        return Math.Abs(minutes-rise)<45?"Dawn":Math.Abs(minutes-set)<50?"Sunset":minutes<rise||minutes>set?"Night":"Day";
    }
    internal static string Effect(int code,bool night){
        return code>=95?"storm":(code>=71&&code<=77)||(code>=85&&code<=86)?"snow":code>=51?"rain":
            code>=45?"mist":code>=2?"cloud":night?"stars":"clear";
    }
    internal static async Task<Week> Weather(string city,CancellationToken ct,int model=0){
        var place=city.Split('|');
        if(place.Length!=3)place=(await Cities(city,ct).ConfigureAwait(false)).First().Split('|');
        string lat=double.Parse(place[1],Inv).ToString(Inv),lon=double.Parse(place[2],Inv).ToString(Inv);
        string url="https://api.open-meteo.com/v1/forecast?latitude="+lat+"&longitude="+lon+
            "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m"+
            "&hourly=temperature_2m,weather_code,is_day,precipitation_probability,wind_speed_10m"+
            "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=auto&forecast_days=7";
        if(model>0&&model<Models.Length)url+="&models="+Models[model];
        return Forecast(await Fetch(url,ct).ConfigureAwait(false));
    }
    static string WeatherText(int code,bool day){
        return code==0?(day?"Sunny":"Clear"):code==1?"Mainly clear":code==2?"Partly cloudy":code==3?"Overcast":
            code<=48?"Fog":code<=57?"Drizzle":code<=67?"Rain":code<=77?"Snow":code<=82?"Showers":code<=86?"Snow showers":"Thunderstorms";
    }
    static DateTime? WeatherTime(JToken token){
        DateTime time;
        return DateTime.TryParseExact((string)token,new[]{"yyyy-MM-ddTHH:mm","yyyy-MM-ddTHH:mm:ss","yyyy-MM-dd"},Inv,DateTimeStyles.None,out time)?time:(DateTime?)null;
    }
    static JToken Item(JToken series,string field,int i){
        var list=series?[field] as JArray;
        return list!=null&&i<list.Count?list[i]:null;
    }
    internal static Week Forecast(string raw){
        var weather=Parse(raw);
        var now=weather["current"];var days=weather["daily"];
        var result=new Week{
            Offset=(int?)weather["utc_offset_seconds"],Apparent=(double?)now["apparent_temperature"],Humidity=(double?)now["relative_humidity_2m"],
            Now=new Conditions{Time=WeatherTime(now["time"])??DateTime.MinValue,Temperature=(double?)now["temperature_2m"],
                Code=(int)now["weather_code"],Day=(int?)now["is_day"]!=0,Wind=(double?)now["wind_speed_10m"]}
        };
        if(Math.Abs((long)(result.Offset??0))>86400)throw new FormatException();
        for(int i=0;i<Math.Min(7,days["time"].Count());i++){
            DateTime? time=WeatherTime(days["time"][i]);
            int? code=(int?)Item(days,"weather_code",i);
            if(!time.HasValue||!code.HasValue)continue;
            result.Days.Add(new ForecastDay{Day=true,Time=time.Value,Code=code.Value,
                Low=(double?)Item(days,"temperature_2m_min",i),High=(double?)Item(days,"temperature_2m_max",i),
                Precipitation=(double?)Item(days,"precipitation_probability_max",i),
                Rise=WeatherTime(Item(days,"sunrise",i)),Set=WeatherTime(Item(days,"sunset",i))});
        }
        if(result.Days.Count==0)throw new FormatException();
        var hourly=weather["hourly"];
        if(hourly?["time"] is JArray times){
            for(int j=0;j<Math.Min(times.Count,200);j++){
                var time=WeatherTime(times[j]);
                if(!time.HasValue)continue;
                var day=result.Days.Find(d=>d.Time.Date==time.Value.Date);
                double? temp=(double?)Item(hourly,"temperature_2m",j);
                int? code=(int?)Item(hourly,"weather_code",j);
                if(day==null||!temp.HasValue||!code.HasValue)continue;
                day.Hours.Add(new Conditions{Time=time.Value,Temperature=temp,Code=code.Value,
                    Day=(int?)Item(hourly,"is_day",j)!=0,Wind=(double?)Item(hourly,"wind_speed_10m",j),
                    Precipitation=(double?)Item(hourly,"precipitation_probability",j)});
            }
        }
        return result;
    }
    internal sealed class WeatherCursor {
        public int Selected,Page=-1;
        public bool Step(Week week,string key,int dx,bool ok){
            if(key=="Up"||key=="Back"||key=="XF86Back"||key=="Escape"){
                if(Page<0)return false;
                Page=-1;return true;
            }
            if(Page<0){
                Selected=Math.Max(0,Math.Min(week.Days.Count-1,Selected+dx));
                if(ok||key=="Down"){
                    var hours=week.Days[Selected].Hours;
                    if(hours.Count>0)Page=Math.Max(0,hours.FindLastIndex(h=>h.Time<=week.Now.Time))/6;
                }
            }else if(ok)Page=-1;
            else Page=Math.Max(0,Math.Min((week.Days[Selected].Hours.Count-1)/6,Page+dx));
            return true;
        }
    }
}
