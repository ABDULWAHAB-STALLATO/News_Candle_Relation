# Chart Terminal Design Plan

## Complete App Design, HTML Structure, CSS Layout, and Color Scheme

---

# PART 1: HTML STRUCTURE (Complete DOM Tree)

## 1.1 Page Shell (`_app_side_nav.html`)

The page shell wraps every page. It provides the top bar, dark mode toggle, timezone selector, and profile menu.

### Head Imports (in the partial)
```html
<link rel="stylesheet" href="/static/dark_mode.css">
<script>
(function(){try{var t=localStorage.getItem('kbt_theme');if(t==='dark')document.documentElement.setAttribute('data-theme','dark');}catch(e){}})();
</script>
<script src="/static/core_utils.js"></script>
```

### Shell Loading Overlay (always rendered)
```html
<div id="appShellLoading" class="appShellLoading" aria-live="polite" role="status">
    <div class="appShellLoaderCard">
        <div class="appShellLoaderMark">KTJ</div>
        <div class="appShellLoaderSpinner"></div>
        <div class="appShellLoaderText">Loading {page_title}...</div>
    </div>
</div>
```

### Top Bar (`#appTopBar`)
```html
<header id="appTopBar" class="appTopBar" aria-label="Application top bar">

    <!-- Brand -->
    <div class="appTopBrand">KTJ <span>{page_title}</span></div>

    <!-- Back to Tools link (shown on tool pages) -->
    <a class="appBackToTools" href="/" title="Back to Tools">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m15 18-6-6 6-6"></path><path d="M9 12h10"></path>
        </svg>
        <span>Back to Tools</span>
    </a>

    <!-- Timezone Selector -->
    <label class="appTimezoneControl" title="Display timezone">
        <span>Timezone</span>
        <select id="timezone">
            <option value="Asia/Karachi">Asia/Karachi</option>
            <option value="UTC">UTC</option>
            <option value="Europe/Athens">Broker (EEST)</option>
            <option value="America/New_York">New York</option>
            <option value="Asia/Tokyo">Tokyo</option>
        </select>
    </label>

    <div class="appTopSpacer"></div>

    <!-- Dark Mode Toggle -->
    <button id="appThemeToggle" class="dmToggle" type="button" aria-label="Toggle dark mode">
        <span class="dmToggleIcon sun">&#9728;</span>
        <span class="dmToggleIcon moon">&#9790;</span>
        <span class="dmToggleKnob"></span>
    </button>

    <!-- Full Screen Button (terminal only) -->
    <button id="appFullScreenBtn" type="button" title="Full Screen">&#9974;</button>

    <!-- Profile Menu -->
    <div id="appProfileMenu" class="appProfileMenu">
        <button id="appProfileBtn" class="appProfileBtn" type="button" aria-haspopup="menu" aria-expanded="false">
            {current_user} <span>&#9662;</span>
        </button>
        <div id="appProfileDropdown" class="appProfileDropdown" role="menu" hidden>
            <div class="appProfileMeta">
                <span>Role</span>
                <strong>{current_role}</strong>
            </div>
            <div class="appProfileMeta">
                <span>Logged in since</span>
                <strong id="appLoggedInFor" data-login-since="{login_since_iso}">{logged_in_for}</strong>
            </div>
            <a href="/logout"><button type="button">Logout</button></a>
        </div>
    </div>
</header>
```

---

## 1.2 Terminal Page (`index.html`)

### Document Head
```html
<!DOCTYPE html>
<html lang="en-GB">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Trading Terminal</title>
    <script src="static/lightweight-charts.standalone.production.js"></script>
    <link rel="stylesheet" href="/static/styles.css">
    <link rel="stylesheet" href="/static/app_side_nav.css">
</head>
<body>
```

### Boot Loading Overlay
```html
<div id="appBootLoading" aria-live="polite" role="status">
    <div class="bootCard">
        <div class="bootSpinner"></div>
        <div class="bootText">Loading datasets and initializing workspace...</div>
    </div>
</div>
```

### Main Toolbar (`#controls`)

```html
<div id="controls">
```

#### ROW 1: Market/Data Controls
```html
    <div class="controlRow">
        <label>Start</label>
        <input type="datetime-local" id="start" step="60" lang="en-GB">

        <label>End</label>
        <input type="datetime-local" id="end" step="60" lang="en-GB">
        <button id="updateChartsBtn" title="Apply Start/End range to charts">Update Chart</button>

        <label>Granularity</label>
        <select id="granularity">
            <option value="1">1m</option>
            <option value="2">2m</option>
            <option value="3">3m</option>
            <option value="5">5m</option>
            <option value="10">10m</option>
            <option value="15">15m</option>
            <option value="30">30m</option>
            <option value="60" selected>1h</option>
            <option value="240">4h</option>
            <option value="nyh4">4h NY</option>
            <option value="1440">D</option>
            <option value="nyd">D NY</option>
            <option value="10080">W</option>
            <option value="nyw">W NY</option>
            <option value="43200">M</option>
            <option value="nym">M NY</option>
        </select>

        <label>Symbol</label>
        <select id="symbolSelect">
            <option value="" selected>Loading...</option>
        </select>

        <button id="addchartBtn" onclick="addChart()">+ Add Chart</button>
        <button id="refreshDataBtn" title="Reload candle data from filesystem">Refresh Data</button>
        <button id="replayBtn">Replay</button>
        <button id="tradeHistoryBtn" type="button">Trade History</button>
    </div>
```

#### ROW 1b: Range Box & Candle Stats
```html
    <div class="controlRow" id="rangeBoxControls">
        <strong>Range Box</strong>
        <button id="rangeBoxBtn" type="button" title="Plot daily high/low boxes for a time-of-day range">Plot Box</button>
        <button id="rangeBoxClearBtn" type="button" title="Remove range boxes from all charts">Clear</button>
        <span id="rangeBoxStatus" class="mutedInline"></span>
        <strong>Candle Stats</strong>
        <label for="candleStatsRows">Rows</label>
        <input id="candleStatsRows" type="number" min="1" max="20" step="1" value="3" style="width:64px">
    </div>
```

#### Top-Right Fixed Controls
```html
    <div class="topRightBtn">
        <div class="topRightRow">
            <button id="toggleDrawingsBtn" data-tip="Hide all drawings" title="Hide drawings">&#x1F441;</button>
            <button id="minAllBtn" data-tip="Minimize all charts">Min</button>
            <button id="restoreAllBtn" data-tip="Restore all charts">Restore</button>
            <button id="resetAllBtn" data-tip="Reset all chart views">Reset</button>
            <button id="closeAllBtn" data-tip="Close all charts">X</button>
        </div>
        <div id="crosshairInfoPanel" class="crosshairInfoPanel">
            <div id="crosshairDateDisplay" class="crosshairDateDisplay">Crosshair: --</div>
            <label for="crosshairTimezone" class="crosshairTzRow">
                <span>Crosshair TZ</span>
                <select id="crosshairTimezone" class="crosshairTzSelect">
                    <option value="Etc/GMT-5" selected>UTC+5</option>
                    <option value="UTC">UTC</option>
                    <option value="Asia/Karachi">Asia/Karachi</option>
                    <option value="Europe/Athens">Broker (EEST)</option>
                    <option value="America/New_York">New York</option>
                    <option value="Asia/Tokyo">Tokyo</option>
                </select>
            </label>
        </div>
        <div class="topRightRow">
            <button id="popoutChartsBtn" type="button">Pop Out Charts</button>
        </div>
    </div>
```

#### Sync Checkboxes
```html
    <label style="display:flex; align-items:center; gap:4px">
        <input type="checkbox" id="syncDrawings" data-tip="Sync drawings" checked>
        Sync drawings
    </label>
    <label style="display:flex; align-items:center; gap:4px">
        <input type="checkbox" id="globalCandleStats" data-tip="Toggle candle stats on all charts">
        Candle Stats
    </label>
```

#### ROW 2: Workspace/Layout Controls
```html
    <div class="controlRow">
        <button id="appearanceBtn" type="button">Appearance</button>
        <input type="hidden" id="bg" value="#ffffff">
        <input type="hidden" id="bull" value="#26a69a">
        <input type="hidden" id="bear" value="#ef5350">
        <input type="hidden" id="borderColor" value="#000000">
        <input type="hidden" id="bullBorderColor" value="#000000">
        <input type="hidden" id="bearBorderColor" value="#000000">
        <input type="hidden" id="priceLineColor" value="#0000ff">
        <input type="hidden" id="textColor" value="#000000">
        <input type="hidden" id="gridToggle" value="off">

        <strong>Layout</strong>
        <input id="layoutName" placeholder="name">
        <button id="createLayoutBtn" type="button" onclick="openCreateLayoutModal()">Create Layout</button>
        <button onclick="saveLayout()">Save</button>
        <select id="layouts"></select>
        <button onclick="loadLayout(layouts.value)">Load</button>
        <button id="layoutDeleteBtn" onclick="deleteLayout()" data-tip="Delete dashboard" title="Delete dashboard">&#x1F5D1;</button>
    </div>
```

#### ROW 3: Replay Controls (hidden by default)
```html
    <div id="replayControls" class="controlRow" style="display:none">
        <button id="playReplay">Play</button>
        <button id="endReplayBtn" style="display:none">Stop</button>
        <button id="jumpLatestBtn">Latest</button>
        <strong>Speed</strong>
        <input id="replay_Speed" type="range" min="1" max="30" step="1" value="1">
        <span id="speedLabel">1 Min Candle / Sec</span>
        <strong>Progress</strong>
        <input id="progressBar" type="range" min="1" value="1" style="width:220px">
        <span id="progressPercent">0%</span>
        <input id="jumpTime" type="datetime-local" lang="en-GB">
        <button id="jumpBtn">Jump</button>
    </div>
```

#### ROW 3b: Trade Simulator Panel (hidden by default)
```html
    <div id="tradeSimPanel" class="controlRow" style="display:none">
        <strong>Trade Simulator</strong>
        <label>Direction</label>
        <select id="simDirection">
            <option value="long">Long</option>
            <option value="short">Short</option>
        </select>
        <label>Order</label>
        <select id="simOrderType">
            <option value="market">Market</option>
            <option value="limit">Limit</option>
        </select>
        <label>Qty</label>
        <input id="simQty" type="number" min="0.01" step="0.01" value="1" style="width:80px">
        <label>Limit</label>
        <input id="simLimitPrice" type="number" step="0.01" placeholder="price" style="width:100px">
        <label>SL</label>
        <input id="simSLPrice" type="number" step="0.01" placeholder="price" style="width:100px">
        <button id="simSetSL">Set SL Visually</button>
        <label>TP</label>
        <input id="simTPPrice" type="number" step="0.01" placeholder="price" style="width:100px">
        <button id="simSetTP">Set TP Visually</button>
        <button id="simEntryVisual">Set Entry Visually</button>
        <button id="simOpenTrade">Open Trade</button>
        <button id="simCloseTrade">Close Trade</button>
        <button id="simCopyDateBtn" type="button" title="Copy current simulation date">Copy Date</button>
        <span id="simStatus">Idle</span>
        <span id="simPnL">PnL: 0.00</span>
    </div>
</div> <!-- end #controls -->
```

### Popup Header (hidden)
```html
<div id="terminalChartsPopupHeader" class="terminalChartsPopupHeader" hidden>
    <div class="terminalChartsPopupHeaderTitle">Chart Canvas</div>
    <div class="terminalChartsPopupHeaderActions">
        <button id="terminalChartsAttachBackBtn" type="button">Attach Back</button>
        <button id="terminalChartsPopupCloseBtn" type="button">Close</button>
    </div>
</div>
```

### Workspace & Minimized Bar
```html
<div class="workspace" id="workspace"></div>
<div id="minimizedBar"></div>
```

### Detached Overlay (hidden)
```html
<div id="terminalChartsDetachedOverlay" class="terminalChartsDetachedOverlay" hidden>
    <div class="terminalChartsDetachedCard">
        <strong>Chart canvas popped out</strong>
        <span>Close the popup window to attach it back here.</span>
        <div class="terminalChartsDetachedActions">
            <button id="terminalChartsOverlayAttachBtn" type="button">Attach Back</button>
        </div>
    </div>
</div>
```

---

## 1.3 Modals (Complete HTML)

### Appearance Modal
```html
<div id="appearanceModal" class="modal">
    <div class="modalContent">
        <h3>Appearance</h3>
        <label for="appearanceTemplates">Template</label>
        <select id="appearanceTemplates" title="Appearance templates"></select>
        <label for="appearanceTemplateName">Template Name</label>
        <input id="appearanceTemplateName" placeholder="Template name">
        <label for="appearanceBg">Background</label>
        <input type="color" id="appearanceBg" value="#ffffff">
        <label for="appearanceBull">Bull</label>
        <input type="color" id="appearanceBull" value="#ffffff">
        <label for="appearanceBear">Bear</label>
        <input type="color" id="appearanceBear" value="#000000">
        <label for="appearanceBullBorder">Bull Border</label>
        <input type="color" id="appearanceBullBorder" value="#000000">
        <label for="appearanceBearBorder">Bear Border</label>
        <input type="color" id="appearanceBearBorder" value="#000000">
        <label for="appearancePriceLine">Price Line</label>
        <input type="color" id="appearancePriceLine" value="#0000ff">
        <label for="appearanceTextColor">Prices / Dates Text</label>
        <input type="color" id="appearanceTextColor" value="#000000">
        <label for="appearanceGrid">Grid</label>
        <select id="appearanceGrid">
            <option value="on">On</option>
            <option value="off" selected>Off</option>
        </select>
        <div class="modalActions">
            <button id="appearanceDeleteBtn" type="button">Delete Template</button>
            <button id="appearanceSaveBtn" type="button">Save Template</button>
            <button id="appearanceCancelBtn" type="button">Close</button>
            <button id="appearanceApplyBtn" type="button">Apply</button>
        </div>
    </div>
</div>
```

### Range Box Modal
```html
<div id="rangeBoxModal" class="modal">
    <div class="modalContent">
        <h3>Plot Range Boxes</h3>
        <label for="rangeBoxStartTime">Start Time</label>
        <input type="time" id="rangeBoxStartTime" step="60" value="09:30">
        <label for="rangeBoxEndTime">End Time</label>
        <input type="time" id="rangeBoxEndTime" step="60" value="10:30">
        <label for="rangeBoxDays">Days</label>
        <input type="number" id="rangeBoxDays" min="1" max="250" step="1" value="10">
        <label for="rangeBoxAtrDays">ATR Days</label>
        <input type="number" id="rangeBoxAtrDays" min="1" max="250" step="1" value="10">
        <div class="modalHint">Boxes are plotted once per day using the selected chart timezone.</div>
        <div class="modalActions">
            <button id="rangeBoxCancel" type="button">Cancel</button>
            <button id="rangeBoxConfirm" type="button">Plot</button>
        </div>
    </div>
</div>
```

### Replay Modal
```html
<div id="replayModal" class="modal">
    <div class="modalContent">
        <h3>Select Replay Start</h3>
        <label for="replayStartMode">Mode</label>
        <select id="replayStartMode">
            <option value="new">Create New Simulation</option>
            <option value="saved">Load Saved Simulation</option>
        </select>
        <div id="replaySavedWrap" style="display:none;">
            <label for="replaySavedSim">Saved Simulations</label>
            <select id="replaySavedSim"></select>
            <div style="margin-top:8px;">
                <button id="replayDeleteSavedBtn" type="button">Delete Selected Simulation</button>
            </div>
        </div>
        <label for="replaySymbol">Symbol</label>
        <select id="replaySymbol"></select>
        <label for="replayDate">Replay Start Date</label>
        <input type="datetime-local" id="replayDate" lang="en-GB">
        <label for="replayStartBalance">Start Balance</label>
        <input type="number" id="replayStartBalance" min="1" step="1" value="10000">
        <div class="modalActions">
            <button id="replayCancel">Cancel</button>
            <button id="replayStart">Start Replay</button>
        </div>
    </div>
</div>
```

### Trade History Modal (draggable, resizable)
```html
<div id="tradeHistoryModal" class="modal">
    <div class="modalContent tradeHistoryModalContent">
        <div class="modalWindowHead">
            <h3>Trade History Mode</h3>
            <div class="modalWindowControls">
                <button id="tradeHistoryMinimize" type="button" title="Minimize">-</button>
                <button id="tradeHistoryTopClose" type="button" title="Close">x</button>
            </div>
        </div>
        <label for="tradeHistoryEntryTime">EntryTime</label>
        <input type="datetime-local" id="tradeHistoryEntryTime" step="60" lang="en-GB">
        <label for="tradeHistoryExitTime">Exit Time</label>
        <input type="datetime-local" id="tradeHistoryExitTime" step="60" lang="en-GB">
        <label for="tradeHistoryCutoffMode">Cutoff</label>
        <select id="tradeHistoryCutoffMode">
            <option value="entry" selected>Entry Time</option>
            <option value="exit">Exit Time</option>
            <option value="exitPlus300">Exit + 300m</option>
        </select>
        <div id="tradeHistoryExecutions" class="tradeHistoryExecutions"></div>
        <label for="tradeHistoryEntryPrice">EntryPrice</label>
        <input type="number" id="tradeHistoryEntryPrice" step="0.001">
        <label for="tradeHistoryInitialSLPrice">Initial SL</label>
        <input type="number" id="tradeHistoryInitialSLPrice" step="0.001">
        <label for="tradeHistorySLPrice">SLPrice</label>
        <input type="number" id="tradeHistorySLPrice" step="0.001">
        <label for="tradeHistoryTPPrice">TPPrice</label>
        <input type="number" id="tradeHistoryTPPrice" step="0.001">
        <label for="tradeHistoryClosePrice">ClosePrice</label>
        <input type="number" id="tradeHistoryClosePrice" step="0.001">
        <label for="tradeHistorySize">Size</label>
        <input type="number" id="tradeHistorySize" step="0.001">
        <label for="tradeHistoryTradePL">Trade P/L</label>
        <input type="number" id="tradeHistoryTradePL" step="0.001">
        <label for="tradeHistoryLineStyle">Line Type</label>
        <select id="tradeHistoryLineStyle">
            <option value="plain">Plain</option>
            <option value="dotted">Dotted</option>
            <option value="hyphened">Hyphened</option>
        </select>
        <div class="modalHint">Charts will load only through the selected cutoff time.</div>
        <div class="modalActions">
            <button id="tradeHistoryCancel" type="button">Cancel</button>
            <button id="tradeHistoryCopy" type="button">Copy</button>
            <button id="tradeHistoryPaste" type="button">Paste</button>
            <button id="tradeHistoryApply" type="button">Apply</button>
        </div>
    </div>
</div>
```

### Overwrite Modal
```html
<div id="overwriteModal" class="modal">
    <div class="modalContent">
        <h3>Overwrite dashboard?</h3>
        <p>This dashboard name already exists. Do you want to replace it?</p>
        <div class="modalActions">
            <button id="overwriteCancel">Cancel</button>
            <button id="overwriteConfirm">Overwrite</button>
        </div>
    </div>
</div>
```

### Create Layout Modal
```html
<div id="createLayoutModal" class="modal">
    <div class="modalContent">
        <h3>Create Chart Layout</h3>
        <label for="createLayoutName">Layout Name</label>
        <input type="text" id="createLayoutName" placeholder="e.g. London Session Grid">
        <label for="createLayoutChartCount">Number of Charts</label>
        <select id="createLayoutChartCount">
            <option value="1">1</option> <option value="2">2</option> <option value="3">3</option>
            <option value="4">4</option> <option value="5">5</option> <option value="6">6</option>
            <option value="7">7</option> <option value="8">8</option> <option value="9">9</option>
            <option value="10">10</option> <option value="11">11</option> <option value="12">12</option>
            <option value="13">13</option> <option value="14">14</option> <option value="15">15</option>
            <option value="16">16</option> <option value="17">17</option> <option value="18">18</option>
            <option value="19">19</option> <option value="20">20</option>
        </select>
        <label for="createLayoutPerRow">Charts Per Row</label>
        <select id="createLayoutPerRow">
            <option value="1">1</option> <option value="2">2</option> <option value="3">3</option>
            <option value="4">4</option> <option value="5">5</option> <option value="6">6</option>
            <option value="7">7</option> <option value="8">8</option> <option value="9">9</option>
            <option value="10">10</option> <option value="11">11</option> <option value="12">12</option>
            <option value="13">13</option> <option value="14">14</option> <option value="15">15</option>
            <option value="16">16</option> <option value="17">17</option> <option value="18">18</option>
            <option value="19">19</option> <option value="20">20</option>
        </select>
        <div class="modalActions">
            <button id="createLayoutCancel" type="button">Cancel</button>
            <button id="createLayoutConfirm" type="button">Create</button>
        </div>
    </div>
</div>
```

### Bottom Utility Elements
```html
<div id="terminalFullscreenToolbar" hidden></div>
<div id="toastContainer"></div>
```

### Script Loading (exact order)
```html
</body>
<script>
    window.APP_USER = "{{ current_user }}";
    window.APP_CONFIG = {
        env: "{{ app_env }}",
        currentRole: "{{ current_role }}",
        userRoles: {{ user_roles|tojson }},
        preloadFullGranularityKeys: {{ preload_full_granularities|tojson }}
    };
</script>
<script src="static/replay_utils.js?v={{ static_v }}"></script>
<script src="static/services.js?v={{ static_v }}"></script>
<script src="static/ui_templates.js?v={{ static_v }}"></script>
<script src="static/drawings_engine.js?v={{ static_v }}"></script>
<script src="static/layout_apply.js?v={{ static_v }}"></script>
<script src="static/layout_manager.js?v={{ static_v }}"></script>
<script src="static/layout_snapshot.js?v={{ static_v }}"></script>
<script src="static/simulator_engine.js?v={{ static_v }}"></script>
<script src="static/simulation_store.js?v={{ static_v }}"></script>
<script src="static/app_simulation_module.js?v={{ static_v }}"></script>
<script src="static/app_drawings_replay_module.js?v={{ static_v }}"></script>
<script src="static/app_charts_module.js?v={{ static_v }}"></script>
<script src="static/app_layout_module.js?v={{ static_v }}"></script>
<script src="static/app.js?v={{ static_v }}"></script>
<script src="static/app_side_nav.js?v={{ static_v }}"></script>
```

---

# PART 2: CSS LAYOUT ARCHITECTURE

## 2.1 Page-Level Flexbox

```css
html, body {
    height: 100%;
    margin: 0;
    overflow: hidden;
}

body {
    background: #f3f4f6;
    color: #101828;
    font-family: Inter, Arial, sans-serif;
    display: flex;
    flex-direction: column;
    min-height: 100vh;
}
```

**Children in column order:**
1. `#controls` (toolbar) - `flex: 0 0 auto`
2. `.workspace` (chart area) - `flex: 1 1 auto`
3. `#minimizedBar` (bottom bar) - `flex: 0 0 auto`

## 2.2 Toolbar (`#controls`)

```css
#controls {
    padding: 10px 14px;
    padding-bottom: calc(10px + var(--topRightExtra, 0px));
    padding-right: calc(14px + var(--topRightPadR, 0px));
    background: #ffffff;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    border-bottom: 1px solid #e5e7eb;
    box-shadow: 0 8px 24px rgba(15,23,42,0.06);
    flex: 0 0 auto;
}
```

## 2.3 Workspace (Chart Area)

```css
.workspace {
    position: relative;    /* chartBox children are absolute within this */
    flex: 1 1 auto;
    min-height: 0;
    height: auto;
    background: #f4f6f9;
    overflow: hidden;
}
```

## 2.4 Chart Box (Absolutely Positioned)

```css
.chartBox {
    position: absolute;     /* positioned by JS with top/left/width/height */
    background: #ffffff;
    border: 1px solid #dce3ec;
    border-radius: 12px;
    box-shadow: 0 8px 24px rgba(0,0,0,0.08);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    resize: both;
    min-width: 360px;
    min-height: 260px;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.chartBox:hover { border-color: #3b82f6; }
.chartBox:active { box-shadow: 0 12px 30px rgba(59,130,246,0.35); }
```

**Chart box internal layout:**
```
.chartBox (flex column)
  +-- .chartHeader (flex row, wrap, gap 6px, padding 6px 8px)
  |     +-- .chartHeader select (symbol)
  |     +-- .chartHeader select (timeframe)
  |     +-- .chartHeader button (drawing tools)
  |     +-- .window-controls (absolute, top 6px, right 8px)
  |           +-- button (fullscreen)
  |           +-- button (minimize)
  |           +-- button (refresh)
  |           +-- button (close)
  +-- .ohlc (padding 4px 8px)
  +-- .chartCanvas (flex: 1 1 auto, min-height: 0)
  |     +-- [LWC chart canvas]
  |     +-- canvas.rangeBoxOverlayCanvas (z-index 50)
  |     +-- canvas.tradeHistoryOverlayCanvas (z-index 56)
  +-- .chartBottomControls (absolute, bottom 30px, hidden until hover)
  |     +-- button (-)
  |     +-- button (reset)
  |     +-- button (+)
  +-- .candleStatsOverlay (absolute, top 6px, right 76px, z-index 60)
  +-- .chartLoading (absolute, inset 0, z-index 15)
```

## 2.5 Minimized Bar (Bottom)

```css
#minimizedBar {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    background: #e5e7eb;
    border-top: 1px solid #cbd5e1;
    min-height: 40px;
    overflow-x: auto;
    overflow-y: hidden;
}
```

All buttons use `white-space: nowrap` so they never wrap - the bar scrolls horizontally instead.

## 2.6 Modal System

```css
.modal {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.25);
    display: none;            /* toggled to flex by JS */
    justify-content: center;
    align-items: center;
    z-index: 9999;
}

.modalContent {
    background: #ffffff;
    padding: 20px;
    border-radius: 12px;
    width: 320px;
    max-height: 88vh;
    overflow: auto;
    box-shadow: 0 20px 40px rgba(0,0,0,0.15);
    display: flex;
    flex-direction: column;
    gap: 14px;
}
```

## 2.7 Top-Right Fixed Controls

```css
.topRightBtn {
    position: fixed;
    top: 10px;
    right: 12px;
    z-index: 50;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
    max-width: calc(100vw - 24px);
}
```

At `<= 900px`: switches to `position: static` and flows into the toolbar.

## 2.8 Crosshair Info Panel

```css
.crosshairInfoPanel {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 11px;
    color: #334155;
    background: rgba(255,255,255,0.92);
    border: 1px solid rgba(203, 213, 225, 0.9);
    border-radius: 12px;
    padding: 8px 10px;
    backdrop-filter: blur(6px);
}
```

## 2.9 Z-Index Scale

| Z-Index | Element |
|---------|---------|
| `15` | Chart loading overlay |
| `18` | Chart bottom controls |
| `50` | Top-right fixed controls |
| `60` | Candle stats overlay |
| `100` | Workspace (fullscreen mode) |
| `101` | Minimized bar (fullscreen mode) |
| `102` | Fullscreen toolbar |
| `999` | Single chart fullscreen |
| `1190` | Whole-page chart fullscreen |
| `1300` | Detached overlay |
| `9999` | Modal backdrop / Profile dropdown |
| `99999` | Magnet menu / Tooltips |
| `10000` | Toast container |
| `10030` | Floating minimized chip |
| `30000` | Boot loading overlay |

## 2.10 Fullscreen Mode Changes

**Terminal Fullscreen** (`body.terminalFullscreenBody`):
- Hides: `#controls`, `.appSideNav`, `#appTopBar`
- Shows: `#terminalFullscreenToolbar` (fixed, top 0, height 50px)
- Workspace becomes fixed: `top: 50px; left: 0; right: 0; bottom: 44px; z-index: 100`
- Minimized bar becomes fixed: `bottom: 0; left: 0; right: 0; z-index: 101`

**Single Chart Fullscreen** (`.chartBox.fullscreen`):
- `position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 999; resize: none; border-radius: 0`

## 2.11 Responsive Breakpoints

**At `<= 1100px`:** Reduced padding/gaps on top-right buttons.

**At `<= 900px`:** `.topRightBtn` becomes `position: static`, flows into toolbar. Crosshair panel width 100%.

**At `<= 920px`:** Fullscreen chart `left: 0 !important` (removes left inset).

---

# PART 3: COLOR SCHEME & DESIGN TOKENS

## 3.1 Brand Colors

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| Primary | `#6d55c7` | `#8b72e8` | Primary buttons, focus rings |
| Primary Hover | `#5b43bd` | `#a08df0` | Button hover states |
| Primary Soft | `#eef2ff` | `#231a45` | Subtle tinted backgrounds |

## 3.2 Surface Colors

| Token | Light | Dark |
|-------|-------|------|
| Body BG | `#f3f4f6` | `#0d0a19` |
| Body Text | `#101828` | `#e8e0f5` |
| Surface | `#ffffff` | `#1a1333` |
| Surface Elevated | `#ffffff` | `#221a42` |
| Surface Highest | `#f6f8fb` | `#2a2050` |
| Workspace BG | `#f4f6f9` | `#0d0a19` |

## 3.3 Border Colors

| Token | Light | Dark |
|-------|-------|------|
| Default | `#e5e7eb` | `#2e2555` |
| Soft | `#dce3ec` | `#241c48` |
| Input | `#d8dce6` | `#2e2555` |
| Control | `#cfd8e3` | `#2e2555` |

## 3.4 Text Colors

| Token | Light | Dark |
|-------|-------|------|
| Primary | `#101828` | `#e8e0f5` |
| Secondary | `#475569` | `#b0a3cc` |
| Muted | `#64748b` | `#7b6ea0` |
| Placeholder | `#94a3b8` | `#7b6ea0` |

## 3.5 Complete Button Color Reference

### Toolbar Buttons
| Button | BG | Border | Text | Hover BG | Hover Border |
|--------|-----|--------|------|----------|-------------|
| Default (primary) | `#6d55c7` | `#6d55c7` | `#fff` | `#5b43bd` | `#5b43bd` |
| Replay | `#7f1d1d` | `#7f1d1d` | `#fff` | `#641616` | `#641616` |
| Trade History | `#14532d` | `#14532d` | `#fff` | `#0f3f22` | `#0f3f22` |
| Popout Charts | `#ca8a04` | `#ca8a04` | `#fff` | `#a16207` | `#a16207` |
| Fit All | `#2563eb` | `#1d4ed8` | `#fff` | `#1d4ed8` | `#1d4ed8` |
| Fullscreen Terminal | `#059669` | `#047857` | `#fff` | `#047857` | `#047857` |
| Minimized bar default | `#fff` | `#cfd8e3` | `#0f172a` | `#eff6ff` | `#93c5fd` |
| Minimized bar active | `#2563eb` | `#1d4ed8` | `#fff` | - | - |
| Chart header default | `#fff` | `#cfd8e3` | `#1f2933` | `#e8f0ff` | `#cfd8e3` |
| Chart header active | `#3b82f6` | `#3b82f6` | `#fff` | - | - |
| Paste/icon buttons | `#fff` | `#cfd8e3` | `#334155` | `#eff6ff` | `#93c5fd` |
| Modal control buttons | `#fff` | `#cbd5e1` | `#0f172a` | `#eff6ff` | `#93c5fd` |
| Fullscreen toolbar default | `#6d55c7` | `#6d55c7` | `#fff` | `#5b43bd` | `#5b43bd` |
| Fullscreen toolbar exit | `#059669` | `#059669` | `#fff` | `#047857` | `#047857` |
| Chart bottom controls | `rgba(255,255,255,0.96)` | `rgba(203,213,225,0.95)` | `#0f172a` | `#eff6ff` | `#93c5fd` |
| Magnet item | `#1e293b` | `transparent` | - | `#334155` | - |
| Magnet active | `#1e293b` | `#60a5fa` | - | - | - |

### Simulator Panel Buttons
| Button | BG | Border | Text |
|--------|-----|--------|------|
| Buy Market | `#8ac825` | `#6ba80e` | black |
| Sell Market | `#ff1010` | `#d10f0f` | white |
| Buy Stop/Limit | `#84cc16` | `#65a30d` | black |
| Sell Limit/Stop | `#ef4444` | `#dc2626` | white |

## 3.6 Chart Candle Colors (Default Templates)

### LightBlack/White
bg=`#ffffff`, bull=`#ffffff`, bear=`#000000`, bullBorder=`#000000`, bearBorder=`#000000`, priceLine=`#0000ff`, text=`#000000`

### LightBlue/Red
bg=`#ffffff`, bull=`#2563eb`, bear=`#ef4444`, bullBorder=`#000000`, bearBorder=`#000000`, priceLine=`#22c55e`, text=`#000000`

### DarkBlue/Red
bg=`#000000`, bull=`#2563eb`, bear=`#ef4444`, bullBorder=`#2563eb`, bearBorder=`#ef4444`, priceLine=`#22c55e`, text=`#ffffff`

### DarkPurple
bg=`#0d0a19`, bull=`#ffffff`, bear=`#7b6ea0`, bullBorder=`#ffffff`, bearBorder=`#8b72e8`, priceLine=`#34d399`, text=`#e8e0f5`

### Initial HTML Defaults
bg=`#ffffff`, bull=`#26a69a`, bear=`#ef5350`, borderColor=`#000000`, bullBorderColor=`#000000`, bearBorderColor=`#000000`, priceLineColor=`#0000ff`, textColor=`#000000`

## 3.7 Drawing Colors

| Drawing | Color |
|---------|-------|
| Level/Ray default | `#ffd54f` |
| Vertical line | `#a78bfa` |
| Box border | `#38bdf8` |
| Box fill | `#38bdf8` (20% alpha) |
| RR Entry | `#2563eb` |
| RR Stop | `#dc2626` |
| RR Target | `#16a34a` |
| RR Stop-Entry BG | `#ef4444` (15% alpha) |
| RR Entry-Target BG | `#22c55e` (15% alpha) |

### Fibonacci Level Colors
| Level | Color |
|-------|-------|
| 0% | `#9ca3af` |
| 23.6% | `#60a5fa` |
| 38.2% | `#34d399` |
| 50% | `#fbbf24` |
| 61.8% | `#f97316` |
| 78.6% | `#a855f7` |
| 100% | `#f87171` |

## 3.8 Trade History Overlay Colors

| Element | Color |
|---------|-------|
| Entry | `#2563eb` |
| Exit | `#f59e0b` |
| Initial SL | `#a855f7` |
| SL | `#ef4444` |
| TP | `#22c55e` |
| Label BG | `rgba(15,23,42,0.82)` |
| Label text | `#ffffff` |
| Buy execution | `#10b981` |
| Sell execution | `#fb7185` |

## 3.9 Canvas Overlay Colors

| Element | Color |
|---------|-------|
| Range box border | `rgba(245,158,11,0.95)` |
| Range box fill | `rgba(245,158,11,0.14)` |
| Range box label BG | `rgba(17,24,39,0.78)` |
| Range box label text | `rgba(255,255,255,0.95)` |
| Drag ghost line | `rgba(148,163,184,0.85)` |
| Draw preview | `rgba(148,163,184,0.8)` |
| Candle countdown BG | `rgba(15,23,42,0.78)` |

## 3.10 Simulator Line Colors

```
entry: #2563eb, sl: #dc2626, tp: #16a34a
History long: #2563eb, short: #dc2626
```

## 3.11 Feedback/Status Colors

| Context | Colors |
|---------|--------|
| Success/Win | `#16a34a`, `#10b981`, `#34d399` |
| Danger/Loss | `#dc2626`, `#ef4444`, `#f87171` |
| Info | `#2563eb`, `#3b82f6` |
| Warning | `#f59e0b`, `#fbbf24` |
| Breakeven | `#94a3b8` |

## 3.12 Dark Mode Custom Properties (Complete)

```css
[data-theme="dark"] {
    --dm-bg: #0d0a19;
    --dm-surface: #1a1333;
    --dm-surface-hi: #221a42;
    --dm-surface-hi2: #2a2050;
    --dm-border: #2e2555;
    --dm-border-soft: #241c48;
    --dm-text: #e8e0f5;
    --dm-text-2: #b0a3cc;
    --dm-text-muted: #7b6ea0;
    --dm-primary: #8b72e8;
    --dm-primary-hover: #a08df0;
    --dm-primary-soft: #231a45;
    --dm-input-bg: #15102a;
    --dm-input-border: #2e2555;
    --dm-accent: #8b72e8;
    --dm-success: #34d399;
    --dm-danger: #f87171;
    --dm-warning: #fbbf24;
    --dm-overlay: rgba(6,3,18,0.75);
}
```

### Focus Ring (Dark Mode)
```css
input:focus, select:focus, textarea:focus {
    border-color: var(--dm-primary) !important;
    box-shadow: 0 0 0 3px rgba(139,114,232,0.2) !important;
    outline: none !important;
}
```

## 3.13 Shadow System

| Shadow | Light | Dark |
|--------|-------|------|
| Toolbar | `0 8px 24px rgba(15,23,42,0.06)` | `0 8px 24px rgba(0,0,0,0.3)` |
| Chart Box | `0 8px 24px rgba(0,0,0,0.08)` | `0 8px 24px rgba(0,0,0,0.3)` |
| Chart Active | `0 12px 30px rgba(59,130,246,0.35)` | `0 12px 30px rgba(139,114,232,0.25)` |
| Modal | `0 20px 40px rgba(0,0,0,0.15)` | `0 20px 40px rgba(0,0,0,0.45)` |
| Dropdown | `0 14px 28px rgba(15,23,42,0.18)` | `0 14px 28px rgba(0,0,0,0.4)` |
| Boot Card | `0 14px 36px rgba(0,0,0,0.18)` | `0 14px 36px rgba(0,0,0,0.45)` |

## 3.14 Typography

```css
font-family: Inter, Arial, sans-serif;
```

| Element | Size | Weight |
|---------|------|--------|
| Toolbar controls | 13px | normal |
| Chart header | 12px | normal |
| OHLC bar | 12px | normal |
| Minimized bar | 12px | normal |
| Tooltip | 11px | normal |
| Candle stats | 10px | 700 (headers) |
| Fullscreen toolbar | 12px | normal |
| Boot log | 12px | normal |

## 3.15 Spacing System

| Token | Value |
|-------|-------|
| Toolbar gap | 10px |
| Control padding | 6px 8px |
| Control border-radius | 6px |
| Chart box radius | 12px |
| Modal radius | 12px |
| Minimized bar gap | 6px |
| Chart header gap | 6px |

## 3.16 Animation / Transitions

```css
/* Button hover */
transition: 0.15s ease;
:active { transform: scale(0.97); }

/* Chart box hover */
transition: border-color 0.15s ease, box-shadow 0.15s ease;

/* Bottom controls */
transition: opacity 0.15s ease;

/* Toast slide-in */
transition: all 0.25s ease;

/* Loading pulse */
animation: pulse 1.2s infinite;

/* Boot spinner */
animation: bootspin 0.8s linear infinite;
```

---

# PART 4: WHAT THIS COVERS

This design plan document contains everything needed to visually replicate the KBT TV Chart Terminal:

1. **HTML Structure** - Complete DOM tree with every element, ID, class, attribute, option value
2. **CSS Layout** - Flexbox architecture, all positioning, dimensions, z-index, responsive breakpoints
3. **Color Scheme** - Every color value for light and dark modes, organized by component
4. **Button Reference** - Exact BG/border/text for every button type in normal and hover states
5. **Dark Mode** - All 20 CSS custom properties and the complete dark theme palette
6. **Design Tokens** - Typography, spacing, shadows, animations, border-radius

Combine this with `PLAN_FOR_CHART_TERMINAL.md` (which covers the JavaScript architecture, module dependencies, API endpoints, and implementation steps) for the complete picture.
