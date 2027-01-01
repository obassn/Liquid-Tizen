using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

sealed partial class NativeHome
{
    readonly Dictionary<string,List<string>> library=new Dictionary<string,List<string>>();
    readonly Dictionary<string,string> photoNames=new Dictionary<string,string>();
    static readonly HttpClient picturesClient=new HttpClient(new HttpClientHandler{UseCookies=false,AllowAutoRedirect=false}){
        Timeout=TimeSpan.FromSeconds(12),MaxResponseContentBufferSize=5*1024*1024
    };
    void LoadLibrary(){
        try{
            var json=JObject.Parse(File.ReadAllText(Path.Combine(assets,"wallpapers.json")));
            foreach(var group in json.Properties()){
                var ids=new List<string>();
                foreach(var row in group.Value){
                    string id=(string)row[0];
                    if(string.IsNullOrEmpty(id)||id.Length>120||id.Any(c=>!char.IsLetterOrDigit(c)&&c!='-'&&c!='_'))continue;
                    photoNames[id]=(string)row[1];ids.Add(id);
                }
                library[group.Name]=ids;
            }
        }catch{notice.Text="Wallpaper library unavailable.";}
        prefs.favorites=(prefs.favorites??new List<string>()).Where(photoNames.ContainsKey).Distinct().ToList();
        if(prefs.backdrop!="daily"&&!photoNames.ContainsKey(prefs.backdrop??""))prefs.backdrop="";
    }
    List<string> RotationItems(){
        if(prefs.rotation=="Favorites")return prefs.favorites;
        return library.TryGetValue(prefs.rotation??"",out var items)?items:prefs.favorites;
    }
    void RotationSettings(){
        Begin("Wallpaper rotation","Choose the collection to rotate.");
        parentPage=()=>Settings(2,7);
        foreach(string name in new[]{"Favorites"}.Concat(library.Keys)){
            string choice=name;
            Add((prefs.rotation==choice?"✓    ":"     ")+choice,()=>{
                prefs.rotation=choice;
                var items=RotationItems();
                if(items.Count>0&&!items.Contains(prefs.backdrop)){prefs.backdrop=items[0];ShowPhoto();}
                Save();RotationSettings();
            });
        }
        Add("Back to appearance",()=>Settings(2,7));Render();
    }
    void LibraryCategories(){
        Begin("Wallpapers","Choose a picture or rotate a collection of favorites.");
        parentPage=()=>Menu(3);
        Add("Daily     •     Bing",()=>ChoosePhoto("daily"));
        if(prefs.favorites.Count>0)Add("Favorites     "+prefs.favorites.Count,()=>BrowseWall("Favorites",prefs.favorites));
        foreach(var group in library)Add(group.Key+"     "+group.Value.Count,()=>BrowseWall(group.Key,group.Value));
        if(photos.Length>0)Add("My photos",()=>ChoosePhoto(""));
        Render();
    }
    void BrowseWall(string name,List<string> ids,int selected=0){
        Begin(name,"Select a title to apply the wallpaper or edit favorites.");
        parentPage=LibraryCategories;
        foreach(string id in ids){
            int pos=entries.Count;
            Add((prefs.favorites.Contains(id)?"★   ":"")+photoNames[id],()=>{
                Begin(photoNames[id],"Bing     •     Full HD");
                Action back=()=>{if(ids.Count>0)BrowseWall(name,ids,pos);else LibraryCategories();};
                parentPage=back;
                Add("Set as background",()=>ChoosePhoto(id));
                Add(prefs.favorites.Contains(id)?"Remove from favorites":"Add to favorites",()=>{
                    if(!prefs.favorites.Remove(id))prefs.favorites.Add(id);
                    Save();back();
                });
                Add("Back to collection",back);Render();
            });
        }
        Render(selected);
    }
    void ChoosePhoto(string id){
        prefs.backdrop=id;Save();Home();ShowPhoto();
    }
    void AdvancePhoto(){
        if(string.IsNullOrEmpty(prefs.backdrop))prefs.photo++;
        else if(prefs.backdrop!="daily"){
            var collection=RotationItems();
            if(collection.Count>1&&collection.Contains(prefs.backdrop))
                prefs.backdrop=collection[(collection.IndexOf(prefs.backdrop)+1)%collection.Count];
        }
        ShowPhoto();
    }
    async void OnlinePhoto(){
        string id=prefs.backdrop;
        nextPhoto=id=="daily"?DateTime.Today.AddDays(1):
            RotationItems().Contains(id)&&RotationItems().Count>1&&prefs.wallMinutes>0?
            DateTime.Now.AddMinutes(prefs.wallMinutes):DateTime.MaxValue;
        string stamp=id=="daily"?DateTime.Today.ToString("yyyyMMdd"):id;
        string file=Path.Combine(folder,"wall-"+stamp+".jpg");
        if(File.Exists(file)){SetPhoto(file);return;}
        try{
            string url="https://www.bing.com/th?id=OHR."+id+"_1920x1080.jpg";
            if(id=="daily"){
                var data=await picturesClient.GetStringAsync("https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=en-US").ConfigureAwait(false);
                var path=(string)JObject.Parse(data)["images"][0]["urlbase"];
                if(path==null||!path.StartsWith("/th?id=OHR.",StringComparison.Ordinal))throw new InvalidDataException();
                url="https://www.bing.com"+path+"_1920x1080.jpg";
            }
            byte[] dataBytes=await picturesClient.GetByteArrayAsync(url).ConfigureAwait(false);
            if(!PhotoImport.IsPhoto(dataBytes))throw new InvalidDataException();
            string tmp=file+".tmp";
            File.WriteAllBytes(tmp,dataBytes);
            if(File.Exists(file))File.Delete(tmp);else File.Move(tmp,file);
            jobs.Enqueue(()=>{
                if(prefs.backdrop!=id)return;
                SetPhoto(file);notice.Text="";
                try{
                    foreach(var old in new DirectoryInfo(folder).GetFiles("wall-*.jpg").OrderByDescending(x=>x.LastWriteTimeUtc).Skip(6))
                        if(old.FullName!=file)old.Delete();
                }catch(IOException){}
            });
        }catch{
            jobs.Enqueue(()=>{if(prefs.backdrop==id){
                notice.Text="Photo unavailable. Keeping the current background.";
                if(string.IsNullOrEmpty(lastPhoto))SetPhoto(Path.Combine(assets,"default.jpg"));
                if(id=="daily")nextPhoto=DateTime.Now.AddMinutes(30);
            }});
        }
    }
}
