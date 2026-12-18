# PEVcast Revision Log

---

## 7.13.00 - 2026-12-18

### Header and Layout
- Fixed the header controls overlapping on narrow windows and phones. Menu now sits in the header at the top right instead of a fixed-position overlay, and the old padding workarounds are removed.
- On phones, Quick Select, GPS, Search, and Radar share one row under the title and Menu.
- Moved the Range button into the Visible Hours row, at the far right of the slider, replacing the slider value readout. Added spacing between the slider and Range, and tightened the gap between the label and the slider.

### Menu
- Menu panel is now styled with CSS classes instead of inline styles, with a sticky header and a Close button.
- Escape closes the menu. On desktop the panel scrolls when it does not fit a short screen; on phones it is a full-screen sheet with touch-sized rows.
- Renamed "Compare Models" to "Compare Model Data".

### Compare Model Data
- The dialog now lists the full range returned by the model comparison instead of only the next 36 hours.
- The row for the time selected on the chart is highlighted and centered when the dialog opens, falling back to the current hour. Click any row to move the highlight.
- Both heading rows stay pinned at the top while scrolling.

### Tests
- Added a viewport test checking for header overlap, horizontal scrolling, Menu position, and menu panel fit at 320, 360, 390, 768, and 1280 px.
- Added a test for the Compare Model Data highlight, centering, row click, and pinned headings.
- Updated existing tests that read the removed Visible Hours value readout.

---

## 7.12.99 - 2026-12-13

### Riding Windows
- Move the riding icon below the temperature line when it would overlap a chart label, if there is room.
- Add a 0–6 mm hourly rain limit, with road drying triggered only by rain above the limit.

### Versioning
- Refresh the app cache when riding-window scripts change.

---

## 7.12.98 - 2026-12-11

### Riding Windows
- Added independently configurable hours and an enable checkbox for each day, preserving existing weekday and weekend settings.
- Updated the conditions summary and Debug JSON to include the daily schedules.
- Removed the native arrows inside numeric fields while keeping the separate increment and decrement buttons.

---

## 7.12.97 - 2026-12-11

### Riding Windows
- Show the saved riding icon beside Ideal Riding Options in the main menu.

---

## 7.12.96 - 2026-12-10

### Chart
- Prevented day labels from overlapping on narrow 15-day charts and show a notice when the selected forecast source provides fewer days.

### Riding Windows
- Kept the Riding Options dialog at a consistent height when switching tabs.

---

## 7.12.95 - 2026-12-10

### Riding Windows
- Moved the Riding Options section tabs to the top and the riding-windows switch beside the title.
- Made the riding-icon picker horizontally scrollable and added hiking, jogging, bicycle, and motorcycle silhouettes.

---

## 7.12.92 - 2026-11-04

### Riding Windows
- Added an icon-only Ideal Ride toggle to the hourly weather details, with an on/off hover tip.

---

## 7.12.90 - 2026-11-03

### Locations
- Prevented stale empty Saved groups from appearing above Recent in Quick Select after refreshes.

---

## 7.12.89 - 2026-11-02

### Riding Windows
- Minimum duration now counts consecutive Good and Ideal hours together, while chart shading retains each hour's rating.

---

## 7.12.88 - 2026-11-02

### Riding Windows
- Added a Debug button to copy current riding settings, including unsaved edits, to the clipboard as JSON with unit and timezone context.  This can be used to send in a prompt if the user questions chart highlighting.

---

## 7.12.87 - 2026-11-02

### Menu and Dialogs
- Renamed the menu button to "Ideal Riding Options" and matched its spacing to the neighboring controls.

---

## 7.12.86 - 2026-11-02

### Riding Windows
- Renamed the overall day classification label in the riding-period list from `day` to `rating`.

---

## 7.12.85 - 2026-11-02

### Riding Windows
- Rounded temperature ranges in the riding-period list to whole degrees in both Fahrenheit and Celsius.

---

## 7.12.84 - 2026-11-02

### Riding Windows
- Added each riding period's duration and forecast temperature range to the chart legend, using the selected temperature units.

---

## 7.12.83 - 2026-11-02

### Riding Windows
- Added optional ideal and good riding-period highlights, day markers, and a rider icon to the forecast chart, with a matching accessible and snapshot legend.
- Added a dedicated multi-panel Riding Options dialog with an immediate on/off switch and configurable weekday/weekend hours, temperature, precipitation probability, wind, and minimum period.
- Excluded rainy and snowy hours and added a configurable post-rain drying delay, with conservative handling of missing forecast data and a snow/ice warning.
- Cached the rider image and riding scripts for offline use, including deployments under a URL subpath.

---

## 7.12.81 - 2026-10-19

### Chart
- Hourly temperature labels are now density-aware: display density auto-adjusts based on visible hours instead of the previous hardcoded 24-hour limit, ensuring labels remain readable across all zoom levels.

---

## 7.12.80 - 2026-10-15

### Chart
- Added hourly temperature labels as a new menu toggle: displays per-hour temperature labels on the chart when visible hours ≤ 24; uses datalabels auto-overlap mode for intelligent label placement; setting persisted to localStorage.

### Menu and Dialogs
- Menu cleanup: removed Test Mode and Layout Scroll toggle options.

### Weather Data Popup
- Added Copy to Clipboard button to snapshot dialog using Clipboard API (with fallback to error dialog if clipboard access fails).

### Locations
- Quick select dropdown now tracks the last 3 manually searched locations in localStorage (`PEVcast-recent-searches-v1`) and displays them in a "Recent" optgroup at the top of the location list for quick re-access.

---

## 7.12.78 - 2026-09-03

### API
- Added OpenWeatherMap as an optional forecast data source alongside Open-Meteo; requires a valid API key in `config.js` (see `config.example.js` for setup instructions).
- Weather model selection and comparison now support both Open-Meteo and OpenWeatherMap sources via the new "Forecast Source" menu section.

---

## 7.12.77 - 2026-09-01

### Chart
- Snapshot export now includes sticky vertical axes (left temperature gradient/color bar and right accumulation axis) so saved images match the visible on-screen layout.
- Improved location search and chart snapshot UI interactions.

### Locations
- Enhanced location search functionality and GPS handling.

---

## 7.12.76 - 2026-08-08

### Menu and Dialogs
- Added a "Forecast Source" section to the app menu to switch the active weather model between Auto (Best Match), GFS (NOAA), ECMWF IFS, and ICON (DWD).
- Added a "Compare Models" dialog showing temperature and precipitation from all four models side-by-side for the next ~36 hours, flagging hours where one model reports much less precipitation than the others.
- Added a "Weather Data Sources" dialog, linked from About, describing every forecast model, air-quality source, and geocoding/radar source the app uses.

### API
- `fetchForecastLive` now requests a specific Open-Meteo weather model via `&models=` when one other than Auto/Best Match is selected.
- Added a model-comparison fetch that requests all supported models in a single Open-Meteo call for the Compare Models dialog.

---

## 7.12.75 - 2026-08-03

### Chart
- Adjusted mobile gradient width for improved visual balance and readability on smaller screens.

---

## 7.12.74 - 2026-08-03

### Chart
- Snapshot exports now include the visible sticky vertical axes (left temperature gradient/color bar and right accumulation axis) so saved images match what is visible on screen.

---
## 7.12.73 - 2026-08-03

### Versioning
- Version-sync commit only. No user-facing changes. Bumped app, JS, HTML, CSS, and service-worker cache metadata.

---
## 7.12.72 - 2026-08-02

### Menu and Dialogs
- Replaced native browser `alert()`/`confirm()`/`prompt()` popups throughout the app with custom-styled, theme-aware dialogs (`showAlertDialog`, `showConfirmDialog`, `showChoiceDialog`) matching the existing About/Snapshot dialog look.
- The "location already saved" prompt in Quick List now shows a 3-button choice dialog (Update existing / Add anyway / Cancel) instead of a free-text prompt.
- The About dialog's Clear Cache action now uses a red/danger-styled confirm dialog since it clears all saved settings.
- GPS timeout retry now uses the same styled confirm dialog instead of the native `confirm()`.
- The Snapshot button now opens a custom dialog with a remembered Visible Range / All range toggle plus separate Save, Share, and Cancel actions.

### Versioning
- Updated `scripts/bump-version.ps1` so a manually-written `REVISION_LOG.md` entry is no longer overwritten by an auto-generated boilerplate entry on commit.
- Removed legacy auto-generated placeholder sections from older entries while preserving each version/date heading for historical continuity.  Automated revision logging based on session context should now be improved.

---

## 7.12.70 - 2026-07-31


### Sharing
- Added a Share button to the About dialog using the Web Share API (with a clipboard-copy fallback) to share the app link, captioned "Try PEVcast".
- Simplified the Share button to an icon-only share-network glyph and moved it into a small square icon in the top-right corner of the About dialog.

### Analytics
- Added GoatCounter privacy-friendly, cookie-less analytics tracking to `index.html` and `chart-compare.html`.
- Added a short privacy disclosure line in the About dialog noting anonymous usage analytics with no cookies or personal data.

### Chart
- Added a `Save Snapshot` button that composites the current chart view and city title into a PNG, sharing it via the mobile share sheet when available or downloading it directly otherwise.
- Corrected resize handling to retain the selected Visible Hours range using the chart's displayed labels.
- Preserved the chart canvas width in Scroll layout when the browser window changes size, so the selected Visible Hours range stays zoomed.

### Menu and Dialogs
- Removed the `Save Visible Range` button from the app menu.
- The Visible Hours slider and day-range toggle now auto-save silently whenever they change, and that saved state is restored automatically on reload.

### Check for Updates
- The update check now forces the service worker to look for a fresh version immediately instead of waiting on the browser's own update schedule.
- The update check now compares the HTML, CSS, and JS version numbers instead of only the JS version, so partial deploys aren't missed.
- The "up to date" message and the update banner now show the actual version number, so stale deployments are easier to spot.
- The version.json fetch now bypasses the HTTP cache for a more reliable check.

### Versioning
- Refreshed the service-worker cache version so the corrected scripts are delivered.
- Bumped published app, cache, and version metadata through `7.12.70`.

---

## 7.12.62 - 2026-07-22

### Chart
- Preserved the selected Visible Hours slider position when the page is resized or the chart layout is recalculated, using the chart's displayed range rather than the full forecast data.

---

## 7.12.60 - 2026-07-16

---

## 7.12.59 - 2026-07-16

---

## 7.12.58 - 2026-07-08

---

## 7.12.57 - 2026-07-03

---

## Unreleased

### Chart
- Snapshot exports now include the visible sticky vertical axes (including the left temperature color gradient axis) instead of only the main chart canvas.

### Android Back Button
- Removed the `Close PEVcast?` confirmation prompt from the main-screen Back flow.
- Back still closes open menus and dialogs before requesting the app close.

---

## 7.12.56 - 2026-07-01

### Maintenance
- Updated application behavior in app.js.
- Updated the page shell or version metadata in index.html.
- Updated shared styling in styles.css.

---

## 7.12.55 - 2026-06-30

### Visible Range Defaults
- Added a `Save Visible Range` command to the app menu directly above `Chart Height`.
- Saving now stores the current chart range and Visible Hours slider stop as the user's default view.
- Restoring saved defaults now waits until after the chart layout is rebuilt, so the saved Visible Hours selection is not overwritten during page reload.
- Fixed reload behavior where the Visible Hours slider moved to the saved position but the chart itself still rendered at the previous hours scale.

### Point Details
- Removed the `Range Debug` row from the forecast summary below the chart.
- Reworked the `Point` details area into a larger, more readable weather-card style layout with time, temperature, feels-like temperature, precipitation, precipitation chance, wind, and day liquid accumulation.
- Removed the `Point:` caption and moved the Point details above the Total Rain / Total Snow / Wind Speed summary row.- On page load, the Point details now default to the current time from the chart, unless the user already clicked a chart point.
- Snow details now stay hidden unless there is measurable snow or the lowest temperature in the visible chart is below 34°F.

### External Tools
- Added a `SkyDiff` button next to `Chart Compare` that opens `https://bsacheri.github.io/FreeWeatherAPICompare/` in a new tab.

### Versioning
- Updated published app, service worker, and version metadata through `7.12.55`.

---

## 7.12.53 - 2026-05-24

### Android/PWA Navigation
- Changed the main-screen Back guard to use a real `#pevcast-main` history entry so Samsung/installed PWA Back handling has an in-app step to intercept.
- Kept the close confirmation behavior on the main chart screen while preserving normal closing after the user confirms.

### Tests
- Updated Playwright Back-button coverage to verify the hash-backed guard is armed after launch and re-armed after canceling the close prompt.

---

## 7.12.52 - 2026-05-24

### Android/PWA Navigation
- Re-armed the main-screen Back guard before showing the `Close PEVcast?` prompt so Back on first launch does not immediately close the app.
- Added an explicit app-close request when confirming the close prompt, with a history fallback for browser contexts.
- Prevented duplicate Back prompt handling while the close confirmation dialog is active.

### Tests
- Added Playwright coverage for first-launch Back guard state, canceling the close prompt, and accepting the close prompt after using the Range button.

---

## 7.12.51 - 2026-05-23

### Chart
- Added sticky left and right y-axis overlays so temperature and accumulation scales stay visible while using the Visible Hours horizontal scroll.
- Moved temperature labels back onto the gradient axis and tightened spacing between the gradient, chart plot area, and right-side accumulation axis.
- Added a menu-controlled chart height toggle with Short, Medium, and Tall modes.
- Improved maximized chart mode by hiding Chart Compare and repositioning the Visible Hours slider below floating controls on mobile.
- Refreshed chart resizing and rendering after maximize and layout changes so sticky axes stay aligned.

### Android/PWA Navigation
- Added Android/browser Back handling for PWA use.
- Back now closes open menus, dialogs, and subforms before leaving the main chart screen.
- Back on the main chart screen now prompts with `Close PEVcast?`.

### Locations and GPS
- Added a Cancel button to the Resolving GPS Location overlay.
- Canceling GPS restores the last loaded forecast/location and ignores late GPS results.
- Stopped automatic startup geolocation requests so browsers do not warn about geolocation outside a user gesture.
- Startup now uses saved GPS coordinates if available, otherwise falls back normally.
- Rounded reverse-geocode lookup coordinates before sending them to geocoding providers.

### Menu and Dialogs
- Changed the Locations menu section from collapsible to always open with a `Locations` heading.
- Moved the mobile `Use GPS` button beside the Quick Select dropdown and made it content-width instead of full-width.
- Added the Chart Height control to the menu.

### Tests
- Expanded Playwright coverage for Android Back behavior, sticky y-axes during visible-hours scrolling, GPS cancel behavior, startup geolocation behavior, mobile Quick Select/GPS layout, chart height cycling, and maximized mobile chart layout.

---

## 7.12.50 - 2026-05-14

### Chart Layout
- Added mobile-aware temperature gradient sizing through `getGradientWidth()`, keeping the full desktop gradient while using a narrower mobile gradient.
- Applied the responsive gradient width across the chart plugin, axis overlay, custom scale, DOM gradient, and separate-canvas color bar render paths.
- Moved the Visible Hours control and chart above the forecast summary box so chart controls stay directly with the chart.
- Tightened chart and app container sizing with max-width and overflow constraints to prevent mobile horizontal scrolling.

### Mobile Header and Controls
- Reworked mobile header and control grid constraints so Quick Select, search, GPS, radar, and action controls stay within the viewport.
- Added mobile max-width bounds for floating header buttons to prevent off-screen overlap.

### Versioning
- Bumped app, cache, and version metadata from `7.12.49` to `7.12.50`.

---

## 7.12.49 - 2026-05-13

---

## 7.12.49 - 2026-05-12

### Chart
- Changed the Visible Hours slider to use evenly spaced snapped stops while preserving the actual hour labels and zoom values.
- Hid `Day Accum (Snow)` in the point status line when the visible temperature range is above the snow-display threshold.
- Combined the top metrics and bottom point/debug summaries into one summary box above the chart.
- Added a GPS resolving overlay, longer startup GPS timeout, retry prompt on GPS timeout, and deterministic Moon Township fallback instead of loading the first Quick Select item.
- Reworked the mobile header controls into a cleaner app-style layout with full-width Quick Select and a compact search/action row.

---

## 7.12.48 - 2026-05-09

### Locations
- Restored vertical scrolling in the mobile Quick List editor by allowing pan-y behavior in the rows area.
- Increased the mobile city name column to about 60% width.
- Kept the three sort buttons grouped on one row with compact labels.

---

## 7.12.47 - 2026-05-09

### Weather Data Popup
- Allowed the Weather Data popup to rotate naturally on mobile.
- Adjusted mobile popup sizing to use the small viewport height for better browser-chrome handling.

### Locations
- Made the Quick List editor full screen on mobile.
- Tightened the mobile Quick List row layout with a no-margin star column and about 40% width for city names.
- Stacked coordinates on mobile to preserve horizontal space.
- Replaced the Drag and Delete text buttons with icon buttons.

---
## 7.12.46 - 2026-05-09

### Chart
- Made x-axis hour label density adapt to the actual rendered canvas width so zoomed 7d/15d views can show more hour labels.
- Fixed the yellow *now* line so it uses the fractional current time instead of snapping forward to the next hour.
- Adjusted past-hour hatching to cover only completed prior hours and avoid extending into the future.
- Expanded the hatching pattern so diagonal lines fill the entire shaded area without blank corner triangles.
- Changed *day* column headings so dates (*m/d*) appear only for past days or days more than five days in the future.

### Weather Data Popup
- Added default and click-based column selection with full-column highlighting.
- Added a Weather symbol row, temperature gradient cell backgrounds, wind direction arrows, and larger arrows for stronger wind.
- Moved Chance (%) above Precip (mm) and renamed Wind Dir formatting from degrees to arrows.
- Updated column headers to show `ddd m/d` with the time on a second line.
- Changed selected-column highlighting to light yellow and centered the selected hour when the popup opens.
- Made the popup full screen on mobile/coarse-pointer devices and responsive to phone rotation.
- Added night shading to top header cells between sunset and sunrise.
- Added a Now button that selects the current/current-previous hour and scrolls it to center.
- Sanitized copied table data so embedded carriage returns/newlines are replaced with spaces.
- Allowed clicking any cell in the Weather Data table to select and highlight that entire column.

### Locations
- Added a Locations submenu for saving defaults, enabling GPS default mode, saving to the Quick List, and editing saved locations.
- Moved Quick List storage into local storage with first-run seeding from the built-in locations.
- Added a Quick List editor with rename, delete, sort A-Z, sort west-east, sort north-south, default-location stars, and mobile-friendly drag/drop reordering.
- Improved drag/drop feedback with an insertion line showing where the location will drop.
- Removed star button backgrounds, dimmed unselected stars, and kept city-name inputs readable in dark mode.
- Changed startup behavior to prefer saved defaults or GPS instead of hard-coding Moon Township.
- Improved GPS labels to include town/street/ZIP when reverse geocoding provides them.
- Changed GPS labels to prefer city/town names over street names when a city is available.
- Added cached reverse-geocode results and a Nominatim fallback when BigDataCloud reverse geocoding fails.
- Added a known-area ZIP correction so Moon/Carnot-Moon/Coraopolis coordinates near `40.520, -80.241` show `15108`.
- Updated reverse-geocode cache keying so stale provider labels such as the incorrect `15231` ZIP are bypassed.

### Search
- Allowed the city/ZIP field to accept coordinate pairs such as `40.520, -80.241`.
- Reused the GPS-style reverse name lookup for coordinate searches.
- Updated the search field placeholder and tooltip to advertise city, ZIP, and coordinate searches.

### Menu and Dialogs
- Defaulted new users to light mode when no saved theme exists.
- Replaced the Wind Display dropdown with a persisted Wind Speed Line checkbox.
- Renamed Feels Like Overlay to Feels Like Line and persisted that preference.
- Removed advanced gradient controls, Sunrise/Sunset, Wind Display dropdown, and hid Snow Ratio from the menu.
- Added Clear Cache to the About dialog with a confirmation that lists settings that will be cleared.
- Added Show Revision Log to the About dialog with a safe markdown viewer.
- Added Nominatim Reverse Geocoding to the About API list.

### API
- Kept weather loading independent from reverse-geocode failures.
- Added clearer console warnings when reverse-geocode providers fail.
- Cached successful GPS place-name lookups by rounded coordinates to reduce repeat provider calls.

### Versioning
- Added this root-level `REVISION_LOG.md` with newest entries first.
- Updated version automation to generate grouped revision-log entries when app versions change.
- Added `REVIEW ME` markers to generated revision-log entries.
- Updated version automation to stage `REVISION_LOG.md` with other version metadata.
- Added markdown horizontal-rule support to the in-app revision-log viewer and future generated entries.
- Added a README pointer to the detailed revision log while keeping the existing brief Version History table.
---
## 7.12.45 - 2026-05-01

### Chart
- Updated chart controls and version documentation.
- Continued improvements around visible-hour controls, range handling, and chart interaction polish.

### Versioning
- Kept app version metadata aligned across `app.js`, `index.html`, `version.json`, and service-worker cache metadata.
---
## 7.12.44 - 2026-04-29

### Chart
- Added visible-hours slider tick labels and range-specific snapping controls.
- Improved precipitation chance fill styling.
- Added mobile tooltip auto-hide behavior.

### Weather Data Popup
- Improved Weather Data modal mapping and QA behavior.

### Chart Compare
- Added daily sunrise/sunset payload support for chart comparison.
---
## 7.12.x - 2026-04

### Versioning
- Added git hook version automation.
- Aligned service-worker cache versioning with app version metadata.
- Added update-check workflow and published version metadata.

### Chart Compare
- Added chart engine comparison page.
- Improved comparison chart interactions and axis behavior.
- Added temperature color encoding and Nivo rain bar rendering.

### PWA
- Updated GitHub Pages PWA `start_url` and scope handling.
---
## 7.12.35 - 2026-03-31

### Weather Data Popup
- Added Weather Data highlighting and copy behavior.

### Chart
- Added dynamic precipitation bars.

### Versioning
- Bumped published app version metadata.
---
## 7.12.34 - 2026-03-30

### Chart
- Fixed Visible Hours slider behavior when returning to the minimum setting so the chart returns to fit mode cleanly.
---
## 7.12.33 - 2026-03-30

### Chart
- Restored the canvas width attribute when the slider returns to the minimum setting.
---
## 7.12.32 - 2026-03-30

### PWA
- Fixed GitHub Pages PWA `start_url`.

### Locations
- Added city latitude/longitude hover tooltip and mobile long-press support.
---
## 7.12.31 - 2026-03-28

### Locations
- Added reverse geocoding for GPS-selected locations.

### Menu and Dialogs
- Added radar button near search.
- Adjusted city input layout.
---
## 7.12.30 - 2026-03-27

### Versioning
- Set `CODE_UPDATED` to the actual publish date/time.
---
## 7.12.24 - 2026-03-17

### Chart
- Added wind speed labels to the speed line using a custom canvas plugin.
---
## 7.12.20 - 2026-03-17

### Chart
- Added daily wind speed high/low display.
---
## 7.12.15 - 2026-03-17

### Chart
- Added wind display modes including barbs, arrows, overlay, and line rendering.
---
## 7.11.0 - Earlier

### Maintenance
- Initial PEVcast development.

















