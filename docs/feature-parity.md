# Clean Home on Samsung TV

Setup 1.4.0 offers automatic web variant selection and a web-only override. Model year and browser engine are estimates. Check reported firmware, signing and runtime on the exact TV. Missing capabilities stay unknown. A successful benchmark does not qualify an entire model family for automatic native installation.

| Feature | Web 1.9.1 | Native Lab 0.9.0 | Test boundary |
|---|---|---|---|
| Apps, dock, remote focus | Full launcher | Live dock editing, hide, pin, reset, configurable widgets and 15 or 18 tiles per page, nine dock apps plus console | Headless key tests. [Earlier benchmark](native.md) covers isolated apps |
| HDMI, Home and volume | Samsung APIs and configured Home mapping | TV viewer request, resume and media volume | Native switching, return and TV-wide volume need hardware tests |
| Photos | Automatic Setup and QR via Setup | Local QR server, provisioned Setup or manual import | Synthetic LAN tests with actual Go server, Chrome and .NET host |
| Wallpaper library | Daily, categories, favorites and animated themes | Shared 132 stills, daily photo and favorites | Network availability varies |
| SmartThings | Personal token or private OAuth | Personal token or private OAuth, switch and supported level controls | Mock status, commands and renewal |
| Google Nest | Thermostat readings and supported fan timer | Thermostat readings | Simulated responses only |
| Home Assistant | Hub OAuth or long-lived token | Hub long-lived token, switch and light levels | Hub required |
| Weather, news, stocks | Widgets and detail pages | Rotating widgets, hourly forecasts, live scene backgrounds, multi-source ticker, article reader and interactive stock charts | Host parser and weather navigation tests |
| Markets | Search, watchlist, news and charts | Up to 15 symbols, 11 ranges, four session filters and a scrollable article reader | Live Windows data tests, simulated remote navigation. TV rendering pending |
| Where to Watch | Search and provider launches | Title and region search with provider links | Parser fixtures only, deep links vary by provider |
| Control Center | Volume, brightness and timer | Sliders, sleep timer, inputs and shortcuts | No physical volume, brightness or power-off tests in this preview |
| Spotify | Connected playback controls | Spotify Connect remote with PKCE | Simulated OAuth, refresh, control and disconnect |
| Settings | Glass category layout | Two panes, ten categories, About with version and IP | Visual comparison on TV pending |
| Themes and migration | Web themes and preferences | Weather motion and a moving clock screensaver. Live artwork and preference migration remain incomplete | Keep the web app installed |
| Preferences, TV credentials | Web app storage | Separate private data, secure storage when available | No cross-app migration |

## Using Native Lab 0.9.0

- Choose **Widgets**, press Down to reach the pencil, then OK. Save applies your selection. Back discards the draft.
- Use **News → Edit news** to combine publishers. Choose **Done** within a topic and **Save changes** to apply the selection to Home and News.
- Open **Settings → Appearance → Screensaver** to preview the dimmed wallpaper and clock. The TV's own screensaver can take precedence. Spotify playback controls are still missing from this screen.
- In **Edit Home → Add or remove apps**, press OK to pin or unpin. Up from the first row selects the App Store. The store launch needs verification on Samsung firmware.
- Desktop tests cover layout geometry, widget order, news deduplication and simulated remote controls. Physical rendering and performance have not been verified for 0.9.0.

- In **Settings → Widgets → Stock watchlist**, search by company or symbol. Opening a result with available prices adds it to the rotating widgets. Choose a saved symbol to open or remove it. One symbol stays on the list.
- On a market widget, press OK to open the chart. Left and right change intervals from one minute to one year. Down switches between all hours, pre-market, regular trading and after-hours when the provider supplies session information. OK inspects individual bars. Up enters headlines, OK reads an article and Back returns to the chart. Prices may be delayed. The chart samples at most 110 columns while inspection retains individual bars.
- Run `dotnet run --project tools/today-tests` for offline tests. Set `CLEANHOME_MARKET_SMOKE=1` to also query the public Yahoo Finance endpoints for company search, intraday and historical index data and news. Live requests depend on provider availability and may be rate limited.
- Choose **Edit Home** and move left or right to select an app. Press OK on **Move app**, move the tile and press OK again. Removing a tile only hides it from Home. Restore the original order in **Settings → Apps & dock**.
- In **Smart home**, press OK to switch a supported device. Use left or right on a percentage and OK to apply the new level. The launcher checks the returned device state.
- **Control Center** tries the display API when one adjustable display is reported. **Home brightness** only dims the launcher. For the sleep timer, confirm the correct powered-on SmartThings TV. The timer cancels if the launcher pauses. The TV identity is checked again before sending a power-off command. Acceptance does not confirm shutdown.
- In **Settings → TV & network → Spotify**, use a Spotify developer client ID registered with the exact loopback redirect `http://127.0.0.1:8795/callback`. Never enter a client secret. This controls an existing Spotify Connect player. Allow for account restrictions and Premium requirements. The TV browser must return to the local listener while the app can process the callback. This flow still needs hardware validation.
- The news reader scrolls with up and down. Left and right change pages. Some publishers only expose summaries or require a browser or subscription.

## Run the preview

Install .NET 8 and configure a Samsung TV signing profile in Tizen Studio. From PowerShell run `native/launcher/build.ps1 -Profile YOUR_PROFILE -Tizen PATH_TO_TIZEN_CLI`. The signed TPK stays under native/launcher/bin/signed. Use the Samsung developer tools to install it separately on your registered test TV. Keep the web app installed and its Home mapping unchanged. To roll back, launch Clean Home and remove only Clean Home Native Lab. Never distribute certificates, signed personal builds or activation codes.

For automatic desktop delivery in Native Lab, pass -SetupTV with the exact saved TV name or ID to the signing script. The default profile source is CleanHomeSetup/tvs.json under ApplicationData. Override it with -SetupProfiles when necessary. Only the selected TV’s private upload connection is added to the signed package under bin/private/signed. Keep that file private. With Native Lab open choose **Troubleshooting → Upload to Native Lab** in Setup. This uses TCP 48629. Rebuild the private package when the TV is enrolled again. The standard build has no connection key.

The phone dashboard in **Settings → Appearance → Upload from phone** uses a five-minute local HTTP listener on the TV. Only use trusted home Wi-Fi. A mobile Chromium simulation verified two-photo uploads, invalid file and session handling and storage on a .NET host. The new native screens, TV listener, remote selection and one-click delivery still need hardware verification. Native uses translucent SVG surfaces and does not reproduce every web visual effect.

### Earlier importer checks

On one S90C running Tizen 9, an isolated signed WGT using the actual importer received three synthetic images from the Go transfer server. The server closed, the page reloaded, and all three hashes, decoded dimensions, catalog entries and rotation flag matched. The test stubbed wallpaper rendering. An isolated TPK using PhotoImport.cs also acknowledged three images. After the server shut down, a second process launch loaded and verified all three hashes. These checks cover app-private persistence on that TV. End-to-end remote entry, actual displayed rotation and a TV power cycle still need validation.

An instrumented Windows Setup build opened its native chooser twice, first selecting one photo and then adding two. A drop test included a 4K JPEG and rejected duplicates. The two web builds passed offline reload, cancellation, corrupted imports, lost acknowledgement, retry, reuse and clearing. In desktop Chrome with V8 old-space limits of 64, 128 and 256 MB and CPU slowdown factors of 4, 2 and 1, all six runs returned to the dock without script errors. Key handler p95 ranged from 1.5 to 5.3 ms. This measures JavaScript processing on the test PC only.

## Shared photo contract

Setup serves schema 1 with a transferId and ordered pictures containing id, sha256, size and name. Both clients authenticate requests and decrypt the manifest and JPEGs, validate hashes, stage a complete generation, switch the active album and acknowledge. Each stores its own copy. Import separately to test both. Confirm that a failed transfer retains the old album and that rotation survives a restart with Setup closed.

## Checks before enabling a model

Run both web builds, the NUI projects and provider tests in CI. After building the web bundles, run the Go installer tests with CLEANHOME_TEST_PRIVATE_IP set to the computer's own private IPv4 and Chrome and playwright-core installed. Repeat with CLEANHOME_IMPORT_HOST set to the absolute path of the compiled ImportHost.dll. Before promoting a model, verify signed installs, true cold start, physical remote response, HDMI return, background persistence, account revocation and rollback on that firmware. Neither test fixture measures actual panel presentation or full launcher performance.

## Weather and live themes in 0.5.0

Native weather includes seven day cards, six hour pages, sunrise and sunset, wind, humidity and selectable Open-Meteo models. Appearance offers clear glass, Aurora and Sunset, plus smooth or animated live themes. Reduced motion disables animation. Weather and scene rendering still need comparison on a TV.

Native Lab 0.6.0 adds world clocks and a countdown widget. Time zone availability depends on the TV runtime. The countdown runs while the launcher is active.

Native Lab 0.7.0 adds rotation by wallpaper collection in Appearance settings. Selecting a collection applies its first image if the current wallpaper is outside the collection.
