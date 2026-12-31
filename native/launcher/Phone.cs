using System;
using System.IO;
using System.Threading.Tasks;
using Tizen.NUI.BaseComponents;
using QRCoder;
sealed partial class NativeHome
{
    string inboxAddress,inboxKey;
    DateTime nextInbox=DateTime.MinValue;
    System.Threading.CancellationTokenSource pendingInbox;
    void LoadInbox(){
        try{
            var json=Newtonsoft.Json.Linq.JObject.Parse(File.ReadAllText(Path.Combine(assets,"inbox.json")));
            inboxKey=(string)json["key"];inboxAddress=(string)json["address"];
        }catch{inboxAddress=null;}
    }
    async void CheckForPhotos(){
        if(pendingInbox!=null)return;
        nextInbox=DateTime.Now.AddSeconds(12);
        var cts=pendingInbox=new System.Threading.CancellationTokenSource();
        try{
            var result=await PhotoImport.CheckInbox(folder,inboxAddress,inboxKey,cts.Token).ConfigureAwait(false);
            jobs.Enqueue(()=>{photos=result;prefs.backdrop="";prefs.photo=0;ShowPhoto();Save();notice.Text="Backgrounds saved on this TV.";});
        }catch{ /* The computer is normally offline. */ }
        finally{jobs.Enqueue(()=>{pendingInbox=null;cts.Dispose();});}
    }
    PhoneServer phoneServer;
    ImageView phoneImage;
    string phonePath;
    void StopPhone(){
        phoneServer?.Dispose();phoneServer=null;
        if(phoneImage!=null){panel.Remove(phoneImage);phoneImage.Dispose();phoneImage=null;}
        if(phonePath!=null){try{File.Delete(phonePath);}catch{}phonePath=null;}
    }
    async void PhoneUpload(){
        StopPhone();Begin("Upload from phone","Scan on the same home Wi-Fi. Only use a trusted network. This code expires in five minutes.");
        Render();
        int expected=version;
        try{
            var server=phoneServer=new PhoneServer(PhoneServer.Address(),folder,File.ReadAllBytes(Path.Combine(assets,"index.html")));
            phonePath=Path.Combine(folder,"upload-"+Guid.NewGuid().ToString("N")+".png");
            using(var generator=new QRCodeGenerator())
            using(var data=generator.CreateQrCode(server.Url,QRCodeGenerator.ECCLevel.M))
            using(var qr=new PngByteQRCode(data))File.WriteAllBytes(phonePath,qr.GetGraphic(12));
            phoneImage=Place(panel,new ImageView{ResourceUrl=phonePath},487,185,576,576);
            var result=await Task.Run(server.Run).ConfigureAwait(false);
            jobs.Enqueue(()=>{
                if(expected!=version)return;
                photos=result;prefs.backdrop="";prefs.photo=0;ShowPhoto();Save();Home();notice.Text="Backgrounds saved on this TV.";
            });
        }catch{
            jobs.Enqueue(()=>{
                if(expected!=version)return;
                StopPhone();Menu(3);notice.Text="Could not receive photos. Check Wi-Fi and open a fresh code.";
            });
        }
    }
}
