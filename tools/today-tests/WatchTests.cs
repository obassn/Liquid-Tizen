using System;
using Newtonsoft.Json.Linq;
static class WatchTests
{
    static void Check(bool ok){if(!ok)throw new Exception("Unexpected catalogue result.");}
    internal static void CheckCatalogue(){
        var graph=JObject.Parse(@"{'data':{'popularTitles':{'edges':[{'node':{
            'content':{'title':'A title','originalReleaseYear':2021,'shortDescription':'Other'},
            'english':{'shortDescription':'In English'},'objectType':'SHOW','offers':[
                {'monetizationType':'FLATRATE','package':{'clearName':'Netflix'},'standardWebURL':'https://www.netflix.com/title/123456','elementCount':1},
                {'monetizationType':'FLATRATE','package':{'clearName':'Netflix'},'standardWebURL':'https://www.netflix.com/title/123457','elementCount':2},
                {'monetizationType':'RENT','package':{'clearName':'Other'},'standardWebURL':'file:///not-allowed'},
                {'monetizationType':'BUY','package':{'clearName':'Other DVD'},'standardWebURL':'https://example.invalid/'}
            ]}}]}}}");
        var result=WatchData.Parse(graph.ToString());
        Check(result.Count==1 && result[0].Kind=="Series" && result[0].Description=="In English");
        var offers=result[0].Offers;
        Check(offers.Count==1 && offers[0].Count==2);
        bool resume;
        Check(WatchData.Payload(offers[0],"org.tizen.netflix-app",out resume).Contains("123457") && resume);
        Check(WatchData.Payload(offers[0],"other",out resume)==offers[0].Url && !resume);
        var cache=new JArray(
            new JObject{["Movie:1"]=1,["Offer:1"]=4},
            new JObject{["content({\"country\":\"DE\"})"]=2,["offers({\"country\":\"DE\"})"]=3},
            new JObject{["title"]=5},new JArray(4),
            new JObject{["package"]=6,["standardWebURL"]=7,["monetizationType"]=8},
            "Fallback title",new JObject{["clearName"]=9},"https://example.invalid/watch","FREE","Cinema"
        );
        result=WatchData.Catalogue("<script id=\"__NUXT_DATA__\">"+cache+"</script>","DE");
        Check(result.Count==1 && result[0].Title=="Fallback title" && result[0].Offers[0].Type=="Free");
        Console.WriteLine("Passed provider selection, region fallback, Netflix payload and unsafe link checks.");
    }
}
