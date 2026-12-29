  // Direct SmartThings Web API. Used when CONFIG.smartthings.token is set, so no computer bridge is
  // needed. The device logic mirrors the optional bridge program; the transport is a token request
  // straight to api.smartthings.com. Written without optional chaining so the older TV build runs it.
  var ST_BASE = "https://api.smartthings.com";
  var ST_SENSITIVE = /lock|doorControl|valve|oven|cooktop|alarm|garageDoor|thermostat|heating|washer|dryer|robotCleaner|rangeHood|refrigerat/i;
  var stState = { meta: {}, devices: [], stamp: 0, rooms: {}, roomsAt: 0, scenes: [], pending: {} };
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
  // One request to the SmartThings cloud with the token. Rejects with .code on 401/403.
  function stApi(path, opts) {
    opts = opts || {};
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, opts.ms || 9000) : 0;
    var init = { method: opts.method || "GET", headers: { Authorization: "Bearer " + CONFIG.smartthings.token } };
    if (opts.body) { init.body = JSON.stringify(opts.body); init.headers["Content-Type"] = "application/json"; }
    if (ctrl) init.signal = ctrl.signal;
    return fetch(ST_BASE + path, init).then(function (res) {
      if (timer) clearTimeout(timer);
      if (res.status === 401 || res.status === 403) { var e = Error("denied"); e.code = res.status; throw e; }
      if (!res.ok) throw Error("HTTP " + res.status);
      if (res.status === 204) return {};
      return res.json();
    }, function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  // Merges a device's metadata with its live status and health into the shape stNormalize expects.
  function stBuildDevice(item) {
    return Promise.all([
      stApi("/v1/devices/" + item.deviceId + "/status", { ms: 6000 }).then(null, function () { return null; }),
      stApi("/v1/devices/" + item.deviceId + "/health", { ms: 5000 }).then(null, function () { return null; })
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
    if (Date.now() - stState.roomsAt < 600000) return Promise.resolve();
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
  async function stList() {
    var listed = await stApi("/v1/devices", { ms: 13000 });
    var items = (listed.items || []).filter(function (x) { return x.components && x.components.length; });
    stState.meta = {};
    for (var i = 0; i < items.length; i++) stState.meta[items[i].deviceId] = items[i];
    await stReadRooms(items);
    var devices = [], idx = 0;
    async function worker() {
      while (idx < items.length) {
        var item = items[idx++], norm = stNormalize(await stBuildDevice(item));
        if (norm) devices.push(norm);
      }
    }
    var workers = [];
    for (var w = 0; w < 6; w++) workers.push(worker());
    await Promise.all(workers);
    devices.sort(function (a, b) { return a.name.localeCompare(b.name); });
    stState.devices = devices; stState.stamp = Date.now();
    return devices;
  }
  async function stListScenes() {
    var r = await stApi("/v1/scenes", { ms: 9000 });
    stState.scenes = (r.items || []).filter(function (x) { return x.sceneId && x.sceneName; }).map(function (x) { return { id: x.sceneId, name: String(x.sceneName).slice(0, 40) }; });
    return stState.scenes;
  }
  async function stControl(id, type, value) {
    if (stState.pending[id]) return { error: "A change is already in progress." };
    stState.pending[id] = true;
    try {
      if (Date.now() - stState.stamp > 20000 || !stState.devices.length) await stList();
      var target = null, i;
      for (i = 0; i < stState.devices.length; i++) if (stState.devices[i].id === id) { target = stState.devices[i]; break; }
      if (!target || !target.controls.length) return { error: "Device offline or read only. Refresh to check." };
      var cmd;
      try { cmd = stCommandFor(target, type, value); } catch (e) { return { error: "This device does not support that change." }; }
      var reply = await stApi("/v1/devices/" + id + "/commands", { method: "POST", body: { commands: [cmd] }, ms: 9000 });
      if (reply && reply.results && reply.results.some(function (x) { return ["FAILED", "REJECTED", "ERROR"].indexOf(x.status) >= 0; })) return { error: "SmartThings rejected this change." };
      var meta = stState.meta[id], pauses = [250, 650, 1200];
      for (i = 0; i < pauses.length; i++) {
        await new Promise(function (res) { setTimeout(res, pauses[i]); });
        var actual = stNormalize(await stBuildDevice(meta));
        if (actual && actual.id === id) {
          actual.room = actual.room || target.room;
          if (stReached(actual, type, value)) {
            for (var j = 0; j < stState.devices.length; j++) if (stState.devices[j].id === id) stState.devices[j] = actual;
            return { device: actual, devices: stState.devices };
          }
        }
      }
      return { error: "Change not confirmed. Refresh to check the device." };
    } catch (err) {
      if (err && (err.code === 401 || err.code === 403)) return { error: "SmartThings access denied. Check the token permissions." };
      return { error: "No confirmation. Refresh to check the device." };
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
        stState.stamp = 0;
        return { scene: scene };
      }
      var type = payload.op === "set" ? payload.control : (typeof payload.op === "number" ? "level" : "power");
      var value = payload.op === "set" ? payload.value : payload.op;
      return await stControl(payload.id, type, value);
    } catch (err) {
      if (err && (err.code === 401 || err.code === 403)) return { error: "SmartThings access denied. Check the token permissions." };
      return { error: "SmartThings unavailable. Check the internet connection and token." };
    }
  }
