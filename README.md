# Clean Home for Samsung TVs

**Clean Home 1.9.0** puts your apps, HDMI inputs, news, weather and smart home on one screen. **Clean Home Setup 1.3.0** installs it from Windows, macOS or Linux. Once installation finishes, you can turn the computer off.

![Clean Home with a console shortcut, app dock, weather and market widget](docs/screenshots/home.jpg)

## Download Setup

| Computer | Download | Requirements |
| --- | --- | --- |
| Windows 10 or 11 | [Windows x64](https://github.com/obassn/Liquid-Tizen/releases/latest/download/CleanHomeSetup-Windows.exe) | Edge WebView2 |
| Mac | [Apple silicon](https://github.com/obassn/Liquid-Tizen/releases/latest/download/CleanHomeSetup-macOS-AppleSilicon.zip) · [Intel](https://github.com/obassn/Liquid-Tizen/releases/latest/download/CleanHomeSetup-macOS-Intel.zip) | Extract the app before opening it |
| Linux | [x64](https://github.com/obassn/Liquid-Tizen/releases/latest/download/CleanHomeSetup-Linux-x64) · [arm64](https://github.com/obassn/Liquid-Tizen/releases/latest/download/CleanHomeSetup-Linux-arm64) | GTK 3 and WebKitGTK 4.1. Give the downloaded file execute permission. |

[Release notes](https://github.com/obassn/Liquid-Tizen/releases/latest) · [SHA-256 checksums](https://github.com/obassn/Liquid-Tizen/releases/latest/download/SHA256SUMS.txt) · [TV controls and compatibility](docs/controls.md)

Windows builds are unsigned. The macOS apps have ad hoc signatures and are not notarized. Compare the file with the published checksum before running it.

> [!WARNING]
> Clean Home is independent of Samsung. Use it at your own risk. Changes to TV software can affect warranty coverage, services and stored data. Back up your settings and review each change. The authors accept no responsibility for damage or data loss.

## Install on your TV

1. Connect the TV and computer to the same trusted network. Open Setup, read the introduction and accept the risk if you want to proceed. Each new TV starts with that box unchecked.
2. Follow **Your TV** to enable Developer Mode on a standard retail TV. Enter the computer address shown by Setup and restart the TV when prompted. Select the discovered TV or enter its IP address.
3. Choose a name, icon, language, location and news sources. Photos and service connections are optional.
4. Sign in to Samsung for the TV certificate, then choose **Install**. Keep the computer connected until Clean Home opens. Setup picks the matching TV build automatically.
5. For later changes, select the saved TV in **Overview**. The Settings button checks for desktop updates. The TV card shows the installed launcher version separately.

![Setup overview with a saved TV and the installed launcher version](docs/screenshots/overview.png)

### Bring your own backgrounds

Install Clean Home 1.9.0 once using Setup 1.3.0 on the computer you want to use for uploads. This saves a separate connection for each TV. Keep the computer and TV on the same trusted private network.

**From your computer** open **Overview → Backgrounds**, drop your pictures or select files, then choose **Upload to TV**. Setup opens Clean Home if developer access is available. If it stays on another screen, open Clean Home yourself. There is no address or code to type during an automatic transfer.

**From your phone** leave Setup open, go to **Settings → Appearance → Upload from phone** on the TV and scan the QR code. Choose pictures in the phone browser, remove any unwanted previews, then upload. The session expires after five minutes. Phone uploads add pictures to the saved album. You can close Setup after the TV confirms.

![Glass Settings with Upload from phone selected](docs/screenshots/settings.jpg)

[Preview the phone dashboard](docs/screenshots/phone.png) or [see the desktop uploader](docs/screenshots/backgrounds.png). The dashboard runs locally. The phone-to-computer connection uses HTTP, so use trusted Wi-Fi. Setup stores a local copy and sends the album to the TV over an authenticated encrypted connection. Native Lab can serve the phone dashboard directly from the TV instead.

Albums hold up to 24 pictures. Setup supports JPEG, PNG and WebP up to 40 MB each. Photos are cropped to 1920 × 1080. Use **Settings → Appearance → Wallpaper rotation** to choose sources and timing. Playback works with the computer off.

If the computer’s LAN address changes, use **Troubleshooting → Start manual transfer** or refresh the installation once from that computer. Allow private network connections for Setup. Automatic delivery uses TCP 48627 and the phone dashboard uses 48628.

### Connect your smart home and Spotify

Open **Connections** during setup or **Overview → Connections** for a saved TV. In **Smart home**, choose one provider or leave the connection off.

To connect directly on the TV, open **Settings → TV & network → Smart home**. Choose SmartThings or Nest and enter your private service address and device key, or choose Home Assistant and enter its HTTPS address and a long-lived token from your profile. The launcher verifies access, saves the account using Web Crypto and IndexedDB and restarts. The TV needs secure storage support. **Forget TV connection** restores the Setup account. Revoke access at the provider too. A new Setup configuration can supersede a TV override.

**SmartThings · direct** works without a home server and supports timed TV power-off on compatible TVs. Open the [personal access tokens page](https://account.smartthings.com/tokens) and sign in with Samsung. Choose **Generate new token**, name it Clean Home and allow device listing, reading and control. Add location read access for rooms and scene read and execute access for scenes. Choose **Generate Token** and copy the value immediately. Paste it into **Personal access token** in Setup. New [personal access tokens](https://developer.smartthings.com/docs/getting-started/authorization-and-permissions) normally expire after 24 hours. Replace an expired token in Connections and apply the change to your TV.

**SmartThings or Google Nest · renewable access** requires your own [private HTTPS authorization service](oauth-service/README.md) and provider registration. In Connections select the private OAuth option, enter your service address, sign in through your browser, then paste the device key into Setup. Save the separate pairing code privately and enter it on the TV when opening Smart home. The TV sends commands directly to the provider. The service must stay online to renew access. Revoke a lost device at your service and pair again. SmartThings plan restrictions or fees may apply. Google Nest supports thermostat readings and a 15-minute fan timer on compatible devices. [General Google Home APIs](https://developers.home.google.com/apis) have no supported Tizen client.

**Home Assistant · renewable access** works with an existing Home Assistant server. Your computer can shut down after setup, but the server must stay online. Clean Home can switch lights, switches and fans, adjust supported light brightness and run scenes. The TV sleep timer requires the direct SmartThings connection.

1. Add your devices in Home Assistant under **Settings → Devices & services**. For SmartThings devices, add the SmartThings integration there first.
2. Enter the HTTPS address your TV and computer can reach, for example `https://home.example.org:8123`. Omit dashboard paths and query strings.
3. Choose **Sign in with Home Assistant**, approve access in your browser and return to Setup. Use a dedicated account. Setup stores the OAuth authorization in the system keyring and includes a refresh token in your private TV package.
4. Continue the wizard or choose **Apply & reinstall**. The TV refreshes its access directly with your server. To disconnect, revoke the grant in your Home Assistant profile and switch the provider to **Off** in Setup.

**Spotify** is independent of the smart home provider. Open the [Spotify developer dashboard](https://developer.spotify.com/dashboard) with your Premium account. Create or edit an app, choose Web API and Web Playback SDK if offered, and add `http://127.0.0.1:8795/callback` to **Redirect URIs**. Use **Copy URI** in Setup to avoid typing errors. Save the app, copy the **Client ID** from its settings, paste it into Setup and choose **Connect Spotify**. Approve access in the browser and return to Setup. Never paste the Client Secret.

Continue the wizard or choose **Apply & reinstall** on the saved TV.

![Optional services and browser sign-in in Connections](docs/screenshots/connections.png)

## Home, shortcuts and HDMI

| TV configuration | What to use |
| --- | --- |
| Stock Tizen 5.5 through 7.x | Setup installs the compatibility build. Use **Home & startup** to try pinning, Autorun Last App and resume tests where offered. |
| Stock Tizen 8 or later | Setup installs the newer build. Startup behavior still depends on the TV model and firmware. |
| Compatible Vetro service already running on the TV | Pair with the dashboard from Setup. Check the detected launcher and startup options, available switches and remote shortcuts. |

Samsung reserves the global Home button on stock firmware. A suspended launcher cannot reliably detect Smart Hub. The startup guide lets you record what happens after standby, cold start and HDMI use. Setup does not root the TV.

- **Home & startup** manages the Home action separately from power-on behavior on supported Vetro installations.
- **Remote buttons** lets you listen for a key, choose an installed app and confirm a shortcut. Reserved keys and advanced mappings stay protected.
- **Privacy**, **System** and **Debloat** show supported controls for viewing data, advertising, voice assistants, updates, background delivery, boot, performance, network access and optional apps. Blocking updates can prevent security fixes. Removing apps may erase data.
- **Settings → Console** selects the console and HDMI port. The dock shortcut asks Samsung’s TV viewer to open that input, even if the console is asleep. On compatible TVs you can also choose **Preview inside Clean Home** and return with **Back**.
- **Settings → About** shows the launcher version and local TV IP address. Clean Home checks the latest [GitHub release](https://github.com/obassn/Liquid-Tizen/releases/latest) on startup and shows a brief notice on Home when a newer TV app is available. You can also choose **Check for updates**. The TV checks directly over the internet. To install, open the latest Clean Home Setup on your computer, select the TV and choose **Update**.

![Remote capture and shortcut editor](docs/screenshots/remote.png)

## Use the launcher

Press **Down** from the dock to open All apps. Press **Up** from the first row to return. Use the pencil to edit the dock. Move across the right-side widgets and select one for details.

| Feature | How it works |
| --- | --- |
| Weather, news and markets | Choose a forecast day for hourly weather. Edit news sources by country and topic, read available articles with the remote and follow symbols in Stocks. |
| Where to Watch | Enter a movie or series, select a result and choose a provider. The TV queries JustWatch directly. A second search path handles some catalogue errors. If both fail, select **Results** to search in the TV browser. Region, subscription and provider support determine availability and whether a link opens the title or the app. |
| Smart home | The SmartThings panel shows favourites and scenes. Open the full page for more controls. Available devices depend on your selected provider. |
| Control Center | Open the sliders icon in the top bar. Adjust volume with Left and Right or drag the slider. Bluetooth, network settings and HDMI inputs share this panel. Scroll down to reach additional controls. |
| Brightness | **TV brightness** uses the display interface or a matched TV’s level control when exposed. **Home brightness** adjusts only Clean Home. Use the adjacent button to open Samsung settings for picture controls. |
| Sleep timer | Select **Sleep timer**, adjust the duration from 5 to 180 minutes with Left and Right and press OK. If Clean Home cannot identify this TV automatically, confirm its identity first. Check the name before starting. The button shows time remaining. Press OK again to cancel. |

![Control Center showing volume, brightness and the active sleep countdown](docs/screenshots/devices.jpg)

The countdown runs in Clean Home and sends the power-off request through SmartThings. It requires a working connection, valid token and a TV with switch control. Another app can suspend the launcher. Use Samsung’s built-in timer for those sessions.

Network features use the TV's internet connection. Service availability, provider changes and firmware network policies can limit them. Screenshots are from the Setup and launcher previews with example devices. Physical HDMI return, remote handling, display changes and power-off still need verification on each model.

### If the launcher feels slow

Try **Settings → Appearance → Visual effects → Smooth** and a still wallpaper. Compare the same sequence of dock movements, opening All apps and returning Home. The launcher now reuses wallpaper previews during overlapping requests, avoids reserving a graphics layer per library icon and updates volume without rebuilding the entire panel.

## Keep your signing keys

Setup keeps certificates, choices, imported images and credentials in the local configuration folder. Keep it private and backed up. Updates require the same author certificate. The signed TV package can contain your photos and service tokens. Do not share it. Removing a photo from the selection can leave its cached copy on the computer.

| System | Configuration folder |
| --- | --- |
| Windows | `%AppData%\CleanHomeSetup` |
| macOS | `~/Library/Application Support/CleanHomeSetup` |
| Linux | `~/.config/CleanHomeSetup` |

## Native development preview

Native Lab 0.4.0 adds a saved stock watchlist, session charts, an interactive price cursor and market news. The preview includes two-pane Settings, direct dock editing, a scrollable news reader and Control Center. It also adds adjustable smart lights and Spotify Connect controls. The [feature comparison and setup notes](docs/feature-parity.md) explain the supported controls, account requirements and remaining TV tests.

Setup checks the TV’s reported capabilities and keeps the compatible web launcher selected. The separate [C# NUI prototype and test matrix](docs/feature-parity.md) and [benchmark](docs/native.md) are for developers. The prototype has its own settings and does not replace your Home mapping.

## Build and test

Use Node.js 20 or newer and Go 1.26 or newer. Linux desktop builds also need the GTK 3 and WebKitGTK 4.1 development packages.

```sh
./build.sh app
node tools/runtime-test.cjs
node tools/preview.mjs
```

Run `./build.sh` for the host desktop package. The [release workflow](.github/workflows/release.yml) builds both TV targets and five desktop packages. The runtime tests simulate TV APIs without contacting any devices.

For a repeatable browser benchmark, install Chrome and make `playwright-core` available to Node. Run `node tools/perf.cjs` after building the launcher. It exercises both builds with 64, 128 and 256 MB V8 old-space budgets and software CPU throttling. These budgets constrain part of the JavaScript heap. They do not model total TV memory, GPU capacity or actual device frame rates.

Clean Home grew from [samsung-tv-unlock](https://github.com/DavidNgugi/samsung-tv-unlock). Certificate handling builds on [tizen-cert-cli](https://github.com/gifflet/tizen-cert-cli). See [Vetro](https://github.com/andrearicci93/vetro) and [third-party credits](THIRD-PARTY.md).
