using System;
using System.Linq;

sealed partial class NativeHome
{
    static readonly string[] WidgetNames={"Forecast","Markets","Photos","World clocks","Timer"};
    string WidgetName(int kind)=>kind>=0&&kind<WidgetNames.Length?WidgetNames[kind]:"Unknown";

    void WidgetEditor()
    {
        prefs.widgetKinds=(prefs.widgetKinds??new System.Collections.Generic.List<int>())
            .Where(k=>k>=0&&k<WidgetNames.Length).Distinct().ToList();
        if(prefs.widgetKinds.Count==0)prefs.widgetKinds.AddRange(new[]{0,1,2,3,4});
        Begin("Visible widgets","OK toggles a widget. At least one widget stays enabled.");
        parentPage=()=>Settings(4,2);
        for(int i=0;i<WidgetNames.Length;i++){
            int kind=i;
            Add((prefs.widgetKinds.Contains(kind)?"✓    ":"     ")+WidgetNames[kind],()=>{
                if(prefs.widgetKinds.Contains(kind)&&prefs.widgetKinds.Count==1){notice.Text="Keep at least one widget enabled.";return;}
                if(!prefs.widgetKinds.Remove(kind))prefs.widgetKinds.Add(kind);
                prefs.widgetKinds=prefs.widgetKinds.OrderBy(x=>x).ToList();
                Save();WidgetEditor();
            });
        }
        Add("Back to Widgets",parentPage);Render();
    }
}
