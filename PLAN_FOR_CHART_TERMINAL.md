# Chart Terminal Extraction Plan

## Complete Guide to Replicating the KBT TV Chart Terminal in a New Application

---

## 1. Architecture Overview

The KBT TV Chart Terminal is a **multi-chart trading workspace** built with:
- **Backend**: Python/Flask serving Jinja2 templates + REST APIs for layout/symbol/data persistence
- **Frontend**: Vanilla JS (no framework), TradingView Lightweight Charts library, CSS with dark mode
- **Data pipeline**: Static JSON candle files served via Flask, with manifest-based discovery

### Module Dependency Graph (Critical - scripts MUST load in this exact order)

```
index.html (template, loads scripts in order)
  +-- lightweight-charts.standalone.production.js   (TradingView LWC library, loaded FIRST)
  +-- replay_utils.js           -> window.KBTReplayUtils        (pure utilities)
  +-- services.js               -> window.KBTServices            (HTTP layer)
  +-- ui_templates.js           -> window.KBTUITemplates         (HTML templates)
  +-- drawings_engine.js        -> window.KBTDrawingsEngine      (drawing primitives)
  +-- layout_apply.js           -> window.KBTLayoutApply         (deserialize layout)
  +-- layout_manager.js         -> window.KBTLayoutManager       (CRUD operations)
  +-- layout_snapshot.js        -> window.KBTLayoutSnapshot      (serialize layout)
  +-- simulator_engine.js       -> window.KBTSimulatorEngine     (trade math)
  +-- simulation_store.js       -> window.KBTSimulationStore     (persistence)
  +-- app_simulation_module.js  -> globals: charts[], allLevels[] (CORE: chart creation, replay, sim)
  +-- app_drawings_replay_module.js -> drawing settings UI, replay timeline
  +-- app_charts_module.js      -> candle stats, trade history overlay, appearance
  +-- app_layout_module.js      -> layout popout, create/save/load UI
  +-- app.js                    -> empty stub (entry point)
  +-- app_side_nav.js           -> side navigation
  +-- styles.css + dark_mode.css (loaded via link in head)
```

### Global State Variables

```javascript
// Defined in app_simulation_module.js
window.charts = [];                    // Array<chartObj> - all active charts
window.allLevels = [];                 // Array<level/ray/box/vline> - all drawings
window.workspace;                      // DOM ref to #workspace
window.activeChart;                    // Currently focused chartObj
window.drawMode;                       // null|"rr"|"fib"|"vline"|"box"|"horizontal"
window.replayMode;                     // boolean
window.rrGroupSettings = new Map();    // groupId -> settings
window.fibGroupSettings = new Map();   // groupId -> settings
window.topZ = 100;                     // Z-index counter for bringToFront()

// Defined in app_charts_module.js
window.tradeHistoryState = null;       // Trade history overlay state
window.terminalFullscreenOpen = false; // Fullscreen mode flag
window.chartSwitchBarOrder = [];       // User-defined tab order
```

### Chart Object Shape (chartObj)

```javascript
{
    chart: LightweightCharts.createChart(...),   // LWC instance
    series: chart.addSeries(CandlestickSeries), // Candlestick series
    box: HTMLDivElement,                         // Container div.chartBox
    canvasEl: HTMLDivElement,                    // .chartCanvas container
    rangeBoxOverlay: HTMLCanvasElement,          // Canvas overlay for range boxes
    tradeHistoryOverlay: HTMLCanvasElement,      // Canvas overlay for trade history
    candleStatsEl: HTMLDivElement,               // Candle stats table
    candleStatsToggleBtn: HTMLButtonElement,
    candleStatsEnabled: boolean,
    granularity: number,                         // Minutes (e.g. 60)
    granularityKey: string,                      // "h1", "m15", etc.
    symbolKey: string,                           // "gold", "nasdaq"
    symbolSelect: HTMLSelectElement,             // Per-chart symbol dropdown
    tfSelect: HTMLSelectElement,                 // Per-chart timeframe dropdown
    simLabel: HTMLDivElement,                    // Sim date label
    candleCountdownEl: HTMLDivElement,           // Countdown timer
    fullData: Array<{time,open,high,low,close}>, // All candle data
    displayData: Array,                           // Currently displayed data
    dataReady: boolean,
    loadingEl: HTMLDivElement,
    loadingTextEl: HTMLDivElement,
    loadingRetryBtn: HTMLButtonElement,
    drawingsVisible: boolean,
    undoStack: Array,
    redoStack: Array,
    snapStrength: "off"|"weak"|"strong",
    ohlcTooltip: boolean,
    _viewportRefreshPending: boolean,
    resizeObserver: ResizeObserver,
    _crosshairHandler: Function,
    _tradeHistoryOverlaySig: string,
    fullscreen: boolean,
    prevLeft: string, prevTop: string,          // Saved position before fullscreen
    ohlcTip: HTMLDivElement,                    // OHLC tooltip element
    replayIndex: number,                         // Current replay position
    replayUI: HTMLDivElement                     // Replay controls attached to chart
}
```

---

## 2. Files to Copy (Complete List)

### Frontend Files (from static/)

| File | Lines | Role | Priority |
|------|-------|------|----------|
| `lightweight-charts.standalone.production.js` | vendored | TradingView Lightweight Charts library | MUST |
| `core_utils.js` | 731 | Timezone parsing, clipboard, modal dialogs, caching | MUST |
| `services.js` | 32 | HTTP get/post/delete helpers | MUST |
| `ui_templates.js` | ~500 | HTML template strings for sim panel, orders terminal | MUST (for replay/sim) |
| `drawings_engine.js` | ~400 | Vertical levels, rectangle boxes, chart placement | MUST |
| `layout_apply.js` | ~300 | Deserialize layout snapshot into live state | MUST |
| `layout_manager.js` | ~400 | Layout CRUD (save/load/delete via API) | MUST |
| `layout_snapshot.js` | ~200 | Serialize current state to JSON | MUST |
| `replay_utils.js` | ~100 | Replay index math, partial candle building | MUST (for replay) |
| `simulator_engine.js` | ~150 | Pure trade math (PnL, sizing, validation) | MUST (for sim) |
| `simulation_store.js` | ~300 | Simulation localStorage persistence | MUST (for sim) |
| `app_simulation_module.js` | 3888 | CORE: chart creation, replay, sim visuals, crosshair | MUST |
| `app_drawings_replay_module.js` | 4167 | Drawing settings UI, replay timeline, background series | MUST |
| `app_charts_module.js` | 8897 | Candle stats, trade history overlay, appearance templates | MUST |
| `app_layout_module.js` | 2029 | Layout pop-out, create/save/load UI, simulation restore | MUST |
| `app_side_nav.js` | ~200 | Side navigation behavior | OPTIONAL |
| `styles.css` | 1453 | All terminal styles | MUST |
| `dark_mode.css` | 4511 | Dark theme | MUST |
| `app.js` | 3 | Empty stub entry point | MUST |

### Template Files (from templates/)

| File | Role |
|------|------|
| `index.html` | Terminal page - HTML structure, toolbar, modals, script loading |
| `_app_side_nav.html` | Side nav / top bar partial |

---

## 3. HTML Structure (index.html)

The terminal page has this exact structure:

```
<body class="flex-column, overflow-hidden">
  +-- #appShellLoading          (splash spinner, z-index:30000)
  +-- #appTopBar                (top bar with brand, timezone, dark mode, profile)
  +-- #controls                 (main toolbar - 3 rows)
  |   +-- Row 1: start/end datetime inputs, updateBtn, granularitySelect, symbolSelect, addChartBtn, refreshBtn, replayBtn, tradeHistoryBtn
  |   +-- Row 1b: rangeBoxBtn, rangeBoxClearBtn, candleStatsRows
  |   +-- Top-Right: toggleDrawings, minAll, restoreAll, resetAll, closeAll, crosshairInfoPanel, popoutChartsBtn
  |   +-- Sync checkboxes: syncDrawings, globalCandleStats
  |   +-- Row 2: appearanceBtn, hidden color inputs, layoutName, createLayoutBtn, saveBtn, layoutsSelect, loadBtn, deleteLayoutBtn
  +-- #replayControls           (hidden, replay playback bar)
  +-- #tradeSimPanel            (hidden, sim direction/qty/SL/TP)
  +-- .workspace#workspace      (main chart canvas, charts are absolutely positioned inside)
  +-- #minimizedBar             (bottom bar with minimized chart tabs)
  +-- #terminalFullscreenToolbar (hidden, shown only in fullscreen mode)
  +-- #toastContainer           (fixed bottom-right notifications)
  +-- #appBootLoading           (boot loading overlay, z-index:30000)
  +-- Modals: appearanceModal, rangeBoxModal, replayModal, tradeHistoryModal, overwriteModal, createLayoutModal
</body>
```

### Key Toolbar Controls

| Control | ID | Type | Purpose |
|---------|-----|------|---------|
| Global timeframe | `#granularity` | select | 1m,2m,3m,5m,10m,15m,30m,1h(default),4h,4h NY,Daily,Daily NY,Weekly,Weekly NY,Monthly,Monthly NY |
| Global symbol | `#symbolSelect` | select | Populated from export manifest |
| Start date | `#start` | datetime-local | Range start |
| End date | `#end` | datetime-local | Range end |
| Display timezone | `#crosshairTimezone` | select | UTC+5, UTC, Asia/Karachi, EEST, NY, Tokyo |
| Sync drawings | `#syncDrawings` | checkbox | default checked |
| Candle stats global | `#globalCandleStats` | checkbox | |
| Candle stats rows | `#candleStatsRows` | input (1-20) | default 3 |
| Layout selector | `#layouts` | select | Populated from API |
| Layout name | `#layoutName` | input text | For creating/saving layouts |
| Hidden appearance inputs | `#bg`, `#bull`, `#bear`, `#borderColor`, `#bullBorderColor`, `#bearBorderColor`, `#priceLineColor`, `#textColor`, `#gridToggle` | hidden inputs | Store current chart appearance |

### Inline Script Block (template injection from Flask)

```javascript
window.APP_USER = "{{ current_user }}";
window.APP_CONFIG = {
    env: "{{ app_env }}",
    currentRole: "{{ current_role }}",
    userRoles: {{ user_roles|tojson }},
    preloadFullGranularityKeys: {{ preload_full_granularities|tojson }}
};
```

---

## 4. Backend API Endpoints to Replicate

### Candle Data Pipeline

**GET /api/export-manifest**
- Purpose: Discover all symbols + dataset URLs
- Response shape:
```json
{
  "symbols": ["gold", "nasdaq"],
  "datasets_by_symbol": {
    "gold": {
      "m1": {
        "url": "/data/exports/gold/XAUUSD_m1.json",
        "filename": "XAUUSD_m1.json",
        "mode": "single_file",
        "min_time_utc": "2024-01-01T00:00:00Z",
        "max_time_utc": "2024-12-31T23:59:59Z",
        "updated_at": "2024-12-31T23:59:59Z",
        "size_bytes": 12345
      },
      "m15": {},
      "h1": {},
      "d": {}
    }
  }
}
```
- Built by scanning EXPORTS_DIR subdirectories for manifest.json files

**GET /data/exports/<path:filename>**
- Purpose: Serve static JSON candle data files directly from EXPORTS_DIR
- Auth: @login_required

**GET/POST /api/user-preferences/data-source**
- Purpose: Server vs local data source mode
- Response: `{ "ok": true, "settings": { "mode": "server"|"local", "localBaseUrl": "..." } }`

### Candle Data Format (in JSON files)

```json
[
  {
    "time": 1719436800,
    "time_ISO": "2024-06-27T00:00:00Z",
    "open": 2324.5,
    "high": 2330.1,
    "low": 2320.3,
    "close": 2328.7
  }
]
```

### Layout CRUD

| Endpoint | Method | Body / Response |
|----------|--------|-----------------|
| `/api/layouts/all` | GET | Returns `[{ id, owner, name, updated_at }]` |
| `/api/layouts/<id>` | GET | Returns `{ id, owner, env, name, data: { settings, charts, levels, rrGroupSettings, fibGroupSettings } }` |
| `/api/layouts/mirror` | POST | Body: `{ name, data }` -> creates/upserts -> `{ ok: true, id: "uuid" }` |
| `/api/layouts/<id>` | DELETE | Returns `{ ok: true }` |

### Appearance Templates

| Endpoint | Method | Response |
|----------|--------|----------|
| `/api/appearance/templates` | GET | `{ ok: true, templates: [{ name, data: {bg,bull,bear,bullBorder,bearBorder,priceLine,text,grid}, isDefault }] }` |
| `/api/appearance/templates` | POST | Body: `{ templates: [{ name, data, isDefault }] }` |
| `/api/appearance/templates/<name>` | DELETE | Cannot delete defaults |

### Symbol Management

**GET /api/symbol-manager/symbols**
- Returns: `{ symbols: [{ name, simpleClosesSyncSymbol, aliases, inputPath, exportsPath }] }`
- Requires super_admin role

### Layout Snapshot Shape (what gets saved/loaded)

```json
{
  "settings": {
    "bg": "#ffffff", "bull": "#26a69a", "bear": "#ef5350",
    "bullBorder": "#000000", "bearBorder": "#000000", "border": "#000000",
    "priceLine": "#000000", "text": "#000000", "grid": "off",
    "timezone": "Asia/Karachi"
  },
  "charts": [
    {
      "x": "10px", "y": "10px", "w": "760px", "h": "360px",
      "gKey": "h1", "g": "60", "s": "gold",
      "candleStatsEnabled": false, "snapStrength": "off", "fs": false
    }
  ],
  "rrGroupSettings": [
    {
      "groupId": "uuid", "extendMode": "normal", "extendBars": 20,
      "lineWidth": 2, "lineStrength": "solid",
      "entryColor": "#2563eb", "stopColor": "#ef4444", "targetColor": "#22c55e",
      "bgEnabled": false, "stopEntryBgColor": "#ef4444", "entryTargetBgColor": "#22c55e"
    }
  ],
  "fibGroupSettings": [
    {
      "groupId": "uuid", "extendMode": "normal", "extendBars": 20,
      "basePrice": 2300.0, "topPrice": 2400.0,
      "levels": [
        { "id": "uuid", "value": 0, "color": "#ef4444", "enabled": true },
        { "id": "uuid", "value": 0.236, "color": "#f59e0b", "enabled": true },
        { "id": "uuid", "value": 0.382, "color": "#22c55e", "enabled": true },
        { "id": "uuid", "value": 0.5, "color": "#3b82f6", "enabled": true },
        { "id": "uuid", "value": 0.618, "color": "#8b5cf6", "enabled": true },
        { "id": "uuid", "value": 0.786, "color": "#ec4899", "enabled": true },
        { "id": "uuid", "value": 1.0, "color": "#6366f1", "enabled": true }
      ]
    }
  ],
  "levels": [
    { "type": "ray", "price": 2350.0, "startTime": 1719436800, "endTime": null,
      "color": "#2563eb", "role": "entry", "groupId": "uuid", "chartIndex": 0, "settings": {} },
    { "type": "level", "price": 2300.0, "color": "#ef4444", "label": "Support",
      "chartIndices": [0, 1], "lines": [{"chartIndex": 0}], "settings": {} },
    { "type": "vline", "time": 1719436800, "color": "#888888",
      "settings": {}, "chartIndex": 0 },
    { "type": "box", "startTime": 1719436800, "endTime": 1719523200,
      "topPrice": 2400.0, "bottomPrice": 2300.0, "borderColor": "#3b82f6",
      "bgColor": "#3b82f6", "settings": {"borderStyle": "solid"}, "chartIndex": 0 }
  ]
}
```

---

## 5. TradingView Lightweight Charts Configuration

### Chart Creation Config

```javascript
const chart = LightweightCharts.createChart(canvasEl, {
    width: box.clientWidth,
    height: box.clientHeight - 45,  // 45px for header+controls
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    timeScale: {
        timeVisible: true,
        secondsVisible: false,
        rightBarStaysOnScroll: true,
        tickMarkFormatter: (time, tickType) => {
            const tz = document.getElementById("timezone")?.value || "Asia/Karachi";
            return KBTCoreUtils.formatInTZ(time, tz).slice(11, 16);
        }
    },
    layout: {
        background: { color: bgValue },
        textColor: textColorValue
    },
    localization: {
        timeFormatter: (time) => {
            const tz = document.getElementById("timezone")?.value || "Asia/Karachi";
            return KBTCoreUtils.formatInTZ(time, tz);
        }
    }
});

const series = chart.addSeries(LightweightCharts.CandlestickSeries, {
    upColor: bullColor,
    downColor: bearColor,
    borderUpColor: bullBorderColor,
    borderDownColor: bearBorderColor,
    wickUpColor: bullBorderColor,
    wickDownColor: bearBorderColor,
    priceLineVisible: true,
    priceLineColor: priceLineColor
});
series.setData([]);
```

### Library Methods Used Throughout the Codebase

| Method | Purpose |
|--------|---------|
| `LightweightCharts.createChart(container, options)` | Create chart instance |
| `chart.addSeries(CandlestickSeries, options)` | Add candlestick series |
| `chart.addSeries(LineSeries, options)` | Add line series (for drawings, history lines) |
| `chart.addSeries(BaselineSeries, options)` | Add baseline series (for RR/Fib background bands) |
| `series.setData(candleArray)` | Set candle data: `[{time: unixSec, open, high, low, close}]` |
| `series.createPriceLine({price, color, lineWidth, lineStyle, axisLabelVisible, title})` | Create horizontal price line |
| `series.removePriceLine(line)` | Remove a price line |
| `series.setMarkers(markersArray)` | Set text markers: `[{time, position, color, shape, text}]` |
| `chart.subscribeCrosshairMove(handler)` | Crosshair move: handler receives `{time, point, seriesData}` |
| `chart.timeScale().subscribeVisibleLogicalRangeChange(handler)` | Viewport change events |
| `chart.timeScale().fitContent()` | Auto-fit all content |
| `chart.timeScale().setVisibleLogicalRange({from, to})` | Set visible range |
| `chart.timeScale().getVisibleLogicalRange()` | Get visible range |
| `chart.remove()` | Dispose chart |
| `chart.resize(w, h)` | Resize chart |
| `chart.removeSeries(series)` | Remove a series |
| `chart.applyOptions(opts)` | Apply options to chart |

### Drawing Series Patterns

**Horizontal Ray (levels, RR entry/stop/target, Fib lines):**
```javascript
const raySeries = chart.addSeries(LightweightCharts.LineSeries, {
    color: priceColor,
    lineWidth: 2,
    lineStyle: LightweightCharts.LineStyle.Solid,
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false
});
raySeries.setData([
    { time: startTimeUnix, value: price },
    { time: endTimeUnix, value: price }
]);
```

**Rectangle Box Fill (BaselineSeries):**
```javascript
const fillSeries = chart.addSeries(LightweightCharts.BaselineSeries, {
    baseValue: { type: 'price', price: bottomPrice },
    topFillColor1: 'rgba(59,130,246,0.2)',
    topFillColor2: 'rgba(59,130,246,0.2)',
    bottomFillColor1: 'rgba(59,130,246,0.08)',
    bottomFillColor2: 'rgba(59,130,246,0.08)',
    topLineColor: 'transparent',
    bottomLineColor: 'transparent',
    priceLineVisible: false,
    lastValueVisible: false
});
```

**RR Background Band (BaselineSeries):**
```javascript
const bgSeries = chart.addSeries(LightweightCharts.BaselineSeries, {
    baseValue: { type: 'price', price: stopPrice },
    topFillColor1: 'rgba(239,68,68,0.15)',
    topFillColor2: 'rgba(239,68,68,0.15)',
    bottomFillColor1: 'rgba(239,68,68,0.05)',
    bottomFillColor2: 'rgba(239,68,68,0.05)',
    topLineColor: 'transparent',
    bottomLineColor: 'transparent',
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false
});
```

**Trade History Canvas Overlay Pattern (raw canvas, NOT LWC series):**
```javascript
const ctx = tradeHistoryOverlay.getContext('2d');
ctx.clearRect(0, 0, width, height);
const timeToX = (time) => chart.timeScale().timeToCoordinate(time);
const priceToY = (price) => series.priceToCoordinate(price);

ctx.beginPath();
ctx.strokeStyle = '#2563eb';    // entry blue
ctx.setLineDash([2, 5]);       // dotted
ctx.moveTo(timeToX(startTime), priceToY(entryPrice));
ctx.lineTo(timeToX(endTime), priceToY(entryPrice));
ctx.stroke();
// BUY: left-pointing arrow green (#10b981)
// SELL: right-pointing arrow pink (#fb7185)
```

---

## 6. Core Function Signatures

### Chart Lifecycle

```javascript
addChart(state?) -> chartObj
// state: { x, y, w, h, gKey, g, s, snapStrength, candleStatsEnabled, fs }

loadCandles(chartObj, options?) -> Promise<void>
// options: { preserveViewport: boolean }

resizeChart(chartObj) -> void
resetView(chartObj) -> void
disposeChart(chartObj) -> void
fitAllCharts() -> void
minimizeChart(chartObj) -> void
restoreChart(chartObj) -> void
```

### Data Loading Pipeline

```javascript
loadExportManifest() -> Promise<void>
// Fetches GET /api/export-manifest, populates exportManifest, exportSymbols

loadDatasetByKey(granKey, options) -> Promise<Array>
// options: { symbol, startUnix, endUnix }
// Handles single_file and chunked modes, LRU caching (max 8 datasets, 24 chunks)

sanitizeCandlestickRowsForSeries(rows, options) -> Array
normalizedRowUnixTime(row, granKey) -> number
getExportDateRange(granMinutes, symbol) -> { min, max }
```

### Drawing Functions

```javascript
addLevel(price, color, label, options) -> levelObject
createHorizontalRay(chartObj, price, time, options) -> rayObject
addRiskReward() -> void
createVerticalLevel(chartObj, time, skipHistory?) -> vlineObject
createRectangleBox(chartObj, t1, p1, t2, p2, skipHistory?) -> boxObject
clearDrawMode() -> void
deleteSelectedDrawing() -> void
```

### Crosshair Sync Pattern

```javascript
chart.subscribeCrosshairMove(({ time, point, seriesData }) => {
    if (crosshairSyncLock) return;
    crosshairSyncLock = true;
    charts.forEach(c => {
        if (c === sourceChart) return;
        const bar = nearestBarCloseAtTime(c, time);
        if (bar) setCrosshairCompat(c, time, bar.close);
        else clearCrosshairCompat(c);
    });
    crosshairSyncLock = false;
    updateCrosshairInfoPanel(time);
});
```

---

## 7. Implementation Steps (for the other LLM)

### Phase 1: Project Setup
1. Create Flask app with blueprint structure
2. Set up static file serving for `/static/` and `/data/exports/`
3. Create Jinja2 template with the exact HTML structure from index.html
4. Copy `lightweight-charts.standalone.production.js` to static/
5. Set up script loading order in template (EXACT ORDER from dependency graph)

### Phase 2: Backend API
1. Implement `/api/export-manifest` - scan exports directory for manifest.json files
2. Implement `/data/exports/<path>` - serve static JSON candle data files
3. Implement layout CRUD endpoints with MySQL persistence
4. Implement appearance template endpoints
5. Implement symbol management endpoint
6. Implement user preferences endpoint

### Phase 3: Core Chart System
1. Copy all 15 JS modules to static/
2. Implement boot sequence (window.APP_USER, APP_CONFIG injection)
3. Implement `addChart()` - create chartBox DOM, instantiate LWC, wire events
4. Implement `loadExportManifest()` + `loadDatasetByKey()` - data loading pipeline
5. Implement `loadCandles()` - per-chart data fetch, sanitize, set data
6. Implement `fitAllCharts()` - grid auto-layout
7. Implement `resetView()` / `resizeChart()`

### Phase 4: Chart Features
1. Crosshair sync between charts
2. OHLC tooltip on mousemove
3. Zoom controls (+/-/reset)
4. Per-chart symbol/timeframe selectors
5. Global symbol/timeframe selectors with sync
6. Date range filtering
7. Candle stats overlay table
8. Loading overlay with retry
9. Chart switch bar (minimized tabs at bottom)

### Phase 5: Drawing System
1. Horizontal levels across charts (LineSeries per chart)
2. Horizontal rays with groups (start time + price)
3. Risk/Reward groups (3 linked rays: entry + stop + target)
4. Fibonacci groups (7 levels with colored bands via BaselineSeries)
5. Vertical lines (single-bar-width LineSeries)
6. Rectangle boxes (4 border LineSeries + 1 BaselineSeries fill)
7. Drawing settings UI panels (floating, draggable DOM panels)
8. Magnet/snap mode (off/weak/strong)
9. Undo/redo per chart (snapshot-based)
10. Drawing sync across charts (controlled by #syncDrawings checkbox)

### Phase 6: Trade History Overlay
1. Canvas overlay rendering (price lines + execution arrows)
2. Trade history state management (entry/exit times, prices, SL, TP)
3. Playback system (step forward/back, play/pause, speed 0.5x-8x)
4. Partial candle construction at cutoff point using 1-minute base data
5. Copy/paste trade history as JSON

### Phase 7: Replay/Simulation
1. m1 replay timeline with dynamic loading (initializeReplayTimelineAround)
2. Per-chart partial candle rendering during replay (buildPartialCandleFromRange)
3. Simulator panel (entry/exit/SL/TP, market/pending orders)
4. Visual order placement (drag lines on chart via simLineDrag)
5. Trade execution and P/L tracking (processTradeForReplayStep)
6. Orders terminal (open/closed trades table)
7. Auto-pause conditions (SL/TP hit, pending execution, price level)
8. Save/load simulation sessions to localStorage

### Phase 8: Layout System
1. Create layout modal (chart count 1-20, charts per row 1-20)
2. Layout snapshot building (buildLayoutSnapshot)
3. Layout save/load/delete via API
4. Layout restore (charts + settings + drawings + RR/Fib groups)
5. Pop-out charts into separate browser window (window.open + DOM migration)
6. Terminal fullscreen mode (body class toggle + custom toolbar)

### Phase 9: Appearance System
1. Appearance modal with color pickers (bg, bull, bear, borders, priceLine, text)
2. Live preview on change
3. Save/load/delete templates via API
4. 4 built-in default templates: LightBlack/White, LightBlue/Red, DarkBlue/Red, DarkPurple
5. Dark mode toggle (data-theme="dark" on html element)

### Phase 10: Polish
1. Copy CSS files (styles.css, dark_mode.css)
2. Dark mode with CSS custom properties (--dm-bg, --dm-surface, --dm-text, etc.)
3. Toast notifications (#toastContainer)
4. Boot loading overlay (#appBootLoading)
5. Keyboard shortcuts (Tab/Shift+Tab for chart switching)
6. Clipboard integration for date/time inputs (paste buttons)
7. ResizeObserver on each chartBox for auto-resize
8. Draggable chart windows via chart header
9. Z-index management via bringToFront()

---

## 8. Key Design Patterns to Preserve

1. **Free-form chart positioning** - Charts are absolutely positioned divs (NOT CSS grid). `findChartPlacement()` uses grid-scan algorithm to avoid overlap.

2. **Chart object as state container** - Each `chartObj` holds its own data, UI refs, undo stacks, and configuration. No separate state management library.

3. **Canvas overlay pattern** - Trade history and range boxes use raw `<canvas>` elements overlaid on the LWC canvas, manually converting price/time coordinates via `chart.timeScale().timeToCoordinate()` and `series.priceToCoordinate()`.

4. **Cross-chart sync via iteration** - Drawing sync, crosshair sync, symbol sync all iterate the global `charts[]` array with a `crosshairSyncLock` boolean to prevent recursive loops.

5. **Dependency injection factories** - `layout_apply`, `layout_manager`, `layout_snapshot`, `simulation_store` all use `create(deps)` pattern for testability and decoupling.

6. **LRU caching** - Data caching with `Map` + max entries (8 for datasets, 24 for chunks). Deduplication of in-flight requests via `exportDatasetLoadPromises`.

7. **RAF-throttled rendering** - Overlay redraws use `requestAnimationFrame` with signature-based change detection (`_tradeHistoryOverlaySig`). Only re-renders if dimensions or line positions changed.

8. **Debounced viewport refresh** - 80ms debounce for extended line redraws on scroll/zoom via `scheduleViewportRefresh()`.

9. **Imperative DOM creation** - All chart boxes, headers, controls, modals are created via `document.createElement()` (no innerHTML for interactive elements). HTML strings used only for static template content via `ui_templates.js`.

10. **Global mutable state** - All state lives on `window.*` globals. No modules, no bundler, no imports/exports. Modules communicate via `window.*` function references and direct global access.

---

## 9. What NOT to Copy

- `kbt.py` - standalone Plotly viewer
- `breakout_strategy.py`, `fade_strategy.py`, `onion_strategy.py`, etc. - strategy backends
- `trades_analyzer.html`, playbook pages, calculator, candle finder, etc. - other app pages
- `candle_finder.js`, `calculator.js`, `trades_analyzer.js`, etc. - other tool JS
- Side nav links to non-terminal pages
- Docker/deployment files (unless needed)
- Data export/import scripts (export_candles.py, data_merger.py, etc.)

---

## 10. Granularity Key System

### Standard Granularities

| Key | Minutes | Label |
|-----|---------|-------|
| `m1` | 1 | 1m |
| `m2` | 2 | 2m |
| `m3` | 3 | 3m |
| `m5` | 5 | 5m |
| `m10` | 10 | 10m |
| `m15` | 15 | 15m |
| `m30` | 30 | 30m |
| `m45` | 45 | 45m |
| `h1` | 60 | 1h |
| `h4` | 240 | 4h |
| `d` | 1440 | Daily |
| `w` | 10080 | Weekly |
| `m` | 43200 | Monthly |

### New York Session Granularities

| Key | Minutes | Label |
|-----|---------|-------|
| `nyh4` | 240 | 4h NY |
| `nyd` | 1440 | Daily NY |
| `nyw` | 10080 | Weekly NY |
| `nym` | 43200 | Monthly NY |

NY granularities map to the same minute values but have different session boundaries.

---

## 11. Appearance Snapshot Shape

```javascript
{
    bg: "#ffffff",           // Background color
    bull: "#26a69a",         // Bullish candle body color
    bear: "#ef5350",         // Bearish candle body color
    bullBorder: "#000000",   // Bullish candle border/wick color
    bearBorder: "#000000",   // Bearish candle border/wick color
    priceLine: "#000000",    // Current price line color
    text: "#000000",         // Time axis text color
    grid: "off"              // Grid visibility ("on" or "off")
}
```

### Built-in Default Templates

1. **LightBlack/White**: bg=#ffffff, bull=#ffffff, bear=#000000, bullBorder=#000000, bearBorder=#000000, priceLine=#0000ff, text=#000000, grid=off
2. **LightBlue/Red**: bg=#ffffff, bull=#26a69a, bear=#ef5350, bullBorder=#26a69a, bearBorder=#ef5350, priceLine=#000000, text=#000000, grid=off
3. **DarkBlue/Red**: bg=#131722, bull=#26a69a, bear=#ef5350, bullBorder=#26a69a, bearBorder=#ef5350, priceLine=#42a5f5, text=#d1d4dc, grid=off
4. **DarkPurple**: bg=#1a1333, bull=#8b72e8, bear=#f87171, bullBorder=#8b72e8, bearBorder=#f87171, priceLine=#a08df0, text=#e8e0f5, grid=off

---

## 12. CSS Architecture Summary

### Page Layout

```
body (flex column, overflow hidden, height 100%)
  +-- #controls (flex: 0 0 auto, padding 10px 14px, flex-wrap, gap 10px)
  +-- .workspace (flex: 1 1 auto, position: relative, min-height: 0)
  |   +-- .chartBox (position: absolute, resize: both, border-radius: 12px)
  |       +-- .chartHeader (cursor: move, flex-wrap, padding 6px 8px)
  |       +-- .ohlc (font-size: 12px)
  |       +-- .chartCanvas (flex: 1 1 auto)
  |       +-- .chartBottomControls (position: absolute, bottom 30px, hidden until hover)
  |       +-- .candleStatsOverlay (position: absolute, top 6px, right 76px, z-index 60)
  |       +-- .chartLoading (position: absolute, inset: 0, rgba overlay)
  +-- #minimizedBar (flex: 0 0 auto, overflow-x: auto)
```

### Chart Box Styling

```css
.chartBox {
    position: absolute;
    background: #ffffff;
    border: 1px solid #dce3ec;
    border-radius: 12px;
    box-shadow: 0 8px 24px rgba(0,0,0,0.08);
    overflow: hidden;
    display: flex; flex-direction: column;
    resize: both;
    min-width: 360px; min-height: 260px;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.chartBox:hover { border-color: #3b82f6; }
.chartBox:active { box-shadow: 0 12px 30px rgba(59,130,246,0.35); }

.chartBox.fullscreen {
    position: absolute !important; top: 0; left: 0;
    width: 100% !important; height: 100% !important;
    z-index: 999 !important;
    resize: none !important; border-radius: 0 !important;
}
```

### Dark Mode Activation

```css
[data-theme="dark"] { /* all dark theme rules */ }
```

Activated by setting `data-theme="dark"` on `<html>`. Persisted in `localStorage.getItem('kbt_theme')`. CSS custom properties used:

```
--dm-bg: #0d0a19          (deepest background)
--dm-surface: #1a1333      (card/panel surfaces)
--dm-surface-hi: #221a42   (elevated surfaces)
--dm-border: #2e2555       (borders)
--dm-text: #e8e0f5         (primary text)
--dm-text-2: #b0a3cc       (secondary text)
--dm-primary: #8b72e8      (accent color)
--dm-success: #34d399      (green)
--dm-danger: #f87171       (red)
--dm-overlay: rgba(6,3,18,0.75)
```

### Five Visual Modes

1. **Normal** - full app shell visible
2. **Terminal Fullscreen** (`body.terminalFullscreenBody`) - hides #controls, shows #terminalFullscreenToolbar
3. **Charts Popup** (`body.terminalChartsPopupMode`) - shows .terminalChartsPopupHeader
4. **Charts Detached** (`body.terminalChartsDetached`) - charts sent to separate window
5. **Chart Fullscreen** (`.chartBox.fullscreen` on single chart) - one chart takes workspace

---

## 13. Cross-Module Communication

Modules communicate via:
1. **Global function calls** - `window.applySettings()`, `window.loadCandles()`, etc.
2. **Global state mutation** - `charts[]`, `allLevels[]`, `rrGroupSettings`, etc.
3. **DOM events** - `terminal:whole-screen-charts-change` custom event
4. **Direct property access** - modules read/write globals defined in other modules
5. **Dependency injection** - factory modules receive `deps` bag with references to globals and functions

No import/export, no event bus library, no pub/sub pattern. Everything is direct global access.

---

## 14. Performance Considerations

- **LRU caching**: Datasets cached in Map with max 8 entries, chunks max 24. In-flight request deduplication.
- **RAF throttling**: Overlay redraws (trade history, range boxes) use requestAnimationFrame with signature-based change detection.
- **Debounced viewport refresh**: 80ms debounce for extended line redraws on scroll/zoom.
- **Prefetching**: After manifest loads, `requestIdleCallback` prefetches common timeframes (m15, m30, h1, nyh4, nyd, d, w).
- **Version tokens**: Dataset URLs include `?v=updated_at` or `?v=size_bytes` for cache busting.
- **Chart count limit**: Layout supports 1-20 charts. Each chart creates multiple LWC series (candlestick + drawing series).

---

This plan covers every detail needed to recreate the chart terminal. The other LLM should copy all 15 JS modules verbatim from the source project, the 2 CSS files, the index.html template, and implement the backend API routes from app.py. The module loading order in index.html is critical and must match the dependency graph exactly.
