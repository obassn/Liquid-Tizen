using System;
using System.Linq;
using System.Collections.Generic;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    static readonly string[] settingNames={"Weather","News","Appearance","Apps & dock","Widgets",
        "Inputs","Console","TV & network","Language & region","About"};
    static int CategoryY(int i){return 156+67*i+(i>=5?54:0)+(i>=8?54:0);}

    View settingsLayer,categoryHighlight,settingHighlight;
    TextLabel settingTitle,settingNote,settingHint;
    readonly TextLabel[] categoryText=new TextLabel[settingNames.Length];
    readonly View[] settingRows=new View[8];
    readonly TextLabel[] settingLabels=new TextLabel[8],settingValues=new TextLabel[8];
    readonly List<string> settingDetails=new List<string>();
    int category,settingRow;
    bool activeSidebar=true;

    // Build the sheet once. A remote repeat only moves a highlight and updates text colors.
    void CreateSettings(){
        settingsLayer=Place(root,new View{BackgroundColor=new Color(.01f,.025f,.075f,.55f)},0,0,1920,1080);
        var sheet=Surface(settingsLayer,"settings-sheet",144,70,1632,940);
        Text(sheet,"Settings",52,37,52,392);
        Text(sheet,"HOME",52,114,19,350).TextColor=muted;
        Text(sheet,"DEVICES",52,503,19,350).TextColor=muted;
        Text(sheet,"GENERAL",52,758,19,350).TextColor=muted;
        categoryHighlight=Surface(sheet,"settings-category",28,156,422,63);
        string[] colors={"blue","pink","purple","teal","orange","slate","blue","slate","teal","blue"};
        string[] icons={"weather","news","theme","all","widgets","hdmi","ps5","gear","globe","about"};
        for(int i=0;i<settingNames.Length;i++){
            int y=CategoryY(i);
            Surface(sheet,"settings-"+colors[i],48,y+10,42,42);
            Place(sheet,new ImageView{ResourceUrl=Asset(icons[i])},55,y+17,28,28);
            categoryText[i]=Text(sheet,settingNames[i],108,y,27,326,63);
        }
        Text(sheet,"CLEAN HOME    /    NATIVE LAB",536,30,19,850).TextColor=muted;
        settingTitle=Text(sheet,"",536,63,49,1036);
        for(int i=0;i<settingRows.Length;i++)
            settingRows[i]=Surface(sheet,"settings-row",536,154+i*72,1036,65);
        settingHighlight=Surface(sheet,"settings-focus",536,154,1036,65);
        for(int i=0;i<settingRows.Length;i++){
            settingLabels[i]=Text(sheet,"",562,154+i*72,27,510,65);
            settingValues[i]=Text(sheet,"",1080,154+i*72,25,466,65);
            settingValues[i].HorizontalAlignment=HorizontalAlignment.End;
        }
        settingNote=Text(sheet,"",536,807,23,1036,48);
        settingNote.TextColor=muted;
        settingHint=Text(sheet,"",536,884,22,1036,40);
        settingHint.TextColor=muted;
    }

    void AppOptions(){Settings(3,1);}
    void Settings(int selected=0,int row=-1){
        StopPhone();
        Begin("Settings","");
        panel.Hide();
        if(settingsLayer==null)CreateSettings();
        settingsLayer.Show();
        category=Math.Max(0,Math.Min(selected,settingNames.Length-1));
        settingRow=row;
        FillSettings();
    }

    void PaintSettings(){
        bool sidebar=settingRow<0;
        parentPage=sidebar?null:(Action)FocusCategories;
        categoryHighlight.Position=new Position(28*scale,CategoryY(category)*scale,0);
        if(sidebar!=activeSidebar){
            categoryHighlight.BackgroundImage=Asset(sidebar?"settings-category":"settings-current");
            activeSidebar=sidebar;
        }
        for(int i=0;i<categoryText.Length;i++)
            categoryText[i].TextColor=i==category&&sidebar?Color.Black:Color.White;
        if(sidebar)settingHighlight.Hide();
        else{
            settingHighlight.Position=new Position(536*scale,(154+settingRow*72)*scale,0);
            settingHighlight.Show();
        }
        for(int i=0;i<entries.Count;i++){
            settingLabels[i].TextColor=i==settingRow?Color.Black:Color.White;
            settingValues[i].TextColor=i==settingRow?Color.Black:muted;
        }
        settingHint.Text=sidebar?"OK   Open category                         Back   Home":"OK   Select                         Left   Categories";
    }
    void FocusCategories(){settingRow=-1;PaintSettings();}
    void SettingsKey(string key,int dx,bool ok){
        int dy=key=="Down"?1:key=="Up"?-1:0;
        if(settingRow<0){
            if(dx<0){Home();return;}
            if((ok||dx>0)&&entries.Count>0){settingRow=0;PaintSettings();}
            else if(dy!=0){
                category=(category+dy+settingNames.Length)%settingNames.Length;
                FillSettings();
            }
            return;
        }
        if(dx<0){FocusCategories();return;}
        if(dy!=0){
            settingRow=(settingRow+dy+entries.Count)%entries.Count;
            PaintSettings();
        }else if(ok){
            int selected=category,row=settingRow;
            actions[row]();
            if(page=="Settings")FillSettings();
            else if(page!=""&&completing==null&&parentPage==null)parentPage=()=>Settings(selected,row);
        }
    }

    void Option(string name,Action action,string detail="›"){
        Add(name,action);
        settingDetails.Add(detail);
    }
    void ToggleClock(){prefs.use12Hour=!prefs.use12Hour;lastMinute=-1;Save();}
    void FillSettings(){
        entries.Clear();actions.Clear();settingDetails.Clear();
        settingTitle.Text=settingNames[category];
        string note="";
        string clock=prefs.use12Hour?"12 hour":"24 hour";
        switch(category){
        case 0:
            bool hasCity=!string.IsNullOrEmpty(prefs.city);
            Option("Location",TodaySearch,hasCity?prefs.city.Split('|')[0]:"Choose a city");
            Option("Weather source",()=>{
                prefs.weatherModel=(prefs.weatherModel+1)%TodayData.ModelNames.Length;
                forecast=null;weatherCity="";weatherExpiry=checkWidget=DateTime.MinValue;Save();
            },TodayData.ModelNames[prefs.weatherModel]);
            Option("Temperature",()=>{
                prefs.fahrenheit=!prefs.fahrenheit;if(forecast!=null)lastWeather=WeatherSummary(forecast);Save();
            },prefs.fahrenheit?"Fahrenheit":"Celsius");
            Option("Show on Home",()=>{prefs.showWeather=!prefs.showWeather;Save();},prefs.showWeather?"On":"Off");
            if(hasCity){
                Option("7-day forecast",TodayWeather);
                Option("Refresh weather",()=>{weatherExpiry=DateTime.MinValue;TodayWeather();});
            }
            Option("Today",Today);
            note="Your location is used for the forecast and weather widget.";
            break;
        case 1:
            Option("News bar on Home",()=>{prefs.showNews=!prefs.showNews;Save();newsRefresh=DateTime.MinValue;},prefs.showNews?"On":"Off");
            Option("Scroll speed",()=>{prefs.newsPace=prefs.newsPace==85?122:prefs.newsPace==122?54:85;Save();},prefs.newsPace==122?"Fast":prefs.newsPace==54?"Slow":"Normal");
            Option("Refresh news",()=>OpenNews(true));
            Option("News sources",()=>TodaySources());
            Option("Today",Today);
            break;
        case 2:
            Option("Wallpaper",LibraryCategories);
            Option("Upload from phone",PhoneUpload,"QR code");
            Option("Reduce motion",()=>{prefs.reduceMotion=!prefs.reduceMotion;Save();},prefs.reduceMotion?"On":"Off");
            Option("Theme",()=>{prefs.theme=(prefs.theme+1)%4;Save();},prefs.theme==1?"Aurora":prefs.theme==2?"Sunset · 6 columns":prefs.theme==3?"Midnight":"Clear glass");
            Option("Live theme",()=>{prefs.live=(prefs.live+1)%3;Save();},prefs.live==0?"Off":prefs.live==1||prefs.reduceMotion?"Smooth":"Full");
            Option("Screensaver",SaverSettings,SaverLabel());
            note=prefs.reduceMotion?"Reduce motion pauses animated effects.":"Smooth follows sunrise and weather. Full adds moving clouds and precipitation.";
            Option("Wallpaper rotation",()=>{
                int[] values={0,1,5,15,30,60,180,360,720,1440};
                prefs.wallMinutes=values[(Array.IndexOf(values,prefs.wallMinutes)+1)%values.Length];
                ShowPhoto();Save();
            },prefs.wallMinutes==0?"Off":prefs.wallMinutes+" min");
            Option("Rotation collection",RotationSettings,prefs.rotation??"Favorites");

            break;
        case 3:
            Option("Edit Home",()=>EditDock());
            Option("Pin an app",()=>OpenGrid(true));
            Option("All apps",Library);
            Option("Refresh apps",()=>{Discover();Home();});
            if(prefs.manualDock||prefs.dock.Count>0||prefs.hiddenApps.Count>0)Option("Restore default dock",()=>{
                prefs.manualDock=false;prefs.dock.Clear();prefs.hiddenApps.Clear();Save();Rebuild();Home();
            });
            note="Choose which apps appear on Home or scan for newly installed apps.";
            break;
        case 4:
            Option("Auto-rotate",()=>{
                int[] times={0,10,30,60,120,300};
                prefs.widgetSeconds=times[(Array.IndexOf(times,prefs.widgetSeconds)+1)%times.Length];
                changeWidget=DateTime.MinValue;Save();
            },prefs.widgetSeconds==0?"Off":prefs.widgetSeconds+" sec");
            Option("Stock watchlist",Watchlist,prefs.watch.Count+" symbols");
            Option("Find a company or symbol",TodaySymbol);
            Option("Visible widgets",WidgetEditor,string.Join(" · ",prefs.widgetKinds.Select(WidgetName)));
            Option("Today",Today);
            break;
        case 5:
            for(int i=1;i<=4;i++){
                int port=i;
                Option("HDMI "+port,()=>{prefs.hdmi=port;Save();Rebuild();},prefs.hdmi==i?"Pinned":"Pin");
            }
            Option("Open HDMI "+prefs.hdmi,()=>Launch(null));
            Option("Control Center",Center);
            note="Choose the HDMI port for the console button on Home.";
            break;
        case 6:
            Option("Console",()=>{prefs.console=(prefs.console+1)%consoleNames.Length;Save();Rebuild();},consoleNames[prefs.console]);
            Option("HDMI port",()=>{prefs.hdmi=prefs.hdmi%4+1;Save();Rebuild();},"HDMI "+prefs.hdmi);
            Option("Open HDMI "+prefs.hdmi,()=>Launch(null));
            break;
        case 7:
            Option("Control Center",Center);
            Option("Smart home",()=>Devices());
            Option("Connect smart home",Connect);
            Option("Spotify",SpotifyMenu);
            Option("Import backgrounds",()=>Enter("PC address and port","0123456789.:",false,address=>
                Enter("Transfer code","ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",true,code=>Import(address,code))),"Recovery");
            Option("Samsung TV settings",()=>Launch("com.samsung.tv.coba.setting"));
            note="IP address     "+LocalAddress();
            break;
        case 8:
            Option("Language",()=>Launch("com.samsung.tv.coba.setting"),"TV settings");
            Option("Streaming region",WatchRegions,RegionLabel(prefs.region));
            Option("Clock format",ToggleClock,clock);
            note="The streaming region determines which services appear in Where to Watch.";
            break;
        case 9:
            Option("Open Clean Home",()=>Launch("ClnHome001.Launcher"),"Web launcher");
            Option("Installed apps",Library,apps.Count.ToString());
            Option("Backgrounds",()=>Menu(3),photos.Length+" photos");
            note="Native Lab     "+typeof(NativeHome).Assembly.GetName().Version.ToString(3)+"        •        IP address     "+LocalAddress();
            break;
        }
        settingNote.Text=note;
        settingRow=Math.Min(settingRow,entries.Count-1);
        for(int i=0;i<settingRows.Length;i++){
            bool active=i<entries.Count;
            if(active)settingRows[i].Show();else settingRows[i].Hide();
            settingLabels[i].Text=active?entries[i]:"";
            settingValues[i].Text=active?settingDetails[i]:"";
        }
        PaintSettings();
    }
    string LocalAddress(){
        try{return PhoneServer.Address().ToString();}
        catch{return "Unavailable";}
    }
}
