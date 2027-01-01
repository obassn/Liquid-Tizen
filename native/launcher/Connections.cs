using System;
using System.Threading;
using System.Threading.Tasks;
using System.Linq;

sealed partial class NativeHome
{
    Action<string> completing;
    string input="", alphabet;
    const string Chars="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.:/";
    bool hidden;
    int position;
    CancellationTokenSource cancel;
    void Enter(string prompt,string chars,bool mask,Action<string> finish){
        Begin(prompt,"");alphabet=chars;input="";position=0;hidden=mask;completing=finish;Keyboard();
    }
    void Keyboard(){
        subtitle.Text=(hidden?new string('•',Math.Min(40,input.Length)):input.Substring(Math.Max(input.Length-58,0)))+"    "+input.Length+" characters";
        for(int i=0;i<7;i++){
            int first=i*12;
            labels[i].Text="  "+string.Join("    ",Enumerable.Range(first,12).Where(k=>k<alphabet.Length+2)
                .Select(k=>{var t=k==alphabet.Length?"Delete":k==alphabet.Length+1?"Done":alphabet[k].ToString();
                    return k==position?"[ "+t+" ]":t;}));
            labels[i].TextColor=i==position/12?Tizen.NUI.Color.Black:Tizen.NUI.Color.White;
            labels[i].BackgroundColor=i==position/12?Tizen.NUI.Color.White:Tizen.NUI.Color.Transparent;
        }
    }
    void Type(string key,int dx,bool ok){
        int n=alphabet.Length;
        position=Math.Max(0,Math.Min(n+1,position+dx+(key=="Down"?12:key=="Up"?-12:0)));
        if(ok){
            if(position==n+1){
                if(input.Length==0)return;
                var text=input;var action=completing;completing=null;input="";
                action(text);return;
            }
            if(position==n){if(input.Length>0)input=input.Substring(0,input.Length-1);}
            else if(input.Length<2048)input+=alphabet[position];
        }
        Keyboard();
    }
    async void Import(string address,string code){
        Begin("Import backgrounds","Connecting to Setup…");Render();int v=version;
        var source=cancel=new CancellationTokenSource();
        try{
            var paths=await PhotoImport.ImportAsync(folder,address,code,
                message=>jobs.Enqueue(()=>{if(version==v)notice.Text=message;}),source.Token);
            jobs.Enqueue(()=>{photos=paths;prefs.backdrop="";prefs.photo=0;ShowPhoto();Save();if(version==v)Home();});
        }catch{jobs.Enqueue(()=>{if(version==v){Menu(3);notice.Text="Could not import. Check the code, network and free space.";}});}
        finally{jobs.Enqueue(()=>{if(cancel==source)cancel=null;source.Dispose();});}
    }
    void Connect(){
        deviceList=null;
        Begin("Smart home","Choose one provider. Use only a trusted HTTPS service. Back cancels.");
        Add("SmartThings    •    Private OAuth service",()=>Account("samsung"));
        Add("Google Nest    •    Thermostat readings",()=>Account("nest"));
        Add("Home Assistant    •    Existing hub",()=>Account("ha"));
        Add("SmartThings    •    Personal token (24 h)",()=>Account("st"));
        if(CloudDevices.Configured)Add("Forget local connection",()=>{
            Begin("Disconnect","Revoke access separately in your provider account.");
            Add("Keep connection",Home);
            Add("Forget on this TV",()=>{try{CloudDevices.Forget();Home();}catch{notice.Text="Could not remove the connection.";}});Render();
        });
        Render();
    }
    void Account(string provider){
        Action<string> next=origin=>Enter(provider=="ha"?"Long-lived access token":provider=="st"?"Personal access token":"Device key",Chars,true,token=>{
            try{
                bool saved=CloudDevices.Configure(provider,origin,token);
                notice.Text=saved?"Connection saved":"Session only. TV secure storage unavailable.";
                Devices();
            }catch{Connect();notice.Text="Check the service address and device key.";}
        });
        if(provider=="st")next("");else Enter("HTTPS server address",Chars,false,next);
    }
    System.Collections.Generic.List<CloudDevices.Device> deviceList;
    bool deviceBusy;
    int levelChoice=-1;
    bool DeviceKey(string key,int dx){
        if(page!="Smart home"||deviceList==null||line<1||line>deviceList.Count)return false;
        if(dx==0){
            if(levelChoice>=0&&(key=="Up"||key=="Down"))ShowDevices(line);
            return false;
        }
        var current=deviceList[line-1];
        if(!current.CanSwitch||current.Level<0)return false;
        if(!deviceBusy){
            levelChoice=Math.Max(1,Math.Min(100,(levelChoice<0?current.Level:levelChoice)+5*dx));
            entries[line]=current.Name+"     ‹   "+levelChoice+"%   ›";Render(line);
            subtitle.Text="OK applies this level.";
        }
        return true;
    }
    void ShowDevices(int at){
        actions.Clear();entries.Clear();levelChoice=-1;
        Add("Refresh",()=>Devices());
        foreach(var d in deviceList){
            Add(d.Name+"     "+d.Status+(d.Level>=0?"      ‹  "+d.Level+"%  ›":""),()=>{if(d.CanSwitch&&!deviceBusy)ChangeDevice(d);});
        }
        Add("Manage connection",()=>{deviceList=null;Connect();});
        subtitle.Text="OK switches a device. Use left and right to adjust available levels.";
        Render(at);
    }
    async void ChangeDevice(CloudDevices.Device target){
        var v=version;int spot=line,level=levelChoice;
        deviceBusy=true;subtitle.Text="Confirming change…";
        try{
            var actual=level<0?await CloudDevices.SetAsync(target,!target.On):await CloudDevices.SetLevelAsync(target,level);
            jobs.Enqueue(()=>{
                deviceBusy=false;
                if(version!=v)return;
                deviceList[spot-1]=actual;ShowDevices(line);
            });
        }catch{jobs.Enqueue(()=>{
            deviceBusy=false;if(v!=version)return;
            notice.Text="Change not confirmed. Refreshing devices.";Devices();
        });}
    }
    async void Devices(){
        deviceList=null;levelChoice=-1;
        if(!CloudDevices.Configured){Connect();return;}
        Begin("Smart home","Loading current states…");
        Render();int v=version;
        try{
            var devices=await CloudDevices.ListAsync();
            jobs.Enqueue(()=>{if(version==v){deviceList=devices;ShowDevices(0);}});
        }catch{jobs.Enqueue(()=>{if(v==version){
            subtitle.Text="Could not confirm state. Check access and refresh.";
            Add("Refresh",()=>Devices());Add("Manage connection",Connect);Render();
        }});}
    }
}
