<p align="center"><img src="installer/icons/home.png" width="88" alt=""></p>
<h1 align="center">Clean Home</h1>
<p align="center">A calm home screen for Samsung TVs, with a setup program that installs it for you.</p>

![The home screen](docs/screenshots/home.jpg)

> [!WARNING]
> Everything you do with this project is your own decision and at your own risk. The authors are not responsible for damage, lost data, lost warranty or anything else that results from it. Clean Home has no connection to Samsung or any other company named here.

## What it does

- **Apps.** A dock you arrange yourself, all apps, and your console and HDMI inputs one press away.
- **News.** World news at the start. Add any of 126 sources from 42 countries and 7 topics, or your own RSS feed. Articles open on the TV.
- **Weather.** Current weather, hours and seven days, from the national weather service you choose.
- **Where to watch.** Search a film or series and see which service has it in your country. One press opens the app.
- **Stocks.** Live charts, follow lists and headlines.
- **Wallpapers.** More than 130 photos, moving scenes, a new picture every day, and rotation.
- **Music.** Spotify on the home screen, optional.
- **Smart home.** SmartThings lamps, plugs, blinds and more in a drawn house, optional.
- **Screensaver** with clock and music.
- **26 languages.** It follows the language of the TV. You can pick another one in Settings.

| | |
| --- | --- |
| ![Where to watch](docs/screenshots/watch.jpg) | ![News](docs/screenshots/news.jpg) |
| ![Weather](docs/screenshots/weather.jpg) | ![Stocks](docs/screenshots/stocks.jpg) |
| ![News sources](docs/screenshots/sources.jpg) | ![Languages](docs/screenshots/languages.jpg) |

The headlines, films and prices in these pictures are made up.

## Install

Setup 1.6 uses a frameless desktop window with the platform webview. See [TV controls and compatibility](docs/controls.md) for what each TV supports.

You need a Samsung TV with Tizen 5.5 or later (2020 and newer), a computer in the same network and a free Samsung account.

1. Download the setup for your computer from the **Releases** page.
2. Start it and follow the nine steps. It takes about ten minutes.

![The setup program](docs/screenshots/desktop-1.6.png)

The setup finds your TV, lets you choose name, icon, language, place and news, gets the certificate from Samsung, and installs the app. Tizen Studio is not needed.

There are two builds of the app. The setup reads the Tizen version of your TV and downloads the right one from the latest release: `app-new.zip` for Tizen 8 and later, `app-old.zip` for Tizen 5.5 to 7.

| System | File | First start |
| --- | --- | --- |
| Windows 10, 11 | `CleanHomeSetup-Windows.exe` | Requires the Edge WebView2 runtime. Check the release digest before opening the unsigned file. |
| macOS | CleanHomeSetup-macOS-AppleSilicon.zip or CleanHomeSetup-macOS-Intel.zip | Extract Clean Home.app. Builds are ad-hoc signed and not notarized. |
| Linux | `CleanHomeSetup-Linux-x64` or `-arm64` | Requires GTK 3 and WebKitGTK 4.1. Make the file executable before starting it. |

These builds have no verified publisher signature. `SHA256SUMS.txt` holds their checksums, and you can build them yourself.

### Open it with the Home button

Select **Your TVs → Home & startup**. Compatible TVs with an existing [Vetro](https://github.com/andrearicci93/vetro) service can configure Clean Home and its startup flag where supported. Tizen 5.5 has manual startup guidance only. See [TV controls](docs/controls.md) for limitations.

### Other apps

"Install another app" in the setup installs any `.wgt` file. The setup removes the old signature, signs the app with the certificate for your TV and installs it. Clean Home itself is not needed for this. Only install apps from people you trust.

Two kinds of apps do not work: apps with rights that Samsung gives only to its partners, and `.tpk` packages. If the same app is already on the TV with another signature, delete it there first.

### Updates

Start the setup again. It remembers your TVs, shows whether a new version is out, and installs it with one click. Settings you changed on the TV stay. TVs with Vetro have 127.0.0.1 as Host PC IP. Keep it, and turn on "Allow SDB from the local network" in Vetro's dashboard. The setup then reaches the TV on port 26201.

## Your data

There is no account and no server of this project. The TV talks directly to the services listed in [THIRD-PARTY.md](THIRD-PARTY.md). Your choices, keys and certificates are stored on your computer:

- Windows: `%AppData%\CleanHomeSetup`
- macOS: `~/Library/Application Support/CleanHomeSetup`
- Linux: `~/.config/CleanHomeSetup`

Keep this folder. The TV only accepts an update signed with the same author certificate.

## Build it yourself

Node.js 20 or later and Go 1.26 or later. Linux builds require GTK 3 and WebKitGTK 4.1 development files. The release workflow builds on Linux x64, Linux arm64 and macOS.

```sh
./build.sh                    # app and host desktop builds into release/
./build.sh app                # only the TV app, both builds, into app/dist
node tools/preview.mjs        # the app in a browser on this computer
node tools/check-feeds.mjs    # tests all news sources
```

| Folder | Content |
| --- | --- |
| `app/src` | The TV app, plain JavaScript and CSS. `older` holds what only TVs up to Tizen 7 need |
| `app/lang` | Translations. `en.json` lists the phrases, the other files translate them |
| `app/news-sources.json` | The news sources |
| `installer` | The setup program, written in Go |
| `bridge` | The optional SmartThings bridge |

Corrections to translations and news sources are welcome.

## Based on

Clean Home started from the launcher in [DavidNgugi/samsung-tv-unlock](https://github.com/DavidNgugi/samsung-tv-unlock). The certificate part of the setup builds on [gifflet/tizen-cert-cli](https://github.com/gifflet/tizen-cert-cli). Everything else that is used here is listed in [THIRD-PARTY.md](THIRD-PARTY.md).
