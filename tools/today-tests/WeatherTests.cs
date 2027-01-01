using System;
using System.Linq;

static class WeatherTests
{
    static void Check(bool value)
    {
        if (!value) throw new Exception("Weather navigation failed.");
    }

    public static void Run()
    {
        var week = new TodayData.Week
        {
            Now = new TodayData.Conditions { Time = new DateTime(2027, 1, 1, 10, 0, 0), Code = 0, Day = true }
        };
        for (var day = 0; day < 3; day++)
        {
            var item = new TodayData.ForecastDay { Time = week.Now.Time.Date.AddDays(day), Code = day == 0 ? 61 : 0 };
            for (var hour = 0; hour < 12; hour++)
            {
                item.Hours.Add(new TodayData.Conditions
                {
                    Time = item.Time.AddHours(hour),
                    Code = hour == 4 ? 73 : 0,
                    Day = hour >= 6
                });
            }
            week.Days.Add(item);
        }

        var cursor = new TodayData.WeatherCursor();
        Check(cursor.Step(week, "Right", 1, false) && cursor.Selected == 1 && cursor.Page == -1);
        Check(cursor.Step(week, "Down", 0, false) && cursor.Page == 0);
        Check(cursor.Step(week, "Right", 1, false) && cursor.Page == 1);
        Check(cursor.Step(week, "OK", 0, true) && cursor.Page == -1);
        Check(cursor.Step(week, "Left", -1, false) && cursor.Selected == 0);
        Check(cursor.Step(week, "Back", 0, false) == false);
        Check(TodayData.Effect(61, false) == "rain" && TodayData.Effect(73, false) == "snow");
        Check(TodayData.Phase(new DateTime(2027, 1, 1, 12, 0, 0), week.Days[0]) == "Day");
        Console.WriteLine("Passed weather day selection, hourly paging, back navigation and scene classification.");
    }
}
