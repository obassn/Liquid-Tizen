  // ---------------------------------------------------------------- actions
  function launch(app) {
    if (!app) return;
    if (!hasTizen()) {
      toast(app.name);
      return;
    }
    // Settings is a partial component that paints nothing on a plain launch;
    // the remote's Menu key (org.tizen.menu) is the real settings UI.
    var id = app.id === SETTINGS_APP ? "org.tizen.menu" : app.id;
    try {
      window.tizen.application.launch(id, function () { /* opened */ },
        function (err) {
          toast("Could not open " + app.name + ": " + (err && err.message ? err.message : "refused"));
        });
    } catch (e) {
      toast("Could not open " + app.name);
    }
  }

  function launchStore() {
    var ids = ["com.samsung.tv.store", "com.samsung.tv.coba.apps", "org.volt.apps"];
    if (!hasTizen()) { toast("App Store"); return; }
    function attempt(i) {
      if (i >= ids.length) { toast("Could not open the App Store"); return; }
      try {
        window.tizen.application.launch(ids[i], function () { /* opened */ },
          function () { attempt(i + 1); });
      } catch (e) {
        attempt(i + 1);
      }
    }
    attempt(0);
  }

  function toggleHome(app) {
    if (!app) return;
    if (blockedOnHome(app)) { toast("Not available for Home"); return; }
    var ids = store.dock.slice();
    var at = ids.indexOf(app.id);
    if (at >= 0) {
      ids.splice(at, 1);

    } else {
      if (ids.length >= MAX_DOCK) {
        toast("Home is full");
        return;
      }
      ids.push(app.id);

    }
    store.dock = ids;
    store.seeded = true;
    saveStore();
    state.dock = resolveDock(state.apps, ids);
    state.dockIndex=Math.max(0, Math.min(state.dockIndex,state.dock.length-1));
    var changed=el.grid.querySelectorAll(".tile")[state.gridIndex];
    if(changed)changed.classList.toggle("on-home",ids.indexOf(app.id)>=0);
    renderDock();
    paintFocus();
  }
