"use strict";

// Both the first install and a saved TV use the same provider instructions.
// Keep credentials out of the markup and all browser navigation URLs.
function connectionFields(wizard) {
  const tokenId=wizard?"sttoken":"estk", clientId=wizard?"client":"espi";
  const redirect=esc(data.spotifyRedirect);
  const external='<svg aria-hidden="true" class="symbol" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4 9 15M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"/></svg>';
  return `<div class="serviceList">
    <article class="service stService">
      <label class="serviceField" for="provider">Smart home</label>
      <select id="provider">
        <option value="st">SmartThings · personal token</option>
        <option value="samsung">SmartThings · private OAuth service</option>
        <option value="nest">Google Nest · private OAuth service</option>
        <option value="ha">Home Assistant · renewable access</option>
        <option disabled>Google Home · no Tizen API</option>
        <option value="none">Off</option>
      </select>
      <div id="cloudPanel" hidden>
        <h2 id="cloudName"></h2>
        <p id="cloudHelp"></p>
        <p>Use your own hosted Clean Home authorization service. It must stay online to renew access. Only use a server you trust. No PC or Home Assistant is needed after setup.</p>
        <label class="serviceField" for="cloudURL">Service HTTPS address</label>
        <input id="cloudURL" placeholder="https://login.example.org" autocomplete="off">
        <button id="cloudOpen" type="button">Open sign-in in browser</button>
        <p>Sign in as the service administrator, approve access and paste the device key shown after consent.</p>
        <label class="serviceField" for="deviceKey">Device key</label>
        <input type="password" id="deviceKey" autocomplete="off" spellcheck="false">
        <button type="button" id="sealKey">Create TV pairing code</button>
        <p id="cloudStatus" role="status"></p>
      </div>
      <div id="haPanel" hidden>
        <h2>Home Assistant</h2>
        <p>Use an always-on hub with HTTPS that your TV can reach. For ongoing SmartThings access, add SmartThings in the hub’s Settings → Devices &amp; services first. Hue and other compatible lights also work through the hub.</p>
        <label class="serviceField" for="haURL">Home Assistant address</label>
        <input id="haURL" placeholder="https://home.example.org:8123" autocomplete="off">
        <button id="haLogin" type="button">Sign in with Home Assistant</button>
        <p id="haStatus" role="status"></p>
        <p>Use your own trusted server and a dedicated account. Setup saves authorization in the system keyring and includes it in your private TV app. Revoke it from your Home Assistant profile.</p>
      </div>
      <div id="stPanel">
      <div class="serviceHead"><div><h2>SmartThings</h2><p>Control devices and scenes from your TV.</p></div>
        <button id="openSmart" type="button">Open SmartThings ${external}</button>
      </div>
      <details id="smartSteps">
        <summary>How to get a personal access token</summary>
        <ol class="guide">
          <li><b>Sign in with Samsung</b><p>Open SmartThings in your browser. Use the Samsung account that owns your devices and choose <strong>Generate new token</strong>.</p></li>
          <li><b>Choose access for Clean Home</b><p>Name the token Clean Home. Under Devices, allow list, read and execute. Allow Locations read for rooms. For scenes, allow Scenes read and execute.</p></li>
          <li><b>Generate and copy</b><p>Choose <strong>Generate Token</strong>. Copy the token before leaving the page. It appears only once. Return here and paste it into the field below.</p></li>
        </ol>
      </details>
      <label class="serviceField" for="${tokenId}">Personal access token</label>
      <input id="${tokenId}" type="password" autocomplete="off" spellcheck="false" placeholder="Paste your SmartThings token" aria-describedby="stLifetime">
      <p class="serviceNote" id="stLifetime">New tokens last 24 hours. For automatic renewal, use the private OAuth service or Home Assistant.</p>
      <p id="smartStatus" role="status"></p></div>
    </article>
    <article class="service spotifyService">
      <div class="serviceHead"><div><h2>Spotify</h2><p>Show and control playback with Spotify Premium.</p></div>
        <button type="button" id="openSpotify">Open Spotify dashboard ${external}</button>
      </div>
      <details id="spotifySteps">
        <summary>How to get a Client ID and connect</summary>
        <ol class="guide">
          <li><b>Sign in to Spotify for Developers</b><p>Open the dashboard with your Premium account. Choose <strong>Create app</strong> or open an existing app. Enter a name and description. If prompted, select Web API and Web Playback SDK.</p></li>
          <li><b>Add this exact redirect URI</b><p>Paste this address under <strong>Redirect URIs</strong>, add it to the list and save the app.</p>
            <div class="uriLine"><code id="spotifyURI">${redirect}</code><button type="button" id="copyURI">Copy URI</button></div>
            <p id="copyStatus" role="status"></p>
          </li>
          <li><b>Copy your Client ID</b><p>Open the app’s settings or Basic Information. Copy the <strong>Client ID</strong> and paste it below. Keep the Client Secret private.</p></li>
          <li><b>Approve access</b><p>Select <strong>Connect Spotify</strong> here, approve in your browser and come back when prompted. Setup retrieves the Spotify token automatically.</p></li>
        </ol>
      </details>
      <label class="serviceField" for="${clientId}">Client ID</label>
      <div class="clientLine">
        <input id="${clientId}" autocomplete="off" spellcheck="false" placeholder="Paste your 32-character Client ID">
        <button type="button" id="${wizard?"spotify":"xspot"}">Connect Spotify</button>
      </div>
      <p id="spotifyStatus" role="status"></p>
    </article>
  </div>`;
}

function bindConnections(model,wizard) {
  const token=$("#"+(wizard?"sttoken":"estk")), client=$("#"+(wizard?"client":"espi"));
  const connect=$("#"+(wizard?"spotify":"xspot")), status=$("#spotifyStatus");
  const smart=$("#smartSteps"), spotify=$("#spotifySteps");
  const changed=()=>{if(wizard)save()};
  const onFile=()=>!!model.spotifyId&&data.spotify&&model.spotifyId===data.spotifyClient;
  const provider=$("#provider"), address=$("#haURL"), login=$("#haLogin"), result=$("#haStatus");
  provider.value=model.provider||"st";
  address.value=model.haOrigin||"";
  function displayProvider(){
    const nest=provider.value==="nest";
    $("#cloudPanel").hidden=!nest&&provider.value!=="samsung";
    $("#cloudName").textContent=nest?"Google Nest":"SmartThings";
    $("#cloudHelp").textContent=nest?"Requires Google Device Access and a registered OAuth client. Supports thermostat readings and compatible fan timers. Other Google Home devices are unavailable.":"Requires a registered SmartThings API Access App with a public HTTPS callback and the appropriate API plan.";
    $("#cloudStatus").textContent=model.cloudRef&&model.cloudType===provider.value?"Paired in Setup. If you lost the TV code, create a new one.":"";
    $("#deviceKey").value="";
    $("#stPanel").hidden=provider.value!=="st";
    $("#haPanel").hidden=provider.value!=="ha";
    result.textContent=model.haRef?"Connected. Apply your changes to install on the TV.":"Approve access in your browser and return here.";
  }
  displayProvider();
  $("#cloudOpen").onclick=async()=>{
    try{
      const url=new URL($("#cloudURL").value.trim());
      if(url.protocol!=="https:"||url.username||url.password||url.href!==url.origin+"/")throw Error();
      await api("link",{q:url.origin+"/connect"});
    }catch(e){$("#cloudStatus").textContent="Enter just the HTTPS address of your private service."}
  };
  $("#sealKey").onclick=async()=>{
    const chosen=provider.value;
    try{
      const v=await api("cloud-login",{cloud:{provider:chosen,origin:$("#cloudURL").value.trim(),device:$("#deviceKey").value.trim()}});
      if(provider.value!==chosen)return;
      model.cloudRef=v.ref;model.cloudType=chosen;
      $("#deviceKey").value="";
      $("#cloudStatus").textContent="Save this private code now. After installation, open Smart home on your TV and enter "+v.pair.match(/.{4}/g).join("-")+".";
      changed();
    }catch(e){$("#cloudStatus").textContent=e.message}
  };
  provider.onchange=()=>{model.provider=provider.value;displayProvider();changed()};
  address.oninput=()=>{model.haRef="";model.haOrigin=address.value.trim();displayProvider();changed()};
  login.onclick=async()=>{
    const wait=byId("spotifyWait"),stop=byId("stopSpotify"),heading=byId("spotifyWaitHeading"),ctrl=new AbortController();
    const previous=heading.textContent;
    heading.textContent="Sign in to Home Assistant";
    byId("spotifyWaitText").textContent="Approve access in your browser and return here.";
    stop.disabled=false;stop.onclick=()=>ctrl.abort();
    wait.oncancel=e=>{e.preventDefault();ctrl.abort()};
    wait.showModal();
    login.disabled=address.disabled=provider.disabled=true;
    result.textContent="Waiting for approval in your browser…";
    try{
      const data=await api("home-assistant",{q:address.value.trim()},ctrl.signal);
      if(!login.isConnected)return;
      model.haOrigin=address.value=data.origin;model.haRef=data.ref;model.provider="ha";displayProvider();changed();
    }catch(e){result.textContent=ctrl.signal.aborted?"Sign-in cancelled.":e.message}
    finally{wait.close();heading.textContent=previous;login.disabled=address.disabled=provider.disabled=false}
  };
  token.value=model.smartToken||"";
  client.value=model.spotifyId||"";
  token.onfocus=()=>token.select();
  token.oninput=()=>{
    model.smartToken=token.value.trim();
    $("#smartStatus").textContent=model.smartToken?(wizard?"Continue to include this token in the TV installation.":"Select Apply & reinstall to send this token to the TV."):"";
    changed();
  };
  function clientState(){
    connect.textContent=onFile()?"Reconnect Spotify":"Connect Spotify";
    status.className=onFile()?"state-ok":"";
    status.textContent=onFile()?"Spotify connected.":model.spotifyId?"Choose Connect Spotify to approve access in your browser.":"";
  }
  clientState();
  client.oninput=()=>{model.spotifyId=client.value.trim();clientState();changed()};
  for(const [button,guide,other,url,output] of [
    [$("#openSmart"),smart,spotify,"https://account.smartthings.com/tokens",$("#smartStatus")],
    [$("#openSpotify"),spotify,smart,"https://developer.spotify.com/dashboard",status]
  ]){
    guide.ontoggle=()=>{
      if(guide.open){other.open=false;guide.closest("article").scrollIntoView({block:"start"})}
    };
    button.onclick=async()=>{
      guide.open=true;
      try{await api("link",{q:url})}
      catch(e){output.className="state-bad";output.textContent="Open "+url+" in your browser to continue."}
    };
  }
  $("#copyURI").onclick=async()=>{
    const uri=$("#spotifyURI"),note=$("#copyStatus");
    try{
      if(window.runtime?.ClipboardSetText)await window.runtime.ClipboardSetText(uri.textContent);
      else await navigator.clipboard.writeText(uri.textContent);
      note.textContent="Copied. Paste into Redirect URIs in Spotify.";
    }catch(e){
      const range=document.createRange();range.selectNodeContents(uri);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
      note.textContent="Address selected. Press Ctrl+C or ⌘C to copy.";
    }
  };
  connect.onclick=async()=>{
    if(changing)return;
    const id=model.spotifyId||"";
    if(!/^[a-f0-9]{32}$/.test(id)){
      status.className="state-bad";status.textContent="Paste the 32-character Client ID from your Spotify app settings.";
      spotify.open=true;client.focus();return;
    }
    const modal=byId("spotifyWait"),stop=byId("stopSpotify"),message=byId("spotifyWaitText");
    changing=true;connect.disabled=true;stop.disabled=true;
    message.textContent="Approve access in your browser, then return here. Setup will finish automatically.";
    modal.showModal();
    modal.oncancel=e=>{e.preventDefault();if(!stop.disabled)stop.click()};
    stop.onclick=async()=>{
      stop.disabled=true;
      try{await api("spotify-cancel",{})}
      catch(e){message.textContent=e.message;stop.disabled=false}
    };
    try{
      if(wizard)await saveNow();
      await api("spotify",{client:id});
      stop.disabled=false;
      const result=await follow(job=>{if(job.text)message.textContent=job.text});
      if(result.error)throw Error(result.error);
      if(result.kind!=="spotify")throw Error("Could not confirm Spotify sign-in. Please try again.");
      data.spotify=true;data.spotifyClient=id;spotify.open=false;
      clientState();
      status.textContent+=wizard?" Continue to include Spotify on the TV.":" Select Apply & reinstall to update the TV.";
    }catch(e){
      status.className="state-bad";status.textContent=e.message;
    }finally{
      changing=false;connect.disabled=false;modal.close();status.scrollIntoView({block:"nearest"});
    }
  };
}
