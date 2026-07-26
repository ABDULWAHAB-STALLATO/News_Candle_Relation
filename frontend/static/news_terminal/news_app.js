// news_terminal/news_app.js

(function() {
    'use strict';

    var syncManager = new window.NCSyncManager();

    var feed = new window.NewsFeed(
        document.getElementById('newsFeedList'),
        document.getElementById('newsFeedCount')
    );

    var hoverPanel = new window.NewsHoverPanel(
        document.getElementById('detailEmpty'),
        document.getElementById('detailContent')
    );

    var timeline = new window.NewsTimeline(
        document.getElementById('timelineCalendar'),
        document.getElementById('timelineMonthLabel'),
        document.getElementById('timelineStats')
    );

    var newsSync = new window.NewsSync(syncManager, hoverPanel, feed);

    var search = new window.NewsSearch(
        document.getElementById('newsSearch'),
        document.getElementById('newsSearchBtn'),
        document.getElementById('newsClearSearchBtn')
    );

    // Date input default
    var dateInput = document.getElementById('newsDate');
    if (dateInput && !dateInput.value) {
        dateInput.value = new Date().toISOString().slice(0, 10);
    }

    // Feed item click -> show detail + sync
    feed.onItemClick = function(item) {
        showItemDetail(item);
        syncManager.broadcastNewsClick(item);
    };

    // Timeline day click -> load news for that date
    timeline.onDayClick = function(dateStr) {
        loadDateNews(dateStr);
        if (dateInput) dateInput.value = dateStr;
    };

    // Search results
    search.onResults = function(results) {
        if (results === null) {
            loadDateNews(dateInput ? dateInput.value : new Date().toISOString().slice(0, 10));
        } else {
            feed.render(results);
        }
    };

    // Filter changes
    var assetFilter = document.getElementById('newsAssetFilter');
    var impactFilter = document.getElementById('newsImpactFilter');
    var categoryFilter = document.getElementById('newsCategoryFilter');
    var currencyFilter = document.getElementById('newsCurrencyFilter');
    var timezoneSelect = document.getElementById('timezone');

    if (timezoneSelect) {
        timezoneSelect.addEventListener('change', function() {
            timeline.loadTimeline();
            loadDateNews(dateInput ? dateInput.value : null);
            try { localStorage.setItem('nc_timezone', timezoneSelect.value); } catch(e) {}
        });
        // Restore saved timezone
        try {
            var saved = localStorage.getItem('nc_timezone');
            if (saved) timezoneSelect.value = saved;
        } catch(e) {}
    }

    if (assetFilter) {
        assetFilter.addEventListener('change', function() {
            timeline.loadTimeline();
            loadDateNews(dateInput ? dateInput.value : null);
        });
    }

    if (currencyFilter) {
        currencyFilter.addEventListener('change', function() {
            timeline.loadTimeline();
            loadDateNews(dateInput ? dateInput.value : null);
        });
    }

    if (impactFilter) {
        impactFilter.addEventListener('change', function() {
            timeline.loadTimeline();
            loadDateNews(dateInput ? dateInput.value : null);
        });
    }

    if (categoryFilter) {
        categoryFilter.addEventListener('change', function() {
            timeline.loadTimeline();
            loadDateNews(dateInput ? dateInput.value : null);
        });
    }

    if (dateInput) {
        dateInput.addEventListener('change', function() {
            timeline.goToDate(dateInput.value);
            loadDateNews(dateInput.value);
        });
    }

    // Dark mode toggle
    var themeBtn = document.getElementById('appThemeToggle');
    if (themeBtn) {
        themeBtn.addEventListener('click', function() {
            var html = document.documentElement;
            var isDark = html.getAttribute('data-theme') === 'dark';
            html.setAttribute('data-theme', isDark ? '' : 'dark');
            try { localStorage.setItem('kbt_theme', isDark ? 'light' : 'dark'); } catch(e) {}
        });
    }

    // Export CSV
    var exportBtn = document.getElementById('exportNewsBtn');
    if (exportBtn) {
        exportBtn.addEventListener('click', function() { exportCSV(); });
    }

    // Load initial date
    loadDateNews(dateInput ? dateInput.value : new Date().toISOString().slice(0, 10));

    function loadDateNews(dateStr) {
        if (!dateStr) return;

        var listEl = document.getElementById('newsFeedList');
        listEl.innerHTML = '<div class="news-loading">Loading news...</div>';

        var asset = assetFilter ? assetFilter.value : 'both';
        var impact = impactFilter ? impactFilter.value : 'all';
        var category = categoryFilter ? categoryFilter.value : 'all';
        var currency = currencyFilter ? currencyFilter.value : 'all';

        var apiUrl = '/api/news/date?date=' + dateStr + '&asset=' + asset;
        if (category === 'forex_factory') {
            apiUrl += '&source=7';
        }

        fetch(apiUrl)
            .then(function(resp) { return resp.json(); })
            .then(function(data) {
                if (data.ok) {
                    var allNews = [];
                    var byHour = data.data.by_hour || {};
                    Object.keys(byHour).sort().forEach(function(hour) {
                        allNews = allNews.concat(byHour[hour]);
                    });

                    if (impact !== 'all') {
                        var impacts = impact.split(',').map(function(i) { return i.trim(); });
                        allNews = allNews.filter(function(n) { return impacts.indexOf(n.impact_level) !== -1; });
                    }

                    if (category !== 'all' && category !== 'forex_factory') {
                        allNews = allNews.filter(function(n) {
                            return n.category && n.category.name === category;
                        });
                    }

                    if (currency !== 'all') {
                        allNews = allNews.filter(function(n) {
                            var t = (n.title || '').toUpperCase();
                            return t.indexOf(currency + ':') === 0;
                        });
                    }

                    feed.render(allNews);
                }
            })
            .catch(function() {
                listEl.innerHTML = '<div class="news-empty">Failed to load news.</div>';
            });
    }

    function showItemDetail(item) {
        var emptyEl = document.getElementById('detailEmpty');
        var contentEl = document.getElementById('detailContent');

        emptyEl.style.display = 'none';
        contentEl.style.display = 'block';

        var tz = window.NCTimezone ? window.NCTimezone.getTimezone() : 'UTC';
        var timeStr = item.published_at;
        try {
            var d = new Date(item.published_at);
            timeStr = d.toLocaleString('en-GB', {
                timeZone: tz,
                year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', hour12: false,
            });
        } catch(e) {}

        var assetScope = Array.isArray(item.asset_scope) ? item.asset_scope : [];

        // Calculate market effect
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

        // Header with back button
        html += '<div class="detail-header">';
        html += '<button class="detail-back-btn" id="detailBackBtn">&larr;</button>';
        html += '<div class="detail-header-info">';
        html += '<div class="detail-header-time">' + timeStr + '</div>';
        if (item.category) {
            html += '<div class="detail-header-cat" style="background:' + (item.category.color || '#94a3b8') + '">' + escapeHtml(item.category.name || 'Other') + '</div>';
        }
        html += '</div>';
        html += '</div>';

        // Impact badge
        html += '<div class="detail-impact-row">';
        html += '<span class="detail-impact detail-impact--' + item.impact_level + '">' + item.impact_level.toUpperCase() + '</span>';
        assetScope.forEach(function(a) {
            html += '<span class="detail-asset-tag detail-asset-tag--' + a + '">' + a.toUpperCase() + '</span>';
        });
        html += '</div>';

        // Title
        html += '<div class="detail-title">' + escapeHtml(item.clean_title || item.title) + '</div>';

        // Market Effect Blocks - BIG display
        if (effectData && (effectData.gold !== 'neutral' || effectData.nasdaq !== 'neutral')) {
            html += '<div class="detail-effect-section">';
            html += '<div class="detail-effect-header">Market Impact</div>';
            html += '<div class="detail-effect-blocks">';

            // Gold block
            var goldClass = 'detail-effect-block detail-effect-block--' + effectData.gold;
            var goldIcon = effectData.gold === 'bullish' ? '&#9650;' : '&#9660;';
            var goldLabel = effectData.gold === 'bullish' ? 'GOLD BULLISH' : 'GOLD BEARISH';
            html += '<div class="' + goldClass + '">';
            html += '<div class="detail-effect-block__icon">' + goldIcon + '</div>';
            html += '<div class="detail-effect-block__label">' + goldLabel + '</div>';
            html += '<div class="detail-effect-block__pair">XAU/USD</div>';
            html += '</div>';

            // NASDAQ block
            var nasdaqClass = 'detail-effect-block detail-effect-block--' + effectData.nasdaq;
            var nasdaqIcon = effectData.nasdaq === 'bullish' ? '&#9650;' : '&#9660;';
            var nasdaqLabel = effectData.nasdaq === 'bullish' ? 'US100 BULLISH' : 'US100 BEARISH';
            html += '<div class="' + nasdaqClass + '">';
            html += '<div class="detail-effect-block__icon">' + nasdaqIcon + '</div>';
            html += '<div class="detail-effect-block__label">' + nasdaqLabel + '</div>';
            html += '<div class="detail-effect-block__pair">US100</div>';
            html += '</div>';

            html += '</div>';

            if (effectData.explanation) {
                html += '<div class="detail-effect-explanation">' + escapeHtml(effectData.explanation) + '</div>';
            }
            html += '</div>';
        }

        // Actual / Forecast / Previous - Large display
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

        // Market Effect text
        if (item.market_effect) {
            html += '<div class="detail-section detail-section--effect">';
            html += '<div class="detail-section-header">Market Effect</div>';
            html += '<div class="detail-section-body">' + escapeHtml(item.market_effect) + '</div>';
            html += '</div>';
        }

        // Meta info
        html += '<div class="detail-meta">';
        html += '<div class="detail-meta-row"><span class="detail-meta-label">Source</span><span class="detail-meta-value">' + escapeHtml(item.source) + '</span></div>';
        html += '<div class="detail-meta-row"><span class="detail-meta-label">Category</span><span class="detail-meta-value">' + escapeHtml(item.category ? item.category.name : 'Other') + '</span></div>';
        html += '<div class="detail-meta-row"><span class="detail-meta-label">Assets</span><span class="detail-meta-value">' + assetScope.map(function(a) { return a.toUpperCase(); }).join(', ') + '</span></div>';
        if (item.event_frequency) {
            html += '<div class="detail-meta-row"><span class="detail-meta-label">Frequency</span><span class="detail-meta-value">' + escapeHtml(item.event_frequency) + '</span></div>';
        }
        html += '</div>';

        // Link
        if (item.source_url) {
            html += '<a class="detail-link" href="' + item.source_url + '" target="_blank">View Source &rarr;</a>';
        }

        contentEl.innerHTML = html;

        var backBtn = document.getElementById('detailBackBtn');
        if (backBtn) {
            backBtn.addEventListener('click', function() {
                emptyEl.style.display = '';
                contentEl.style.display = 'none';
            });
        }
    }

    function exportCSV() {
        var items = feed.items;
        if (!items.length) return;

        var headers = ['Time', 'Title', 'Impact', 'Category', 'Assets', 'Actual', 'Forecast', 'Previous', 'Source', 'URL'];
        var rows = items.map(function(item) {
            return [
                item.published_at,
                '"' + (item.clean_title || item.title || '').replace(/"/g, '""') + '"',
                item.impact_level,
                item.category ? item.category.name : '',
                (Array.isArray(item.asset_scope) ? item.asset_scope : []).join(';'),
                item.actual_value || '',
                item.forecast_value || '',
                item.previous_value || '',
                item.source,
                item.source_url || '',
            ];
        });

        var csv = [headers.join(','), ...rows.map(function(r) { return r.join(','); })].join('\n');
        var blob = new Blob([csv], { type: 'text/csv' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'news_export_' + new Date().toISOString().slice(0, 10) + '.csv';
        a.click();
        URL.revokeObjectURL(url);
    }

    function escapeHtml(str) {
        if (!str) return '';
        var div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

})();
