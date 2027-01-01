using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

sealed partial class NativeHome
{
    const int ReaderLines=14;
    View reader,readerProgress;
    TextLabel readerSource,readerStatus,readerPercent;
    readonly TextLabel[] readerBody=new TextLabel[ReaderLines];
    readonly Color readerAccent=new Color(.53f,.91f,.86f,1);
    List<string> articleLines;
    Action readerBack;
    CancellationTokenSource articleLoad;
    int readerOffset,titleRows;
    void CreateReader()
    {
        reader=Place(root,new View{BackgroundColor=new Color(.04f,.072f,.127f,1)},0,0,1920,1080);
        readerSource=Text(reader,"",220,55,26,1180);
        readerSource.TextColor=readerAccent;
        readerPercent=Text(reader,"",1560,55,26,150,46,true);
        readerStatus=Text(reader,"",220,109,23,1450);
        readerStatus.TextColor=muted;
        Place(reader,new View{BackgroundColor=new Color(.5f,.66f,.81f,.25f)},220,177,1480,4);
        readerProgress=Place(reader,new View{BackgroundColor=readerAccent},220,177,1480,4);
        for(int i=0;i<ReaderLines;i++)
            readerBody[i]=Text(reader,"",220,211+52*i,31,1480,51);
        Text(reader,"↑ ↓    Scroll              ← →    Page              Back    Headlines",220,975,24,1480).TextColor=muted;
    }
    void CloseArticle()
    {
        if(readerBack==null)return;
        articleLoad?.Cancel();articleLoad=null;
        readerBack=null;articleLines=null;reader.Hide();
    }
    void DisplayArticle(TodayData.Story story,string[] paragraphs,string status)
    {
        readerStatus.Text=status;
        articleLines=ArticleData.Wrap(new[]{story.Title},65);
        titleRows=articleLines.Count;
        articleLines.Add("");
        articleLines.AddRange(ArticleData.Wrap(paragraphs,78));
        ScrollArticle(0);
    }
    void ScrollArticle(int offset)
    {
        int end=Math.Max(0,articleLines.Count-ReaderLines);
        readerOffset=Math.Max(0,Math.Min(offset,end));
        float fraction=end==0?1:(float)readerOffset/end;
        readerProgress.Size=new Tizen.NUI.Size(Math.Max(6,1480*fraction)*scale,4*scale,0);
        readerPercent.Text=Math.Round(fraction*100)+"%";
        for(int i=0;i<ReaderLines;i++){
            int n=readerOffset+i;
            readerBody[i].Text=n<articleLines.Count?articleLines[n]:"";
            readerBody[i].TextColor=n<titleRows?Color.White:muted;
            readerBody[i].PixelSize=(n<titleRows?37:31)*scale;
        }
    }

    async void OpenArticle(string publisher,TodayData.Story story,Action back)
    {
        Begin("Reader","");panel.Hide();
        if(reader==null)CreateReader();
        reader.Show();readerBack=back;
        readerSource.Text=publisher+"      •      "+story.Time.LocalDateTime.ToString("f");
        bool valid=ArticleData.Resolve(story.Feed,story.Link)!=null;
        const string unavailable="Full text unavailable     •     Publisher summary";
        string[] summary={string.IsNullOrWhiteSpace(story.Summary)?"This publisher provided a headline only.":story.Summary};
        DisplayArticle(story,summary,valid?"Publisher summary     •     Loading article…":unavailable);
        if(!valid)return;
        var source=articleLoad=new CancellationTokenSource();
        int expected=version;
        string[] content;
        try{
            content=await Task.Run(()=>ArticleData.Load(story,source.Token),source.Token).ConfigureAwait(false);
        }catch{content=new string[0];}
        jobs.Enqueue(()=>{
            if(expected==version&&!source.IsCancellationRequested&&articleLoad==source){
                if(content.Length==0)readerStatus.Text=unavailable;
                else DisplayArticle(story,content,"Article     •     "+publisher);
            }
            if(articleLoad==source)articleLoad=null;
            source.Dispose();
        });
    }
    bool ArticleKey(string key,bool ok)
    {
        if(readerBack==null)return false;
        if(key=="Home"||key=="XF86Home")return false;
        if(key=="Back"||key=="XF86Back"||key=="Escape"){
            var back=readerBack;CloseArticle();back();return true;
        }
        int delta=key=="Down"?1:key=="Up"?-1:
            key=="Left"||key=="Page_Up"?1-ReaderLines:
            key=="Right"||key=="Page_Down"||ok?ReaderLines-1:0;
        if(delta!=0)ScrollArticle(readerOffset+delta);
        return true;
    }
}
