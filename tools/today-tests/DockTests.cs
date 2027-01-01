using System;
using System.Collections.Generic;
using System.Linq;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

// Run the production key handler against non-rendering stand-ins.
namespace Tizen.NUI {
    class Position { public Position(float x,float y,float z){} }
    class Color {
        internal static readonly Color Black=new Color(), White=new Color(), Muted=new Color(), Transparent=new Color();
        internal Color(params float[] values){}
    }
    class Size { public Size(float x,float y,float z){} }
    enum HorizontalAlignment { End }
}
namespace Tizen.NUI.BaseComponents {
    class View {
        public bool Shown=true;
        public Position Position {get;set;}
        public Size Size {get;set;}
        public Color BackgroundColor {get;set;}
        public void Hide(){Shown=false;}
        public void Show(){Shown=true;}
    }
    class TextLabel:View { public HorizontalAlignment HorizontalAlignment {get;set;} public bool MultiLine {get;set;}  public string Text {get;set;} public Color TextColor {get;set;} }
}
sealed partial class NativeHome {
    readonly View panel=new View(),root=new View(),focus=new View();
    const float scale=1;
    readonly Color muted=Color.Muted;
    int index,line,top,saves,binds;
    bool widgetFocus;
    string page;
    Action parentPage;
    class Prefs { public bool manualDock; public string ticker="TEST"; public List<string> dock=new List<string>(),hiddenApps=new List<string>(); }
    readonly Prefs prefs=new Prefs();
    readonly List<(string Id,string Name)> dock=new List<(string,string)>{("","Console"),("a","A"),("b","B")};
    void Begin(string name,string hint){HideMarket();page=name;}
    View Surface(View parent,string id,int x,int y,int w,int h)=>new View();
    TextLabel Text(View parent,string value,int x,int y,int size,int w,int h,bool center=false)=>new TextLabel();
    void Paint(bool animate){if(top!=-1||widgetFocus)throw new Exception();}
    void Save(){saves++;}
    void BindCard(int i){binds++;}
    void OpenGrid(bool edit){page="Grid";}
    void Rebuild(){dock.RemoveAll(t=>prefs.hiddenApps.Contains(t.Id));index=Math.Min(index,dock.Count-1);}
    void Home(){page="";}
    bool ReturnPanel(){return false;}
    void Press(string key){if(!EditDockKey(key,key=="Right"?1:key=="Left"?-1:0,key=="OK"))throw new Exception(key);}
    public static void CheckEditor(){
        var tv=new NativeHome();
        tv.EditDock();
        foreach(var k in new[]{"Left","Right","OK","Left","Left","OK"})tv.Press(k);
        if(tv.index!=1||tv.editTitle.Text!="B"||tv.saves!=1||tv.binds!=2||
           !tv.prefs.dock.SequenceEqual(new[]{"b","a"}))throw new Exception("Move");
        foreach(var k in new[]{"Down","OK","Down","OK","Up","OK"})tv.Press(k);
        if(tv.page!="Grid"||tv.dock.Single().Name!="Console")throw new Exception("Remove");
        tv.parentPage();
        if(tv.line!=2||tv.index!=0)throw new Exception("Empty dock");
        Console.WriteLine("Passed native dock selection, move, boundary, hide, empty and pin navigation.");
    }
}
