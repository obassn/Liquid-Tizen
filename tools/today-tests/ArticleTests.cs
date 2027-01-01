using System;
using System.Linq;

static class ArticleTests
{
    static void Check(bool ok){if(!ok)throw new Exception("Unexpected reader result.");}
    internal static void CheckReader(){
        const string feed="https://feeds.example.org/world.xml";
        Check(ArticleData.Resolve(feed,"http://www.example.org/item#fragment").AbsoluteUri=="https://www.example.org/item");
        Check(ArticleData.Resolve(feed,"https://other.invalid/example.org")==null);
        Check(ArticleData.Resolve(feed,"https://www.example.org@evil.invalid/item")==null);
        Check(ArticleData.Resolve(feed,"https://127.0.0.1/")==null);
        Check(ArticleData.Resolve(feed,"file:///tmp/abc")==null);
        Check(ArticleData.Resolve(feed,"/article").Host=="feeds.example.org");
        Check(ArticleData.Resolve("https://feeds.bbci.co.uk/rss.xml","https://www.bbc.com/news/articles/abc")!=null);
        var now=DateTimeOffset.UtcNow;
        string time=now.ToString("o");
        var news=TodayData.Headlines("<feed><entry><link rel='self' href='/meta'/><link rel='alternate' href='/news'/><title>News</title><published>"+time+"</published></entry></feed>",now);
        Check(news.Single().Link=="/news");
        var rss=TodayData.Headlines("<rss><channel><item><link>https://www.example.org/item</link><title>Title</title><pubDate>"+time+"</pubDate></item></channel></rss>",now);
        Check(rss.Single().Link=="https://www.example.org/item");
        const string paragraph="<p>Example &amp; story. This <strong>paragraph</strong> has sufficient text to test native rendering without any markup or active publisher code.</p>";
        var blocks=ArticleData.Extract("<article><h2>Section</h2><script><p>Script</p></script><aside><p>Promoted</p></aside><p hidden>Hidden</p>"+paragraph+paragraph+"</article>");
        Check(blocks.Length==2&&blocks[0]=="Section"&&blocks[1].StartsWith("Example & story.")&&!blocks[1].Contains("<"));
        Check(ArticleData.Extract("<article><div class='paywall'>Blocked</div>"+paragraph+"</article>").Length==0);
        Check(ArticleData.Extract("<script>{\"isAccessibleForFree\":false}</script><article>"+paragraph+"</article>").Length==0);
        var lines=ArticleData.Wrap(new[]{new string('A',220),"Second paragraph"},70);
        Check(lines.Count==6&&lines[4]==""&&lines[5]=="Second paragraph");
        Console.WriteLine("Passed article host validation, RSS/Atom links, extraction, fallback and wrapping tests.");
    }
}
