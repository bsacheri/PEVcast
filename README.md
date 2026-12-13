# PEVcast 🌤️

A weather forecasting dashboard that visualizes hourly and daily weather data with interactive chart analysis.

-**Reasons I made this app instead of using an existing one**:
  - At a glance have an idea what days are good days for riding my PEV.
  - During the colder off-season I want to see temperature as a line over 14 days. Is there a warm upcoming day or evening to get exicted about?
  - See the chance of percipitation versus the forecast of accumulation.  Often a day has a high chance of rain but accumulation may only be a short period.  I don't care if I get a little sprinkle as long as I don't go out in a thunderstorm.
  - Wind speed can be a big impact on riding a device with one wheel.  Under 10 MPH is ideal.
  - I like to see an indicator on the chart when freezing is in scope.
  - Seeing the temperature number every hour is too busy.  I just want to see the high and the low for the day.  I can click on the chart to see a tooltip for more granular analysis.
  - A gradient on the left side of the screen lets me understand when warm weather is in the forecast.


**Current Version:** 7.12.24  
**Last Updated:** March 17, 2026

---

## Features

- **Multi-view Forecasting**: Toggle between 24-hour, 72-hour (3 day), 7 day, and 14 day forecast ranges
- **Dynamic Weather Visualization**:
  - Temperature trends with daily high/low markers
  - Precipitation (rain & snow) with intelligent ratio scaling
  - Wind speed and direction with multiple display modes
  - Cloud cover and precipitation probability
  
- **Smart Snow Accumulation**: 
  - Auto mode calculates volume conversion based on temperature
  - Manual ratio options (8:1, 10:1, 12:1, 15:1)
  
- **Wind Display Modes**:
  - Speed Line: Dashed line with daily high/low labels
  - Barbs: Meteorological barbs with intensity color coding
  - Arrows: Direction arrows with speed-based coloring
  - Overlay: Background color intensity by wind speed
  
- **Theme Support**: Light and dark mode with theme-aware colors
- **Global City Selection**: 15+ preset cities or custom location search
- **GPS Integration**: Get weather for your device's location
- **Interactive Tooltips**: Click any hour to see detailed weather breakdown
- **Riding Windows**: Optional ideal and good riding periods, based on configurable weather, schedules, and estimated road drying
- **Responsive Design**: Works on desktop and touch devices
- **Test Mode**: Offline testing with pre-loaded forecast data

---

## Getting Started

### Quick Setup
1. Clone or download the repository
2. Open `index.html` in a modern web browser
3. Select a city or use GPS to load weather data
4. Explore forecasts with the range and layout controls

To use the optional OpenWeatherMap forecast source, copy `config.example.js` to `config.js` and add an OpenWeatherMap One Call API key to `OPENWEATHERMAP_API_KEY`. PEVcast converts that provider's metric response to the same Fahrenheit, millimetre, and miles-per-hour units used by the other forecast sources.

### No Installation Required
PEVcast is a standalone web app with no build process or dependencies to install.

---

## Requirements

- **Browser**: Any modern browser with ES6+ support
  - Chrome/Edge 90+
  - Firefox 88+
  - Safari 14+
- **Internet**: Required for real-time weather data (Open-Meteo API, or OpenWeatherMap when selected)
- **JavaScript**: Must be enabled

---

## Usage

### Main Controls

| Control | Purpose |
|---------|---------|
| **City Search** | Find weather by city name or select from 15 preset cities |
| **Range Toggle** | Switch between 24h, 72h, 168h, or Max forecast duration |
| **Layout Mode** | Choose Fit (responsive) or Scroll (fixed width) |
| **Dark/Light Theme** | Toggle between themes |
| **Wind Display** | Select wind visualization mode (Line, Barbs, Arrows, Overlay, Off) |
| **Test Mode** | Load pre-recorded forecast data (offline testing) |
| **Gradient Mode** | Customize temperature gradient visualization |

### Interactive Features
- **Click any hour** on the chart to see detailed breakdown (status line below chart)
- **Hover** to see the cursor position indicator
- **Zoom/Pan** supported in scroll layout mode
- **Day labels** appear automatically for multi-day views

### Riding Windows

Open **Menu → Ideal Riding Options** and enable **Show riding windows** at the top. The switch takes effect immediately; changes on the Conditions, Schedule, and Road Drying panels are saved with **Save**. **Cancel** discards other unsaved edits but does not undo the switch.

- The **Debug** button on the Road Drying panel copies the current riding settings, including unsaved edits, to the clipboard as `riding-options-debug-v2` JSON. It includes each day's enabled state and hours, the display/storage units, and schedule timezone for troubleshooting.
- **Ideal** defaults to 60–90°F, precipitation probability below 10%, and wind below 10 mph. **Good** defaults to 55–95°F, probability below 30%, and wind below 11 mph. Temperature endpoints are inclusive; probability and wind limits are exclusive. Both sets of thresholds are configurable and good must encompass ideal.
- Set independent hours for Monday through Sunday and uncheck days with no riding windows; disabled days retain their hours if re-enabled. The defaults are 4–11 PM Monday–Friday and noon–11 PM Saturday–Sunday, in the forecast location's local time. Existing weekday and weekend settings carry over to the corresponding days. Windows use whole-hour boundaries, include the start, and exclude the end; overnight schedules are not supported. The minimum period is two hours by default and counts consecutive qualifying Good and Ideal hours together, even across a rating change. An hour that meets neither rating breaks the period.
- Rainy and snowy forecast hours are excluded. After any forecast rain, at least one full dry hour without rain or snow is required by default before a period can begin; the drying delay is configurable. Missing recent rain history is not assumed dry. Snow alone does not trigger an additional clearing delay.
- Green indicates ideal periods and amber indicates good periods; **I** and **G** mark each day's best qualifying level. The legend lists each qualifying period's duration, forecast temperature range rounded to whole degrees, and overall day rating. Snapshot legends include the markers when enabled. The rider icon appears where there is room.
- The feature is off by default. Settings are saved locally and respect the selected temperature and wind units. It works in each forecast range, but the long-range view depends on the selected provider's available hours.
- Riding periods update as time passes and when the app returns to the foreground; this does not refresh the underlying forecast.

Precipitation probability includes rain and snow; it is not the same as forecast rain accumulation. Road drying is only an estimate based on forecast data, not a pavement measurement or a guarantee of safe riding. Snow or ice may remain after snowfall, and actual rain or drying can differ from the forecast.

---

## Data Source

PEVcast uses the **Open-Meteo API** for weather data:
- ✅ No authentication required
- ✅ Free tier available
- ✅ 16-day forecast capability
- ✅ Global coverage
- ✅ High-resolution hourly data

Visit: [https://open-meteo.com](https://open-meteo.com)

---

## File Structure

```
PEVcast/
├── .copilot/
│   └── instructions.md        # Development guidelines
├── .githooks/
│   ├── pre-commit             # Version sync before commit
│   └── pre-push               # Version consistency check before push
├── .vscode/
│   ├── launch.json            # VS Code F5 debug configuration
│   └── tasks.json             # Version automation tasks
├── icons/
│   ├── icon-192.svg           # PWA icon
│   └── icon-512.svg           # PWA icon
├── scripts/
│   ├── bump-version.ps1       # Shared version metadata automation
│   └── install-git-hooks.ps1  # Local hook installer
├── .gitignore                 # Git ignore rules
├── app.js                     # Main application logic and chart behavior
├── ride-core.js               # Riding-window weather and drying calculations
├── ride-ui.js                 # Riding-options dialog and chart overlay
├── chart-compare.html         # Forecast chart comparison tool
├── favicon.ico                # Browser favicon
├── generate-testdata.ps1      # Test data generator
├── index.html                 # DOM structure and UI
├── LICENSE.txt                # Project license
├── manifest.json              # PWA manifest
├── README.md                  # This file
├── start_server.bat           # Local server launcher
├── styles.css                 # Theming and layout
├── sw.js                      # Service worker and app-shell caching
├── testdata-2026-01-24.js     # Local test forecast data
└── version.json               # Published version metadata
```

### Key Components
- **Chart.js v4.4.1** - Core charting library
- **Chart.js Plugins** - Custom visualization layers:
  - Temperature color gradient bar
  - Diagonal hatching for past 4 hours
  - Day labels on multi-day views
  - Wind speed labels
  - Wind barbs, arrows, and overlay rendering

---

## Version History

Detailed release notes live in [REVISION_LOG.md](REVISION_LOG.md). This table remains a brief summary.

| Version | Release Date | Notable Changes |
|---------|--------------|-----------------|
| Unreleased | Pending | Feels Like overlay now expands the temperature y-axis when enabled; README file structure and version history refreshed |
| 7.12.44 | Apr 29, 2026 | Visible Hours slider tick labels, range-specific snapping controls, Weather Data modal mapping QA, mobile tooltip auto-hide, chart compare daily sunrise/sunset payload, precipitation chance fill styling |
| 7.12.x | Apr 2026 | Git hook version automation, service-worker cache version alignment, update-check workflow, PWA cache metadata |
| 7.12.24 | Mar 17, 2026 | Added wind speed labels to speed line, custom canvas plugin |
| 7.12.20 | Mar 17, 2026 | Daily wind speed range display (high/low with MPH) |
| 7.12.15 | Mar 17, 2026 | Wind display modes (barbs, arrows, overlay, line) |
| 7.11.0  | Earlier      | Initial development |

---

## Development Notes

- All file versions track increments (0.001 per change) in:
  - File headers (`// app.js @version X.X.XX`)
  - HTML version object
  - Console startup message
- Git hooks now automate version syncing:
  - `pre-commit` bumps and stages version metadata for changed HTML/CSS/JS assets
  - `pre-push` validates that version metadata is still in sync
- Uses vanilla JavaScript (ES6+) with no frameworks
- Responsive design with CSS custom properties for theming
- Plugin-based architecture for Chart.js extensibility

### Version Automation

- Run `powershell -ExecutionPolicy Bypass -File .\scripts\install-git-hooks.ps1` once per clone to install the local hooks.
- `scripts\bump-version.ps1` is the shared source of truth for version updates.
- The hook treats `app.js`, `sw.js`, `manifest.json`, and `version.json` as part of the JS/app build version bucket.
- The hook keeps `sw.js` `CACHE_VERSION` aligned to the HTML/CSS/JS version set so browser service-worker caches refresh with each app release.

### VS Code Workflow

- Use `Terminal -> Run Task...` and choose `PEVcast: Version Check` to verify version metadata before a commit.
- Use `Terminal -> Run Task...` and choose `PEVcast: Sync Versions Now` if you want to update version numbers before staging files.
- After that, use normal VS Code Source Control for `stage -> commit -> push`.
- If the hooks are installed, `pre-commit` will bump/sync version metadata automatically and `pre-push` will block an out-of-sync push.

---

## Browser Console

On startup, the console logs the version for quick reference:
```
[WeatherApp] app.js 7.12.24
```

---

## Tips & Tricks

- **Multiple days?** Day-of-week labels appear automatically on the top axis
- **Offline testing?** Enable Test Mode to load pre-recorded forecast data
- **Custom cities?** Search by city name (e.g., "Denver, CO") for any location
- **Precision readings?** Click a specific hour for detailed breakdown in the status line below the chart
- **Dark mode?** Automatically respects your system preference on first load

---

## License & Attribution

Built with Open-Meteo weather data API.

---

**Have questions or feature requests?** Check the `.copilot/instructions.md` file for development context.
