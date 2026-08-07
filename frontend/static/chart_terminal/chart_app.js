(function() {
    'use strict';

    var GRAN_LABELS = {
        1: '1m', 5: '5m', 15: '15m', 30: '30m',
        60: '1h', 240: '4h', 1440: '1d', 10080: '1w', 43800: '1mo',
    };

    var SYMBOL_GRANS = {
        gold: ['1', '5', '15', '30', '60', '240', '1440', '10080', '43800'],
        nq: ['1', '5', '15', '30', '60', '240', '1440', '10080', '43800'],
    };

    var BROKER_OFFSET_HOURS = (window.NC_CONFIG && window.NC_CONFIG.brokerOffset !== undefined)
        ? window.NC_CONFIG.brokerOffset : 3;

    var chart = null;
    var series = null;
    var currentData = [];
    var selectedCandle = null;
    var currentNews = [];
    var viewState = 'empty';

    function isDateSeries() {
        return currentData.length > 0 && typeof currentData[0].time === 'string';
    }

    function toTs(t) {
        if (typeof t === 'number') return t;
        if (typeof t === 'string') {
            var n = Date.parse(t.indexOf('T') >= 0 ? t : t + 'T00:00:00Z');
            return Math.floor((isNaN(n) ? 0 : n) / 1000);
        }
        if (t && typeof t === 'object') {
            return Math.floor(Date.UTC(t.year, (t.month || 1) - 1, t.day || 1) / 1000);
        }
        return 0;
    }

    function toDateStr(ts, brokerShift) {
        var ms = ts * 1000;
        if (brokerShift) ms += brokerShift * 3600 * 1000;
        return new Date(ms).toISOString().slice(0, 10);
    }

    var state = {
        symbol: 'gold',
        granularity: 60,
        granKey: '1h',
        syncEnabled: false,
        newsMarkersEnabled: true,
        selectedCandle: null,
        currentNews: [],
        viewState: 'empty',
        detailNewsItem: null,
    };

    var highImpactMap = {};

    var newsTooltipEl = null;

    function init() {
        console.log('[Chart] init start, LightweightCharts:', typeof LightweightCharts);
        if (window.NCTimezone) window.NCTimezone.init();
        try {
            if (!window.syncManager && window.NCSyncManager) {
                window.syncManager = new window.NCSyncManager();
            }
        } catch (e) { console.warn('[Chart] Sync disabled:', e); }
        var attempts = 0;
        function tryInit() {
            attempts++;
            var container = document.getElementById('chartContainer');
            if (!container || (container.clientWidth === 0 && attempts < 30)) {
                requestAnimationFrame(tryInit);
                return;
            }
            updateGranOptions(state.symbol);
            try {
                createChart();
            } catch (e) {
                console.error('Chart creation failed:', e);
                showLoading('Chart error: ' + e.message);
                return;
            }
            try {
                loadCandles();
                setupControls();
                setupSync();
            } catch (e) {
                console.error('Post-init failed:', e);
            }
        }
        requestAnimationFrame(tryInit);
    }

    function updateGranOptions(symbol) {
        var granSel = document.getElementById('granularity');
        if (!granSel) return;
        var valid = SYMBOL_GRANS[symbol] || SYMBOL_GRANS.gold;
        var options = granSel.querySelectorAll('option');
        var hasValid = false;
        options.forEach(function(opt) {
            var isDisabled = valid.indexOf(opt.value) === -1;
            opt.disabled = isDisabled;
            if (!isDisabled && opt.selected) hasValid = true;
        });
        if (!hasValid) {
            var firstValid = options[0];
            for (var i = 0; i < options.length; i++) {
                if (!options[i].disabled) { firstValid = options[i]; break; }
            }
            if (firstValid) {
                firstValid.selected = true;
                state.granularity = parseInt(firstValid.value);
                state.granKey = GRAN_LABELS[state.granularity] || '1h';
            }
        }
    }

    function createChart() {
        var container = document.getElementById('chartContainer');
        if (!container) return;
        container.innerHTML = '';

        if (typeof LightweightCharts === 'undefined') {
            throw new Error('Lightweight Charts library not loaded');
        }

        var w = container.clientWidth || 800;
        var h = container.clientHeight || 500;

        try {
            chart = LightweightCharts.createChart(container, {
                width: w,
                height: h,
                crosshair: {
                    mode: LightweightCharts.CrosshairMode.Normal,
                    vertLine: { color: 'rgba(99, 102, 241, 0.4)', width: 1, style: 2 },
                    horzLine: { color: 'rgba(99, 102, 241, 0.4)', width: 1, style: 2 },
                },
                timeScale: {
                    timeVisible: true,
                    secondsVisible: false,
                    rightBarStaysOnScroll: true,
                    tickMarkFormatter: tickMarkFormatter,
                },
                localization: {
                    timeFormatter: function(time) {
                        return fmtLocalDateTime(time, getSelectedTz());
                    },
                    dateFormatter: function(time) {
                        return fmtLocalDate(time, getSelectedTz());
                    },
                },
                layout: {
                    background: { color: '#ffffff' },
                    textColor: '#334155',
                },
                grid: {
                    vertLines: { color: '#f1f5f9' },
                    horzLines: { color: '#f1f5f9' },
                },
                handleScale: { axisPressedMouseMove: true },
                handleScroll: { mouseWheel: true, pressedMouseMove: true },
            });
        } catch (e) {
            throw new Error('Failed to create chart: ' + e.message);
        }

        try {
            series = chart.addCandlestickSeries({
                upColor: '#22c55e',
                downColor: '#ef4444',
                borderUpColor: '#22c55e',
                borderDownColor: '#ef4444',
                wickUpColor: '#22c55e',
                wickDownColor: '#ef4444',
                priceLineVisible: true,
                priceLineColor: '#6366f1',
            });
        } catch (e) {
            throw new Error('Failed to add series: ' + e.message);
        }

        try {
            chart.subscribeClick(handleChartClick);
        } catch (e) {
            console.warn('subscribeClick not available, using crosshair only:', e);
        }
        try {
            chart.subscribeCrosshairMove(handleCrosshairMove);
        } catch (e) {
            console.warn('subscribeCrosshairMove not available:', e);
        }

        try {
            var ro = new ResizeObserver(function() {
                if (chart) {
                    var cw = container.clientWidth;
                    var ch = container.clientHeight;
                    if (cw > 0 && ch > 0) chart.resize(cw, ch);
                }
            });
            ro.observe(container);
        } catch (e) {
            console.warn('ResizeObserver not available:', e);
        }

        updateOHLC(null);
    }

    function getSelectedTz() {
        if (window.NCTimezone) return window.NCTimezone.getTimezone();
        return 'UTC';
    }

    function tzLabel(tz) {
        var friendly = {
            'Etc/GMT-3': 'Broker (UTC+3)',
            'Etc/GMT-2': 'Broker (UTC+2)',
            'UTC': 'UTC',
            'America/New_York': 'New York',
            'America/Chicago': 'Chicago',
            'Europe/London': 'London',
            'Europe/Paris': 'Paris',
            'Asia/Dubai': 'Dubai',
            'Asia/Karachi': 'Asia/Karachi',
            'Asia/Kolkata': 'Mumbai',
            'Asia/Singapore': 'Singapore',
            'Asia/Shanghai': 'Shanghai',
            'Asia/Tokyo': 'Tokyo',
            'Asia/Seoul': 'Seoul',
            'Australia/Sydney': 'Sydney',
            'Pacific/Auckland': 'Auckland',
        };
        return friendly[tz] || tz;
    }

    function fmtTick(d, isDate, tz) {
        try {
            if (isDate) {
                return d.toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: '2-digit', year: '2-digit' });
            }
            return d.toLocaleString('en-GB', { timeZone: tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        } catch(e) {
            return d.toISOString().slice(0, isDate ? 10 : 16).replace('T', ' ');
        }
    }

    function fmtLocalDateTime(time, tz) {
        try {
            return new Date(time * 1000).toLocaleString('en-GB', {
                timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit',
            });
        } catch(e) {
            return new Date(time * 1000).toISOString().slice(0, 16).replace('T', ' ');
        }
    }

    function fmtLocalDate(time, tz) {
        try {
            return new Date(time * 1000).toLocaleDateString('en-GB', {
                timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
            });
        } catch(e) {
            return new Date(time * 1000).toISOString().slice(0, 10);
        }
    }

    function tickMarkFormatter(time) {
        var tz = getSelectedTz();
        var isDate = isDateSeries();
        if (time && typeof time === 'object') {
            var d = new Date(Date.UTC(time.year, time.month, time.day));
            return fmtTick(d, isDate, tz);
        }
        return fmtTick(new Date(time * 1000), isDate, tz);
    }

    function refreshTimeScale() {
        if (!chart) return;
        var container = document.getElementById('chartContainer');
        chart.applyOptions({
            timeScale: {
                tickMarkFormatter: (function(t) { return tickMarkFormatter(t); }),
            },
            localization: {
                timeFormatter: (function(t) { return fmtLocalDateTime(t, getSelectedTz()); }),
                dateFormatter: (function(t) { return fmtLocalDate(t, getSelectedTz()); }),
            },
        });
        if (container && container.clientWidth > 0 && container.clientHeight > 0) {
            chart.resize(container.clientWidth, container.clientHeight);
        }
    }

    function getExportUrl(symbol, granKey) {
        return '/data/exports/' + symbol + '/' + symbol + '_' + granKey + '.json';
    }

    function loadCandles() {
        var url = getExportUrl(state.symbol, state.granKey) + '?v=' + Date.now();
        if (!url) {
            showLoading('No data for ' + state.symbol + ' ' + state.granKey);
            return;
        }

        console.log('[Chart] Loading candles from:', url);
        showLoading('Loading ' + state.symbol + ' ' + state.granKey + ' candles...');
        selectedCandle = null;
        currentNews = [];
        highImpactMap = {};
        showCandleEmpty();
        if (series) series.setMarkers([]);

        var fetchPromise = fetch(url).then(function(r) {
            if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + r.statusText);
            return r.json();
        });

        var timeoutPromise = new Promise(function(_, reject) {
            setTimeout(function() { reject(new Error('Request timed out')); }, 30000);
        });

        Promise.race([fetchPromise, timeoutPromise])
            .then(function(data) {
                if (!Array.isArray(data) || data.length === 0) {
                    showLoading('No candle data found');
                    return;
                }
                currentData = data.map(function(c) {
                    return { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close };
                });
                state.isDateSeries = isDateSeries();
                if (series) series.setData(currentData);
                if (chart) {
                    chart.timeScale().fitContent();
                    refreshTimeScale();
                }
                hideLoading();
                if (state.newsMarkersEnabled) loadNewsMarkers();
            })
            .catch(function(err) {
                console.error('Failed to load candles:', err);
                showLoading('Candle data error: ' + err.message);
            });
    }

    function handleChartClick(param) {
        if (!param || !param.time) return;
        var data = param.seriesData.get(series);
        if (!data) return;

        var clickedTs = toTs(param.time);
        var candleEnd = clickedTs + (state.granularity * 60);

        selectedCandle = {
            time: param.time,
            open: data.open,
            high: data.high,
            low: data.low,
            close: data.close,
        };

        updateOHLC(selectedCandle, { selected: true });
        updateSelectedMarker();

        fetchNewsForCandle(selectedCandle);

        if (state.syncEnabled && window.syncManager) {
            window.syncManager.broadcastCandleHover({
                time: clickedTs,
                end_time: candleEnd,
                symbol: state.symbol,
                open: data.open,
                high: data.high,
                low: data.low,
                close: data.close,
            });
        }
    }

    function handleCrosshairMove(param) {
        if (!param || !param.time) {
            if (selectedCandle) {
                updateOHLC(selectedCandle, { selected: true });
            } else {
                updateOHLC(null);
            }
            return;
        }
        var data = param.seriesData.get(series);
        if (data) {
            var hasHigh = highImpactMap[String(param.time)] === true;
            updateOHLC({
                time: param.time,
                open: data.open,
                high: data.high,
                low: data.low,
                close: data.close,
                hasHighImpact: hasHigh,
            });
        }
    }

    function fetchNewsForCandle(candle) {
        var ts = toTs(candle.time);
        var startISO = new Date(ts * 1000).toISOString();
        var endISO = new Date((ts + state.granularity * 60) * 1000).toISOString();
        var asset = state.symbol;

        showDetailLoading();

        fetch('/api/news/time-range?start=' + encodeURIComponent(startISO) + '&end=' + encodeURIComponent(endISO) + '&asset=' + asset + '&limit=50')
            .then(function(r) { return r.json(); })
            .then(function(data) {
                currentNews = (data.ok && data.data && data.data.news) ? data.data.news : [];
                renderCandleView(candle, currentNews);
            })
            .catch(function() {
                currentNews = [];
                renderCandleView(candle, []);
                showToast('Failed to load news', 'error');
            });
    }

    function renderCandleView(candle, news) {
        viewState = 'candle';
        state.detailNewsItem = null;
        var emptyEl = document.getElementById('chartDetailEmpty');
        var contentEl = document.getElementById('chartDetailContent');
        emptyEl.style.display = 'none';
        contentEl.style.display = 'block';

        var isUp = candle.close >= candle.open;
        var change = candle.close - candle.open;
        var changePct = (change / candle.open) * 100;
        var changeClass = isUp ? 'candle-change-up' : 'candle-change-down';
        var arrow = isUp ? '&#9650;' : '&#9660;';

        var tz = window.NCTimezone ? window.NCTimezone.getTimezone() : 'UTC';
        var timeStr = (typeof candle.time === 'string')
            ? candle.time
            : (window.NCTimezone ? window.NCTimezone.formatDateTime(candle.time) : new Date(candle.time * 1000).toISOString());

        var html = '';

        // Candle header
        html += '<div class="detail-candle-header">';
        html += '<div class="detail-candle-time">' + timeStr + '</div>';
        html += '<div class="detail-candle-ohlc">';
        html += '  <span class="detail-o hl-o">O: ' + candle.open.toFixed(2) + '</span>';
        html += '  <span class="detail-h hl-h">H: ' + candle.high.toFixed(2) + '</span>';
        html += '  <span class="detail-l hl-l">L: ' + candle.low.toFixed(2) + '</span>';
        html += '  <span class="detail-c hl-c">C: ' + candle.close.toFixed(2) + '</span>';
        html += '</div>';
        html += '<div class="' + changeClass + '">' + arrow + ' ' + Math.abs(change).toFixed(2) + ' (' + (isUp ? '+' : '') + changePct.toFixed(2) + '%)</div>';
        html += '<div class="detail-news-count">' + news.length + ' news event' + (news.length !== 1 ? 's' : '') + ' in this candle</div>';
        html += '</div>';

        // News list
        if (news.length === 0) {
            html += '<div class="detail-no-news">No news events during this candle period.</div>';
        } else {
            html += '<div class="detail-news-list">';
            for (var i = 0; i < news.length; i++) {
                html += buildNewsListItem(news[i], i);
            }
            html += '</div>';
        }

        contentEl.innerHTML = html;

        var items = contentEl.querySelectorAll('.detail-news-item');
        for (var i = 0; i < items.length; i++) {
            items[i].addEventListener('click', (function(idx) {
                return function() {
                    if (currentNews[idx]) showNewsDetail(currentNews[idx]);
                };
            })(i));
        }
    }

    function buildNewsListItem(item, idx) {
        var impactClass = 'detail-news-item--' + (item.impact_level || 'low');
        var tz = window.NCTimezone ? window.NCTimezone.getTimezone() : 'UTC';
        var timeStr = window.NCTimezone ? window.NCTimezone.formatTime(item.published_at) : new Date(item.published_at).toLocaleTimeString();
        var catColor = (item.category && item.category.color) ? item.category.color : '#94a3b8';
        var catName = (item.category && item.category.name) ? item.category.name : 'Other';

        var html = '<div class="detail-news-item ' + impactClass + '" data-idx="' + idx + '">';
        html += '<div class="detail-news-item-header">';
        html += '  <span class="detail-news-time">' + escapeHtml(timeStr) + '</span>';
        html += '  <span class="detail-news-impact detail-news-impact--' + item.impact_level + '">' + (item.impact_level || 'low').toUpperCase() + '</span>';
        html += '  <span class="detail-news-cat" style="background:' + catColor + '">' + escapeHtml(catName) + '</span>';
        html += '</div>';
        html += '<div class="detail-news-title">' + escapeHtml(item.clean_title || item.title) + '</div>';
        if (item.actual_value || item.forecast_value || item.previous_value) {
            html += '<div class="detail-news-outcomes">';
            if (item.actual_value) html += '<span class="outcome-value"><span class="outcome-label">A</span> <span class="outcome-num">' + escapeHtml(item.actual_value) + '</span></span>';
            if (item.forecast_value) html += '<span class="outcome-value"><span class="outcome-label">F</span> <span class="outcome-num">' + escapeHtml(item.forecast_value) + '</span></span>';
            if (item.previous_value) html += '<span class="outcome-value"><span class="outcome-label">P</span> <span class="outcome-num">' + escapeHtml(item.previous_value) + '</span></span>';
            html += '</div>';
        }
        html += '</div>';
        return html;
    }

    function showNewsDetail(item) {
        viewState = 'detail';
        state.detailNewsItem = item;
        var emptyEl = document.getElementById('chartDetailEmpty');
        var contentEl = document.getElementById('chartDetailContent');
        emptyEl.style.display = 'none';
        contentEl.style.display = 'block';

        var tz = window.NCTimezone ? window.NCTimezone.getTimezone() : 'UTC';
        var timeStr = window.NCTimezone ? window.NCTimezone.formatDateTime(item.published_at) : new Date(item.published_at).toLocaleString();
        var assetScope = Array.isArray(item.asset_scope) ? item.asset_scope : [];

        var effectData = null;
        if (window.NCMarketEffect) {
            effectData = window.NCMarketEffect.calculate(
                item.clean_title || item.title,
                item.actual_value,
                item.forecast_value,
                item.previous_value
            );
        }

        var html = '';

        // Back button
        html += '<div class="detail-back-row">';
        html += '<button class="detail-back-btn" id="detailBackBtn">&larr; Back to candle</button>';
        html += '</div>';

        // Header
        html += '<div class="detail-header">';
        html += '<div class="detail-header-info">';
        html += '<div class="detail-header-time">' + timeStr + '</div>';
        if (item.category) {
            html += '<div class="detail-header-cat" style="background:' + (item.category.color || '#94a3b8') + '">' + escapeHtml(item.category.name || 'Other') + '</div>';
        }
        html += '</div>';
        html += '</div>';

        // Impact + asset tags
        html += '<div class="detail-impact-row">';
        html += '<span class="detail-impact detail-impact--' + item.impact_level + '">' + (item.impact_level || 'low').toUpperCase() + '</span>';
        assetScope.forEach(function(a) {
            html += '<span class="detail-asset-tag detail-asset-tag--' + a + '">' + a.toUpperCase() + '</span>';
        });
        html += '</div>';

        // Title
        html += '<div class="detail-title">' + escapeHtml(item.clean_title || item.title) + '</div>';

        // Market Effect blocks
        if (effectData && (effectData.gold !== 'neutral' || effectData.nasdaq !== 'neutral')) {
            html += '<div class="detail-effect-section">';
            html += '<div class="detail-effect-header">Market Impact</div>';
            html += '<div class="detail-effect-blocks">';

            var gClass = 'detail-effect-block detail-effect-block--' + effectData.gold;
            var gIcon = effectData.gold === 'bullish' ? '&#9650;' : '&#9660;';
            var gLabel = effectData.gold === 'bullish' ? 'GOLD BULLISH' : 'GOLD BEARISH';
            html += '<div class="' + gClass + '">';
            html += '<div class="detail-effect-block__icon">' + gIcon + '</div>';
            html += '<div class="detail-effect-block__label">' + gLabel + '</div>';
            html += '<div class="detail-effect-block__pair">XAU/USD</div>';
            html += '</div>';

            var nClass = 'detail-effect-block detail-effect-block--' + effectData.nasdaq;
            var nIcon = effectData.nasdaq === 'bullish' ? '&#9650;' : '&#9660;';
            var nLabel = effectData.nasdaq === 'bullish' ? 'US100 BULLISH' : 'US100 BEARISH';
            html += '<div class="' + nClass + '">';
            html += '<div class="detail-effect-block__icon">' + nIcon + '</div>';
            html += '<div class="detail-effect-block__label">' + nLabel + '</div>';
            html += '<div class="detail-effect-block__pair">US100</div>';
            html += '</div>';

            html += '</div>';
            if (effectData.explanation) {
                html += '<div class="detail-effect-explanation">' + escapeHtml(effectData.explanation) + '</div>';
            }
            html += '</div>';
        }

        // A/F/P
        if (item.actual_value || item.forecast_value || item.previous_value) {
            html += '<div class="detail-numbers">';
            html += '<div class="detail-numbers-header">Economic Data</div>';
            html += '<div class="detail-numbers-row">';
            if (item.actual_value) {
                html += '<div class="detail-number detail-number--actual">';
                html += '<div class="detail-number__label">Actual</div>';
                html += '<div class="detail-number__value">' + escapeHtml(item.actual_value) + '</div>';
                html += '</div>';
            }
            if (item.forecast_value) {
                html += '<div class="detail-number detail-number--forecast">';
                html += '<div class="detail-number__label">Forecast</div>';
                html += '<div class="detail-number__value">' + escapeHtml(item.forecast_value) + '</div>';
                html += '</div>';
            }
            if (item.previous_value) {
                html += '<div class="detail-number detail-number--previous">';
                html += '<div class="detail-number__label">Previous</div>';
                html += '<div class="detail-number__value">' + escapeHtml(item.previous_value) + '</div>';
                html += '</div>';
            }
            html += '</div>';
            html += '</div>';
        }

        // Why it matters
        if (item.why_it_matters) {
            html += '<div class="detail-section">';
            html += '<div class="detail-section-header">Why It Matters</div>';
            html += '<div class="detail-section-body">' + escapeHtml(item.why_it_matters) + '</div>';
            html += '</div>';
        }

        // Market effect text
        if (item.market_effect) {
            html += '<div class="detail-section detail-section--effect">';
            html += '<div class="detail-section-header">Market Effect</div>';
            html += '<div class="detail-section-body">' + escapeHtml(item.market_effect) + '</div>';
            html += '</div>';
        }

        // Meta
        html += '<div class="detail-meta">';
        html += '<div class="detail-meta-row"><span class="detail-meta-label">Source</span><span class="detail-meta-value">' + escapeHtml(item.source) + '</span></div>';
        html += '<div class="detail-meta-row"><span class="detail-meta-label">Category</span><span class="detail-meta-value">' + escapeHtml(item.category ? item.category.name : 'Other') + '</span></div>';
        html += '<div class="detail-meta-row"><span class="detail-meta-label">Assets</span><span class="detail-meta-value">' + assetScope.map(function(a) { return a.toUpperCase(); }).join(', ') + '</span></div>';
        if (item.event_frequency) {
            html += '<div class="detail-meta-row"><span class="detail-meta-label">Frequency</span><span class="detail-meta-value">' + escapeHtml(item.event_frequency) + '</span></div>';
        }
        html += '</div>';

        // Source link
        if (item.source_url) {
            html += '<a class="detail-link" href="' + item.source_url + '" target="_blank">View Source &rarr;</a>';
        }

        contentEl.innerHTML = html;

        document.getElementById('detailBackBtn').addEventListener('click', function() {
            if (selectedCandle) {
                renderCandleView(selectedCandle, currentNews);
            } else {
                showCandleEmpty();
            }
        });
    }

    function showCandleEmpty() {
        viewState = 'empty';
        selectedCandle = null;
        currentNews = [];
        state.detailNewsItem = null;
        var emptyEl = document.getElementById('chartDetailEmpty');
        var contentEl = document.getElementById('chartDetailContent');
        if (emptyEl) emptyEl.style.display = '';
        if (contentEl) contentEl.style.display = 'none';
    }

    function showDetailLoading() {
        var emptyEl = document.getElementById('chartDetailEmpty');
        var contentEl = document.getElementById('chartDetailContent');
        emptyEl.style.display = 'none';
        contentEl.style.display = 'block';
        contentEl.innerHTML = '<div class="detail-loading">Loading news...</div>';
    }

    function updateOHLC(candle, opts) {
        var el = document.getElementById('ohlcInfo');
        if (!el) return;

        if (!candle) {
            el.innerHTML = '<span class="ohlc-muted">Hover chart for OHLC</span>';
            return;
        }

        var tz = window.NCTimezone ? window.NCTimezone.getTimezone() : 'UTC';
        var isDate = typeof candle.time === 'string';
        var timeStr;
        if (isDate) {
            timeStr = candle.time;
        } else {
            var time = new Date(toTs(candle.time) * 1000);
            timeStr = window.NCTimezone ? window.NCTimezone.formatDateTime(time) : time.toISOString().slice(0, 16).replace('T', ' ');
        }
        var isUp = candle.close >= candle.open;
        var cls = isUp ? 'ohlc-up' : 'ohlc-down';
        var change = candle.close - candle.open;
        var changePct = (change / candle.open) * 100;
        var selectedClass = (opts && opts.selected) ? ' ohlc-selected' : '';

        var html = '<span class="ohlc-time' + selectedClass + '">' + timeStr + '</span> ' +
            '<span class="ohlc-tz">' + tzLabel(tz) + '</span> ' +
            '<span class="' + cls + '">O: ' + candle.open.toFixed(2) + '</span> ' +
            '<span class="' + cls + '">H: ' + candle.high.toFixed(2) + '</span> ' +
            '<span class="' + cls + '">L: ' + candle.low.toFixed(2) + '</span> ' +
            '<span class="' + cls + '">C: ' + candle.close.toFixed(2) + '</span> ' +
            '<span class="' + cls + '">' + (isUp ? '&#9650; ' : '&#9660; ') + (isUp ? '+' : '') + change.toFixed(2) + ' (' + (isUp ? '+' : '') + changePct.toFixed(2) + '%)</span>';

        if (candle.hasHighImpact) {
            html += ' <span class="ohlc-high-impact">&#128293; HIGH</span>';
        }

        el.innerHTML = html;
    }

    function loadNewsMarkers() {
        if (!currentData.length || !series) return;

        var first = currentData[0];
        var last = currentData[currentData.length - 1];
        var startTime = toTs(first.time);
        var endTime = toTs(last.time) + (state.granularity * 60);
        var symbol = state.symbol;
        var dateSeries = isDateSeries();

        fetch('/api/news-markers/' + symbol + '/' + state.granKey + '/' + startTime + '/' + endTime)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.ok && data.data && data.data.markers) {
                    var markers = data.data.markers;
                    var map = {};
                    var chartMarkers = markers.map(function(m) {
                        if (!m.time) return null;
                        var mTime = dateSeries ? toDateStr(m.time, BROKER_OFFSET_HOURS) : m.time;
                        map[String(mTime)] = true;
                        return {
                            time: mTime,
                            position: 'aboveBar',
                            color: m.color || '#ef4444',
                            shape: 'arrowDown',
                            text: m.text || '',
                        };
                    }).filter(function(m) { return m !== null; });
                    highImpactMap = map;

                    series._newsMarkers = chartMarkers;
                    applyAllMarkers();
                }
            })
            .catch(function() {});
    }

    function updateSelectedMarker() {
        if (!selectedCandle || !series) return;
        applyAllMarkers();
    }

    function applyAllMarkers() {
        if (!series) return;
        var markers = [];
        if (state.newsMarkersEnabled && series._newsMarkers) {
            markers = markers.concat(series._newsMarkers);
        }
        if (selectedCandle) {
            markers.push({
                time: selectedCandle.time,
                position: 'inBar',
                color: '#6366f1',
                shape: 'circle',
                text: '',
            });
        }
        if (state.newsMarkersEnabled) {
            series.setMarkers(markers);
        } else {
            // Only show selected marker when markers are off
            var selMarker = selectedCandle ? [{
                time: selectedCandle.time,
                position: 'inBar',
                color: '#6366f1',
                shape: 'circle',
                text: '',
            }] : [];
            series.setMarkers(selMarker);
        }
    }

    function setupControls() {
        var symbolSel = document.getElementById('symbolSelect');
        var granSel = document.getElementById('granularity');
        var syncBtn = document.getElementById('syncToggleBtn');
        var markersBtn = document.getElementById('markersToggleBtn');

        if (symbolSel) {
            symbolSel.value = state.symbol;
            symbolSel.addEventListener('change', function() {
                state.symbol = symbolSel.value;
                updateGranOptions(state.symbol);
                state.granularity = parseInt(granSel.value);
                state.granKey = GRAN_LABELS[state.granularity] || '1h';
                resetDetailState();
                loadCandles();
            });
        }

        if (granSel) {
            granSel.value = String(state.granularity);
            granSel.addEventListener('change', function() {
                state.granularity = parseInt(granSel.value);
                state.granKey = GRAN_LABELS[state.granularity] || '1h';
                resetDetailState();
                loadCandles();
            });
        }

        if (syncBtn) syncBtn.addEventListener('click', toggleSync);

        if (markersBtn) {
            markersBtn.addEventListener('click', function() {
                state.newsMarkersEnabled = !state.newsMarkersEnabled;
                markersBtn.textContent = state.newsMarkersEnabled ? 'News: ON' : 'News: OFF';
                markersBtn.className = state.newsMarkersEnabled ? 'btn-primary' : 'btn-secondary';
                if (state.newsMarkersEnabled) {
                    loadNewsMarkers();
                } else {
                    applyAllMarkers();
                }
            });
        }

        var updateChartBtn = document.getElementById('updateChartBtn');
        if (updateChartBtn) {
            updateChartBtn.addEventListener('click', function() {
                openUpdateChartModal({ mode: 'symbol', symbol: state.symbol });
            });
        }
        var updateDataBtn = document.getElementById('updateDataBtn');
        if (updateDataBtn) {
            updateDataBtn.addEventListener('click', function() {
                openUpdateChartModal({ mode: 'all' });
            });
        }
        var updateCancelBtn = document.getElementById('updateChartCancel');
        if (updateCancelBtn) {
            updateCancelBtn.addEventListener('click', closeUpdateChartModal);
        }
        var updateConfirmBtn = document.getElementById('updateChartConfirm');
        if (updateConfirmBtn) {
            updateConfirmBtn.addEventListener('click', startRebuild);
        }
        document.addEventListener('nctzchange', function() {
            refreshTimeScale();
        });

        document.addEventListener('keydown', function(e) {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
            if (e.key === 's' || e.key === 'S') {
                e.preventDefault();
                toggleSync();
            }
            if (e.key === 'Escape') {
                closeUpdateChartModal();
            }
        });
    }

    var pendingRebuild = null;

    function openUpdateChartModal(mode) {
        pendingRebuild = mode || { mode: 'symbol', symbol: state.symbol };
        var modal = document.getElementById('updateChartModal');
        var titleEl = document.getElementById('updateChartTitle');
        var descEl = document.getElementById('updateChartDesc');
        if (pendingRebuild.mode === 'all') {
            if (titleEl) titleEl.textContent = 'Update Data';
            if (descEl) descEl.innerHTML =
                'This exports every timeframe for all symbols found in <code>data/input</code> ' +
                'from the latest CSVs. It may take a while for large files (especially M1).';
        } else {
            if (titleEl) titleEl.textContent = 'Rebuild Chart Data';
            if (descEl) descEl.innerHTML =
                'This reads every CSV in <code>data/input/' + pendingRebuild.symbol + '</code> and ' +
                'regenerates all timeframe exports. It may take a while for large files (especially M1).';
        }
        if (modal) modal.style.display = 'flex';
    }

    function closeUpdateChartModal() {
        var modal = document.getElementById('updateChartModal');
        if (modal) modal.style.display = 'none';
    }

    function startRebuild() {
        closeUpdateChartModal();
        var mode = pendingRebuild || { mode: 'symbol', symbol: state.symbol };
        var symbol = (mode.mode === 'all') ? 'all' : mode.symbol;
        var label = (mode.mode === 'all') ? 'all symbols' : symbol;
        showToast('Rebuilding exports for ' + label + '... this may take time', 'success');

        fetch('/api/chart/rebuild?symbol=' + encodeURIComponent(symbol), { method: 'POST' })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.ok) {
                    pollRebuildStatus();
                } else {
                    showToast(data.error || 'Failed to start rebuild', 'error');
                    loadCandles();
                }
            })
            .catch(function(err) {
                console.error('Rebuild failed to start:', err);
                showToast('Failed to start rebuild: ' + err.message, 'error');
            });
    }

    function pollRebuildStatus() {
        fetch('/api/chart/rebuild/status')
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var st = data.data || {};
                if (st.running) {
                    setTimeout(pollRebuildStatus, 2000);
                    return;
                }
                if (st.error) {
                    showToast('Rebuild failed: ' + st.error, 'error');
                    loadCandles();
                    return;
                }
                var result = st.result;
                var filesDone = st.progress ? st.progress.length : 0;
                showToast('Exports rebuilt (' + filesDone + ' timeframe' + (filesDone === 1 ? '' : 's') + '). Loading chart...', 'success');
                loadCandles();
            })
            .catch(function() {
                showToast('Could not check rebuild status', 'error');
                loadCandles();
            });
    }

    function resetDetailState() {
        selectedCandle = null;
        currentNews = [];
        highImpactMap = {};
        showCandleEmpty();
        if (series) series._newsMarkers = [];
        if (series) series.setMarkers([]);
    }

    function toggleSync() {
        state.syncEnabled = !state.syncEnabled;
        var btn = document.getElementById('syncToggleBtn');
        if (btn) {
            btn.textContent = state.syncEnabled ? 'Sync: ON' : 'Sync: OFF';
            btn.className = state.syncEnabled ? 'btn-primary sync-on' : 'btn-secondary sync-off';
        }
        showToast(state.syncEnabled ? 'Sync ON - connected to News Terminal' : 'Sync OFF');
    }

    function setupSync() {
        if (!window.syncManager) return;

        window.syncManager.onNewsClicked = function(data) {
            var news = data.news;
            if (news && news.published_at) {
                var timeUnix = Math.floor(new Date(news.published_at).getTime() / 1000);
                scrollToTime(timeUnix);
                showNewsDetail(news);
            }
        };

        window.syncManager.onCandleHovered = function(data) {
            if (data.candle && data.candle.time) {
                scrollToTime(data.candle.time);
                if (data.candle.open !== undefined) {
                    selectedCandle = data.candle;
                    updateOHLC(selectedCandle, { selected: true });
                    updateSelectedMarker();
                    fetchNewsForCandle(selectedCandle);
                }
            }
        };
    }

    function scrollToTime(timeUnix) {
        if (!chart || !series || !currentData.length) return;
        var dateSeries = isDateSeries();
        var target = dateSeries ? toDateStr(timeUnix, BROKER_OFFSET_HOURS) : timeUnix;
        var barIndex = -1;
        for (var i = 0; i < currentData.length; i++) {
            if (currentData[i].time === target) { barIndex = i; break; }
        }
        if (barIndex < 0) {
            // Find nearest
            var best = 0;
            var bestDist = Math.abs(toTs(currentData[0].time) - timeUnix);
            for (var i = 1; i < currentData.length; i++) {
                var dist = Math.abs(toTs(currentData[i].time) - timeUnix);
                if (dist < bestDist) { bestDist = dist; best = i; }
            }
            barIndex = best;
        }
        if (barIndex >= 0) {
            var visibleRange = chart.timeScale().getVisibleLogicalRange();
            if (visibleRange) {
                var halfWidth = (visibleRange.to - visibleRange.from) / 2;
                chart.timeScale().setVisibleLogicalRange({
                    from: barIndex - halfWidth,
                    to: barIndex + halfWidth,
                });
            }
        }
    }

    function showLoading(msg) {
        var el = document.getElementById('chartLoading');
        if (el) {
            el.textContent = msg || 'Loading...';
            el.style.display = 'flex';
        }
    }

    function hideLoading() {
        var el = document.getElementById('chartLoading');
        if (el) el.style.display = 'none';
    }

    function showToast(msg, type) {
        var c = document.getElementById('toastContainer');
        if (!c) return;
        var t = document.createElement('div');
        t.className = 'nc-toast';
        if (type === 'error') t.style.background = '#dc2626';
        if (type === 'success') t.style.background = '#16a34a';
        t.textContent = msg;
        c.appendChild(t);
        requestAnimationFrame(function() { t.classList.add('nc-toast-show'); });
        setTimeout(function() {
            t.classList.remove('nc-toast-show');
            setTimeout(function() { t.remove(); }, 300);
        }, 3000);
    }

    function escapeHtml(str) {
        if (!str) return '';
        var div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
