using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

static class NewsFeed
{
    // Keep a slow publisher from blocking every other section.
    static readonly SemaphoreSlim slots=new SemaphoreSlim(4);
    static async Task<List<TodayData.Story>> Read(string url,CancellationToken ct){
        try{
            await slots.WaitAsync(ct).ConfigureAwait(false);
            try{return await TodayData.News(url,ct).ConfigureAwait(false);}
            finally{slots.Release();}
        }catch{return new List<TodayData.Story>();}
    }
    internal static async Task<List<TodayData.Story>> Load(string[] urls,CancellationToken token){
        using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(token)){
            timeout.CancelAfter(TimeSpan.FromSeconds(15));
            var groups=await Task.WhenAll(urls.Distinct().Select(url=>Read(url,timeout.Token))).ConfigureAwait(false);
            token.ThrowIfCancellationRequested();
            return Merge(groups);
        }
    }
    internal static List<TodayData.Story> Merge(List<TodayData.Story>[] groups){
        var titles=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var links=new HashSet<string>(StringComparer.Ordinal);
        var combined=new List<TodayData.Story>();
        for(int i=0;i<24&&combined.Count<60;i++){
            foreach(var group in groups){
                if(i>=group.Count)continue;
                var item=group[i];
                if(!string.IsNullOrEmpty(item.Link)&&links.Contains(item.Link))continue;
                if(!titles.Add(item.Title))continue;
                if(!string.IsNullOrEmpty(item.Link))links.Add(item.Link);
                combined.Add(item);
                if(combined.Count==60)break;
            }
        }
        return combined;
    }
}
