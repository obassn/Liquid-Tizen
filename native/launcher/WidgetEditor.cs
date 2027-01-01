using System;
using System.Collections.Generic;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    static readonly string[] WidgetNames={"Forecast","Markets","Photos","World clocks","Timer"};
    string WidgetName(int kind)=>kind>=0&&kind<WidgetNames.Length?WidgetNames[kind]:"Unknown";

    View editWidgetButton;
    bool widgetEditFocus;
    void FocusWidget(){
        widgetFocus=true;widgetEditFocus=false;top=-1;ShowWidget();Paint(false);
    }
    void WidgetControls(){
        if(!widgetFocus){
            widgetEditFocus=false;
            editWidgetButton?.Hide();
            return;
        }
        if(editWidgetButton==null){
            editWidgetButton=Place(root,new View(),1280,669,224,55);
            Place(editWidgetButton,new ImageView{ResourceUrl=Asset("edit")},18,13,28,28);
            Text(editWidgetButton,"Edit widgets",58,0,23,162,55);
        }
        editWidgetButton.BackgroundImage=Asset(widgetEditFocus?"widget-edit":"settings-current");
        editWidgetButton.Show();
    }
    void WidgetEditor()
    {
        bool fromHome=page=="";
        var draft=new List<int>(prefs.widgetKinds);
        widgetFocus=false;WidgetControls();
        Begin("Edit widgets","Choose widgets with OK. Save changes to apply or press Back to cancel.");
        parentPage=()=>{if(fromHome){Home();FocusWidget();}else Settings(4,3);};
        string Label(int kind)=>(draft.Contains(kind)?"✓    ":"     ")+WidgetNames[kind];
        for(int i=0;i<WidgetNames.Length;i++){
            int kind=i;
            Add(Label(kind),()=>{
                if(draft.Contains(kind)&&draft.Count==1){subtitle.Text="Keep at least one widget enabled.";return;}
                if(!draft.Remove(kind))draft.Add(kind);
                subtitle.Text="Save changes to apply or press Back to cancel.";
                entries[kind]=Label(kind);Render(kind);
            });
        }
        Add("Save changes",()=>{
            prefs.widgetKinds=draft;NormalizeWidget();Save();
            checkWidget=changeWidget=DateTime.MinValue;parentPage();
        });
        Add("Cancel",parentPage);Render(fromHome?widgetIndex:0);
    }
}
