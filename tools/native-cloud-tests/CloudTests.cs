// Run with dotnet run --project tools/native-cloud-tests. No external traffic or TV.
using System;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Tizen.Security.SecureRepository
{
    internal sealed class Policy { internal Policy(string password, bool extractable) {} }
    internal static class Manager { internal static void RemoveAlias(string alias) { DataManager.Bytes = null; } }
    internal static class DataManager
    {
        internal static byte[] Bytes;
        internal static bool Disabled;
        internal static byte[] Get(string alias, string password) { return Bytes; }
        internal static void Save(string alias, byte[] bytes, Policy policy)
        {
            if (Disabled) throw new NotSupportedException();
            Bytes = bytes;
        }
    }
}

sealed class CloudTests : HttpMessageHandler
{
    const string Origin = "https://example.invalid";
    static readonly string Key = new string('k',43);
    int commands, authorizations;
    bool lamp, reject, removed;int level=65, powerOffs;

    static void Check(bool state)
    {
        if (!state) throw new Exception("Cloud device assertion failed");
    }

    static HttpResponseMessage Json(object o)
    {
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(JsonConvert.SerializeObject(o)) };
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken token)
    {
        string auth = req.Headers.Authorization.Parameter, path = req.RequestUri.AbsolutePath;
        var body = req.Content == null ? null : JObject.Parse(await req.Content.ReadAsStringAsync());
        if (path == "/v1/token")
        {
            Check(req.RequestUri.Host == "example.invalid" && auth == Key);
            string provider = (string)body["provider"];
            authorizations++;
            if (authorizations == 2) Check((string)body["rejected"] == "access1");
            return Json(new { access_token = "access" + authorizations, provider, expires_in = 3600, project = "project" });
        }
        if (path.StartsWith("/api/"))
        {
            Check(req.RequestUri.Host == "example.invalid" && auth == "HA_fixture_token");
            if (body != null)
            {
                Check(path == "/api/services/light/turn_on" && (string)body["entity_id"] == "light.front");
                commands++;
                return Json(new object[0]);
            }
            if (path == "/api/states/light.front") return Json(new {entity_id="light.front",state="on"});
            return Json(new[] { new {entity_id="light.front",state="off"},new {entity_id="lock.test",state="on"} });
        }
        if (req.RequestUri.Host == "smartdevicemanagement.googleapis.com")
        {
            Check(path == "/v1/enterprises/project/devices");
            return Json(JObject.Parse(@"{'devices':[{'type':'sdm.devices.types.THERMOSTAT','name':'enterprises/project/devices/room','traits':{'sdm.devices.traits.Temperature':{'ambientTemperatureCelsius':20}}}]}"));
        }
        Check(req.RequestUri.Host == "api.smartthings.com" && auth != Key);
        if (auth == "access1") return new HttpResponseMessage(HttpStatusCode.Unauthorized);
        if (path=="/v1/devices")
        {
            var light = JObject.Parse(@"{'deviceId':'test','label':'Test','components':[{'id':'main','categories':[{'name':'Light'}],'capabilities':[{'id':'switch'}]}]}");
            var unsafeDevice = light.DeepClone();
            unsafeDevice["deviceId"]="unsafe";
            ((JArray)unsafeDevice["components"][0]["capabilities"]).Add(new JObject { ["id"]="doorControl" });
            var tv=JObject.Parse(@"{'deviceId':'display','label':'Test TV','components':[{'id':'main','categories':[{'name':'Television'}],'capabilities':[{'id':'switch'}]}]}");
            return Json(new {items=removed?new[]{light,unsafeDevice}:new[]{light,unsafeDevice,tv}});
        }
        if(path=="/v1/devices/display/status")return Json(new{components=new{main=new{@switch=new{@switch=new{value="on"}}}}});
        if(path=="/v1/devices/display/commands"){
            Check((string)body["commands"][0]["command"]=="off");powerOffs++;
            return Json(new{results=new[]{new{status="ACCEPTED"}}});
        }
        if(path=="/v1/devices/test/commands"&&(string)body["commands"][0]["capability"]=="switchLevel"){
            level=(int)body["commands"][0]["arguments"][0];return Json(new{results=new[]{new{status="ACCEPTED"}}});
        }
        if (path == "/v1/devices/test/commands")
        {
            commands++;
            Check(body["commands"][0]["capability"].ToString()=="switch");
            if (!reject) lamp=(string)body["commands"][0]["command"]=="on";
            return Json(new { results=new[]{new {status=reject?"FAILED":"ACCEPTED"}} });
        }
        Check(path=="/v1/devices/test/status");
        return Json(new {components=new {main=new {switchLevel=new {level=new {value=level}},@switch=new {@switch=new {value=lamp?"on":"off"}}}}});
    }

    static async Task Main()
    {
        var handler = new CloudTests();
        CloudDevices.Http=new HttpClient(handler);
        Check(!CloudDevices.Configured);
        try {CloudDevices.Configure("ha","http://example.invalid","insecure");Check(false);} catch(InvalidOperationException){}
        Check(CloudDevices.Configure("samsung",Origin,Key));
        var devices=await CloudDevices.ListAsync();
        Check(handler.authorizations==2 && devices.Count==1 && devices[0].CanSwitch && !devices[0].On);
        var actual=await CloudDevices.SetAsync(devices[0],true);
        Check(handler.commands==1 && actual.On);
        Check(actual.Level==65);
        Check((await CloudDevices.SetLevelAsync(actual,35)).Level==35);
        var televisions=await CloudDevices.ListAsync(true);
        Check(televisions.Count==1&&televisions[0].IsTV);
        var target=televisions[0];
        try{await CloudDevices.PowerOffAsync(actual,CancellationToken.None);Check(false);}catch(InvalidOperationException){}
        try{await CloudDevices.PowerOffAsync(target,new CancellationToken(true));Check(false);}catch(OperationCanceledException){}
        handler.removed=true;
        try{await CloudDevices.PowerOffAsync(target,CancellationToken.None);Check(false);}catch(InvalidOperationException){}
        Check(handler.powerOffs==0);handler.removed=false;
        await CloudDevices.PowerOffAsync(target,CancellationToken.None);Check(handler.powerOffs==1);
        handler.reject=true;
        try {await CloudDevices.SetAsync(actual,false);Check(false);} catch(InvalidOperationException){}
        Check(handler.commands==2);
        CloudDevices.Configure("nest",Origin,Key);
        try{await CloudDevices.PowerOffAsync(target,CancellationToken.None);Check(false);}catch(InvalidOperationException){}
        Check(handler.powerOffs==1);
        devices=await CloudDevices.ListAsync();
        Check(devices.Count==1 && !devices[0].CanSwitch && devices[0].Status.Contains("20"));
        try {await CloudDevices.SetAsync(actual,false);Check(false);} catch(InvalidOperationException){}
        try {await CloudDevices.SetAsync(devices[0],false);Check(false);} catch(InvalidOperationException){}
        Tizen.Security.SecureRepository.DataManager.Disabled=true;
        Check(!CloudDevices.Configure("ha",Origin,"HA_fixture_token"));
        devices=await CloudDevices.ListAsync();
        Check(devices.Count==1 && (await CloudDevices.SetAsync(devices[0],true)).On);
        Check(handler.commands==3);
        CloudDevices.Forget();
        Check(!CloudDevices.Configured);
        Console.WriteLine("Passed native cloud provider and safe-device checks.");
    }
}
