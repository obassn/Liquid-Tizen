using Tizen.NUI;
using Tizen.NUI.BaseComponents;
sealed partial class NativeHome
{
    readonly string[] consoleNames={"HDMI","PlayStation 5","Xbox","Switch","Laptop"};
    readonly string[] consoleIcons={"hdmi","ps5","xbox-pad","switch-pad","laptop"};
    readonly string[] tabNames={"All apps","Where to Watch","Weather","News","Widgets","Control Center","Smart home","Edit Home","Settings"};
    readonly string[] tabIcons={"all","stream","forecast","news","widgets","audio","devices","edit","gear"};
    readonly ImageView[] symbols=new ImageView[9];
    View navHighlight;
    int paintedTab=-2;
    string ConsoleLabel(){
        if(prefs.console<0||prefs.console>=consoleNames.Length)prefs.console=0;
        return prefs.console==0?"HDMI "+prefs.hdmi:consoleNames[prefs.console];
    }
    void CreateNavigation(){
        var bar=Surface(root,"glass-tab",825,65,1010,90);
        navHighlight=Surface(bar,"tab-focus",0,8,270,74);
        for(int i=0;i<tabs.Length;i++){
            symbols[i]=Place(bar,new ImageView{ResourceUrl=Asset(tabIcons[i])},0,27,36,36);
            tabs[i]=Text(bar,tabNames[i],0,10,23,195,70);
        }
    }
    void PaintNavigation(){
        if(paintedTab==top)return;
        paintedTab=top;
        if(top<0)navHighlight.Hide();else navHighlight.Show();
        for(int i=0;i<tabs.Length;i++){
            // Keep each navigation slot fixed. The browser launcher expands only
            // the selected label and leaves the other icons in place.
            int left=10+110*i;
            symbols[i].Position=new Position((left+27)*scale,27*scale,0);
            if(i==top){
                navHighlight.Position=new Position(left*scale,8*scale,0);
                tabs[i].Position=new Position((left+74)*scale,10*scale,0);tabs[i].Show();
            }else tabs[i].Hide();
        }
    }
    void OpenTab(int tab){
        switch(tab){
            case 0:Library();break;
            case 1:Watch();break;
            case 2:if(string.IsNullOrEmpty(prefs.city))TodaySearch();else TodayWeather();break;
            case 3:TodaySources();break;
            case 4:Today();break;
            case 5:Menu(1);break;
            case 6:Devices();break;
            case 7:EditDock();break;
            case 8:Settings();break;
        }
    }
}
