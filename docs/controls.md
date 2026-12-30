# Clean Home Setup 1.1.1 and Clean Home 1.7.2

The installer uses a frameless native Wails window with WebView2 on Windows, WKWebView on macOS and WebKitGTK on Linux. Account sign-in and external documentation can still open the default browser. A normal desktop launch does not start a network listener. The explicit CLEANHOME_PORT preview mode uses a loopback listener.

## Home and startup

Choose **Home & startup**. Setup reads the TV model and Tizen version and checks the saved device ID before accessing a dashboard. A TV needs to be reachable from the setup computer. Changing settings requires the owner's existing compatible Vetro service. Setup does not install a root service or grant Clean Home Vetro API access.

| TV | Available behavior |
| --- | --- |
| Stock Tizen 5.5 | Install the older app build. Pin the launcher if offered. Try Autorun Last App in Smart Features. |
| Stock Tizen 6 or later | Install the matching app build. Check the TV's own startup settings. |
| Supported Vetro installation on Tizen 6 or later | Select Clean Home when launcher mode is off. Restore Samsung Home when Clean Home is active. The separate boot control requires the TV to report a boot flag for ClnHome001.Launcher. |

When another launcher is active, review that choice in its dashboard first. Setup deliberately does not replace it automatically. After a successful change, try Home from a streaming app and from HDMI, then test a cold boot and a standby wake separately. A verified setting is not a guarantee of effective startup on every firmware. No PC needs to remain online for the TV-side settings.

A suspended TV web app cannot reliably observe another app opening Smart Hub. The installer does not install a polling task or try to intercept events in the background.

## Remote buttons, Privacy and System

Select a TV, open **Remote buttons**, then choose **Listen**. Press one button, select an app and save. Listen pauses shortcuts during capture. Check the current mapping before replacing it. Home has its own page. Complex rules remain in Vetro.

**Privacy** groups viewing-data collection, Samsung remote support, advertising and tracking, Wi-Fi presence, DNS blocking and voice assistants. **System** includes firmware and app delivery, Quick boot, extra performance mode and local SDB access where the paired service exposes them. Change one option at a time and verify it on the TV. Update blocking can leave security issues unresolved. Network access should be limited to a trusted LAN. Disabling it may disconnect Setup. DNS blocking can affect sign-in and streaming.

## HDMI test

Choose the port under **Settings → Console**. With the console asleep, select its dock shortcut and verify the input number on Samsung’s HDMI or no-signal screen. Wake the console, check picture and sound, then use Home to return and repeat. On compatible TVs, also try **Preview inside Clean Home** and press Back to exit. If Samsung’s viewer ignores or rejects the request, Clean Home tries the TVWindow API and cancels outstanding requests when the app leaves the foreground. A TV that never delivers a launch or resume event cannot guarantee Home from an external input. See Samsung’s [TVWindow API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/tvwindow-api.html).

## Debloat

Select **Debloat**. On a compatible Vetro service, the panel reads ACR recognition status and can request changes to advertising and tracking services and Samsung TV Plus. Review viewing-data and advertising consents on the TV first. The tracking group can affect privacy screens and does not remove every Smart Hub ad. Disabling TV Plus also disables its player and helpers.

Setup only offers individual removals from the intersection of Vetro's current optional uninstall list and a fixed set of entertainment apps. Check every package in the confirmation. Deletion can remove local data and reinstallation may be unavailable. Re-enabling a disabled service cannot restore a deleted package. The app does not expose a generic command interface.

## Updates

Use the settings icon to check GitHub for stable releases or turn off automatic checks at launch. When a newer installer is offered, Download update saves a separate copy in Downloads. The filename, repository, release path and SHA-256 digest are checked. Open the downloaded file manually after closing the old version. A GitHub digest verifies the release download and does not replace platform signing or notarization.

Push builds create CI artifacts. A manual run of the Release workflow on main also publishes a release. Verify the commit and test the builds before publishing.

## Compatibility references

- [Samsung multitasking](https://developer.samsung.com/smarttv/develop/guides/fundamentals/multitasking.html)
- [Samsung remote keys](https://developer.samsung.com/smarttv/develop/faq/user-interaction.html)
- [Vetro version support](https://github.com/andrearicci93/vetro) and [dashboard controls](https://github.com/andrearicci93/vetro/blob/main/app/service/dashboard.js)
- [Retail firmware differences](https://github.com/ardazeytin/samsung-tizen-tv-debloat) and [Samsung debloat notes](https://github.com/ramosand/samsung-debloat)
- [Brunner's button experiment](https://brunner.ninja/2026/11/07/remapping-samsung-remote-buttons-to-jellyfin-and-plex/) requires privileged access and concerns dedicated app keys.

## Control Center checks

- Choose the sliders icon. Adjust the volume with the remote and confirm that the displayed level follows the TV. Move down to brightness. The **Home brightness** fallback affects the launcher and leaves external inputs unchanged.
- For a timer test, connect SmartThings directly in Setup. Clean Home looks for a unique match to the TV’s hardware ID. A single TV in the account or a matching model name alone is insufficient. If asked, select the correct device by name, room and ID. If you cannot distinguish it, leave without starting the timer.
- Select the duration with Left and Right. Press OK to start and verify the countdown, then OK to cancel. The launcher checks the chosen device again at expiry. Keep Clean Home active for this test.
- With Home Assistant, check that the TV can reach the same HTTPS server as Setup. Verify an individual light and a scene. If access was revoked, sign in again under **Connections** and reinstall.
