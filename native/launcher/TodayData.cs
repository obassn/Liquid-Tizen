using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Xml;
using System.Xml.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

static partial class TodayData
{
    static readonly CultureInfo Inv = CultureInfo.InvariantCulture;
    static readonly HttpClient Http = new HttpClient(new HttpClientHandler { UseCookies=false, AllowAutoRedirect=false })
        { Timeout=TimeSpan.FromSeconds(10), MaxResponseContentBufferSize=2*1024*1024 };
    internal sealed class Story
    {
        public string Title, Summary, Link, Feed;
        public DateTimeOffset Time;
    }

    static async Task<string> Fetch(string url,CancellationToken cancel)
    {
        using(var req = new HttpRequestMessage(HttpMethod.Get,url))
        {
            req.Headers.UserAgent.ParseAdd("CleanHome/1.0");
            using(var res = await Http.SendAsync(req,cancel).ConfigureAwait(false))
            {
                res.EnsureSuccessStatusCode();
                return await res.Content.ReadAsStringAsync().ConfigureAwait(false);
            }
        }
    }

    static JToken Parse(string data)
    {
        using(var reader=new JsonTextReader(new StringReader(data)){ DateParseHandling=DateParseHandling.None })
            return JToken.Load(reader);
    }

    public static async Task<string[]> Cities(string query,CancellationToken ct)
    {
        var rows=Parse(await Fetch("https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name="+Uri.EscapeDataString(query.Trim()),ct).ConfigureAwait(false));
        return (rows["results"] as JArray ?? new JArray()).Select(r=>
            string.Join(", ",new[]{(string)r["name"],(string)r["admin1"],(string)r["country_code"]}.Where(v=>!string.IsNullOrEmpty(v)).Distinct()).Replace("|","")+"|"+(string)r["latitude"]+"|"+(string)r["longitude"]).ToArray();
    }
    static string Plain(string text)
    {
        if(string.IsNullOrEmpty(text))return "";
        if(text.Length>1800)text=text.Substring(0,1800)+"…";
        return Regex.Replace(WebUtility.HtmlDecode(Regex.Replace(text,"<[^>]*>"," ",RegexOptions.None,TimeSpan.FromMilliseconds(100))),@"\s+"," ").Trim();
    }
    public static List<Story> Headlines(string raw,DateTimeOffset now)
    {
        var result=new List<Story>();
        using(var reader=XmlReader.Create(new StringReader(raw),new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=2097152}))
        {
            var doc=XDocument.Load(reader);
            foreach(var item in doc.Descendants().Where(x=>x.Name.LocalName=="item"||x.Name.LocalName=="entry").Take(120)){
                string Get(params string[] fields)=>item.Elements().FirstOrDefault(n=>fields.Contains(n.Name.LocalName))?.Value;
                DateTimeOffset stamp;
                if(!DateTimeOffset.TryParse(Get("pubDate","published","date","updated"),Inv,DateTimeStyles.AssumeUniversal,out stamp)||
                   stamp>now.AddMinutes(5)||stamp<now.AddDays(-1))continue;
                string title=Plain(Get("title"));
                var link=item.Elements().FirstOrDefault(n=>n.Name.LocalName=="link"&&
                    ((string)n.Attribute("rel")==null||(string)n.Attribute("rel")=="alternate"));
                string href=(string)link?.Attribute("href")??link?.Value;
                if(title.Length!=0)result.Add(new Story{Title=title,Summary=Plain(Get("description","summary")),Time=stamp,Link=href});
            }
        }
        return result.OrderByDescending(x=>x.Time).Take(24).ToList();
    }
    public static async Task<List<Story>> News(string url,CancellationToken ct)
    {
        if(!url.StartsWith("https://",StringComparison.Ordinal))throw new FormatException();
        var stories=Headlines(await Fetch(url,ct).ConfigureAwait(false),DateTimeOffset.UtcNow);
        foreach(var story in stories)story.Feed=url;
        return stories;
    }
}
