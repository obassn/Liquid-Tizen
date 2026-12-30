# Clean Home for Samsung TVs

**Clean Home 1.7.0** puts your apps, HDMI inputs, news, weather and smart home on one screen. **Clean Home Setup 1.1.0** installs it from Windows, macOS or Linux. Once installation finishes, you can turn the computer off.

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

Open **Overview → Backgrounds** or **Name and look** during installation. Drop images onto the panel or choose files from disk. Setup accepts up to 24 JPEG, PNG or WebP images, up to 40 MB each. It center-crops them to 1920 × 1080 and packages the resulting JPEGs with the launcher. **Apply to TV** signs and reinstalls the app. Remove an image with **×** and apply again to remove it from the TV package.

One photo becomes the wallpaper. A new set of two or more starts rotating automatically. In the TV wallpaper settings, select **My photos**, adjust **Change every** or turn off **Auto-rotate**. The photos work offline.

![Choosing personal backgrounds and applying them to a TV](docs/screenshots/backgrounds.png)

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
- **Settings → Console** on the TV selects the console and port. Wake the console first. Try **HDMI inside Clean Home** for full-screen video with **Back** to return on compatible models. If the TV cannot select the source, use its source picker. Turn off this option for normal input switching.

![Remote capture and shortcut editor](docs/screenshots/remote.png)

## Use the launcher

Press **Down** from the dock to open All apps. Press **Up** from the first row to return. Use the pencil to edit the dock. Move across the right-side widgets and select one for details.

| Feature | How it works |
| --- | --- |
| Weather, news and markets | Choose a forecast day for hourly weather. Edit news sources by country and topic, read available articles with the remote and follow symbols in Stocks. |
| Where to Watch | Enter a movie or series, select a result and choose a provider. The TV queries JustWatch directly. A second search path handles some catalogue errors. If both fail, select **Results** to search in the TV browser. Region, subscription and provider support determine availability and whether a link opens the title or the app. |
| SmartThings | Enter a token with device read and control permissions in **Extras** or **Devices**. The TV refreshes the inventory and checks command results. Replace expired tokens in **Devices**. New [personal access tokens](https://developer.smartthings.com/docs/getting-started/authorization-and-permissions) normally expire after 24 hours. |
| Brightness | **Devices** uses a supported display control when available. **Home brightness** dims just the launcher. The adjacent button opens TV settings. |
| Sleep | In **Devices**, use left and right to choose your own SmartThings TV and press OK. Set 5–180 minutes and confirm the named TV. Select the timer again to cancel. Power-off requires a connected TV with switch control, a valid token and a running launcher. Other apps can suspend it. Use Samsung's own sleep timer for those sessions. |

![Devices with the local brightness fallback and SmartThings sleep controls](docs/screenshots/devices.jpg)

Network features use the TV's internet connection. Service availability, provider changes and firmware network policies can limit them. Screenshots are from the Setup and launcher previews with example devices. Physical HDMI return, remote handling, display changes and power-off still need verification on each model.

## Keep your signing keys

Setup keeps certificates, choices, imported images and credentials in the local configuration folder. Keep it private and backed up. Updates require the same author certificate. The signed TV package can contain your photos and service tokens. Do not share it. Removing a photo from the selection can leave its cached copy on the computer.

| System | Configuration folder |
| --- | --- |
| Windows | `%AppData%\CleanHomeSetup` |
| macOS | `~/Library/Application Support/CleanHomeSetup` |
| Linux | `~/.config/CleanHomeSetup` |

## Build and test

Use Node.js 20 or newer and Go 1.26 or newer. Linux desktop builds also need the GTK 3 and WebKitGTK 4.1 development packages.

```sh
./build.sh app
node tools/runtime-test.cjs
node tools/preview.mjs
```

Run `./build.sh` for the host desktop package. The [release workflow](.github/workflows/release.yml) builds both TV targets and five desktop packages. The runtime tests simulate TV APIs without contacting any devices.

Clean Home grew from [samsung-tv-unlock](https://github.com/DavidNgugi/samsung-tv-unlock). Certificate handling builds on [tizen-cert-cli](https://github.com/gifflet/tizen-cert-cli). See [Vetro](https://github.com/andrearicci93/vetro) and [third-party credits](THIRD-PARTY.md).
