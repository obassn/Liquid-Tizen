using System;
using System.Linq;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    View editSheet,editFocus;
    TextLabel editTitle,editHint;
    readonly TextLabel[] editRows=new TextLabel[4];
    bool moving;

    void EditDock(){
        Begin("Edit Home","");
        panel.Hide();
        if(editSheet==null){
            editSheet=Surface(root,"center",92,229,655,522);
            editTitle=Text(editSheet,"",40,24,37,575,61);
            editHint=Text(editSheet,"",40,87,22,575,42);
            editHint.TextColor=muted;
            editFocus=Surface(editSheet,"center-focus",34,152,587,62);
            for(int i=0;i<editRows.Length;i++)
                editRows[i]=Text(editSheet,"",58,152+84*i,26,540,62);
        }
        editSheet.Show();moving=false;top=-1;widgetFocus=false;
        index=dock.Count>1?Math.Max(1,index):0;
        line=index==0?2:0;
        Paint(false);DrawEditor();
    }

    void DrawEditor(){
        editTitle.Text=index>0?dock[index].Name:"Edit Home";
        editHint.Text=index==0?"Choose an app to start your dock.":
            moving?"Move with left and right. OK finishes.":"Use left and right to select an app.";
        editRows[0].Text=moving?"‹    Position "+index+" of "+(dock.Count-1)+"    ›":"Move app";
        editRows[1].Text="Remove from Home";
        editRows[2].Text="Add or remove apps";
        editRows[3].Text="Done";
        editFocus.Position=new Position(34*scale,(152+84*line)*scale,0);
        for(int i=0;i<editRows.Length;i++)
            editRows[i].TextColor=i==line?Color.Black:index==0&&i<2?muted:Color.White;
        if(index==0)focus.Hide();
    }

    bool EditDockKey(string key,int dx,bool ok){
        if(page!="Edit Home")return false;
        if(dx!=0&&index>0){
            int next=index+dx;
            if(next<1||next>=dock.Count)return true;
            if(moving){
                // Only swap the two cards. Avoid reloading every icon on a held key.
                var app=dock[index];dock[index]=dock[next];dock[next]=app;
                BindCard(index);BindCard(next);
                prefs.dock=dock.Skip(1).Select(a=>a.Id).ToList();
            }
            index=next;Paint(true);
        }else if(ok){
            if(line==0){moving=!moving;if(!moving)Save();}
            else if(line==1&&index>0){
                string id=dock[index].Id;
                prefs.manualDock=true;prefs.dock=dock.Skip(1).Where(t=>t.Id!=id).Select(t=>t.Id).ToList();
                if(!prefs.hiddenApps.Contains(id))prefs.hiddenApps.Add(id);
                Save();Rebuild();line=index==0?2:0;
            }else if(line==2){OpenGrid(true);parentPage=EditDock;return true;}
            else if(line==3){if(!ReturnPanel())Home();return true;}
        }else if(!moving){
            int dy=key=="Up"?-1:key=="Down"?1:0;
            line=Math.Max(index==0?2:0,Math.Min(3,line+dy));
        }
        DrawEditor();return true;
    }
}
