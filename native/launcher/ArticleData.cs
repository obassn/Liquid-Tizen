using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

// Public articles only. Nothing from a publisher is rendered as HTML or executed.
static class ArticleData
{
    static readonly TimeSpan Limit=TimeSpan.FromMilliseconds(180);
    const RegexOptions Flags=RegexOptions.IgnoreCase|RegexOptions.Singleline|RegexOptions.CultureInvariant;
    static readonly HttpClient Http=new HttpClient(new HttpClientHandler{
        UseCookies=false,AllowAutoRedirect=false,AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate
    }){Timeout=TimeSpan.FromSeconds(10),MaxResponseContentBufferSize=3*1024*1024};

    // Limit a feed to its own publishing domain and known publisher routes.
    // The feed itself must come from the packaged news-sources catalogue.
    internal static Uri Resolve(string feed,string link)
    {
        Uri source,target;
        if(!Uri.TryCreate(feed,UriKind.Absolute,out source)||source.Scheme!="https"||
           string.IsNullOrWhiteSpace(link)||link.Length>4096||link.Contains("\\")||
           !Uri.TryCreate(source,link.Trim(),out target)||target.HostNameType!=UriHostNameType.Dns||
           !target.IsDefaultPort||target.UserInfo!=""||(target.Scheme!="https"&&target.Scheme!="http"))return null;
        string host=target.IdnHost;
        string publisher=Regex.Replace(source.IdnHost,@"^(www|feeds?|rss|newsfeed)\.","");
        bool matches=host==source.IdnHost||host==publisher||host=="www."+publisher||
            (source.IdnHost=="feeds.bbci.co.uk"&&(host=="www.bbc.com"||host=="www.bbc.co.uk"))||
            (source.IdnHost=="feeds.skynews.com"&&host=="news.sky.com");
        if(!matches)return null;
        return new UriBuilder(target){Scheme="https",Port=-1,Fragment=""}.Uri;
    }

    public static async Task<string[]> Load(TodayData.Story story,CancellationToken cancel)
    {
        Uri target=Resolve(story.Feed,story.Link);
        for(int hops=0;target!=null&&hops<3;hops++){
            using(var req=new HttpRequestMessage(HttpMethod.Get,target)){
                req.Headers.UserAgent.ParseAdd("CleanHome/1.0");
                req.Headers.Accept.ParseAdd("text/html");
                using(var reply=await Http.SendAsync(req,cancel).ConfigureAwait(false)){
                    if((int)reply.StatusCode>=300&&(int)reply.StatusCode<=399&&reply.Headers.Location!=null){
                        target=Resolve(story.Feed,new Uri(target,reply.Headers.Location).AbsoluteUri);
                        continue;
                    }
                    if(!reply.IsSuccessStatusCode||reply.Content.Headers.ContentType?.MediaType!="text/html")break;
                    string page=await reply.Content.ReadAsStringAsync().ConfigureAwait(false);
                    cancel.ThrowIfCancellationRequested();
                    return Extract(page);
                }
            }
        }
        return new string[0];
    }
    static string Strip(string raw,string pattern){
        return Regex.Replace(raw,pattern," ",Flags,Limit);
    }
    internal static string[] Extract(string html)
    {
        if(string.IsNullOrWhiteSpace(html)||html.Length>3145728||
            Regex.IsMatch(html,@"[""']isAccessibleForFree[""']\s*:\s*[""']?false",Flags,Limit))return new string[0];
        html=Strip(html,@"<!--.*?-->|<(script|style|template|noscript|svg)\b[^>]*>.*?</\1\s*>");
        Match body=Regex.Match(html,@"<article\b[^>]*>(.*?)</article\s*>",Flags,Limit);
        if(!body.Success)body=Regex.Match(html,@"<main\b[^>]*>(.*?)</main\s*>",Flags,Limit);
        if(!body.Success)return new string[0];
        var text=Strip(body.Groups[1].Value,@"<(aside|nav|header|footer|form|figure|button|iframe|dialog)\b[^>]*>.*?</\1\s*>");
        if(Regex.IsMatch(text,@"(?:class|id)\s*=\s*['""][^'""]*(paywall|subscriber-only|premium-content)",Flags,Limit))
            return new string[0];
        text=Strip(text,@"<(\w+)\b[^>]*?(?:\shidden\b|aria-hidden\s*=\s*['""]true|display\s*:\s*none)[^>]*>.*?</\1\s*>");
        var blocks=new List<string>();
        var seen=new HashSet<string>();
        int length=0;
        foreach(Match m in Regex.Matches(text,@"<(p|h2|h3|blockquote)\b[^>]*>(.*?)</\1\s*>",Flags,Limit)){
            var line=Regex.Replace(WebUtility.HtmlDecode(Strip(m.Groups[2].Value,"<[^>]+>")),@"\s+"," ").Trim();
            if(line.Length<4||!seen.Add(line))continue;
            blocks.Add(line);
            length+=line.Length;
            if(length>=64000||blocks.Count>=200)break;
        }
        return length>=100?blocks.ToArray():new string[0];
    }

    // One fixed set of labels is reused for every viewport. CJK, long URLs and
    // surrogate pairs must also wrap when no word boundary is available.
    internal static List<string> Wrap(IEnumerable<string> blocks,int width)
    {
        var lines=new List<string>();
        foreach(string text in blocks){
            if(string.IsNullOrWhiteSpace(text))continue;
            if(lines.Count>0)lines.Add("");
            var part=new StringBuilder();int units=0,space=-1;
            for(int i=0;i<text.Length;i++){
                char ch=text[i];
                int size=ch>=0x2e80||ch=='W'||ch=='M'?2:1;
                if(units+size>width){
                    int cut=space>width/3?space:part.Length;
                    lines.Add(part.ToString(0,cut).Trim());
                    part.Remove(0,cut+(cut==space?1:0));
                    units=part.Length;space=-1;
                }
                if(char.IsWhiteSpace(ch))space=part.Length;
                part.Append(ch);units+=size;
                if(char.IsSurrogatePair(text,i))part.Append(text[++i]);
            }
            if(part.Length>0)lines.Add(part.ToString().Trim());
        }
        return lines;
    }
}
