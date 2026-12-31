using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using Org.BouncyCastle.Crypto;
using Org.BouncyCastle.Crypto.Engines;
using Org.BouncyCastle.Crypto.Modes;
using Org.BouncyCastle.Crypto.Parameters;

// Same v1 protocol as Setup and the web launcher. No network is needed to load an album.
internal static partial class PhotoImport
{
    const int MaxBytes = 3 * 1024 * 1024;
    static readonly SemaphoreSlim Gate = new SemaphoreSlim(1, 1);
    static string Root(string directory) => Path.Combine(directory, "clean-home-photos");

    // A generation becomes visible in one directory rename. Never read a partial
    // staging folder, including after power loss. An empty generation clears photos.
    static string[] Generations(string root)
    {
        if (!Directory.Exists(root)) return new string[0];
        return Directory.GetDirectories(root, "album-*")
            .Where(d => Regex.IsMatch(Path.GetFileName(d), @"\Aalbum-[0-9]{19}\z"))
            .OrderByDescending(d => d, StringComparer.Ordinal).ToArray();
    }

    public static string[] Load(string directory)
    {
        try
        {
            foreach (var dir in Generations(Root(directory)))
            {
                var index = Path.Combine(dir, "index.txt");
                if (!File.Exists(index)) continue;
                var ids = File.ReadAllLines(index);
                if (ids.Length > 24 || ids.Any(id => !Regex.IsMatch(id, @"\A[a-f0-9]{64}\z"))) continue;
                var paths = ids.Select(id => Path.Combine(dir, id + ".jpg")).ToArray();
                if (paths.All(File.Exists)) return paths;
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return new string[0];
    }

    static void Discard(string dir)
    {
        // Only generated folders, never user-provided paths.
        try { Directory.Delete(dir, true); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    static Uri Endpoint(string input)
    {
        var match = Regex.Match(input.Trim(), @"\A(\d{1,3}(?:\.\d{1,3}){3}):([1-9]\d{0,4})\z");
        IPAddress ip;
        if (!match.Success || !IPAddress.TryParse(match.Groups[1].Value, out ip) ||
            ip.ToString() != match.Groups[1].Value || int.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture) > 65535)
            throw new ArgumentException("Enter the private IP and port shown by Setup.");
        var b = ip.GetAddressBytes();
        if (!(b[0] == 10 || b[0] == 192 && b[1] == 168 || b[0] == 172 && b[1] >= 16 && b[1] <= 31))
            throw new ArgumentException("Use a private network address.");
        return new Uri("http://" + match.Value + "/");
    }

    static byte[] Hash(byte[] bytes)
    {
        using (var h = SHA256.Create()) return h.ComputeHash(bytes);
    }
    static string Hex(byte[] bytes) => BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();

    static async Task<byte[]> Request(HttpClient client, string path, string code, int max,
                                     CancellationToken cancel, string transferId = null)
    {
        var signed = (transferId == null ? "GET " : "POST ") + path + (transferId == null ? "" : " " + transferId);
        using (var mac = new HMACSHA256(Encoding.ASCII.GetBytes(code)))
        using (var req = new HttpRequestMessage(transferId == null ? HttpMethod.Get : HttpMethod.Post, path))
        using (var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel))
        {
            limit.CancelAfter(TimeSpan.FromSeconds(25));
            req.Headers.Add("Authorization", "CleanHome " + Hex(mac.ComputeHash(Encoding.ASCII.GetBytes(signed))));
            if (transferId != null)
                req.Content = new StringContent("{\"transferId\":\"" + transferId + "\"}", Encoding.UTF8, "application/json");
            using (var res = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, limit.Token).ConfigureAwait(false))
            {
                if (!res.IsSuccessStatusCode) throw new IOException("Check the pairing code and retry from Setup.");
                if (transferId != null) return null;
                if (res.Content.Headers.ContentLength > max + 28) throw new InvalidDataException("Transfer exceeds the size limit.");
                var wire = new byte[max + 29];
                int n = 0;
                using (var stream = await res.Content.ReadAsStreamAsync().ConfigureAwait(false))
                {
                    while (n < wire.Length)
                    {
                        int count = await stream.ReadAsync(wire, n, wire.Length - n, limit.Token).ConfigureAwait(false);
                        if (count == 0) break;
                        n += count;
                    }
                }
                if (n <= 28 || n > max + 28) throw new InvalidDataException("Unexpected transfer size.");
                var key = Hash(Encoding.ASCII.GetBytes("pictures:" + code));
                var cipher = new GcmBlockCipher(new AesEngine());
                cipher.Init(false, new AeadParameters(new KeyParameter(key), 128, wire.Take(12).ToArray(), Encoding.ASCII.GetBytes(path)));
                var clear = new byte[n - 28];
                int used = cipher.ProcessBytes(wire, 12, n - 12, clear, 0);
                try { cipher.DoFinal(clear, used); }
                catch (InvalidCipherTextException) { throw new InvalidDataException("Transfer verification failed."); }
                return clear;
            }
        }
    }

    // Setup encodes every file as a 1920x1080 JPEG. Bound the decoded surface
    // before handing any picture to the TV renderer.
    internal static bool IsPhoto(byte[] b)
    {
        if (b.Length < 12 || b[0] != 255 || b[1] != 216 || b[b.Length-2] != 255 || b[b.Length-1] != 217) return false;
        int offset = 2;
        while (offset + 9 < b.Length && b[offset] == 255)
        {
            int marker = b[offset+1], length = (b[offset+2] << 8) | b[offset+3];
            if (length < 2 || offset + 2 + length > b.Length) return false;
            if (marker == 192 || marker == 194)
                return length >= 8 && ((b[offset+5] << 8) | b[offset+6]) == 1080 && ((b[offset+7] << 8) | b[offset+8]) == 1920;
            offset += 2 + length;
        }
        return false;
    }

    public static async Task<string[]> CheckInbox(string directory,string address,string key,CancellationToken cancel)
    {
        if(!Regex.IsMatch(key??"","^[0-9a-f]{64}$"))throw new ArgumentException();
        var endpoint=Endpoint(address);
        var nonce=new byte[16];
        using(var rng=RandomNumberGenerator.Create())rng.GetBytes(nonce);
        using(var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseProxy=false,UseCookies=false})){
            client.BaseAddress=endpoint;
            client.Timeout=TimeSpan.FromSeconds(3);
            var data=await Request(client,"/v1/ready/"+Hex(nonce),key,4096,cancel).ConfigureAwait(false);
            var info=JObject.Parse(Encoding.UTF8.GetString(data));
            string id=(string)info["transferId"];
            if(string.IsNullOrEmpty(id))throw new InvalidDataException();
            return await ImportAsync(directory,address,(string)info["code"],null,cancel,id).ConfigureAwait(false);
        }
    }

    public static async Task<string[]> ImportAsync(string directory, string address, string code,
        Action<string> progress, CancellationToken cancel,string expectedId=null)
    {
        var endpoint = Endpoint(address ?? "");
        code = Regex.Replace((code ?? "").ToUpperInvariant(), @"[\s-]", "");
        if (!Regex.IsMatch(code, @"\A[A-Z2-7]{26}\z")) throw new ArgumentException("Enter the 26-character code from Setup.");
        await Gate.WaitAsync(cancel).ConfigureAwait(false);
        string staging = null;
        try
        {
            using (var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false, UseProxy = false }))
            {
                client.BaseAddress = endpoint;
                progress?.Invoke("Checking the album…");
                var data = await Request(client, "/v1/manifest", code, 65536, cancel).ConfigureAwait(false);
                var manifest = JObject.Parse(Encoding.UTF8.GetString(data));
                var id = (string)manifest["transferId"];
                var photos = manifest["pictures"] as JArray;
                if (expectedId!=null&&expectedId!=id)throw new InvalidDataException();
                if ((int?)manifest["schema"] != 1 || !Regex.IsMatch(id ?? "", @"\A[a-zA-Z0-9_-]{12,128}\z") ||
                    photos == null || photos.Count > 24) throw new InvalidDataException("Invalid album manifest.");
                string root = Root(directory);
                Directory.CreateDirectory(root);
                foreach (var dir in Directory.GetDirectories(root, "pending-*"))
                    if (Regex.IsMatch(Path.GetFileName(dir), @"\Apending-[a-f0-9]{32}\z")) Discard(dir);
                var previous = Generations(root);
                string target = Path.Combine(root, "album-" + (previous.Length == 0 ? 1L :
                    checked(long.Parse(Path.GetFileName(previous[0]).Substring(6), CultureInfo.InvariantCulture)+1))
                    .ToString("D19", CultureInfo.InvariantCulture));
                staging = Path.Combine(root, "pending-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(staging);
                var hashes = new List<string>();
                foreach (var photo in photos)
                {
                    cancel.ThrowIfCancellationRequested();
                    string digest = (string)photo["sha256"], key = (string)photo["id"];
                    int size = (int?)photo["size"] ?? 0;
                    if (!Regex.IsMatch(digest ?? "", @"\A[a-f0-9]{64}\z") || key != "user-" + digest.Substring(0,20) ||
                        hashes.Contains(digest) || size < 1 || size > MaxBytes || photo["name"]?.Type != JTokenType.String ||
                        ((string)photo["name"]).Length > 256) throw new InvalidDataException("Invalid album photo.");
                    progress?.Invoke("Checking photo " + (hashes.Count + 1) + " of " + photos.Count);
                    var name = digest + ".jpg";
                    byte[] image = null;
                    if (previous.Length > 0)
                    {
                        var local = new FileInfo(Path.Combine(previous[0],name));
                        if (local.Exists && local.Length == size)
                        {
                            var cached = File.ReadAllBytes(local.FullName);
                            if (Hex(Hash(cached)) == digest) image = cached;
                        }
                    }
                    if (image == null)
                    {
                        image = await Request(client, "/v1/images/" + key, code, size, cancel).ConfigureAwait(false);
                        if (image.Length != size || Hex(Hash(image)) != digest) throw new InvalidDataException("Photo verification failed.");
                    }
                    if (!IsPhoto(image)) throw new InvalidDataException("Expected a 1920 × 1080 JPEG.");
                    File.WriteAllBytes(Path.Combine(staging,name),image);
                    hashes.Add(digest);
                }
                File.WriteAllLines(Path.Combine(staging,"index.txt"),hashes);
                cancel.ThrowIfCancellationRequested();
                Directory.Move(staging,target);
                staging = null;
                var result = hashes.Select(h => Path.Combine(target,h+".jpg")).ToArray();
                try
                {
                    await Request(client, "/v1/ack", code, 0, cancel, id).ConfigureAwait(false);
                    progress?.Invoke("Backgrounds saved on this TV.");
                }
                catch (Exception ex) when (ex is IOException || ex is HttpRequestException || ex is OperationCanceledException)
                {
                    progress?.Invoke("Saved on TV. Retry to confirm receipt in Setup.");
                }
                foreach (var old in previous) Discard(old);
                return result;
            }
        }
        finally
        {
            if (staging != null) Discard(staging);
            Gate.Release();
        }
    }
}
