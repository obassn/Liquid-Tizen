using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Net.NetworkInformation;
using System.Text;
using System.Linq;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;

internal static partial class PhotoImport
{
    static byte[] Read(Stream stream,int length){
        byte[] data=new byte[length];
        for(int pos=0;pos<length;){
            int n=stream.Read(data,pos,length-pos);
            if(n==0)throw new EndOfStreamException();
            pos+=n;
        }
        return data;
    }
    public static string[] AppendPhone(string directory,Stream input,int remaining,CancellationToken cancel){
        if(remaining<16||remaining>24*(MaxBytes+4))throw new InvalidDataException();
        Gate.Wait(cancel);
        string staging=null;
        try{
            var root=Root(directory);Directory.CreateDirectory(root);
            var prior=Generations(root);
            var current=Load(directory);
            staging=Path.Combine(root,"pending-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(staging);
            var ids=new List<string>();
            foreach(string path in current){
                ids.Add(Path.GetFileNameWithoutExtension(path));
                File.Copy(path,Path.Combine(staging,Path.GetFileName(path)));
            }
            int count=0;
            while(remaining>0){
                cancel.ThrowIfCancellationRequested();
                if(remaining<4||++count>24)throw new InvalidDataException();
                int size=IPAddress.NetworkToHostOrder(BitConverter.ToInt32(Read(input,4),0));
                if(size<12||size>MaxBytes||size>remaining-4)throw new InvalidDataException();
                byte[] jpeg=Read(input,size);remaining-=size+4;
                if(!IsPhoto(jpeg))throw new InvalidDataException();
                string id=Hex(Hash(jpeg));
                if(ids.Contains(id))continue;
                if(ids.Count>=24)throw new InvalidOperationException("Album full");
                File.WriteAllBytes(Path.Combine(staging,id+".jpg"),jpeg);ids.Add(id);
            }
            long generation=prior.Length==0?1:checked(long.Parse(Path.GetFileName(prior[0]).Substring(6))+1);
            string dest=Path.Combine(root,"album-"+generation.ToString("D19",System.Globalization.CultureInfo.InvariantCulture));
            File.WriteAllLines(Path.Combine(staging,"index.txt"),ids);
            cancel.ThrowIfCancellationRequested();Directory.Move(staging,dest);staging=null;
            foreach(string path in prior)Discard(path);
            return ids.Select(id=>Path.Combine(dest,id+".jpg")).ToArray();
        }finally{if(staging!=null)Discard(staging);Gate.Release();}
    }
}

// One successful batch per session. The URL fragment is never part of the HTTP GET.
internal sealed class PhoneServer : IDisposable
{
    readonly TcpListener listener;
    readonly string host,secret,directory;
    readonly byte[] page;
    readonly CancellationTokenSource stop=new CancellationTokenSource();
    public string Url => "http://"+host+"/#"+secret;
    public static bool Private(IPAddress ip){
        var b=ip.GetAddressBytes();
        return b.Length==4&&(b[0]==10||b[0]==192&&b[1]==168||b[0]==172&&b[1]>=16&&b[1]<=31);
    }
    public static IPAddress Address(){
        return NetworkInterface.GetAllNetworkInterfaces().Where(n=>n.OperationalStatus==OperationalStatus.Up)
            .SelectMany(n=>n.GetIPProperties().UnicastAddresses).Select(a=>a.Address).First(Private);
    }
    public PhoneServer(IPAddress address,string dir,byte[] html){
        if(!Private(address))throw new ArgumentException();
        directory=dir;page=html;
        byte[] random=new byte[16];using(var rng=RandomNumberGenerator.Create())rng.GetBytes(random);
        secret=Convert.ToBase64String(random).TrimEnd('=').Replace('+','-').Replace('/','_');
        listener=new TcpListener(address,0);listener.Start(4);
        host=listener.LocalEndpoint.ToString();
        stop.Token.Register(()=>listener.Stop());
        stop.CancelAfter(TimeSpan.FromMinutes(5));
    }
    public void Dispose(){stop.Cancel();}
    static void Reply(Stream s,int code,byte[] data=null){
        byte[] h=Encoding.ASCII.GetBytes("HTTP/1.1 "+code+(code==200?" OK":" Error")+
          "\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\nContent-Length: "+(data==null?0:data.Length)+"\r\n\r\n");
        s.Write(h,0,h.Length);if(data!=null)s.Write(data,0,data.Length);
    }
    static void Reject(NetworkStream s,int code){
        Reply(s,code);
        // Consume buffered request bytes before closing so clients receive the status.
        var buf=new byte[4096];
        for(int i=0;i<16&&s.DataAvailable;i++)if(s.Read(buf,0,buf.Length)==0)break;
    }
    public string[] Run(){
        try{
            while(!stop.IsCancellationRequested){
                using(var client=listener.AcceptTcpClient())
                using(stop.Token.Register(()=>client.Close())){
                    if(stop.IsCancellationRequested)break;
                    if(!Private(((IPEndPoint)client.Client.RemoteEndPoint).Address))continue;
                    client.ReceiveTimeout=6000;client.SendTimeout=6000;
                    try{
                        var s=client.GetStream();
                        var buf=new byte[8192];int n=0;
                        while(n<buf.Length){
                            int v=s.ReadByte();if(v<0)break;buf[n++]=(byte)v;
                            if(n>=4&&buf[n-4]==13&&buf[n-3]==10&&buf[n-2]==13&&v==10)break;
                        }
                        if(n==buf.Length)continue;
                        var rows=Encoding.ASCII.GetString(buf,0,n).Split(new[]{"\r\n"},StringSplitOptions.None);
                        var headers=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
                        foreach(var h in rows.Skip(1)){
                            int i=h.IndexOf(':');if(i>0)headers.Add(h.Substring(0,i),h.Substring(i+1).Trim());
                        }
                        string val;int len;
                        if(!headers.TryGetValue("Host",out val)||val!=host){Reject(s,403);continue;}
                        if(rows[0]=="GET / HTTP/1.1"){Reply(s,200,page);continue;}
                        if(rows[0]!="POST /photos HTTP/1.1"||!headers.TryGetValue("Origin",out val)||val!="http://"+host||
                            !headers.TryGetValue("X-Session",out val)||val!=secret||headers.ContainsKey("Transfer-Encoding")||
                            !headers.TryGetValue("Content-Length",out val)||!int.TryParse(val,out len)){Reject(s,403);continue;}
                        string[] result;
                        try{result=PhotoImport.AppendPhone(directory,s,len,stop.Token);}
                        catch(InvalidOperationException){Reject(s,409);continue;}
                        catch(InvalidDataException){Reject(s,400);continue;}
                        try{Reply(s,200);}catch(IOException){}
                        return result;
                    }catch(IOException){}catch(SocketException){}catch(ArgumentException){}
                }
            }
        }finally{Dispose();}
        throw new OperationCanceledException();
    }
}
