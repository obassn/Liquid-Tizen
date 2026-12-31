// Pass this build's DLL path in CLEANHOME_IMPORT_HOST to TestLauncherPhotoImport.
using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
internal static class Program
{
    static async Task Main(string[] args)
    {
        if(args.Length==1){
            var temp=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N"));
            using(var server=new PhoneServer(PhoneServer.Address(),temp,File.ReadAllBytes(args[0]))){
                Console.WriteLine(server.Url);
                var added=server.Run();
                if(added.Length!=2||!PhotoImport.Load(temp).SequenceEqual(added))throw new Exception("Album was not persisted");
                foreach(var file in added)File.Delete(file);
                Console.WriteLine("2 photos persisted");
            }
            return;
        }
        var sessions=JArray.Parse(Environment.GetEnvironmentVariable("CLEANHOME_TEST_TRANSFERS"));
        string dir=Path.Combine(Environment.GetEnvironmentVariable("CLEANHOME_DATA"),"native");
        Func<int,CancellationTokenSource,Task<string[]>> run=(i,cts)=>PhotoImport.ImportAsync(dir,
            (string)sessions[i]["address"],(string)sessions[i]["code"],msg=>{
                Console.WriteLine(msg);
                if (i==1 && msg.StartsWith("Checking photo")) cts.Cancel();
            },cts.Token);
        using (var normal = new CancellationTokenSource())
        using (var abort = new CancellationTokenSource())
        {
            var inbox=JObject.Parse(Environment.GetEnvironmentVariable("CLEANHOME_TEST_INBOX"));
            var photos=await PhotoImport.CheckInbox(dir,(string)inbox["address"],(string)inbox["key"],normal.Token);
            if(photos.Length!=2||!photos.All(File.Exists)||!photos.SequenceEqual(PhotoImport.Load(dir)))
                throw new Exception("Album restore failed");
            try{await run(1,abort);throw new Exception("Cancel failed");}
            catch(OperationCanceledException){}
            if(!photos.SequenceEqual(PhotoImport.Load(dir)))throw new Exception("Lost album");
            photos=await run(2,normal);
            if(photos.Length!=1||!photos.SequenceEqual(PhotoImport.Load(dir)))throw new Exception("Replace failed");
            if((await run(3,normal)).Length!=0||PhotoImport.Load(dir).Length!=0)throw new Exception("Clear failed");
        }
    }
}
