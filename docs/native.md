# Clean Home Bench 0.1.1

This standalone Tizen .NET NUI benchmark exercises a wallpaper, text and animated dock focus. Its package ID is `ClnBench01` and its app ID is `ClnBench01.Bench`. The installed web launcher keeps its own identity, data and Home mapping. The matching web test uses `ClnWebBn01.Bench` in package `ClnWebBn01`. Both tests declare internet access for optional local results reporting. By default neither sends results or connects to an account. The dock uses five packaged icons and two text tiles. Selecting a tile does not launch another app.

## Compatibility

Samsung lists [Tizen .NET support on smart TVs from Tizen 4.0](https://developer.samsung.com/smarttv/develop/specifications/general-specifications.html) and describes its [TV APIs](https://developer.samsung.com/smarttv/develop/api-references/tizen-net-api-references.html). This prototype compiles against the Tizen 5.0 reference assemblies (`tizen50`, API 5) to stay within the intended Tizen 5.5 and 9.0 API range. It uses managed code and the NUI runtime supplied by the device. No private native libraries are packaged.

Check the running firmware. The [S90C, including GQ55S90CATXZG](https://images.samsung.com/is/content/samsung/assets/de/pdf/promotions/Disclaimer_EM_2024_Public.pdf#page=41), belongs to the 2023 lineup. Samsung’s [model group chart](https://developer.samsung.com/smarttv/develop/specifications/tv-model-groups.html) lists Tizen 7.0 for that year. An upgraded device may report a later platform. A successful build alone cannot establish that a given retail TV accepts developer-signed TPKs or exposes the required NUI runtime. Check installation, startup, images, remote events and animation telemetry on each firmware.

## Build and sign

Use a .NET 8 SDK, NuGet access, Tizen Studio CLI, and an existing Samsung TV signing profile that includes your TV. The local build used .NET SDK 8.0.428. Run from the repository root in PowerShell.

```powershell
./native/build.ps1 -Profile SamsungTV -Tizen C:/tizen-studio/tools/ide/bin/tizen.bat
./native/web/build.ps1 -Profile SamsungTV -Tizen C:/tizen-studio/tools/ide/bin/tizen.bat
```

The script compiles the project, uses the named profile to sign another copy and checks its contents. Use **native/bin/signed/ClnBench01-0.1.1.tpk** and **native/bin/signed/Clean Web Bench.wgt** for deployment. Keep device-specific builds private. The intermediate TPK in the Release directory uses SDK test certificates. The script leaves the active profile and TV untouched.

With Developer Mode configured, use Tizen Studio’s Device Manager to connect the intended TV. Confirm the target and use the CLI when the screen can be interrupted. Substitute the target name reported by `sdb devices`.

```powershell
tizen install -n ClnBench01-0.1.1.tpk -t TARGET -- ./native/bin/signed
tizen run -p ClnBench01.Bench -t TARGET
```

If installation fails, record the returned error and check the profile, DUID and firmware support. Leave Clean Home installed. Remove just **Clean Home Bench** from Samsung Apps after testing.

## Observed results

Both signed benchmarks ran on the same Samsung S90C with Tizen 9.0. In the paired test the web run came first. Both apps started from a stopped process and completed all 48 steps. Times below are in milliseconds. Neither test runs the full launcher.

| Test | Completed | Sampled updates/s | Motion p95 | Longest gap | Scene setup | Wallpaper callback |
| --- | --- | --- | --- | --- | --- | --- |
| Web | 48/48 | 60.3 | 33.7 | 24.1 | 86.5 | 111.0 |
| NUI | 48/48 | 62.4 | 24.1 | 24.3 | 558.5 | 684.4 |
| NUI, earlier standalone run | 48/48 | 61.8 | 24.1 | 24.3 | 762.2 | 834.3 |

The paired NUI run began observable focus motion 9.6 ms sooner at the 95th percentile. The web scene took 472 ms less time to construct. The longest gaps were similar. Timing starts inside the application, from the first inline script in the web build and managed Main in NUI. Resource callback timing can differ across engines. Both tests sampled position changes, so values above 60 do not establish that the panel presented more than 60 frames per second. One paired run is insufficient to draw conclusions about the whole launcher or other TVs. Tizen 5.5 still needs physical testing.

The separate **Clean Home Native Lab** prototype installed and remained running on this TV during checks three and eight seconds after launch. Samsung’s API returned a false visibility flag for both the prototype and the resumed Clean Home web launcher. The launch result confirms process startup only. Visual output and remote operation still require confirmation.

## Optional automatic comparison

For TVs with restricted logs, run the temporary collector on a trusted LAN. Substitute the actual computer and TV IPv4 addresses for the documentation placeholders, then use the same port when building. Avoid exposing this port to the internet. This temporary HTTP connection is unencrypted.

```powershell
node native/listen.cjs PC_IP TV_IP 49836
```

In another PowerShell window, use the same build commands above and append `-Callback http://PC_IP:49836/bench` to each. Private packages go to **native/bin/private/signed**. The embedded endpoint includes the local computer address, so keep these packages out of releases. The listener binds to that computer address, accepts the specified TV address and fixed benchmark payload only, and expires after fifteen minutes. Stop it with Ctrl+C when finished.

A private test starts 1.8 seconds after scene setup. After 48 transitions it posts the engine name, completion status and aggregate metrics, then exits two seconds later. The payload omits account data, keys, IDs and device details. The normal launcher does not use this listener. Rebuild without the callback to run manually.

To check the web benchmark offline, install Chrome and make `playwright-core` available, then run `node native/web-test.cjs`. Its mock routes load local assets and intercept the results POST. Browser timings cannot substitute for TV measurements.

## Collect comparable measurements

1. Use the two benchmarks with their matching bundled wallpaper and seven tiles. Keep TV picture settings, resolution, refresh rate and remote consistent. Record the TV model, running firmware and whether each launch was from a stopped process or a resume.
2. Start the benchmark and wait for the wallpaper. Use **Left** and **Right** for individual moves. Press **OK** to run 48 transitions in alternating six-step sweeps. Press **OK** again to stop or **Back** to exit. Avoid remote input during the automatic run.
3. Repeat at least three times after a warm-up. Record the on-screen summary and review the `CleanBench` tag in Tizen Studio’s Log view if the device exposes application logs. Repeat from a stopped process to compare cold starts. Keep paused and incomplete runs separate.
4. For a direct web comparison, capture the same repeated movements on the same display. The benchmark excludes network refresh, live backgrounds, custom shaders and app discovery. A faster synthetic result cannot by itself justify replacing the launcher.

| Metric | Interpretation |
| --- | --- |
| `scene_ms` and `wallpaper_ms` | Milliseconds since managed Main began until scene construction and the wallpaper resource callback respectively. Check the resource status. Neither includes process creation or measures the first displayed frame. |
| `manual_first_motion_ms` | Remote key handling to the first observed change in the focus position. Includes polling delay and excludes remote transport and panel scanout. |
| `motion_p95_ms` | 95th percentile of automated move start to first observed motion for successful transitions. A value of −1 means there were no valid samples. |
| `sampled_fps` and `max_gap_ms` | Rate of distinct NUI position updates during motion and longest interval between observed changes. An 8 ms timer samples CurrentPosition during a 145 ms animation. This is a proxy for animation smoothness. Polling can miss frames or add overhead. Use a display capture or platform profiler for presented FPS. |
| `missed` | Trials that did not show motion and reach the intended position within the 215 ms sampling window. Investigate these alongside latency percentiles. |

## Compatibility plan for a future native launcher

Keep Setup as the owner of the install-time configuration. A future exporter could write a versioned JSON snapshot containing locale, region, app IDs in dock order, console port, widget IDs and wallpaper identifiers. Package images as relative assets and validate IDs and schema versions independently in both launchers. Preserve unknown fields for round trips and fall back safely for missing apps or images. Keep account grants separate from preference exports and require explicit sign-in for a new app identity.

The two packages cannot assume shared access to each other’s private storage. A migration would need an explicit, user-approved export and import for changes made only on the TV. Verify compatibility with fixtures from both web builds before offering migration. This benchmark shares only source assets and never reads or modifies launcher preferences.
