using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Tizen.Security.SecureRepository;

// Spotify Connect remote only. The selected Spotify device handles audio.
internal sealed class SpotifyRemote
{
    internal const string Redirect = "http://127.0.0.1:8795/callback";
    const string Alias = "cleanhome_spotify_v1";
    const string Player = "https://api.spotify.com/v1/me/player";
    const string Accounts = "https://accounts.spotify.com";
    readonly HttpClient http;
    readonly SemaphoreSlim gate = new SemaphoreSlim(1);
    DateTime expires, retry;
    string access;
    volatile Grant grant;

    sealed class Grant { public string Client, Refresh; }
    internal bool Connected => grant != null;
    internal bool Stored { get; private set; }
    internal sealed class Problem : Exception { public Problem(string message) : base(message) {} }

    internal SpotifyRemote(HttpMessageHandler handler = null)
    {
        http = new HttpClient(handler ?? new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
            { Timeout = TimeSpan.FromSeconds(12), MaxResponseContentBufferSize = 1024 * 1024 };
        try
        {
            var login = JsonConvert.DeserializeObject<Grant>(Encoding.UTF8.GetString(DataManager.Get(Alias, null)));
            if (ValidClient(login?.Client) && !string.IsNullOrEmpty(login.Refresh)) { grant = login; Stored = true; }
        }
        catch { } // First run or unavailable TV keystore. No plaintext fallback.
    }
    static bool ValidClient(string id) => Regex.IsMatch(id ?? "", @"\A[A-Za-z0-9]{32}\z");
    void Save(Grant g)
    {
        grant = g;
        Stored = false;
        try { Manager.RemoveAlias(Alias); } catch { }
        try
        {
            var bytes = Encoding.UTF8.GetBytes(JsonConvert.SerializeObject(g));
            DataManager.Save(Alias, bytes, new Policy(null,true));
            Stored = bytes.SequenceEqual(DataManager.Get(Alias,null));
        }
        catch { }
    }
    internal async Task ForgetAsync()
    {
        await gate.WaitAsync().ConfigureAwait(false);
        try
        {
            grant = null; access = null; Stored = false;
            try { Manager.RemoveAlias(Alias); }
            catch (ArgumentException) { }
            catch { throw new Problem("Local session closed. Revoke Clean Home under your Spotify account’s Apps."); }
        }
        finally { gate.Release(); }
    }

    static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+','-').Replace('/','_');
    static string RandomText()
    {
        var b = new byte[32];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(b);
        return Base64Url(b);
    }

    // Only the TV browser can reach this loopback callback. Never submit the
    // verifier to the browser or store it with the renewable grant.
    internal async Task SignInAsync(string client, Action<string> open, CancellationToken ct)
    {
        if (!ValidClient(client)) throw new Problem("Enter the 32-character Client ID from your Spotify app.");
        string verifier = RandomText(), state = RandomText(), challenge;
        using (var hash = SHA256.Create()) challenge = Base64Url(hash.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
        string url = Accounts + "/authorize?response_type=code&client_id=" + client +
            "&scope=user-read-playback-state%20user-modify-playback-state%20user-read-currently-playing" +
            "&redirect_uri=" + Uri.EscapeDataString(Redirect) + "&state=" + state +
            "&code_challenge_method=S256&code_challenge=" + challenge;
        using (var listener = new HttpListener())
        using (var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct))
        {
            timeout.CancelAfter(TimeSpan.FromMinutes(4));
            listener.Prefixes.Add("http://127.0.0.1:8795/");
            listener.Start();
            using (timeout.Token.Register(listener.Close))
            {
                timeout.Token.ThrowIfCancellationRequested();
                open(url);
                while (true)
                {
                    var c = await listener.GetContextAsync().ConfigureAwait(false);
                    var r = c.Request;
                    if (r.HttpMethod != "GET" || r.Url.GetLeftPart(UriPartial.Path) != Redirect ||
                        !IPAddress.IsLoopback(r.RemoteEndPoint.Address) || r.QueryString["state"] != state)
                    {
                        c.Response.StatusCode = 400;
                        c.Response.Close();
                        continue;
                    }
                    var code = r.QueryString["code"];
                    bool valid = !string.IsNullOrWhiteSpace(code) && code.Length <= 4096 && r.QueryString["error"] == null;
                    c.Response.ContentType = "text/plain; charset=utf-8";
                    c.Response.Headers["Cache-Control"] = "no-store";
                    c.Response.Close(Encoding.UTF8.GetBytes(valid ? "Return to Clean Home to finish connecting." : "Spotify sign-in cancelled."), false);
                    if (!valid) throw new Problem("Spotify sign-in cancelled.");
                    await gate.WaitAsync(timeout.Token).ConfigureAwait(false);
                    try
                    {
                        await Exchange(client,new Dictionary<string,string> {
                            {"grant_type","authorization_code"},{"code",code},{"redirect_uri",Redirect},{"code_verifier",verifier}
                        },timeout.Token).ConfigureAwait(false);
                    }
                    finally { gate.Release(); }
                    return;
                }
            }
        }
    }

    async Task Exchange(string client, Dictionary<string,string> fields, CancellationToken ct)
    {
        fields["client_id"] = client;
        using (var form = new FormUrlEncodedContent(fields))
        using (var res = await http.PostAsync(Accounts + "/api/token",form,ct).ConfigureAwait(false))
        {
            if (!res.IsSuccessStatusCode)
            {
                if ((int)res.StatusCode == 400 || (int)res.StatusCode == 401)
                    throw new Problem("Spotify access expired or refused. Connect again.");
                throw new Problem("Spotify is temporarily unavailable. Try again later.");
            }
            var json = JObject.Parse(await res.Content.ReadAsStringAsync().ConfigureAwait(false));
            string token = (string)json["access_token"];
            string refresh = (string)json["refresh_token"] ?? (fields.ContainsKey("refresh_token") ? grant.Refresh : null);
            if (string.IsNullOrEmpty(token) || string.IsNullOrEmpty(refresh)) throw new Problem("Incomplete Spotify sign-in. Connect again.");
            if (grant?.Client != client || grant.Refresh != refresh) Save(new Grant { Client = client, Refresh = refresh });
            access = token;
            expires = DateTime.UtcNow.AddSeconds(Math.Min(3600,Math.Max(1,((int?)json["expires_in"] ?? 3600)-60)));
        }
    }

    async Task<JObject> Request(HttpMethod method, string path, object payload, CancellationToken ct)
    {
        await gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (!Connected) throw new Problem("Connect Spotify first.");
            if (DateTime.UtcNow < retry) throw new Problem("Spotify rate limit. Wait before refreshing.");
            for (int attempt=0;;attempt++)
            {
                if (access == null || DateTime.UtcNow >= expires)
                    await Exchange(grant.Client,new Dictionary<string,string>{{"grant_type","refresh_token"},{"refresh_token",grant.Refresh}},ct).ConfigureAwait(false);
                using (var request = new HttpRequestMessage(method,Player+path))
                {
                    request.Headers.Authorization = new AuthenticationHeaderValue("Bearer",access);
                    if (payload!=null) request.Content = new StringContent(JsonConvert.SerializeObject(payload),Encoding.UTF8,"application/json");
                    using (var response = await http.SendAsync(request,ct).ConfigureAwait(false))
                    {
                        switch ((int)response.StatusCode)
                        {
                            case 401:
                                access = null;
                                if (attempt==0) continue;
                                throw new Problem("Sign in to Spotify again.");
                            case 403: throw new Problem("Check Spotify Premium, app permissions and device restrictions.");
                            case 404: throw new Problem("Open Spotify on a playback device first.");
                            case 429:
                                retry = DateTime.UtcNow.AddSeconds(Math.Max(1, response.Headers.RetryAfter?.Delta?.TotalSeconds ?? 30));
                                throw new Problem("Spotify rate limit. Wait before refreshing.");
                            case 204: case 202: return null;
                        }
                        if (!response.IsSuccessStatusCode) throw new Problem("Spotify did not accept the request.");
                        if (method != HttpMethod.Get) return null;
                        return JObject.Parse(await response.Content.ReadAsStringAsync().ConfigureAwait(false));
                    }
                }
            }
        }
        finally { gate.Release(); }
    }

    internal Task<JObject> ReadAsync(CancellationToken ct) => Request(HttpMethod.Get,"?additional_types=track,episode",null,ct);
    internal Task<JObject> DevicesAsync(CancellationToken ct) => Request(HttpMethod.Get,"/devices",null,ct);
    internal Task CommandAsync(string op,int value,string device,CancellationToken ct)
    {
        var method=HttpMethod.Put;
        string path;
        switch(op)
        {
            case "next": case "previous": method=HttpMethod.Post;path="/"+op;break;
            case "play": case "pause": path="/"+op;break;
            case "shuffle": path="/shuffle?state="+(value==1?"true":"false");break;
            case "seek": path="/seek?position_ms="+Math.Max(0,value);break;
            case "volume": path="/volume?volume_percent="+Math.Min(100,Math.Max(0,value));break;
            case "transfer":
                if(string.IsNullOrEmpty(device)) throw new Problem("Choose a device.");
                return Request(method,"",new {device_ids=new[]{device},play=true},ct);
            default: throw new ArgumentException("Unknown playback action.");
        }
        if(!string.IsNullOrEmpty(device)) path+=(path.Contains("?")?"&":"?")+"device_id="+Uri.EscapeDataString(device);
        return Request(method,path,null,ct);
    }
}
