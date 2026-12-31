# Clean Home on Samsung TV

Setup 1.2.0 offers automatic web variant selection and a web-only override. Model year and browser engine are estimates. Check reported firmware, signing and runtime on the exact TV. Missing capabilities stay unknown. A successful benchmark does not qualify an entire model family for automatic native installation.

| Feature | Web 1.8.0 | Native Lab 0.1.1 | Test boundary |
|---|---|---|---|
| Apps, dock, remote focus | Full launcher | Animated dock and app list, pins | [Same-scene benchmark](native.md) exercises isolated test apps |
| HDMI, Home and volume | Samsung APIs and configured Home mapping | TV viewer request, resume and media volume | Native switching, return and TV-wide volume need hardware tests |
| Photos | Import under Settings → Appearance | Backgrounds → Import backgrounds | Synthetic LAN tests with actual Go server, Chrome and .NET host |
| SmartThings | Personal token or private OAuth | Personal token or private OAuth, limited controls | Mock status, commands and renewal |
| Google Nest | Thermostat readings and supported fan timer | Thermostat readings | Simulated responses only |
| Home Assistant | Hub OAuth or long-lived token | Hub long-lived token | Hub required |
| Weather, news, stocks | Widgets and detail pages | Today menu with city lookup, forecast, feed summaries and daily prices | Host parser tests |
| Streaming search, widgets, Spotify, full Control Center | Web UI | Use the web launcher | Port pending |
| Preferences, TV credentials | Web app storage | Separate private data, secure storage when available | No cross-app migration |

## Run the preview

Install .NET 8 and configure a Samsung TV signing profile in Tizen Studio. From PowerShell run `native/launcher/build.ps1 -Profile YOUR_PROFILE -Tizen PATH_TO_TIZEN_CLI`. The signed TPK stays under native/launcher/bin/signed. Use the Samsung developer tools to install it separately on your registered test TV. Keep the web app installed and its Home mapping unchanged. To roll back, launch Clean Home and remove only Clean Home Native Lab. Never distribute certificates, signed personal builds or activation codes.

On one S90C running Tizen 9, an isolated signed WGT using the actual importer received three synthetic images from the Go transfer server. The server closed, the page reloaded, and all three hashes, decoded dimensions, catalog entries and rotation flag matched. The test stubbed wallpaper rendering. An isolated TPK using PhotoImport.cs also acknowledged three images. After the server shut down, a second process launch loaded and verified all three hashes. These checks cover app-private persistence on that TV. End-to-end remote entry, actual displayed rotation and a TV power cycle still need validation.

An instrumented Windows Setup build opened its native chooser twice, first selecting one photo and then adding two. A drop test included a 4K JPEG and rejected duplicates. The two web builds passed offline reload, cancellation, corrupted imports, lost acknowledgement, retry, reuse and clearing. In desktop Chrome with V8 old-space limits of 64, 128 and 256 MB and CPU slowdown factors of 4, 2 and 1, all six runs returned to the dock without script errors. Key handler p95 ranged from 1.5 to 5.3 ms. This measures JavaScript processing on the test PC only.

## Shared photo contract

Setup serves schema 1 with a transferId and ordered pictures containing id, sha256, size and name. Both clients authenticate requests and decrypt the manifest and JPEGs, validate hashes, stage a complete generation, switch the active album and acknowledge. Each stores its own copy. Import separately to test both. Confirm that a failed transfer retains the old album and that rotation survives a restart with Setup closed.

## Checks before enabling a model

Run both web builds, the NUI projects and provider tests in CI. After building the web bundles, run the Go installer tests with CLEANHOME_TEST_PRIVATE_IP set to the computer's own private IPv4 and Chrome and playwright-core installed. Repeat with CLEANHOME_IMPORT_HOST set to the absolute path of the compiled ImportHost.dll. Before promoting a model, verify signed installs, true cold start, physical remote response, HDMI return, background persistence, account revocation and rollback on that firmware. Neither test fixture measures actual panel presentation or full launcher performance.
