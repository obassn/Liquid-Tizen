using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Tizen.Security.SecureRepository;

// One household connection. Never store credentials in settings files or a TPK.
public static class CloudDevices
{
    const string Alias = "cleanhome_cloud_v1";
    const string Samsung = "https://api.smartthings.com";
    const string Nest = "https://smartdevicemanagement.googleapis.com";
    static readonly object Sync = new object();
    static readonly SemaphoreSlim Operations = new SemaphoreSlim(1, 1);
    static readonly SemaphoreSlim Refresh = new SemaphoreSlim(1,1);
#if CLOUD_HOST_TESTS
    internal static HttpClient Http;
#else
    static readonly HttpClient Http = new HttpClient(new HttpClientHandler
    {
        AllowAutoRedirect = false, UseCookies = false
    }) { Timeout = TimeSpan.FromSeconds(16), MaxResponseContentBufferSize = 8 * 1024 * 1024 };
#endif
    static Session current;
    static bool loaded;

    sealed class Session
    {
        public string Provider, Origin, Credential;
        [JsonIgnore] public string Access, Project;
        [JsonIgnore] public DateTime Until;
        [JsonIgnore] public bool Revoked;
    }

    public sealed class Device
    {
        public string Id { get; internal set; }
        public string Name { get; internal set; }
        public string Status { get; internal set; }
        public bool CanSwitch { get; internal set; }
        public bool On { get; internal set; }
        public bool IsTV { get; internal set; }
        public int Level { get; internal set; } = -1;
        internal object Owner;
    }

    static Session Validate(string provider, string origin, string token)
    {
        provider = (provider ?? "").Trim().ToLowerInvariant();
        token = (token ?? "").Trim();
        if (provider != "st" && provider != "samsung" && provider != "nest" && provider != "ha")
            throw new InvalidOperationException("Choose a supported provider.");
        if (provider == "st") origin = Samsung;
        Uri uri;
        if (!Uri.TryCreate((origin ?? "").Trim(), UriKind.Absolute, out uri) ||
            uri.Scheme != "https" || uri.UserInfo != "" || uri.Host == "" || uri.PathAndQuery != "/" || uri.Fragment != "" ||
            origin.IndexOfAny(new[]{'\\','\n','\r','\t'}) >= 0)
            throw new InvalidOperationException("Enter the HTTPS address without a path.");
        if (provider == "samsung" || provider == "nest")
        {
            if (!Regex.IsMatch(token, @"^[A-Za-z0-9_-]{43}$"))
                throw new InvalidOperationException("Enter the 43-character device key.");
        }
        else if (!Regex.IsMatch(token, @"^[A-Za-z0-9._~+/-]{8,4096}={0,2}$"))
            throw new InvalidOperationException("Check the access token.");
        return new Session { Provider = provider, Origin = uri.GetLeftPart(UriPartial.Authority), Credential = token };
    }

    static Session Active()
    {
        lock (Sync)
        {
            if (!loaded)
            {
                loaded = true;
                try
                {
                    var bytes = DataManager.Get(Alias, null);
                    var saved = JsonConvert.DeserializeObject<Session>(Encoding.UTF8.GetString(bytes));
                    current = Validate(saved.Provider, saved.Origin, saved.Credential);
                }
                catch { current = null; }
            }
            return current;
        }
    }

    public static bool Configured { get { return Active() != null; } }

    // False means secure storage was not available. No plaintext fallback.
    public static bool Configure(string provider, string origin, string token)
    {
        var next = Validate(provider, origin, token);
        lock (Sync)
        {
            current = next; loaded = true;
            try { Manager.RemoveAlias(Alias); } catch { }
            try
            {
                var bytes = Encoding.UTF8.GetBytes(JsonConvert.SerializeObject(next));
                DataManager.Save(Alias, bytes, new Policy(null, true));
                return DataManager.Get(Alias, null).SequenceEqual(bytes);
            }
            catch { return false; }
        }
    }

    public static void Forget()
    {
        lock (Sync)
        {
            loaded = true; current = null;
            try { Manager.RemoveAlias(Alias); }
            catch (ArgumentException) { }
            catch { throw new InvalidOperationException("Session cleared. Could not verify deletion from TV storage."); }
        }
    }

    static void Check(Session s)
    {
        if (s == null || !ReferenceEquals(Active(), s))
            throw new InvalidOperationException("Connection changed. Refresh devices.");
        if (s.Revoked) throw new InvalidOperationException("Access expired. Reconnect this account.");
    }

    sealed class RequestFailed : Exception
    {
        public readonly int Code;
        public RequestFailed(int status) : base(status == 401 ? "Access expired. Reconnect this account." :
            status == 403 ? "Check account permissions." : status == 404 ? "Device removed. Refresh devices." :
            status == 429 ? "Service busy. Retry later." : "Could not reach the service. Check the connection.")
        { Code = status; }
    }

    static async Task<JToken> Send(Session s, string url, string bearer, object body)
    {
        Check(s);
        try
        {
            using (var req = new HttpRequestMessage(body == null ? HttpMethod.Get : HttpMethod.Post, url))
            {
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
                req.Headers.CacheControl = new CacheControlHeaderValue { NoStore = true, NoCache = true };
                if (body != null) req.Content = new StringContent(JsonConvert.SerializeObject(body), Encoding.UTF8, "application/json");
                using (var response = await Http.SendAsync(req).ConfigureAwait(false))
                {
                    if (!response.IsSuccessStatusCode) throw new RequestFailed((int)response.StatusCode);
                    var data = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                    return string.IsNullOrWhiteSpace(data) ? new JObject() : JToken.Parse(data);
                }
            }
        }
        catch (RequestFailed) { throw; }
        catch { throw new RequestFailed(0); }
    }

    static async Task<string> Access(Session s, string rejected = null)
    {
        await Refresh.WaitAsync().ConfigureAwait(false);
        try { return await AccessLocked(s, rejected).ConfigureAwait(false); }
        finally { Refresh.Release(); }
    }

    static async Task<string> AccessLocked(Session s, string rejected)
    {
        Check(s);
        if (s.Provider == "ha" || s.Provider == "st") return s.Credential;
        if (s.Access != rejected && DateTime.UtcNow.AddSeconds(120) < s.Until) return s.Access;
        try
        {
            var grant = await Send(s, s.Origin + "/v1/token", s.Credential, new { provider = s.Provider, rejected }).ConfigureAwait(false);
            string token = (string)grant["access_token"], project = (string)grant["project"];
            int seconds;
            if ((string)grant["provider"] != s.Provider || string.IsNullOrEmpty(token) ||
                !int.TryParse((string)grant["expires_in"], out seconds) || seconds <= 0 ||
                (s.Provider == "nest" && !Regex.IsMatch(project ?? "", @"^[A-Za-z0-9_-]{1,128}$")))
                throw new RequestFailed(0);
            s.Access = token; s.Project = project; s.Until = DateTime.UtcNow.AddSeconds(seconds);
            return token;
        }
        catch (RequestFailed e) when (e.Code == 401) { s.Revoked = true; throw; }
    }

    static async Task<JToken> Api(Session s, string path, object body = null, CancellationToken guard=default(CancellationToken))
    {
        var token = await Access(s).ConfigureAwait(false);
        var url = (s.Provider == "ha" ? s.Origin : s.Provider == "nest" ? Nest : Samsung) + path;
        guard.ThrowIfCancellationRequested();
        try { return await Send(s, url, token, body).ConfigureAwait(false); }
        catch (RequestFailed e) when (e.Code == 401 && (s.Provider == "samsung" || s.Provider == "nest"))
        {
            token = await Access(s, token).ConfigureAwait(false);
            guard.ThrowIfCancellationRequested();
            return await Send(s, url, token, body).ConfigureAwait(false);
        }
    }

    static Device Switch(Session s, string id, string name, string state)
    {
        bool available = state == "on" || state == "off";
        return new Device { Owner = s, Id = id, Name = string.IsNullOrWhiteSpace(name) ? id : name,
            Status = available ? state == "on" ? "On" : "Off" : "Unavailable", CanSwitch = available, On = state == "on" };
    }

    static Device Thermostat(Session s, JToken row)
    {
        if ((string)row["type"] != "sdm.devices.types.THERMOSTAT") return null;
        var id = ((string)row["name"] ?? "").Split('/').Last();
        if (!Regex.IsMatch(id, @"^[A-Za-z0-9_-]+$")) return null;
        var traits = row["traits"];
        var name = (string)traits?["sdm.devices.traits.Info"]?["customName"];
        var temp = (double?)traits?["sdm.devices.traits.Temperature"]?["ambientTemperatureCelsius"];
        var humidity = (double?)traits?["sdm.devices.traits.Humidity"]?["ambientHumidityPercent"];
        var mode = (string)traits?["sdm.devices.traits.ThermostatMode"]?["mode"];
        var fan = (string)traits?["sdm.devices.traits.Fan"]?["timerMode"];
        var state = new List<string>();
        if (temp.HasValue) state.Add(temp.Value.ToString("0.#") + " °C");
        if (humidity.HasValue) state.Add(humidity.Value.ToString("0") + "%");
        if (!string.IsNullOrEmpty(mode)) state.Add(mode);
        if (fan == "ON" || fan == "OFF") state.Add("Fan " + fan);
        if ((string)traits?["sdm.devices.traits.Connectivity"]?["status"] == "OFFLINE") state = new List<string> { "Offline" };
        return new Device { Owner = s, Id = id, Name = string.IsNullOrWhiteSpace(name) ? "Nest thermostat" : name,
            Status = state.Count > 0 ? string.Join(" · ", state) : "No readings" };
    }

    static async Task<Device> ReadSwitch(Session s, string id, string name)
    {
        bool ha = s.Provider == "ha";
        var row = await Api(s, ha ? "/api/states/"+id : "/v1/devices/"+id+"/status").ConfigureAwait(false);
        if (ha && (string)row["entity_id"] != id) throw new RequestFailed(404);
        var result=Switch(s, id, name, ha ? (string)row["state"] : (string)row["components"]?["main"]?["switch"]?["switch"]?["value"]);
        var level=ha?row["attributes"]?["brightness"]:row["components"]?["main"]?["switchLevel"]?["level"]?["value"];
        if(level?.Type==JTokenType.Integer&&(int)level>=0&&(int)level<=(ha?255:100))result.Level=ha?(int)Math.Round((int)level*100.0/255):(int)level;
        return result;
    }

    static bool Television(JToken component)
    {
        return (component["categories"] as JArray??new JArray()).Any(c=>Regex.IsMatch((string)c["name"]??"","^(TV|Television)$",RegexOptions.IgnoreCase));
    }
    static bool Supported(JToken component)
    {
        var category = (string)component["categories"]?.First?["name"];
        if (!Television(component) && !Regex.IsMatch(category ?? "", @"^(Light|LightBulb|Bulb|Dimmer|Fan|CeilingFan)$", RegexOptions.IgnoreCase)) return false;
        var ids = (component["capabilities"] as JArray ?? new JArray()).Select(c => (string)c["id"] ?? "").ToArray();
        return ids.Contains("switch") && !ids.Any(id => Regex.IsMatch(id, "lock|door|alarm|valve|oven|cooktop|thermostat|heating|garage|washer|dryer|refrigerat", RegexOptions.IgnoreCase));
    }

    static async Task<List<Device>> Discover(Session s, bool tvOnly=false)
    {
        var list = new List<Device>();
        if(tvOnly && s.Provider!="st" && s.Provider!="samsung")return list;
        if (s.Provider == "ha")
        {
            var rows = await Api(s, "/api/states").ConfigureAwait(false) as JArray;
            if (rows == null) throw new RequestFailed(0);
            foreach (var row in rows)
            {
                string id = (string)row["entity_id"];
                if (!Regex.IsMatch(id ?? "", @"^(light|fan)\.[a-z0-9_]+$")) continue;
                var item=Switch(s, id, (string)row["attributes"]?["friendly_name"], (string)row["state"]);
                var brightness=row["attributes"]?["brightness"];
                if(id.StartsWith("light.",StringComparison.Ordinal)&&brightness?.Type==JTokenType.Integer&&(int)brightness>=0&&(int)brightness<=255)
                    item.Level=(int)Math.Round((int)brightness*100.0/255);
                list.Add(item);
            }
            return list;
        }
        if (s.Provider == "nest")
        {
            await Access(s).ConfigureAwait(false);
            var data = await Api(s, "/v1/enterprises/"+s.Project+"/devices").ConfigureAwait(false);
            foreach (var row in data["devices"] as JArray ?? new JArray())
            {
                var d = Thermostat(s, row);
                if (d != null) list.Add(d);
            }
            return list;
        }
        var seen = new HashSet<string>();
        string path = "/v1/devices";
        while (path != null)
        {
            if (seen.Count >= 40 || !seen.Add(path)) throw new RequestFailed(0);
            var page = await Api(s, path).ConfigureAwait(false);
            var rows = page["items"] as JArray;
            if (rows == null) throw new RequestFailed(0);
            foreach (var row in rows)
            {
                string id = (string)row["deviceId"];
                var main = (row["components"] as JArray)?.FirstOrDefault(c => (string)c["id"] == "main");
                if (!Regex.IsMatch(id ?? "", @"^[A-Za-z0-9_-]+$") || main == null || !Supported(main)) continue;
                if(tvOnly!=Television(main))continue;
                var entry=Switch(s,id,(string)row["label"] ?? (string)row["name"],null);
                entry.IsTV=tvOnly;
                list.Add(entry);
            }
            string next = (string)page["_links"]?["next"]?["href"] ?? (string)page["links"]?["next"]?["href"];
            path = null;
            if (!string.IsNullOrEmpty(next))
            {
                Uri link;
                if (!Uri.TryCreate(new Uri(Samsung+"/v1/devices"), next, out link) ||
                    link.GetLeftPart(UriPartial.Authority) != Samsung || link.AbsolutePath != "/v1/devices") throw new RequestFailed(0);
                path = link.PathAndQuery;
            }
        }
        for (int i = 0; i < list.Count; i += 4)
            await Task.WhenAll(list.Skip(i).Take(4).Select(async d =>
            {
                try
                {
                    var actual = await ReadSwitch(s, d.Id, d.Name).ConfigureAwait(false);
                    d.Level=actual.Level;
                    d.On = actual.On; d.Status = actual.Status; d.CanSwitch = actual.CanSwitch;
                }
                catch (RequestFailed e) when (e.Code == 404) { d.Owner = null; }
                catch(RequestFailed e) when(e.Code==403||e.Code==0){ d.CanSwitch=false;d.Status="Unavailable"; }
            })).ConfigureAwait(false);
        return list.Where(d => d.Owner != null).ToList();
    }

    public static async Task<List<Device>> ListAsync(bool tvOnly=false)
    {
        var s = Active();
        await Operations.WaitAsync().ConfigureAwait(false);
        try
        {
            Check(s);
            var result = await Discover(s,tvOnly).ConfigureAwait(false);
            Check(s);
            return result;
        }
        catch (InvalidOperationException) { throw; }
        catch (RequestFailed) { throw; }
        catch { throw new RequestFailed(0); }
        finally { Operations.Release(); }
    }

    public static async Task PowerOffAsync(Device selected, CancellationToken token)
    {
        var s=Active();
        await Operations.WaitAsync(token).ConfigureAwait(false);
        try{
            Check(s);
            if(selected==null||!selected.IsTV||!ReferenceEquals(selected.Owner,s))throw new InvalidOperationException("Confirm this TV again.");
            var matches=(await Discover(s,true).ConfigureAwait(false)).Where(t=>t.Id==selected.Id).ToList();
            token.ThrowIfCancellationRequested();Check(s);
            if(matches.Count!=1||!matches[0].CanSwitch||!matches[0].On||matches[0].Name!=selected.Name)
                throw new InvalidOperationException("TV changed or unavailable.");
            var cmd=new{component="main",capability="switch",command="off",arguments=new object[0]};
            var response=await Api(s,"/v1/devices/"+selected.Id+"/commands",new{commands=new[]{cmd}},token).ConfigureAwait(false);
            if(!Accepted(response))throw new InvalidOperationException("Power-off request rejected.");
        }finally{Operations.Release();}
    }
    static bool Accepted(JToken result){
        var replies=result["results"] as JArray;
        return replies!=null&&replies.Count==1&&Regex.IsMatch((string)replies[0]["status"]??"","^(ACCEPTED|COMPLETED|SUCCESS)$",RegexOptions.IgnoreCase);
    }
    public static async Task<Device> SetLevelAsync(Device device,int level)
    {
        var s=Active();
        await Operations.WaitAsync().ConfigureAwait(false);
        try{
            Check(s);
            if(device==null||!ReferenceEquals(device.Owner,s)||device.Level<0||!device.CanSwitch||device.IsTV||level<1||level>100)
                throw new InvalidOperationException("This level cannot be set.");
            if(s.Provider=="ha"){
                if(!device.Id.StartsWith("light."))throw new InvalidOperationException();
                await Api(s,"/api/services/light/turn_on",new{entity_id=device.Id,brightness_pct=level}).ConfigureAwait(false);
            }else{
                var cmd=new{component="main",capability="switchLevel",command="setLevel",arguments=new[]{level}};
                if(!Accepted(await Api(s,"/v1/devices/"+device.Id+"/commands",new{commands=new[]{cmd}}).ConfigureAwait(false)))
                    throw new InvalidOperationException("Level rejected.");
            }
            foreach(int delay in new[]{180,600,1100}){
                await Task.Delay(delay).ConfigureAwait(false);
                var actual=await ReadSwitch(s,device.Id,device.Name).ConfigureAwait(false);Check(s);
                if(actual.CanSwitch&&actual.Level>=0&&Math.Abs(actual.Level-level)<=1)return actual;
            }
            throw new InvalidOperationException("Level unconfirmed.");
        }finally{Operations.Release();}
    }

    public static async Task<Device> SetAsync(Device device, bool on)
    {
        var s = Active();
        await Operations.WaitAsync().ConfigureAwait(false);
        try
        {
            Check(s);
            if (device == null || device.IsTV || !ReferenceEquals(device.Owner,s) || !device.CanSwitch || s.Provider == "nest")
                throw new InvalidOperationException("This device cannot be switched.");
            var id = device.Id;
            if (s.Provider == "ha")
                await Api(s, "/api/services/"+id.Split('.')[0]+(on?"/turn_on":"/turn_off"),new {entity_id=id}).ConfigureAwait(false);
            else
            {
                var cmd = new {component="main",capability="switch",command=on?"on":"off",arguments=new object[0]};
                var result = await Api(s, "/v1/devices/"+id+"/commands",new {commands=new[]{cmd}}).ConfigureAwait(false);
                if (result["results"] is JArray replies && replies.Any(r=>Regex.IsMatch((string)r["status"]??"","fail|reject|error|denied",RegexOptions.IgnoreCase)))
                    throw new InvalidOperationException("Device rejected the change.");
            }
            foreach (var delay in new[]{150,500,1100,1800})
            {
                await Task.Delay(delay).ConfigureAwait(false);
                var actual = await ReadSwitch(s,id,device.Name).ConfigureAwait(false);
                Check(s);
                if (actual.CanSwitch && actual.On == on) return actual;
            }
            throw new InvalidOperationException("Change not confirmed. Refresh devices.");
        }
        finally { Operations.Release(); }
    }
}
