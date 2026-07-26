(function() {
    'use strict';

    var GRAN_KEYS = {
        1: 'm1', 5: 'm5', 15: 'm15', 30: 'm30',
        60: 'h1', 240: 'h4', 1440: 'd',
    };

    var chart = null;
    var series = null;
    var currentData = [];
    var exportManifest = null;
    var newsTooltipEl = null;

    var state = {
        symbol: 'gold',
        granularity: 60,
        granKey: 'h1',
        syncEnabled: false,
        newsMarkersEnabled: true,
    };

    function init() {
        var attempts = 0;
        function tryInit() {
            attempts++;
            var container = document.getElementById('chartContainer');
            if (!container || (container.clientWidth === 0 && attempts < 30)) {
                requestAnimationFrame(tryInit);
                return;
            }
            loadManifest().then(function() {
                createChart();
                loadCandles();
                setupControls();
                setupSync();
            });
        }
        requestAnimationFrame(tryInit);
    }

    function loadManifest() {
        return fetch('/api/export-manifest')
            .then(function(r) { return r.json(); })
            .then(function(data) {
                exportManifest = data;
                populateSymbols(data.symbols);
                return data;
            })
            .catch(function(err) {
                console.error('Failed to load manifest:', err);
                showToast('Failed to load data manifest');
            });
    }

    function populateSymbols(symbols) {
        var sel = document.getElementById('symbolSelect');
        if (!sel || !symbols) return;
        sel.innerHTML = '';
        symbols.forEach(function(s) {
            var opt = document.createElement('option');
            opt.value = s;
            opt.textContent = s.charAt(0).toUpperCase() + s.slice(1);
            sel.appendChild(opt);
        });
        if (symbols.length > 0) sel.value = state.symbol;
    }

    function createChart() {
        var container = document.getElementById('chartContainer');
        if (!container) return;

        container.innerHTML = '';

        var w = container.clientWidth || 800;
        var h = container.clientHeight || 500;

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

        series = chart.addSeries(LightweightCharts.CandlestickSeries, {
            upColor: '#22c55e',
            downColor: '#ef4444',
            borderUpColor: '#22c55e',
            borderDownColor: '#ef4444',
            wickUpColor: '#22c55e',
            wickDownColor: '#ef4444',
            priceLineVisible: true,
            priceLineColor: '#6366f1',
        });

        chart.subscribeCrosshairMove(handleCrosshairMove);

        var ro = new ResizeObserver(function() {
            if (chart) {
                var cw = container.clientWidth;
                var ch = container.clientHeight;
                if (cw > 0 && ch > 0) {
                    chart.resize(cw, ch);
                }
            }
        });
        ro.observe(container);

        updateOHLC(null);
    }

    function getExportUrl(symbol, granKey) {
        if (!exportManifest || !exportManifest.datasets_by_symbol[symbol]) return null;
        var ds = exportManifest.datasets_by_symbol[symbol][granKey];
        if (!ds || !ds.url) return null;
        return ds.url;
    }

    function loadCandles() {
        var url = getExportUrl(state.symbol, state.granKey);
        if (!url) {
            showLoading('No data for ' + state.symbol + '/' + state.granKey);
            return;
        }

        showLoading('Loading ' + state.symbol + ' ' + state.granKey + ' candles...');

        fetch(url)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (!Array.isArray(data) || data.length === 0) {
                    showLoading('No candle data found');
                    return;
                }

                currentData = data.map(function(c) {
                    return {
                        time: c.time,
                        open: c.open,
                        high: c.high,
                        low: c.low,
                        close: c.close,
                    };
                });

                if (series) {
                    series.setData(currentData);
                }
                if (chart) {
                    chart.timeScale().fitContent();
                }
                hideLoading();

                if (state.newsMarkersEnabled) {
                    loadNewsMarkers();
                }
            })
            .catch(function(err) {
                console.error('Failed to load candles:', err);
                showLoading('Failed to load candle data');
            });
    }

    function loadNewsMarkers() {
        if (!currentData.length || !series) return;

        var first = currentData[0];
        var last = currentData[currentData.length - 1];
        var startTime = first.time;
        var endTime = last.time + (state.granularity * 60);

        fetch('/api/news-markers/' + state.symbol + '/' + state.granKey + '/' + startTime + '/' + endTime)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.ok && data.data && data.data.markers && data.data.markers.length > 0) {
                    var markers = data.data.markers.map(function(m) {
                        return {
                            time: m.time,
                            position: 'aboveBar',
                            color: m.color || '#ef4444',
                            shape: 'arrowDown',
                            text: m.text || '',
                        };
                    });
                    series.setMarkers(markers);
                }
            })
            .catch(function() {});
    }

    function handleCrosshairMove(param) {
        if (!param || !param.time) {
            updateOHLC(null);
            return;
        }

        var data = param.seriesData.get(series);
        if (data) {
            updateOHLC({
                time: param.time,
                open: data.open,
                high: data.high,
                low: data.low,
                close: data.close,
            });
        }

        if (state.syncEnabled && param.time) {
            var candleEnd = param.time + (state.granularity * 60);
            if (window.syncManager) {
                window.syncManager.broadcastCandleHover({
                    time: param.time,
                    end_time: candleEnd,
                    symbol: state.symbol,
                    open: data ? data.open : 0,
                    high: data ? data.high : 0,
                    low: data ? data.low : 0,
                    close: data ? data.close : 0,
                });
            }
        }

        if (param.time) {
            fetchNewsForCandle(param.time);
        }
    }

    function fetchNewsForCandle(candleTime) {
        var startTimeISO = new Date(candleTime * 1000).toISOString();
        var endTimeISO = new Date((candleTime + state.granularity * 60) * 1000).toISOString();
        var asset = state.symbol === 'gold' ? 'gold' : 'nasdaq';

        fetch('/api/news/time-range?start=' + startTimeISO + '&end=' + endTimeISO + '&asset=' + asset)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.ok && data.data.news.length > 0) {
                    showNewsTooltip(data.data.news);
                } else {
                    hideNewsTooltip();
                }
            })
            .catch(function() { hideNewsTooltip(); });
    }

    function showNewsTooltip(newsItems) {
        if (!newsTooltipEl) {
            newsTooltipEl = document.createElement('div');
            newsTooltipEl.className = 'chart-news-tooltip';
            var area = document.getElementById('chartArea');
            if (area) area.appendChild(newsTooltipEl);
        }

        var html = '<div class="tooltip-header">' + newsItems.length + ' news event' + (newsItems.length !== 1 ? 's' : '') + '</div>';
        var limit = Math.min(newsItems.length, 5);
        for (var i = 0; i < limit; i++) {
            var item = newsItems[i];
            var impactClass = 'tooltip-impact--' + item.impact_level;
            var time = new Date(item.published_at).toISOString().slice(11, 16);
            html += '<div class="tooltip-news-item ' + impactClass + '">';
            html += '<span class="tooltip-news-time">' + time + '</span>';
            html += '<span class="tooltip-news-impact">' + item.impact_level.toUpperCase() + '</span>';
            html += '<span class="tooltip-news-cat" style="background:' + item.category.color + '">' + escapeHtml(item.category.name) + '</span>';
            html += '<div class="tooltip-news-title">' + escapeHtml(item.title) + '</div>';
            html += '</div>';
        }
        if (newsItems.length > 5) {
            html += '<div class="tooltip-more">+' + (newsItems.length - 5) + ' more</div>';
        }

        newsTooltipEl.innerHTML = html;
        newsTooltipEl.style.display = 'block';
    }

    function hideNewsTooltip() {
        if (newsTooltipEl) newsTooltipEl.style.display = 'none';
    }

    function updateOHLC(candle) {
        var el = document.getElementById('ohlcInfo');
        if (!el) return;

        if (!candle) {
            el.innerHTML = '<span class="ohlc-muted">Hover chart for OHLC</span>';
            return;
        }

        var time = new Date(candle.time * 1000).toISOString().slice(0, 16).replace('T', ' ');
        var isUp = candle.close >= candle.open;
        var cls = isUp ? 'ohlc-up' : 'ohlc-down';

        el.innerHTML =
            '<span class="ohlc-time">' + time + ' UTC</span> ' +
            '<span class="' + cls + '">O: ' + candle.open.toFixed(2) + '</span> ' +
            '<span class="' + cls + '">H: ' + candle.high.toFixed(2) + '</span> ' +
            '<span class="' + cls + '">L: ' + candle.low.toFixed(2) + '</span> ' +
            '<span class="' + cls + '">C: ' + candle.close.toFixed(2) + '</span> ' +
            '<span class="' + cls + '">' + (isUp ? '+' : '') + (candle.close - candle.open).toFixed(2) + '</span>';
    }

    function setupControls() {
        var symbolSel = document.getElementById('symbolSelect');
        var granSel = document.getElementById('granularity');
        var syncBtn = document.getElementById('syncToggleBtn');
        var markersBtn = document.getElementById('markersToggleBtn');
        var refreshBtn = document.getElementById('refreshBtn');

        if (symbolSel) {
            symbolSel.value = state.symbol;
            symbolSel.addEventListener('change', function() {
                state.symbol = symbolSel.value;
                loadCandles();
            });
        }

        if (granSel) {
            granSel.value = String(state.granularity);
            granSel.addEventListener('change', function() {
                state.granularity = parseInt(granSel.value);
                state.granKey = GRAN_KEYS[state.granularity] || 'h1';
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
                } else if (series) {
                    series.setMarkers([]);
                }
            });
        }

        if (refreshBtn) {
            refreshBtn.addEventListener('click', function() {
                loadManifest().then(function() { loadCandles(); });
            });
        }

        document.addEventListener('keydown', function(e) {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
            if (e.key === 's' || e.key === 'S') {
                e.preventDefault();
                toggleSync();
            }
        });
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
                showToast('Scrolled to: ' + (news.title || '').substring(0, 50));
            }
        };

        window.syncManager.onCandleHovered = function(data) {
            if (data.candle && data.candle.time) {
                scrollToTime(data.candle.time);
            }
        };
    }

    function scrollToTime(timeUnix) {
        if (!chart || !series) return;
        var barIndex = -1;
        for (var i = 0; i < currentData.length; i++) {
            if (currentData[i].time === timeUnix) { barIndex = i; break; }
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

    function showToast(msg) {
        var c = document.getElementById('toastContainer');
        if (!c) return;
        var t = document.createElement('div');
        t.className = 'nc-toast';
        t.textContent = msg;
        c.appendChild(t);
        requestAnimationFrame(function() { t.classList.add('nc-toast-show'); });
        setTimeout(function() {
            t.classList.remove('nc-toast-show');
            setTimeout(function() { t.remove(); }, 300);
        }, 3000);
    }

    function escapeHtml(str) {
        var div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.NCChart = {
        getState: function() { return state; },
        scrollToTime: scrollToTime,
        loadCandles: loadCandles,
    };
})();
