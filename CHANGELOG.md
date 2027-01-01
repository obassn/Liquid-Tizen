# Changes

## 1.3.0

Includes Clean Home 1.9.0. Update the TV once to enable **Upload to TV** without typing codes or network addresses. For phone uploads leave Setup open and scan the QR code under **Settings → Appearance → Upload from phone**. Use trusted Wi-Fi. Settings now groups Home, devices and general preferences, with separate screens for wallpaper rotation and the screensaver.

Native Lab 0.4.0 remains experimental. Markets now supports company search, multiple rotating stock widgets, 11 ranges, extended sessions, price inspection and financial headlines. It adds two-pane Settings, on-dock editing, a scrollable article reader, Control Center, smart light levels and Spotify Connect controls. Its source includes a paged app grid, rotating widgets, weather, a news ticker, stock charts, streaming search, a shared 132-photo library and direct phone uploads. Setup keeps the web launcher as the default.

## 1.2.0

Includes Clean Home 1.8.0. Install the TV update once to enable encrypted local photo transfers. Subsequent album changes use **Apply backgrounds** without reinstalling. Setup now displays compatibility details and offers optional renewable SmartThings and Google Nest accounts via a private HTTPS service. See the [setup guide](https://github.com/obassn/Liquid-Tizen#smart-home-and-spotify) for account requirements. The separate native lab is experimental source only. Setup installs the web launcher.

## 1.1.1

- Open SmartThings and Spotify in your browser from the setup wizard or Connections. Follow the steps to create a personal access token or copy a Spotify Client ID and approve access.
- Continue stays at the right edge of the setup wizard when you accept the risk notice.
- Each Manage TV option opens a separate screen. Back returns to the selected TV and restores focus to the option you opened.
- Backgrounds, Name & icon and Connections keep edits separate until you apply them. You can retry if the TV is offline.

- Use the native desktop photo chooser, drag and drop or select multiple images. Setup processes one photo at a time and reuses thumbnails.
- Choose SmartThings or sign in to a trusted HTTPS Home Assistant hub in Connections. Setup keeps the Home Assistant refresh credential in the system keyring and provisions the private TV app. The TV renews access directly. Direct Samsung personal tokens still expire after 24 hours.

### Clean Home 1.7.2

- Control Center combines volume, brightness and a cancellable sleep countdown above the dock. Picture control depends on the TV. A timer requires a matched SmartThings TV and an active launcher.
- Return to Home from internal pages on a remapped launch event. Hide the Home news bar under Settings → News.
- Reduce wallpaper decoding, simultaneous feed requests, repeated weather loads and device redraws. Keep app icons mounted during reordering and save only on confirmation.
- Confirm smart device commands against current state. Home Assistant supports lights, switches, fan power and scenes.

- The console shortcut opens the selected HDMI port in Samsung’s TV viewer. You can still preview an input from Settings → Console on compatible TVs.
- Settings → About shows the app version, TV IP address and a manual update check. Clean Home also checks GitHub directly on startup and displays a short update notice on Home. Install available updates with Clean Home Setup on your computer.

## 1.1.0

Clean Home Setup 1.1.0 includes Clean Home 1.7.0 for Samsung TVs. Download the Setup file for your computer. Setup selects the right TV package.

- Import up to 24 personal backgrounds using the file picker or drag and drop. Multiple photos rotate on the TV, even offline.
- Devices adds brightness controls and a 5–180 minute SmartThings power-off timer. Home brightness is launcher-only when direct control is unavailable. The timer needs the launcher running and a selected, connected TV.
- SmartThings refreshes device inventory, verifies commands and supports replacing tokens on the TV. Where to Watch can fall back to direct catalogue search. No running PC is required after installation.
- Fixed dock glass alignment during wake and wallpaper changes. HDMI switching retries discovery, ignores stale callbacks and releases the video window on return.
- Setup reads the TV app version from the package so it stays separate from the desktop version.

- Redesigned the setup wizard, TV overview, app installer and device settings with a translucent interface and direct navigation.
- Listen to one remote button and assign an installed app. Review existing shortcuts, change them or remove them.
- Manage supported Vetro privacy, update, startup, performance and local network settings. Each change requires confirmation.
- Compare standby, restart and Home behavior for each TV. Try the optional HDMI window in Console settings and press Back to return to Clean Home.
- Advanced controls require a compatible Vetro dashboard. A standard Tizen 5.5 install supports the guided startup tests and one-time launch.
- HDMI recovery, shortcuts, brightness and power-off were simulated. Physical behavior depends on your TV and firmware.
- Windows builds are unsigned. macOS builds are ad hoc signed and not notarized.

## 1.0.0

The setup program now has its own version, starting at 1.0.0, separate from the TV app (at 1.6.0). The setup updates itself from its own releases, and installs or updates the app on the TV on the app's own version — so an older setup can still install a newer app. This release carries the non-root Debloat, the direct SmartThings control with no computer bridge, and the honest Home & startup guide.

- New TV setup starts with an unchecked consent box every time.
- Home & startup recognizes existing Clean Home mappings, including legacy installations. You can switch from Samsung Home, Vetro or another custom launcher after confirmation.
- Setup verifies the launcher on the TV, reports specific problems and offers a refresh without restarting setup.

## 1.6.0 (TV app)

- Desktop window with custom controls, glass styling, and options to reduce motion and transparency.
- Debloat: lists the removable store apps on a TV and removes the ones you choose, over SDB, without root or Vetro. System apps are protected and never touched. Works on older TVs too, including Tizen 5.5.
- Home & startup: opens the launcher on the TV with one click (no root), and gives an honest account of what is possible per Tizen version. On Tizen 5.5 the physical Home button cannot be remapped without root; the page explains the non-root watcher approach and the optional, at-your-own-risk root route. On Tizen 6+ it exposes the controls of an existing compatible Vetro service.
- Check for stable GitHub updates and verify the desktop download before opening it.
- Native builds for Windows, Linux x64 and arm64, and both Mac architectures.

## 1.3.0

- Install another app: choose any .wgt file, and the setup signs it with the certificate for your TV and installs it
- The setup shows the steps for the Home button at any time, and checks them on your TV
- TVs with Vetro are recognised. The setup finds them although their Host PC IP is 127.0.0.1, and says which switch is missing if they do not answer
- An own port can be entered with the address, for example 192.168.1.50:26201

## 1.1.0

First release.

- Home screen for Samsung TVs with news, weather, where to watch, stocks and wallpapers
- 26 languages, 126 news sources from 42 countries
- Setup program for Windows, macOS and Linux. It installs the app and gets the certificate, without Tizen Studio
- The setup remembers your TVs and installs updates with one click
- Two builds of the app: Tizen 8 and later, and Tizen 5.5 to 7. The setup picks the right one

Use at your own risk. Please read the README first.
