using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

static class WatchData
{
    internal sealed class Film
    {
        public string Title, Year, Kind, Description;
        public List<Offer> Offers=new List<Offer>();
    }
    internal sealed class Offer
    {
        public string Name, Type, Url, AppId, Action;
        public int Count;
    }

    public static readonly string[] Regions="AR AU AT BE BR BG CA CL CO HR CZ DK EC EE FI FR DE GR HK HU IS IN ID IE IL IT JP LV LT MY MX NL NZ NO PE PH PL PT RO RS SG SK SI ZA KR ES SE CH TW TH TR UA GB US".Split(' ');
    static readonly Dictionary<string,string> Types=new Dictionary<string,string>{
        {"FLATRATE","Subscription"},{"FREE","Free"},{"ADS","With ads"},{"RENT","Rent"},{"BUY","Buy"}};
    static readonly Dictionary<string,string> Routes=new Dictionary<string,string>{
        {"DE","de/Suche"},{"AT","at/Suche"},{"GB","uk/search"},{"IT","it/cerca"},{"ES","es/buscar"},{"FR","fr/recherche"}};
    static readonly HttpClient Http=new HttpClient(new HttpClientHandler{
        UseCookies=false,AllowAutoRedirect=false,AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate
    }){Timeout=TimeSpan.FromSeconds(8),MaxResponseContentBufferSize=6000000};

    const string Query=@"query Lookup($term:String!,$country:Country!,$lang:Language!){
      popularTitles(country:$country,first:12,filter:{searchQuery:$term}){edges{node{objectType
        content(country:$country,language:$lang){title originalReleaseYear shortDescription}
        english:content(country:US,language:en){shortDescription}
        offers(country:$country,platform:WEB){monetizationType standardWebURL elementCount package{clearName} deeplinkURL(platform:TIZENOS)}
      }}}}";

    static string Text(JToken t,int limit=140)
    {
        string s=Regex.Replace(t?.ToString()??"",@"\s+"," ").Trim();
        return s.Length>limit?s.Substring(0,limit)+"…":s;
    }
    static void Add(Film film,string name,string type,string url,string raw,int count)
    {
        string label;Uri target;
        if(string.IsNullOrWhiteSpace(name)||!Types.TryGetValue(type??"",out label)||
           Regex.IsMatch(name,@"DVD|Blu[ -]?ray|^JPC$|physical",RegexOptions.IgnoreCase)||
           url==null||url.Length>4096||!Uri.TryCreate(url,UriKind.Absolute,out target)||
           target.Scheme!="https"||target.Host==""||target.UserInfo!="")return;
        var offer=new Offer{Name=name,Type=label,Url=target.AbsoluteUri,Count=count};
        if(!string.IsNullOrEmpty(raw)&&raw.Length<2048){
            try{
                var link=JObject.Parse(raw);
                string id=(string)link["id"],action=(string)link["action_data"];
                if(Regex.IsMatch(id??"",@"^[A-Za-z0-9][A-Za-z0-9._-]{2,80}$")&&!string.IsNullOrEmpty(action)&&action.Length<1500){
                    offer.AppId=id;offer.Action=action;
                }
            }catch(JsonException){}catch(ArgumentException){}
        }
        int index=film.Offers.FindIndex(o=>o.Name==name&&o.Type==label);
        if(index<0)film.Offers.Add(offer);
        else if(count>film.Offers[index].Count)film.Offers[index]=offer;
    }
    public static List<Film> Parse(string json)
    {
        var rows=JObject.Parse(json)["data"]?["popularTitles"]?["edges"] as JArray;
        if(rows==null)throw new FormatException();
        var result=new List<Film>();
        foreach(var edge in rows.Take(12)){
            var node=edge["node"] as JObject;
            var content=node?["content"] as JObject;
            if(content==null||string.IsNullOrWhiteSpace((string)content["title"]))continue;
            var film=new Film{Title=Text(content["title"]),Year=Text(content["originalReleaseYear"]),
                Kind=(string)node["objectType"]=="SHOW"?"Series":"Movie",
                Description=Text((node["english"] as JObject)?["shortDescription"]?.Value<string>()??(string)content["shortDescription"],800)};
            foreach(var o in (node["offers"] as JArray??new JArray()).Take(160))
                Add(film,Text((o["package"] as JObject)?["clearName"]),(string)o["monetizationType"],(string)o["standardWebURL"],
                    (string)o["deeplinkURL"],(int?)o["elementCount"]??0);
            result.Add(film);
        }
        return result;
    }

    // Some firmware permits a GET but blocks catalogue POST requests. Decode only
    // the serialized search cache. Never render scripts from the search page.
    public static List<Film> Catalogue(string page,string region)
    {
        var script=Regex.Match(page,@"<script[^>]+id=""__NUXT_DATA__""[^>]*>([\s\S]*?)</script>",RegexOptions.None,TimeSpan.FromSeconds(1));
        if(!script.Success)throw new FormatException();
        var data=JArray.Parse(script.Groups[1].Value);
        if(data.Count>120000)throw new FormatException();
        var cache=data.OfType<JObject>().First(x=>x.Properties().Any(p=>p.Name.StartsWith("Offer:",StringComparison.Ordinal)));
        JToken Get(JToken index){
            int i=index?.Type==JTokenType.Integer?(int)index:-1;
            return i>=0&&i<data.Count?data[i]:null;
        }
        JObject Resolve(JToken index){
            var obj=Get(index) as JObject;
            var key=(string)Get(obj?["__ref"]);
            return key==null?obj:Get(cache[key]) as JObject;
        }
        var result=new List<Film>();
        foreach(var field in cache.Properties()){
            if(!field.Name.StartsWith("Movie:")&&!field.Name.StartsWith("Show:"))continue;
            var item=Get(field.Value) as JObject;
            if(item==null)continue;
            JToken Field(string key)=>Get(item.Properties().FirstOrDefault(p=>p.Name.StartsWith(key+"(")&&p.Name.Contains("\"country\":\""+region+"\""))?.Value);
            var content=Field("content") as JObject;
            var offers=Field("offers") as JArray;
            var title=Text(Get(content?["title"]));
            if(title.Length==0||offers==null)continue;
            var film=new Film{Title=title,Year=Text(Get(content["originalReleaseYear"])),
                Kind=field.Name.StartsWith("Show:")?"Series":"Movie",Description=Text(Get(content["shortDescription"]),800)};
            foreach(var offer in offers.Take(160)){
                var o=Resolve(offer);
                if(o==null)continue;
                Add(film,Text(Get(Resolve(o["package"])?["clearName"])),(string)Get(o["monetizationType"]),(string)Get(o["standardWebURL"]),null,0);
            }
            result.Add(film);
            if(result.Count==12)break;
        }
        if(result.Count==0)throw new FormatException();
        return result;
    }

    public static async Task<List<Film>> Search(string term,string country,CancellationToken cancel)
    {
        if(!Regions.Contains(country)||string.IsNullOrWhiteSpace(term))throw new FormatException();
        term=term.Trim();if(term.Length>90)term=term.Substring(0,90);
        for(int pass=0;pass<2;pass++){
            var query=pass==0?Query:Query.Replace("deeplinkURL(platform:TIZENOS)","");
            var payload=JsonConvert.SerializeObject(new {query,variables=new {term,country,lang="en"}});
            try{
                using(var content=new StringContent(payload,Encoding.UTF8,"application/json"))
                using(var response=await Http.PostAsync("https://apis.justwatch.com/graphql",content,cancel).ConfigureAwait(false)){
                    if(!response.IsSuccessStatusCode)break;
                    return Parse(await response.Content.ReadAsStringAsync().ConfigureAwait(false));
                }
            }catch(FormatException){}catch(JsonException){}catch(HttpRequestException){break;}
            catch(TaskCanceledException){cancel.ThrowIfCancellationRequested();break;}
        }
        string route;
        if(!Routes.TryGetValue(country,out route))route=country.ToLowerInvariant()+"/search";
        using(var response=await Http.GetAsync("https://www.justwatch.com/"+route+"?q="+Uri.EscapeDataString(term),cancel).ConfigureAwait(false)){
            response.EnsureSuccessStatusCode();
            return Catalogue(await response.Content.ReadAsStringAsync().ConfigureAwait(false),country);
        }
    }

    public static string Provider(string name)
    {
        string n=(name??"").Trim().ToLowerInvariant();
        if(n.Contains("amazon channel")||n.Contains("prime video")||n.Contains("amazon video"))return "prime";
        foreach(string key in new[]{"netflix","disney+","paramount+","apple tv","joyn","wow","rtl+","youtube","ard","zdf","magenta","mubi","crunchyroll"})
            if(n.StartsWith(key,StringComparison.Ordinal))return key;
        return n=="max"||n.StartsWith("hbo max")?"max":"";
    }
    public static string Payload(Offer offer,string app,out bool resume)
    {
        resume=false;
        string raw=app==offer.AppId?offer.Action:null;
        if(app=="org.tizen.netflix-app"){
            var id=Regex.Match(offer.Url,@"^https://(?:www\.)?netflix\.com/(?:[a-z-]{2,8}/)?(?:title|watch)/(\d{5,12})(?:[/?#]|$)",RegexOptions.IgnoreCase);
            if(id.Success){
                resume=true;
                return "m=http://api.netflix.com/catalog/titles/movies/"+id.Groups[1].Value+"&source_type=4";
            }
        }
        if(app=="org.tizen.primevideo"){
            if(string.IsNullOrEmpty(raw))raw=Regex.Match(offer.Url,@"[?&]gti=([^&#]+)").Groups[1].Value;
            if(!Regex.IsMatch(raw??"",@"^amzn1\.dv\.gti\.[a-z0-9-]+$",RegexOptions.IgnoreCase))raw=null;
        }
        return string.IsNullOrWhiteSpace(raw)?offer.Url:raw;
    }
}
