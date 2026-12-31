  // Direct requests use the credential supplied on the TV or during Setup.
  var ST_BASE = "https://api.smartthings.com";
  var ST_SENSITIVE = /lock|doorControl|valve|oven|cooktop|alarm|garageDoor|thermostat|heating|washer|dryer|robotCleaner|rangeHood|refrigerat/i;
  var stState = { meta: {}, devices: [], rooms: {}, roomsAt: 0, scenes: [], pending: {} };
  function stNum(v) { return typeof v === "number" && isFinite(v); }
  function stTexts(v) { return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string"; }).slice(0, 12) : []; }

  // What the TV may show and change, read from the capabilities of the device itself.
  function stControlsOf(caps, val) {
    var list = [], add = function (type, data) { data.type = type; list.push(data); };
    if (["on", "off"].indexOf(val("switch", "switch")) >= 0) add("power", { value: val("switch", "switch") });
    if (stNum(val("switchLevel", "level"))) add("level", { value: val("switchLevel", "level"), min: 1, max: 100, step: 5 });
    if (caps.colorControl) add("color", { hue: stNum(val("colorControl", "hue")) ? val("colorControl", "hue") : 0, saturation: stNum(val("colorControl", "saturation")) ? val("colorControl", "saturation") : 0 });
    if (caps.colorTemperature) {
      var range = val("colorTemperature", "colorTemperatureRange") || {};
      var min = stNum(range.minimum) ? range.minimum : 2200, max = stNum(range.maximum) ? range.maximum : 6500;
      add("white", { value: stNum(val("colorTemperature", "colorTemperature")) ? val("colorTemperature", "colorTemperature") : min, min: min, max: max, step: Math.max(50, Math.round((max - min) / 20 / 50) * 50) });
    }
    if (stNum(val("audioVolume", "volume"))) add("volume", { value: val("audioVolume", "volume"), min: 0, max: 100, step: 2 });
    if (["muted", "unmuted"].indexOf(val("audioMute", "mute")) >= 0) add("mute", { value: val("audioMute", "mute") });
    if (caps.mediaPlayback) {
      var can = stTexts(val("mediaPlayback", "supportedPlaybackCommands")).filter(function (x) { return ["play", "pause", "stop", "rewind", "fastForward"].indexOf(x) >= 0; });
      add("playback", { value: val("mediaPlayback", "playbackStatus") || "", options: can.length ? can : ["play", "pause", "stop"] });
    }
    var map = val("samsungvd.mediaInputSource", "supportedInputSourcesMap");
    if (Array.isArray(map) && map.length) add("input", { vd: true, value: val("samsungvd.mediaInputSource", "inputSource") || "", options: map.slice(0, 12).map(function (x) { return { id: String(x.id), name: String(x.name || x.id) }; }) });
    else if (stTexts(val("mediaInputSource", "supportedInputSources")).length) add("input", { value: val("mediaInputSource", "inputSource") || "", options: stTexts(val("mediaInputSource", "supportedInputSources")).map(function (x) { return { id: x, name: x }; }) });
    if (caps.windowShade) add("shade", { value: val("windowShade", "windowShade") || "", options: ["open", "pause", "close"] });
    if (stNum(val("windowShadeLevel", "shadeLevel"))) add("shadeLevel", { value: val("windowShadeLevel", "shadeLevel"), min: 0, max: 100, step: 10 });
    if (stNum(val("fanSpeed", "fanSpeed"))) add("fan", { value: val("fanSpeed", "fanSpeed"), min: 0, max: 4, step: 1 });
    if (caps.airConditionerMode) {
      add("mode", { value: val("airConditionerMode", "airConditionerMode") || "", options: stTexts(val("airConditionerMode", "supportedAcModes")).map(function (x) { return { id: x, name: x }; }) });
      var wind = stTexts(val("airConditionerFanMode", "supportedAcFanModes"));
      if (wind.length) add("wind", { value: val("airConditionerFanMode", "fanMode") || "", options: wind.map(function (x) { return { id: x, name: x }; }) });
      if (stNum(val("thermostatCoolingSetpoint", "coolingSetpoint"))) add("cool", { value: val("thermostatCoolingSetpoint", "coolingSetpoint"), min: 16, max: 30, step: 1 });
    }
    return list;
  }
  function stNormalize(d) {
    var m = null, i;
    for (i = 0; i < (d.components || []).length; i++) if (d.components[i].id === "main") { m = d.components[i]; break; }
    if (!m) return null;
    var caps = {};
    for (i = 0; i < m.capabilities.length; i++) caps[m.capabilities[i].id] = m.capabilities[i].status || {};
    var val = function (c, a) { return caps[c] && caps[c][a] ? caps[c][a].value : undefined; };
    var kind = (m.categories && m.categories[0] && m.categories[0].name) || d.deviceTypeName || "Device";
    var state = val("switch", "switch"), level = val("switchLevel", "level");
    var offline = !!(d.healthState && d.healthState.state === "OFFLINE");
    var info = [];
    var rows = [["temperatureMeasurement", "temperature", "\u00b0"], ["relativeHumidityMeasurement", "humidity", "% humidity"], ["contactSensor", "contact", ""], ["motionSensor", "motion", ""], ["lock", "lock", ""], ["battery", "battery", "% battery"], ["powerMeter", "power", " W"], ["waterSensor", "water", ""]];
    for (i = 0; i < rows.length; i++) {
      var c = rows[i][0], a = rows[i][1], u = rows[i][2], v = val(c, a);
      if (v != null) info.push(String(v) + u + (c === "temperatureMeasurement" ? ((caps[c][a] && caps[c][a].unit) || "C") : ""));
    }
    var cooler = !!caps.airConditionerMode;
    var sensitive = Object.keys(caps).some(function (k) { return ST_SENSITIVE.test(cooler ? k.replace(/thermostat/i, "") : k); });
    var controls = (offline || sensitive) ? [] : stControlsOf(caps, val);
    var available = controls.some(function (x) { return x.type === "power"; });
    return { id: d.deviceId, name: String(d.label || d.name).slice(0, 65), kind: kind, room: d.roomName || "", info: info.join(" \u00b7 "), state: offline ? "Offline" : (state || ""), level: stNum(level) ? level : null, can: available, dim: available && stNum(level) && /light|bulb|dimmer/i.test(kind), controls: controls };
  }
  function stCommandFor(d, type, value) {
    var c = null, i;
    for (i = 0; d && d.controls && i < d.controls.length; i++) if (d.controls[i].type === type) { c = d.controls[i]; break; }
    if (!c) throw Error("Unsupported");
    var main = function (capability, command) { var args = Array.prototype.slice.call(arguments, 2); return { component: "main", capability: capability, command: command, arguments: args }; };
    var within = function (min, max) { if (!stNum(value) || value < min || value > max) throw Error("Out of range"); return Math.round(value); };
    var option = function () { var ids = c.options.map(function (x) { return typeof x === "string" ? x : x.id; }); if (ids.indexOf(value) < 0) throw Error("Unsupported"); return value; };
    switch (type) {
      case "power": if (value !== "on" && value !== "off") throw Error("Unsupported"); return main("switch", value);
      case "level": return main("switchLevel", "setLevel", within(1, 100));
      case "color":
        if (!value || ![value.hue, value.saturation].every(function (v) { return stNum(v) && v >= 0 && v <= 100; })) throw Error("Out of range");
        return main("colorControl", "setColor", { hue: value.hue, saturation: value.saturation });
      case "white": return main("colorTemperature", "setColorTemperature", within(c.min, c.max));
      case "volume": return main("audioVolume", "setVolume", within(0, 100));
      case "mute": if (value !== "muted" && value !== "unmuted") throw Error("Unsupported"); return main("audioMute", value === "muted" ? "mute" : "unmute");
      case "playback": return main("mediaPlayback", option());
      case "input": option(); return main(c.vd ? "samsungvd.mediaInputSource" : "mediaInputSource", "setInputSource", value);
      case "shade": return main("windowShade", option());
      case "shadeLevel": return main("windowShadeLevel", "setShadeLevel", within(0, 100));
      case "fan": return main("fanSpeed", "setFanSpeed", within(0, 4));
      case "mode": return main("airConditionerMode", "setAirConditionerMode", option());
      case "wind": return main("airConditionerFanMode", "setFanMode", option());
      case "cool": return main("thermostatCoolingSetpoint", "setCoolingSetpoint", within(c.min, c.max));
    }
    throw Error("Unsupported");
  }
  function stReached(d, type, value) {
    var c = null, i;
    for (i = 0; i < d.controls.length; i++) if (d.controls[i].type === type) { c = d.controls[i]; break; }
    if (!c) return false;
    if (type === "color") return Math.abs(c.hue - value.hue) <= 2 && Math.abs(c.saturation - value.saturation) <= 2;
    if (type === "playback" || type === "shade") return true;
    if (type === "white") return Math.abs(c.value - value) <= 100;
    return c.value === value;
  }
  function stError(e){
    if(e?.code==="pair")return "Open Settings → TV & network → Smart home to pair.";
    if(e?.code==="storage")return "This TV cannot store secure connections.";
    if(CONFIG.smartthings?.direct&&e?.code===401)return "Access expired. Reconnect in Settings → TV & network → Smart home.";
    if(CONFIG.smartthings?.sealed&&e?.code===401)return "Authorization revoked. Reconnect in Setup.";
    if(CONFIG.smartthings?.provider==="nest")return "Check Google Nest permissions and connectivity.";
    if(CONFIG.smartthings?.provider==="ha"){
      if(e?.code===401||e?.code===403)return "Home Assistant denied access. Sign in again in Setup → Connections.";
      if(e?.code===404)return "Entity removed. Refresh the device list.";
      return "Could not reach Home Assistant. Check the server and connection.";
    }
    if(e&&e.code===401)return "SmartThings token expired. Update it in Setup → Connections.";
    if(e&&e.code===403)return "Check permission to read and control devices in SmartThings.";
    if(e&&e.code===404)return "This device was removed. Refresh the device list.";
    if(e&&e.code===429)return "SmartThings is busy. Wait a minute before refreshing.";
    return "SmartThings did not confirm the change. Check the connection and refresh.";
  }
  async function stApi(path,opts){
    opts=opts||{};
    if(!/^\/v1\//.test(path))throw Error("Invalid SmartThings path");
    if(CONFIG.smartthings?.provider==="ha")return haRequest(path,opts);
    if(CONFIG.smartthings?.provider==="nest")return nestRequest(path,opts);
    if(CONFIG.smartthings?.provider==="samsung")return cloudAPI(path,opts);
    var ctrl=new AbortController(),timer=setTimeout(function(){ctrl.abort();},opts.ms||9000);
    try{
      var init={method:opts.method||"GET",cache:"no-store",redirect:"error",credentials:"omit",headers:{Authorization:"Bearer "+(opts.token||CONFIG.smartthings.token)},signal:ctrl.signal};
      if(opts.body){init.body=JSON.stringify(opts.body);init.headers["Content-Type"]="application/json";}
      var res=await fetch(ST_BASE+path,init);
      if(!res.ok){var e=Error("SmartThings HTTP "+res.status);e.code=res.status;throw e;}
      return res.status===204?{}:await res.json();
    }finally{clearTimeout(timer);}
  }
  async function stPages(path){
    var all=[],seen=new Set();
    while(path){
      if(seen.has(path)||seen.size>=40)throw Error("Incomplete SmartThings list");
      seen.add(path);
      var page=await stApi(path,{ms:13000});
      if(!Array.isArray(page.items))throw Error("Incomplete SmartThings list");
      all=all.concat(page.items);
      var next=page._links?.next?.href||page.links?.next?.href;
      if(!next)break;
      var url=new URL(next,ST_BASE+path);
      if(url.origin!==ST_BASE||url.pathname!==path.split("?")[0])throw Error("Invalid SmartThings page");
      path=url.pathname+url.search;
    }
    return all;
  }
  // Merges a device's metadata with its live status and health into the shape stNormalize expects.
  function stBuildDevice(item,fast) {
    return Promise.all([
      stApi("/v1/devices/" + item.deviceId + "/status", { ms: 5500 }),
      fast?null:stApi("/v1/devices/" + item.deviceId + "/health", { ms: 5000 }).then(null, function () { return null; })
    ]).then(function (r) {
      var status = r[0], health = r[1];
      var comps = (item.components || []).map(function (comp) {
        var caps = (comp.capabilities || []).map(function (cap) {
          var st = (status && status.components && status.components[comp.id]) ? status.components[comp.id][cap.id] : null;
          return { id: cap.id, status: st || {} };
        });
        return { id: comp.id, capabilities: caps, categories: comp.categories };
      });
      return { deviceId: item.deviceId, label: item.label, name: item.name, deviceTypeName: item.deviceTypeName, roomId: item.roomId, roomName: stState.rooms[item.roomId] || "", components: comps, healthState: health ? { state: health.state } : null };
    });
  }
  function stReadRooms(items) {
    if (Date.now() - stState.roomsAt < 90000) return Promise.resolve();
    stState.roomsAt = Date.now();
    var locs = [], i;
    for (i = 0; i < items.length && locs.length < 4; i++) { var l = items[i].locationId; if (l && locs.indexOf(l) < 0) locs.push(l); }
    return Promise.all(locs.map(function (id) {
      return stApi("/v1/locations/" + id + "/rooms", { ms: 4000 }).then(function (x) { return x.items || []; }, function () { return []; });
    })).then(function (lists) {
      var rooms = {}, j, k;
      for (j = 0; j < lists.length; j++) for (k = 0; k < lists[j].length; k++) rooms[lists[j][k].roomId] = lists[j][k].name;
      stState.rooms = rooms;
    }, function () { stState.roomsAt = Date.now() - 570000; });
  }
  async function stList(){
    var generation=stEpoch,listed=await stPages("/v1/devices"),meta={};
    if(generation!==stEpoch)throw Error("Account or devices changed");
    listed.forEach(item=>{if(item.deviceId&&item.components?.length)meta[item.deviceId]=item;});
    var items=Object.values(meta),idx=0,live=[],denied=null;
    var rooms=stReadRooms(items);
    async function worker(){
      while(idx<items.length&&!denied&&generation===stEpoch){
        var item=items[idx++],id=item.deviceId;
        try{
          var d=stNormalize(await stBuildDevice(item));
          if(d)live.push(d);
        }catch(e){
          if(e.code===404){delete meta[id];continue;}
          if(e.code===401||e.code===429){denied=e;return;}
          live.push({id:id,name:item.label||item.name||id,room:stState.rooms[item.roomId]||"",kind:item.deviceTypeName||"Device",state:"Unavailable",can:false,controls:[]});
        }
      }
    }
    await Promise.all([rooms,worker(),worker(),worker(),worker()]);
    if(generation!==stEpoch)throw Error("Account or devices changed");
    live.forEach(d=>{d.room=stState.rooms[meta[d.id].roomId]||"";});
    if(denied)throw denied;
    live.sort((a,b)=>a.name.localeCompare(b.name));
    if(generation===stEpoch){stState.meta=meta;stState.devices=live;}
    return live;
  }
  async function stListScenes() {
    var r = {items:await stPages("/v1/scenes")};
    stState.scenes = (r.items || []).filter(function (x) { return x.sceneId && x.sceneName; }).map(function (x) { return { id: x.sceneId, name: String(x.sceneName).slice(0, 40) }; });
    return stState.scenes;
  }
  async function stControl(id, type, value) {
    if (stState.pending[id]) return { error: "A change is already in progress." };
    stState.pending[id] = true;
    try {
      if (!stState.meta[id]) await stList();
      var target = null, i;
      for (i = 0; i < stState.devices.length; i++) if (stState.devices[i].id === id) { target = stState.devices[i]; break; }
      if (!target || !target.controls.length) return { error: "Device offline or read only. Refresh to check." };
      var cmd;
      try { cmd = stCommandFor(target, type, value); } catch (e) { return { error: "This device does not support that change." }; }
      var reply = await stApi("/v1/devices/" + id + "/commands", { method: "POST", body: { commands: [cmd] }, ms: 9000 });
      if (reply?.results?.some(x=>/fail|reject|error|denied/i.test(x.status))) return { error: "Device rejected this change." };
      var meta = stState.meta[id], pauses = [120, 450, 900, 1700], lastActual;
      for (i = 0; i < pauses.length; i++) {
        await new Promise(function (res) { setTimeout(res, pauses[i]); });
        if(stState.meta[id]!==meta)return {error:"Device changed. Refresh to check."};
        var actual;
        try{actual=stNormalize(await stBuildDevice(meta,true));}
        catch(e){if(e.code||i===pauses.length-1)throw e;continue;}
        if (actual && actual.id === id && stState.meta[id]===meta) {
          actual.room = actual.room || target.room;
          lastActual=actual;
          if (stReached(actual, type, value)) {
            for (var j = 0; j < stState.devices.length; j++) if (stState.devices[j].id === id) stState.devices[j] = actual;
            return { device: actual, devices: stState.devices };
          }
        }
      }
      if(lastActual)stState.devices=stState.devices.map(d=>d.id===id?lastActual:d);
      return { error: "Change not confirmed. Refresh to check the device.",device:lastActual };
    } catch (err) {
      return {error:stError(err),code:err?.code};
    } finally { delete stState.pending[id]; }
  }
  async function stDirect(payload) {
    try {
      if (payload.op === "list") return { devices: await stList(), version: 2 };
      if (payload.op === "scenes") return { scenes: await stListScenes() };
      if (typeof payload.id !== "string") return { error: "Invalid device." };
      if (payload.op === "scene") {
        if (!stState.scenes.length) await stListScenes();
        var scene = null, i;
        for (i = 0; i < stState.scenes.length; i++) if (stState.scenes[i].id === payload.id) { scene = stState.scenes[i]; break; }
        if (!scene) return { error: "This scene no longer exists." };
        await stApi("/v1/scenes/" + scene.id + "/execute", { method: "POST", ms: 9000 });
        return { scene: scene };
      }
      var type = payload.op === "set" ? payload.control : (typeof payload.op === "number" ? "level" : "power");
      var value = payload.op === "set" ? payload.value : payload.op;
      return await stControl(payload.id, type, value);
    } catch (err) {
      return {error:stError(err),code:err?.code};

    }
  }
