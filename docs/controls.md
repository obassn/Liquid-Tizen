# Clean Home Setup 1.6

The installer uses a frameless native Wails window with WebView2 on Windows, WKWebView on macOS and WebKitGTK on Linux. Account sign-in and external documentation can still open the default browser. A normal desktop launch does not start a network listener. The explicit CLEANHOME_PORT preview mode uses a loopback listener.

## Home and startup

Choose **Your TVs → Home & startup**. Setup reads the TV model and Tizen version and checks the saved device ID before accessing a dashboard. A TV needs to be reachable from the setup computer. Changing settings requires the owner's existing compatible Vetro service. Setup does not install a root service or grant Clean Home Vetro API access.

| TV | Available behavior |
| --- | --- |
| Stock Tizen 5.5 | Install the older app build. Pin the launcher if offered. Try Autorun Last App in Smart Features. |
| Stock Tizen 6 or later | Install the matching app build. Check the TV's own startup settings. |
| Supported Vetro installation on Tizen 6 or later | Select Clean Home when launcher mode is off. Restore Samsung Home when Clean Home is active. The separate boot control requires the TV to report a boot flag for ClnHome001.Launcher. |

When another launcher is active, review that choice in its dashboard first. Setup deliberately does not replace it automatically. After a successful change, try Home from a streaming app and from HDMI, then test a cold boot and a standby wake separately. A verified setting is not a guarantee of effective startup on every firmware. No PC needs to remain online for the TV-side settings. Optional features that use a PC bridge still depend on that bridge.

A suspended TV web app cannot reliably observe another app opening Smart Hub. The installer does not install a polling task or try to intercept events in the background.

## TV cleanup

Select **Your TVs → TV cleanup**. On a compatible Vetro service, the panel reads ACR recognition status and can request changes to advertising and tracking services and Samsung TV Plus. Review viewing-data and advertising consents on the TV first. The tracking group can affect privacy screens and does not remove every Smart Hub ad. Disabling TV Plus also disables its player and helpers.

Setup only offers individual removals from the intersection of Vetro's current optional uninstall list and a fixed set of entertainment apps. Check every package in the confirmation. Deletion can remove local data and reinstallation may be unavailable. Re-enabling a disabled service cannot restore a deleted package. The app does not expose a generic command interface.

## Updates

Use the settings icon to check GitHub for stable releases or turn off automatic checks at launch. When a newer installer is offered, Download update saves a separate copy in Downloads. The filename, repository, release path and SHA-256 digest are checked. Open the downloaded file manually after closing the old version. A GitHub digest verifies the release download and does not replace platform signing or notarization.

Push builds create CI artifacts. Publish only by running the Release workflow manually on main, after testing on the target systems.

## Compatibility references

- [Samsung multitasking](https://developer.samsung.com/smarttv/develop/guides/fundamentals/multitasking.html)
- [Samsung remote keys](https://developer.samsung.com/smarttv/develop/faq/user-interaction.html)
- [Vetro version support](https://github.com/andrearicci93/vetro) and [dashboard controls](https://github.com/andrearicci93/vetro/blob/main/app/service/dashboard.js)
- [Retail firmware differences](https://github.com/ardazeytin/samsung-tizen-tv-debloat) and [Samsung debloat notes](https://github.com/ramosand/samsung-debloat)
- [Brunner's button experiment](https://brunner.ninja/2026/11/07/remapping-samsung-remote-buttons-to-jellyfin-and-plex/) requires privileged access and concerns dedicated app keys.
