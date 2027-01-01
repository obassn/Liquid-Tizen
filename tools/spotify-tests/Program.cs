// No external traffic. Test PKCE with a local callback and inject every API response.
using System;
using System.Collections.Generic;
using System.Text;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Cryptography;
using System.Web;
using Newtonsoft.Json.Linq;
using Tizen.Security.SecureRepository;

sealed class SpotifyTests : HttpMessageHandler
{
    static void Check(bool value) { if(!value)throw new Exception("Spotify fixture assertion failed."); }
    string challenge;
    int refresh;
    public int nextResponse;
    readonly Queue<string> actions=new Queue<string>();
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
    {
        if(req.RequestUri.Host=="accounts.spotify.com")
        {
            Check(req.RequestUri.AbsolutePath=="/api/token"&&req.Method==HttpMethod.Post);
            var form=HttpUtility.ParseQueryString(await req.Content.ReadAsStringAsync());
            Check(form["client_secret"]==null&&form["client_id"]==new string('a',32));
            if(form["grant_type"]=="authorization_code")
            {
                Check(form["code"]=="fixture"&&form["redirect_uri"]==SpotifyRemote.Redirect);
                var hash=SHA256.HashData(Encoding.ASCII.GetBytes(form["code_verifier"]));
                Check(Convert.ToBase64String(hash).TrimEnd('=').Replace('+','-').Replace('/','_')==challenge);
            }
            else
            {
                Check(form["refresh_token"]=="mock-"+refresh);
                refresh++;
            }
            return new HttpResponseMessage(HttpStatusCode.OK){
                Content=new StringContent("{\"access_token\":\"access\",\"refresh_token\":\"mock-"+refresh+"\",\"expires_in\":3600}")};
        }
        Check(req.RequestUri.Host=="api.spotify.com"&&req.Headers.Authorization.ToString()=="Bearer access");
        if(nextResponse!=0)
        {
            var code=nextResponse;nextResponse=0;
            return new HttpResponseMessage((HttpStatusCode)code);
        }
        if(req.Method==HttpMethod.Get)
            return new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent("{\"item\":null,\"devices\":[]}")};
        actions.Enqueue(req.Method.Method+" "+req.RequestUri.AbsolutePath+req.RequestUri.Query);
        if(req.Content!=null)Check((string)JObject.Parse(await req.Content.ReadAsStringAsync())["device_ids"][0]=="fixture");
        return new HttpResponseMessage(HttpStatusCode.NoContent);
    }

    async Task Run()
    {
        var client=new SpotifyRemote(this);
        Check(!client.Connected);
        using(var timeout=new CancellationTokenSource(10000))
        {
            Task callback=null;
            await client.SignInAsync(new string('a',32),address=>{
                var uri=new Uri(address);
                var qs=HttpUtility.ParseQueryString(uri.Query);
                Check(uri.Host=="accounts.spotify.com"&&qs["code_challenge_method"]=="S256");
                challenge=qs["code_challenge"];
                callback=Task.Run(async()=>{
                    using(var loopback=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false}))
                    {
                        var url=SpotifyRemote.Redirect+"?code=fixture&state=";
                        Check((await loopback.GetAsync(url+"invalid")).StatusCode==HttpStatusCode.BadRequest);
                        Check((await loopback.GetAsync(url+qs["state"])).IsSuccessStatusCode);
                    }
                });
            },timeout.Token);
            await callback;
        }
        Check(client.Connected&&client.Stored);
        client=new SpotifyRemote(this);
        var ct=CancellationToken.None;
        await Task.WhenAll(client.ReadAsync(ct),client.DevicesAsync(ct));
        Check(refresh==1);
        nextResponse=401;await client.ReadAsync(ct);Check(refresh==2);
        foreach(var op in new[]{"pause","play","previous","next","seek","volume","shuffle","transfer"})
            await client.CommandAsync(op,110,"fixture",ct);
        Check(actions.Count==8);
        Check(actions.Contains("PUT /v1/me/player/volume?volume_percent=100&device_id=fixture"));
        Check(actions.Contains("POST /v1/me/player/previous?device_id=fixture"));
        Check(actions.Contains("PUT /v1/me/player"));
        nextResponse=429;
        for(int i=0;i<2;i++){try{await client.ReadAsync(ct);throw new Exception("Retry guard failed");}catch(SpotifyRemote.Problem){}}
        await client.ForgetAsync();Check(!client.Connected&&DataManager.Bytes==null);
        Console.WriteLine("Passed offline PKCE, state, secure persistence, serialized refresh, controls, 401, 429 and disconnect.");
    }
    static async Task Main(){await new SpotifyTests().Run();}
}
