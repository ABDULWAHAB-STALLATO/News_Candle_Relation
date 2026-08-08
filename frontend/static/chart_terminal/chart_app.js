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
        newsEnabled: true,
        calendarEnabled: true,
        impactFilter: 'all',
        categories: [],
        sources: [],
        selectedCandle: null,
        currentNews: [],
        viewState: 'empty',
        detailNewsItem: null,
        calendarSelectedDate: null,
        pendingGotoDate: null,
    };

    var highImpactMap = {};

    var chartTimeline = null;

    var DEFAULT_APPEARANCE = {
        bg: '#ffffff',
        bull: '#22c55e',
        bear: '#ef4444',
        bullBorder: '#22c55e',
        bearBorder: '#ef4444',
        priceLine: '#6366f1',
        text: '#334155',
        grid: 'on',
        gridColor: '#f1f5f9',
    };

    var appearanceTemplates = {};
    var appearance = null;

    function currentAppearance() {
        return appearance || DEFAULT_APPEARANCE;
    }

    function hexToRgba(hex, alpha) {
        var c = hex || '#000000';
        if (c.charAt(0) === '#') c = c.slice(1);
        if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
        var num = parseInt(c, 16);
        if (isNaN(num)) return 'rgba(0,0,0,' + alpha + ')';
        return 'rgba(' + ((num >> 16) & 255) + ',' + ((num >> 8) & 255) + ',' + (num & 255) + ',' + alpha + ')';
    }

    function gridTint(app) {
        return hexToRgba(app.text, 0.12);
    }

    function gridLineColor(app) {
        if (app.grid === 'off') return 'rgba(0,0,0,0)';
        return app.gridColor || gridTint(app);
    }

    function loadAppearanceTemplates() {
        var sel = document.getElementById('appearanceSelect');
        if (!sel) return;

        sel.addEventListener('change', function() {
            var val = sel.value;
            try { localStorage.setItem('nc_chart_appearance', val); } catch(e) {}
            if (val === '__default__' || !appearanceTemplates[val]) {
                applyAppearance(null);
            } else {
                applyAppearance(appearanceTemplates[val]);
            }
        });

        fetch('/static/chart_terminal/appearance-templates.json?v=' + Date.now())
            .then(function(r) {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.json();
            })
            .then(function(json) {
                appearanceTemplates = {};
                var templates = (json && Array.isArray(json.templates)) ? json.templates : [];
                templates.forEach(function(t) {
                    if (!t || !t.name || !t.data) return;
                    appearanceTemplates[t.name] = t.data;
                    var opt = document.createElement('option');
                    opt.value = t.name;
                    opt.textContent = t.name;
                    sel.appendChild(opt);
                });
                var saved = null;
                try { saved = localStorage.getItem('nc_chart_appearance'); } catch(e) {}
                if (saved && appearanceTemplates[saved]) {
                    sel.value = saved;
                    applyAppearance(appearanceTemplates[saved]);
                } else {
                    sel.value = '__default__';
                    applyAppearance(null);
                }
            })
            .catch(function() {
                sel.value = '__default__';
                applyAppearance(null);
            });
    }

    function applyAppearance(data) {
        if (data) {
            appearance = {
                bg: data.bg || DEFAULT_APPEARANCE.bg,
                bull: data.bull || DEFAULT_APPEARANCE.bull,
                bear: data.bear || DEFAULT_APPEARANCE.bear,
                bullBorder: data.bullBorder || DEFAULT_APPEARANCE.bullBorder,
                bearBorder: data.bearBorder || DEFAULT_APPEARANCE.bearBorder,
                priceLine: data.priceLine || DEFAULT_APPEARANCE.priceLine,
                text: data.text || DEFAULT_APPEARANCE.text,
                grid: data.grid || DEFAULT_APPEARANCE.grid,
            };
        } else {
            appearance = null;
        }
        if (!chart || !series) return;

        var app = currentAppearance();
        chart.applyOptions({
            layout: {
                background: { color: app.bg },
                textColor: app.text,
            },
            crosshair: {
                vertLine: { color: hexToRgba(app.priceLine, 0.4) },
                horzLine: { color: hexToRgba(app.priceLine, 0.4) },
            },
            grid: {
                vertLines: { color: gridLineColor(app) },
                horzLines: { color: gridLineColor(app) },
            },
        });
        series.applyOptions({
            upColor: app.bull,
            downColor: app.bear,
            borderUpColor: app.bullBorder,
            borderDownColor: app.bearBorder,
            wickUpColor: app.bull,
            wickDownColor: app.bear,
            priceLineVisible: true,
            priceLineColor: app.priceLine,
        });
        applyAllMarkers();
    }

    var chartCategoryMS = null;
    var chartSourceMS = null;

    function buildFilterParams() {
        var params = [];
        if (state.impactFilter && state.impactFilter !== 'all') {
            params.push('impact=' + encodeURIComponent(state.impactFilter));
        }
        if (state.categories.length > 0) {
            params.push('category=' + encodeURIComponent(state.categories.join(',')));
        }
        if (state.sources.length > 0) {
            params.push('source=' + encodeURIComponent(state.sources.join(',')));
        }
        return params;
    }

    function applyNewsFilters() {
        loadNewsMarkers();
        if (selectedCandle) {
            fetchNewsForCandle(selectedCandle);
        }
        if (chartTimeline) chartTimeline.loadTimeline();
        if (state.calendarSelectedDate) {
            loadCalendarNews(state.calendarSelectedDate);
        }
    }

    function updateNewsToggleUI(btn) {
        if (!btn) return;
        btn.textContent = state.newsEnabled ? 'News: ON' : 'News: OFF';
        btn.className = state.newsEnabled ? 'btn-primary' : 'btn-secondary';
    }

    function syncNewsPanelUI() {
        updateNewsToggleUI(document.getElementById('markersToggleBtn'));
        var panel = document.getElementById('chartDetailPanel');
        if (panel) panel.style.display = state.newsEnabled ? '' : 'none';
        if (!state.newsEnabled) showCandleEmpty();
    }

    function updateCalendarToggleUI(btn) {
        if (!btn) return;
        btn.textContent = state.calendarEnabled ? 'Calendar: ON' : 'Calendar: OFF';
        btn.className = state.calendarEnabled ? 'appTimeFormatBtn calendar-on' : 'appTimeFormatBtn calendar-off';
    }

    function syncCalendarUI() {
        updateCalendarToggleUI(document.getElementById('calendarToggleBtn'));
        var panel = document.getElementById('chartCalendarPanel');
        if (panel) panel.style.display = state.calendarEnabled ? '' : 'none';
    }

    function initChartCalendar() {
        var cal = document.getElementById('timelineCalendar');
        if (!cal || typeof window.NewsTimeline === 'undefined') return;
        chartTimeline = new window.NewsTimeline(
            cal,
            document.getElementById('timelineMonthLabel'),
            document.getElementById('timelineStats')
        );
        chartTimeline.setFiltersProvider(function() {
            return {
                asset: state.symbol === 'nq' ? 'nasdaq' : 'gold',
                impact: state.impactFilter || 'all',
                categories: state.categories || [],
                sources: state.sources || [],
            };
        });
        chartTimeline.onDayClick = function(dateStr) {
            scrollToDate(dateStr);
            loadCalendarNews(dateStr);
        };
    }

    function barBrokerDate(candle) {
        if (typeof candle.time === 'string') return candle.time;
        return toDateStr(toTs(candle.time), BROKER_OFFSET_HOURS);
    }

    function nearestBarIndexByTime(ts) {
        var lo = 0;
        var hi = currentData.length - 1;
        while (lo < hi) {
            var mid = (lo + hi) >> 1;
            if (toTs(currentData[mid].time) < ts) lo = mid + 1; else hi = mid;
        }
        if (lo > 0) {
            var prevDist = Math.abs(toTs(currentData[lo - 1].time) - ts);
            var curDist = Math.abs(toTs(currentData[lo].time) - ts);
            if (prevDist <= curDist) return lo - 1;
        }
        return lo;
    }

    function findBarIndexForDate(dateStr) {
        if (!currentData.length) return -1;
        for (var i = 0; i < currentData.length; i++) {
            if (barBrokerDate(currentData[i]) === dateStr) return i;
        }
        return nearestBarIndexByTime(Date.parse(dateStr + 'T00:00:00Z') / 1000);
    }

    function defaultHalfWidth() {
        switch (state.granularity) {
            case 1: return 720;
            case 5: return 300;
            case 15: return 400;
            case 30: return 300;
            case 60: return 360;
            case 240: return 240;
            case 1440: return 60;
            case 10080: return 30;
            case 43800: return 24;
            default: return 200;
        }
    }

    function gotoDate(dateStr, opts) {
        opts = opts || {};
        if (!chart || !series || !currentData.length) {
            state.pendingGotoDate = dateStr || null;
            return false;
        }
        var barIndex = findBarIndexForDate(dateStr);
        if (barIndex < 0) return false;

        var halfWidth = defaultHalfWidth();
        var vr = null;
        try { vr = chart.timeScale().getVisibleLogicalRange(); } catch (e) {}
        if (vr && isFinite(vr.from) && isFinite(vr.to)) {
            var curHalf = (vr.to - vr.from) / 2;
            if (curHalf >= 8 && curHalf <= halfWidth * 3) halfWidth = curHalf;
        }
        chart.timeScale().setVisibleLogicalRange({
            from: barIndex - halfWidth,
            to: barIndex + halfWidth,
        });

        var candle = currentData[barIndex];
        selectedCandle = {
            time: candle.time,
            open: candle.open,
            high: candle.high,
            low: candle.low,
            close: candle.close,
        };
        updateOHLC(selectedCandle, { selected: true });
        updateSelectedMarker();
        fetchNewsForCandle(selectedCandle);

        var matchedDate = barBrokerDate(candle);
        var input = document.getElementById('chartDateJump');
        if (input) input.value = matchedDate;
        if (opts.syncCalendar !== false && chartTimeline) {
            chartTimeline.goToDate(matchedDate);
        }
        state.pendingGotoDate = null;
        return true;
    }

    function scrollToDate(dateStr) {
        gotoDate(dateStr, { syncCalendar: false });
    }

    function stepDate(delta) {
        var input = document.getElementById('chartDateJump');
        var baseStr = input && input.value;
        if (!baseStr && currentData.length) {
            baseStr = barBrokerDate(currentData[currentData.length - 1]);
        }
        if (!baseStr) return;
        var d = new Date(baseStr + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + delta);
        gotoDate(d.toISOString().slice(0, 10));
    }

    function setupDateJumpBounds() {
        var input = document.getElementById('chartDateJump');
        if (!input || !currentData.length) return;
        input.min = barBrokerDate(currentData[0]);
        input.max = barBrokerDate(currentData[currentData.length - 1]);
    }

    function syncDateInputFromViewport() {
        var input = document.getElementById('chartDateJump');
        if (!input || document.activeElement === input || !currentData.length) return;
        var vr = null;
        try { vr = chart.timeScale().getVisibleRange(); } catch (e) {}
        if (!vr) return;
        var midTs = (toTs(vr.from) + toTs(vr.to)) / 2;
        var dStr = barBrokerDate(currentData[nearestBarIndexByTime(midTs)]);
        if (dStr !== input.value) input.value = dStr;
    }

    function loadCalendarNews(dateStr) {
        if (!dateStr) return;
        state.calendarSelectedDate = dateStr;
        var header = document.getElementById('calendarNewsHeader');
        var list = document.getElementById('calendarNewsList');
        if (!header || !list) return;
        header.textContent = 'News · ' + dateStr;
        list.innerHTML = '<div class="cal-news-loading">Loading news...</div>';

        var asset = state.symbol === 'nq' ? 'nasdaq' : 'gold';
        var ntz = window.NCTimezone;
        var tzOffset = ntz ? ntz.getOffsetString() : '+00:00';
        var url = '/api/news/date?date=' + encodeURIComponent(dateStr) + '&asset=' + asset + '&tz_offset=' + encodeURIComponent(tzOffset);
        if (state.sources.length > 0) {
            url += '&source=' + encodeURIComponent(state.sources.join(','));
        }

        fetch(url)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (!data.ok) { renderCalendarNews(null, dateStr); return; }
                var allNews = [];
                var byHour = data.data.by_hour || {};
                Object.keys(byHour).sort().forEach(function(hour) {
                    allNews = allNews.concat(byHour[hour]);
                });
                if (state.impactFilter !== 'all') {
                    var impacts = state.impactFilter.split(',').map(function(s) { return s.trim(); });
                    allNews = allNews.filter(function(n) { return impacts.indexOf(n.impact_level) !== -1; });
                }
                if (state.categories.length > 0) {
                    allNews = allNews.filter(function(n) {
                        return n.category && state.categories.indexOf(n.category.name) !== -1;
                    });
                }
                renderCalendarNews(allNews, dateStr);
            })
            .catch(function() {
                renderCalendarNews(null, dateStr);
            });
    }

    function renderCalendarNews(news, dateStr) {
        var header = document.getElementById('calendarNewsHeader');
        var list = document.getElementById('calendarNewsList');
        if (!header || !list) return;

        header.textContent = 'News · ' + dateStr + (news ? ' (' + news.length + ')' : '');

        if (!news) {
            list.innerHTML = '<div class="cal-news-empty">Could not load news for this day.</div>';
            return;
        }
        if (news.length === 0) {
            list.innerHTML = '<div class="cal-news-empty">No news events on this day.</div>';
            return;
        }

        var html = '';
        for (var i = 0; i < news.length; i++) {
            html += buildCalendarNewsItem(news[i]);
        }
        list.innerHTML = html;
    }

    function buildCalendarNewsItem(item) {
        var tz = window.NCTimezone ? window.NCTimezone.getTimezone() : 'UTC';
        var timeStr = window.NCTimezone ? window.NCTimezone.formatTime(item.published_at) : new Date(item.published_at).toLocaleTimeString();
        var catColor = (item.category && item.category.color) ? item.category.color : '#94a3b8';
        var catName = (item.category && item.category.name) ? item.category.name : 'Other';
        var impact = item.impact_level || 'low';

        var effectData = null;
        if (window.NCMarketEffect) {
            try {
                effectData = window.NCMarketEffect.calculate(
                    item.clean_title || item.title,
                    item.actual_value,
                    item.forecast_value,
                    item.previous_value
                );
            } catch (e) { effectData = null; }
        }
        var scope = Array.isArray(item.asset_scope) ? item.asset_scope : [];
        var showGold = scope.length === 0 || scope.indexOf('gold') !== -1;
        var showNasdaq = scope.length === 0 || scope.indexOf('nasdaq') !== -1;
        var hasEffect = effectData && (effectData.gold !== 'neutral' || effectData.nasdaq !== 'neutral');

        var html = '<div class="cal-news-item cal-news-item--' + impact + '">';
        html += '<div class="cal-news-top">';
        html += '  <span class="cal-news-time">' + escapeHtml(timeStr) + '</span>';
        html += '  <span class="cal-news-impact cal-news-impact--' + impact + '">' + impact.toUpperCase() + '</span>';
        html += '  <span class="cal-news-cat" style="background:' + catColor + '">' + escapeHtml(catName) + '</span>';
        html += '</div>';
        html += '<div class="cal-news-title">' + escapeHtml(item.clean_title || item.title) + '</div>';
        if (item.actual_value || item.forecast_value || item.previous_value) {
            html += '<div class="cal-news-outcomes">';
            if (item.actual_value) html += '<span class="outcome-value outcome-value--actual"><span class="outcome-label">Actual</span> <span class="outcome-num">' + escapeHtml(item.actual_value) + '</span></span>';
            if (item.forecast_value) html += '<span class="outcome-value outcome-value--forecast"><span class="outcome-label">Forecast</span> <span class="outcome-num">' + escapeHtml(item.forecast_value) + '</span></span>';
            if (item.previous_value) html += '<span class="outcome-value outcome-value--previous"><span class="outcome-label">Prev</span> <span class="outcome-num">' + escapeHtml(item.previous_value) + '</span></span>';
            html += '</div>';
        }
        if (hasEffect) {
            html += '<div class="cal-news-effect-row">';
            if (showGold && effectData.gold !== 'neutral') {
                html += '<span class="cal-news-effect cal-news-effect--' + effectData.gold + '">' + (effectData.gold === 'bullish' ? '&#9650;' : '&#9660;') + ' GOLD ' + effectData.gold.toUpperCase() + '</span>';
            }
            if (showNasdaq && effectData.nasdaq !== 'neutral') {
                html += '<span class="cal-news-effect cal-news-effect--' + effectData.nasdaq + '">' + (effectData.nasdaq === 'bullish' ? '&#9650;' : '&#9660;') + ' US100 ' + effectData.nasdaq.toUpperCase() + '</span>';
            }
            html += '</div>';
        }
        html += '</div>';
        return html;
    }

    function initChartFilters() {
        try {
            var impactSel = document.getElementById('chartImpactFilter');
            if (impactSel) {
                impactSel.addEventListener('change', function() {
                    state.impactFilter = impactSel.value;
                    applyNewsFilters();
                });
            }
        } catch (e) {
            console.warn('[Chart] Impact filter init failed:', e);
        }

        Promise.all([
            fetch('/api/news/categories').then(function(r) { return r.json(); }),
            fetch('/api/news/sources').then(function(r) { return r.json(); })
        ]).then(function(results) {
            var catData = results[0];
            var srcData = results[1];

            if (catData.ok && catData.data.categories) {
                var catItems = catData.data.categories.map(function(c) {
                    return { value: c.name, label: c.name, color: c.color };
                });
                chartCategoryMS = new window.NCMultiSelect(
                    document.getElementById('chartCategoryFilter'),
                    {
                        items: catItems,
                        labelKey: 'label',
                        valueKey: 'value',
                        colorKey: 'color',
                        onChange: function() {
                            state.categories = chartCategoryMS ? chartCategoryMS.getValues() : [];
                            applyNewsFilters();
                        }
                    }
                );
                state.categories = chartCategoryMS ? chartCategoryMS.getValues() : [];
            }

            if (srcData.ok && srcData.data.sources) {
                var srcItems = srcData.data.sources.map(function(s) {
                    return { value: String(s.id), label: s.name, type: s.source_type };
                });
                chartSourceMS = new window.NCMultiSelect(
                    document.getElementById('chartSourceFilter'),
                    {
                        items: srcItems,
                        labelKey: 'label',
                        valueKey: 'value',
                        onChange: function() {
                            state.sources = chartSourceMS ? chartSourceMS.getValues() : [];
                            applyNewsFilters();
                        }
                    }
                );
                state.sources = chartSourceMS ? chartSourceMS.getValues() : [];
            }
        }).catch(function(e) {
            console.warn('[Chart] Category/Source filters failed to load:', e);
        });
    }

    function init() {
        console.log('[Chart] init start, LightweightCharts:', typeof LightweightCharts);
        if (window.NCTimezone) window.NCTimezone.init();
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
                state.newsEnabled = localStorage.getItem('nc_chart_news_panel') !== '0';
                state.calendarEnabled = localStorage.getItem('nc_chart_calendar') !== '0';
            } catch(e) {}
            try {
                createChart();
                loadAppearanceTemplates();
                syncNewsPanelUI();
                syncCalendarUI();
            } catch (e) {
                console.error('Chart creation failed:', e);
                showLoading('Chart error: ' + e.message);
                return;
            }
            try {
                loadCandles();
                setupControls();
                initChartFilters();
                initChartCalendar();
                setupUpdateSocket();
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
        var app = currentAppearance();

        try {
            chart = LightweightCharts.createChart(container, {
                width: w,
                height: h,
                crosshair: {
                    mode: LightweightCharts.CrosshairMode.Normal,
                    vertLine: { color: hexToRgba(app.priceLine, 0.4), width: 1, style: 2 },
                    horzLine: { color: hexToRgba(app.priceLine, 0.4), width: 1, style: 2 },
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
                    background: { color: app.bg },
                    textColor: app.text,
                },
                grid: {
                    vertLines: { color: gridLineColor(app) },
                    horzLines: { color: gridLineColor(app) },
                },
                handleScale: { axisPressedMouseMove: true },
                handleScroll: { mouseWheel: true, pressedMouseMove: true },
            });
        } catch (e) {
            throw new Error('Failed to create chart: ' + e.message);
        }

        try {
            series = chart.addCandlestickSeries({
                upColor: app.bull,
                downColor: app.bear,
                borderUpColor: app.bullBorder,
                borderDownColor: app.bearBorder,
                wickUpColor: app.bull,
                wickDownColor: app.bear,
                priceLineVisible: true,
                priceLineColor: app.priceLine,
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
            chart.timeScale().subscribeVisibleLogicalRangeChange(function() {
                syncDateInputFromViewport();
            });
        } catch (e) {
            console.warn('subscribeVisibleLogicalRangeChange not available:', e);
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
                setupDateJumpBounds();
                if (state.pendingGotoDate) {
                    var d = state.pendingGotoDate;
                    state.pendingGotoDate = null;
                    gotoDate(d);
                }
                if (state.newsEnabled) loadNewsMarkers();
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

        var url = '/api/news/time-range?start=' + encodeURIComponent(startISO) + '&end=' + encodeURIComponent(endISO) + '&asset=' + asset + '&limit=200';
        var fparams = buildFilterParams();
        if (fparams.length) url += '&' + fparams.join('&');

        fetch(url)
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

        var effectData = null;
        if (window.NCMarketEffect) {
            try {
                effectData = window.NCMarketEffect.calculate(
                    item.clean_title || item.title,
                    item.actual_value,
                    item.forecast_value,
                    item.previous_value
                );
            } catch (e) { effectData = null; }
        }

        var scope = Array.isArray(item.asset_scope) ? item.asset_scope : [];
        var showGold = scope.length === 0 || scope.indexOf('gold') !== -1;
        var showNasdaq = scope.length === 0 || scope.indexOf('nasdaq') !== -1;
        var hasEffect = effectData && (effectData.gold !== 'neutral' || effectData.nasdaq !== 'neutral');

        var html = '<div class="detail-news-item ' + impactClass + '" data-idx="' + idx + '">';
        html += '<div class="detail-news-item-header">';
        html += '  <span class="detail-news-time">' + escapeHtml(timeStr) + '</span>';
        html += '  <span class="detail-news-impact detail-news-impact--' + item.impact_level + '">' + (item.impact_level || 'low').toUpperCase() + '</span>';
        html += '  <span class="detail-news-cat" style="background:' + catColor + '">' + escapeHtml(catName) + '</span>';
        html += '</div>';
        html += '<div class="detail-news-title">' + escapeHtml(item.clean_title || item.title) + '</div>';
        if (item.actual_value || item.forecast_value || item.previous_value) {
            html += '<div class="detail-news-outcomes">';
            if (item.actual_value) html += '<span class="outcome-value outcome-value--actual"><span class="outcome-label">Actual</span> <span class="outcome-num">' + escapeHtml(item.actual_value) + '</span></span>';
            if (item.forecast_value) html += '<span class="outcome-value outcome-value--forecast"><span class="outcome-label">Forecast</span> <span class="outcome-num">' + escapeHtml(item.forecast_value) + '</span></span>';
            if (item.previous_value) html += '<span class="outcome-value outcome-value--previous"><span class="outcome-label">Prev</span> <span class="outcome-num">' + escapeHtml(item.previous_value) + '</span></span>';
            html += '</div>';
        }
        if (hasEffect) {
            html += '<div class="detail-news-effect-row">';
            if (showGold && effectData.gold !== 'neutral') {
                html += '<span class="detail-news-effect detail-news-effect--' + effectData.gold + '">' + (effectData.gold === 'bullish' ? '&#9650;' : '&#9660;') + ' GOLD ' + effectData.gold.toUpperCase() + '</span>';
            }
            if (showNasdaq && effectData.nasdaq !== 'neutral') {
                html += '<span class="detail-news-effect detail-news-effect--' + effectData.nasdaq + '">' + (effectData.nasdaq === 'bullish' ? '&#9650;' : '&#9660;') + ' US100 ' + effectData.nasdaq.toUpperCase() + '</span>';
            }
            if (effectData.explanation) {
                html += '<span class="detail-news-effect-explain">' + escapeHtml(effectData.explanation) + '</span>';
            }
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
        if (!currentData.length || !series || !state.newsEnabled) return;

        var first = currentData[0];
        var last = currentData[currentData.length - 1];
        var startTime = toTs(first.time);
        var endTime = toTs(last.time) + (state.granularity * 60);
        var symbol = state.symbol;
        var dateSeries = isDateSeries();

        var url = '/api/news-markers/' + symbol + '/' + state.granKey + '/' + startTime + '/' + endTime;
        var fparams = buildFilterParams();
        if (fparams.length) url += '?' + fparams.join('&');

        fetch(url)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.ok && data.data && data.data.markers) {
                    var map = {};
                    data.data.markers.forEach(function(m) {
                        if (!m.time || m.impact !== 'high') return;
                        var mTime = dateSeries ? toDateStr(m.time, BROKER_OFFSET_HOURS) : m.time;
                        map[String(mTime)] = true;
                    });
                    highImpactMap = map;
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
        if (selectedCandle) {
            series.setMarkers([{
                time: selectedCandle.time,
                position: 'inBar',
                color: currentAppearance().priceLine,
                shape: 'circle',
                text: '',
            }]);
        } else {
            series.setMarkers([]);
        }
    }

    function setupControls() {
        var symbolSel = document.getElementById('symbolSelect');
        var granSel = document.getElementById('granularity');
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
                if (chartTimeline) chartTimeline.loadTimeline();
                if (state.calendarSelectedDate) {
                    loadCalendarNews(state.calendarSelectedDate);
                }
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

        var dateJumpInput = document.getElementById('chartDateJump');
        if (dateJumpInput) {
            dateJumpInput.addEventListener('change', function() {
                if (!dateJumpInput.value) return;
                if (!gotoDate(dateJumpInput.value)) {
                    showToast('No data available for ' + dateJumpInput.value, 'error');
                }
            });
        }
        var dateJumpPrev = document.getElementById('dateJumpPrev');
        if (dateJumpPrev) {
            dateJumpPrev.addEventListener('click', function() { stepDate(-1); });
        }
        var dateJumpNext = document.getElementById('dateJumpNext');
        if (dateJumpNext) {
            dateJumpNext.addEventListener('click', function() { stepDate(1); });
        }

        if (markersBtn) {
            markersBtn.addEventListener('click', function() {
                state.newsEnabled = !state.newsEnabled;
                try { localStorage.setItem('nc_chart_news_panel', state.newsEnabled ? '1' : '0'); } catch(e) {}
                syncNewsPanelUI();
                if (state.newsEnabled) {
                    if (selectedCandle) {
                        fetchNewsForCandle(selectedCandle);
                    } else {
                        showCandleEmpty();
                    }
                    loadNewsMarkers();
                } else {
                    showCandleEmpty();
                    applyAllMarkers();
                }
            });
        }

        var calendarToggleBtn = document.getElementById('calendarToggleBtn');
        if (calendarToggleBtn) {
            calendarToggleBtn.addEventListener('click', function() {
                state.calendarEnabled = !state.calendarEnabled;
                try { localStorage.setItem('nc_chart_calendar', state.calendarEnabled ? '1' : '0'); } catch(e) {}
                syncCalendarUI();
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
                'Fetches the latest news/economic data from all sources, refreshes released numbers ' +
                '(actual/forecast/previous), then rebuilds every timeframe export for all symbols found in ' +
                '<code>data/input</code>. It may take a while for large files (especially M1).';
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
        if (mode.mode === 'all') {
            startFullUpdate();
            return;
        }
        var symbol = mode.symbol;
        showToast('Rebuilding exports for ' + symbol + '... this may take time', 'success');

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

    function startFullUpdate() {
        showToast('Updating data from sources... this may take time', 'success');
        fetch('/api/update-data', { method: 'POST' })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (!data.ok) {
                    showToast(data.error || 'Failed to start update', 'error');
                }
            })
            .catch(function(err) {
                console.error('Update failed to start:', err);
                showToast('Failed to start update: ' + err.message, 'error');
            });
    }

    function setupUpdateSocket() {
        try {
            var socket = io({ transports: ['websocket', 'polling'] });
            socket.on('update_progress', function(msg) {
                var ev = msg.event;
                if (ev === 'started') {
                    showToast('Updating ' + (msg.worker_count || 0) + ' sources + chart data...', 'success');
                } else if (ev === 'completed') {
                    showToast('Update complete. Reloading chart...', 'success');
                    loadCandles();
                    loadNewsMarkers();
                    if (chartTimeline) chartTimeline.loadTimeline();
                    if (state.calendarSelectedDate) {
                        loadCalendarNews(state.calendarSelectedDate);
                    }
                    if (selectedCandle) {
                        fetchNewsForCandle(selectedCandle);
                    }
                }
            });
        } catch (e) {
            console.warn('[Chart] Update socket disabled:', e);
        }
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
        if (series) series.setMarkers([]);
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
