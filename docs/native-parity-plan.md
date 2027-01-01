# Native launcher parity plan

The web launcher remains the reference for behavior, remote focus, layout and data handling. Native Lab moves through the following stages.

## Stage 1. Shared user-facing behavior

- Keep all nine top navigation destinations available from the same focus model.
- Match the web widget picker with forecast, watchlist stocks, clocks, timer and wallpaper cards.
- Match weather details with local sunrise, sunset, wind, humidity, seven-day selection and hourly pages.
- Match stock behavior with company search, watchlists, intraday ranges, trading sessions and article reading.
- Match Where to Watch with search, regions, offers, title descriptions and provider deep links.
- Match Smart Home with provider selection, state refresh, device controls and safe failure messages.

## Stage 2. Visual parity

- Use the web screenshots and CSS dimensions as the reference for the home header, widget rail, top bar, dock and modal sheets.
- Keep focus rectangles, icon sizes, spacing and text truncation consistent at 1920 by 1080.
- Match theme presets, weather based skies, live wallpaper motion and reduced motion behavior.
- Keep the native launcher responsive when images, feeds or device state are loading.

## Stage 3. Native capability checks

- Build a signed TPK for each native milestone.
- Run headless tests for remote focus, cancellation, stale network responses, app launch payloads and settings persistence.
- Run live public data checks for weather, feeds and market responses.
- Test install, launch, Home recovery, HDMI switching and wallpaper rotation on the saved TV when it is available.

## Stage 4. Release gate

Native Lab can become the default Setup choice only after the feature matrix shows parity for the current TV API and the signed package passes the hardware checks. Until then, Setup keeps the web launcher as the default and exposes Native Lab as a preview.
