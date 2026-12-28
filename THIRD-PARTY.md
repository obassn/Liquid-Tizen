# Third-party work

## Code

- **samsung-tv-unlock** by David Ngugi, https://github.com/DavidNgugi/samsung-tv-unlock. Clean Home started from its launcher. About one sixth of the current app script and styles still comes from there. The repository states no licence, so these parts remain the author's.
- **tizen-cert-cli** by gifflet, https://github.com/gifflet/tizen-cert-cli, MIT. The certificate requests in `installer/samsung.go` are based on it.
- **vetro-icons**, https://github.com/andrearicci93/vetro-icons, MIT. The PlayStation icon.
- **@smartthings/cli**, https://github.com/SmartThingsCommunity/smartthings-cli, Apache-2.0. Installed by the user for the optional bridge.
- **Outfit** typeface, SIL Open Font License 1.1, text in `app/static/fonts/OFL.txt`.
- Samsung's public certificate authorities in `installer/ca`, as shipped with Samsung's developer tools.

## Licence text of tizen-cert-cli

MIT License

Copyright (c) 2026 gifflet

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Services

| What | Where it comes from |
| --- | --- |
| Weather and place search | Open-Meteo (CC BY 4.0), with the models of ECMWF, DWD, NOAA, Météo-France, MET Norway, UK Met Office, KNMI, JMA and Environment Canada |
| Streaming offers and posters | JustWatch |
| Prices and stock news | Yahoo Finance |
| Daily photo and photo library | Bing. The photos belong to their photographers and are loaded from Bing, not stored here |
| Music | Spotify Web API and Web Playback SDK |
| News | The RSS and Atom feeds of the publishers in `app/news-sources.json` |

These services have their own terms. Some of the addresses are not official interfaces and may change.

Names and logos such as Samsung, Tizen, SmartThings, Netflix, YouTube, Spotify, Prime Video, Apple TV, Plex, PlayStation, Xbox and Nintendo Switch are trademarks of their owners. They are used only to show the matching app or device.
