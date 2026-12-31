using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Newtonsoft.Json;
using App = Tizen.Applications;

sealed partial class NativeHome
{
    string watchTerm="",watchRegion="";
    List<WatchData.Film> watchResults;
    static string RegionLabel(string id)
    {
        try{return new RegionInfo(id).EnglishName;}
        catch{return id;}
    }
    void Watch()
    {
        if(!WatchData.Regions.Contains(prefs.region))prefs.region="DE";
        Begin("Where to Watch","JustWatch     •     "+RegionLabel(prefs.region));
        Add("Search for a movie or series",WatchKeyboard);
        Add("Streaming region     "+RegionLabel(prefs.region),WatchRegions);
        if(watchTerm.Length>0){
            if(watchResults!=null&&watchRegion==prefs.region)
                Add("Last results     "+watchTerm,()=>Titles(0));
            else Add("Search again     "+watchTerm,()=>FindTitle(watchTerm));
        }
        Render();
    }
    void WatchRegions()
    {
        Begin("Streaming region","Availability and pricing depend on your location.");
        parentPage=Watch;
        foreach(var id in WatchData.Regions)
            Add(RegionLabel(id)+(prefs.region==id?"     •     Selected":""),()=>{prefs.region=id;Save();Watch();});
        Render(Array.IndexOf(WatchData.Regions,prefs.region));
    }
    void WatchKeyboard()
    {
        Enter("Movie or series     •     _ for space","ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-'&:.ÄÖÜÉ",false,
          text=>FindTitle(text.Replace('_',' ').Trim()));
    }
    void FindTitle(string text)
    {
        if(string.IsNullOrWhiteSpace(text)){Watch();return;}
        watchTerm=text.Length>90?text.Substring(0,90):text;
        watchRegion=prefs.region;watchResults=null;
        string query=watchTerm,country=watchRegion;
        TodayLoad("Where to Watch",ct=>WatchData.Search(query,country,ct),
            results=>{watchResults=results;Titles(0);},()=>FindTitle(query),Watch);
    }
    void Titles(int selected)
    {
        Begin("Where to Watch",watchTerm+"     •     "+RegionLabel(watchRegion)+"     •     JustWatch");
        parentPage=Watch;
        int n=0;
        foreach(var film in watchResults){
            int pos=n++;
            Add(film.Title+"     "+film.Year+"     "+film.Kind+"     •     "+(film.Offers.Count==0?"No offers":film.Offers.Count+" offers"),
                ()=>ShowOffers(film,pos));
        }
        Add(watchResults.Count==0?"No matches. Search again":"New search",WatchKeyboard);
        Add("Change region",WatchRegions);
        Render(selected);
    }
    Tile FindProvider(WatchData.Offer offer)
    {
        string key=WatchData.Provider(offer.Name);
        if(key=="")return null;
        var matches=apps.Where(t=>!t.Id.EndsWith("-dummy",StringComparison.OrdinalIgnoreCase)&&WatchData.Provider(t.Name)==key);
        return matches.FirstOrDefault(t=>t.Id==offer.AppId)??matches.FirstOrDefault();
    }
    void ShowOffers(WatchData.Film film,int pos)
    {
        Begin(film.Title,film.Kind+"     "+film.Year+"     •     "+RegionLabel(watchRegion)+"     •     JustWatch");
        parentPage=()=>Titles(pos);
        foreach(var offer in film.Offers){
            var app=FindProvider(offer);
            Add("Open "+offer.Name+"     •     "+offer.Type+(app==null?"     •     Browser":""),
                ()=>OpenProvider(offer,app));
        }
        if(!string.IsNullOrWhiteSpace(film.Description)){
            Add("About this title",()=>{
                Begin(film.Title,film.Kind+"     "+film.Year);
                parentPage=()=>ShowOffers(film,pos);
                string part="";
                foreach(var word in film.Description.Split(' ')){
                    if(part.Length>0&&part.Length+word.Length>65){Add(part,parentPage);part="";}
                    part+=part.Length==0?word:" "+word;
                }
                if(part.Length>0)Add(part,parentPage);
                Add("Back to providers",parentPage);Render();
            });
        }
        if(film.Offers.Count==0)Add("No current offers. Change region",WatchRegions);
        Add("Back to results",parentPage);Render();
    }
    void OpenProvider(WatchData.Offer offer,Tile app)
    {
        if(app!=null){
            try{
                bool resume;
                string payload=WatchData.Payload(offer,app.Id,out resume);
                var request=new App.AppControl{ApplicationId=app.Id,Operation=resume?
                    "http://samsung.com/appcontrol/operation/eden_resume":"http://tizen.org/appcontrol/operation/default"};
                request.ExtraData.Add("PAYLOAD",JsonConvert.SerializeObject(new {values=payload}));
                App.AppControl.SendLaunchRequest(request);return;
            }catch{ /* A rejected AppControl can still have a valid online listing. */ }
        }
        try{
            App.AppControl.SendLaunchRequest(new App.AppControl{
                ApplicationId="org.tizen.browser",Operation="http://tizen.org/appcontrol/operation/view",Uri=offer.Url
            });
        }catch{subtitle.Text="Could not open this title. Choose another provider.";}
    }
}
