// news_terminal/news_app.js

(function() {
    'use strict';

    if (window.NCTimezone) window.NCTimezone.init();

    var feed = new window.NewsFeed(
        document.getElementById('newsFeedList'),
        document.getElementById('newsFeedCount')
    );

    var timeline = new window.NewsTimeline(
        document.getElementById('timelineCalendar'),
        document.getElementById('timelineMonthLabel'),
        document.getElementById('timelineStats')
    );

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

    // Feed item click -> show detail
    feed.onItemClick = function(item) {
        showItemDetail(item);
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
    var currencyFilter = document.getElementById('newsCurrencyFilter');
    var timezoneSelect = document.getElementById('timezone');

    // Category multi-select
    var categoryMS = null;
    var sourceMS = null;

    function initFilters() {
        // Timeline reads the current filter selections so calendar counts stay in sync
        timeline.setFiltersProvider(function() {
            return {
                asset: assetFilter ? assetFilter.value : 'both',
                currency: currencyFilter ? currencyFilter.value : 'all',
                impact: impactFilter ? impactFilter.value : 'all',
                categories: categoryMS ? categoryMS.getValues() : [],
                sources: sourceMS ? sourceMS.getValues() : [],
            };
        });

        // Fetch categories and sources from API, then build multi-selects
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
                categoryMS = new window.NCMultiSelect(
                    document.getElementById('newsCategoryFilter'),
                    {
                        items: catItems,
                        labelKey: 'label',
                        valueKey: 'value',
                        colorKey: 'color',
                        onChange: function() {
                            timeline.loadTimeline();
                            loadDateNews(dateInput ? dateInput.value : null);
                        }
                    }
                );
            }

            if (srcData.ok && srcData.data.sources) {
                var srcItems = srcData.data.sources.map(function(s) {
                    return { value: String(s.id), label: s.name, type: s.source_type };
                });
                sourceMS = new window.NCMultiSelect(
                    document.getElementById('newsSourceFilter'),
                    {
                        items: srcItems,
                        labelKey: 'label',
                        valueKey: 'value',
                        onChange: function() {
                            timeline.loadTimeline();
                            loadDateNews(dateInput ? dateInput.value : null);
                        }
                    }
                );

                // Apply Calendar Only mode on load
                if (calendarOnlyMode && sourceMS) {
                    sourceMS.setSelected(CALENDAR_SOURCE_IDS);
                }
            }

            // Set dateInput to user's local date
            if (dateInput && !dateInput.value) {
                dateInput.value = _getLocalDateStr();
            }

            // Load initial date after filters are ready
            loadDateNews(dateInput ? dateInput.value : _getLocalDateStr());
        }).catch(function() {
            loadDateNews(dateInput ? dateInput.value : _getLocalDateStr());
        });
    }

    if (timezoneSelect) {
        timezoneSelect.addEventListener('change', function() {
            try { localStorage.setItem('nc_timezone', timezoneSelect.value); } catch(e) {}
            _updateDateForTimezone();
            timeline.loadTimeline();
            loadDateNews(_getLocalDateStr());
        });
    }

    // 12h/24h format toggle
    var timeFormatBtn = document.getElementById('timeFormatToggle');
    if (timeFormatBtn) {
        var is12 = window.NCTimezone ? window.NCTimezone.is12Hour() : true;
        timeFormatBtn.textContent = is12 ? '12h' : '24h';

        timeFormatBtn.addEventListener('click', function() {
            var ntz = window.NCTimezone;
            if (!ntz) return;
            var new12 = !ntz.is12Hour();
            ntz.set12Hour(new12);
            timeFormatBtn.textContent = new12 ? '12h' : '24h';
            loadDateNews(_getLocalDateStr());
        });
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

    if (dateInput) {
        dateInput.addEventListener('change', function() {
            timeline.goToDate(dateInput.value);
            loadDateNews(dateInput.value);
        });
    }

    // Calendar Only toggle
    var calendarOnlyBtn = document.getElementById('calendarOnlyBtn');
    var calendarOnlyMode = false;
    // Calendar source IDs: economic data providers
    var CALENDAR_SOURCE_IDS = ['1','2','3','6','7','8','9','10','11','12','13','14','24'];

    if (calendarOnlyBtn) {
        try {
            calendarOnlyMode = localStorage.getItem('nc_calendar_only') === '1';
            if (calendarOnlyMode) {
                calendarOnlyBtn.className = 'btn-secondary cal-toggle-on';
            }
        } catch(e) {}

        calendarOnlyBtn.addEventListener('click', function() {
            calendarOnlyMode = !calendarOnlyMode;
            calendarOnlyBtn.className = calendarOnlyMode ? 'btn-secondary cal-toggle-on' : 'btn-secondary cal-toggle-off';
            try { localStorage.setItem('nc_calendar_only', calendarOnlyMode ? '1' : '0'); } catch(e) {}

            if (sourceMS) {
                if (calendarOnlyMode) {
                    sourceMS.setSelected(CALENDAR_SOURCE_IDS);
                } else {
                    sourceMS.clearAll();
                }
            }

            timeline.loadTimeline();
            loadDateNews(dateInput ? dateInput.value : null);
        });
    }

    // --- Timezone-aware date helpers ---
    function _getLocalDateStr() {
        if (!dateInput) return new Date().toISOString().slice(0, 10);
        var sel = document.getElementById('timezone');
        var tz = (sel && sel.value) || 'UTC';
        var now = new Date();
        var parts = now.toLocaleDateString('en-CA', { timeZone: tz }).split('-');
        return dateInput.value || (parts[0] + '-' + parts[1] + '-' + parts[2]);
    }

    function _updateDateForTimezone() {
        if (!dateInput) return;
        var sel = document.getElementById('timezone');
        var tz = (sel && sel.value) || 'UTC';
        var now = new Date();
        var localDate = now.toLocaleDateString('en-CA', { timeZone: tz });
        dateInput.value = localDate;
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

    // Update Data button
    var updateBtn = document.getElementById('updateDataBtn');
    var updateProgress = document.getElementById('updateProgress');
    var updateProgressText = document.getElementById('updateProgressText');
    var updating = false;

    if (updateBtn) {
        updateBtn.addEventListener('click', function() {
            if (updating) return;
            triggerUpdate();
        });
    }

    function triggerUpdate() {
        updating = true;
        updateBtn.disabled = true;
        updateBtn.querySelector('.updateBtnLabel').textContent = 'Updating...';
        updateProgress.style.display = 'inline-flex';
        updateProgressText.textContent = 'Starting update...';

        fetch('/api/update-data', { method: 'POST' })
            .then(function(resp) { return resp.json(); })
            .then(function(data) {
                if (!data.ok) {
                    showToast(data.error || 'Update failed', 'error');
                    resetUpdateBtn();
                }
            })
            .catch(function() {
                showToast('Failed to start update', 'error');
                resetUpdateBtn();
            });
    }

    function resetUpdateBtn() {
        updating = false;
        updateBtn.disabled = false;
        updateBtn.querySelector('.updateBtnLabel').textContent = 'Update Data';
        updateProgress.style.display = 'none';
    }

    // SocketIO update progress
    var socket = null;
    try {
        socket = io({ transports: ['websocket', 'polling'] });
    } catch(e) {}

    if (socket) {
        socket.on('update_progress', function(msg) {
            var ev = msg.event;

            if (ev === 'started') {
                updateProgressText.textContent = 'Updating ' + msg.worker_count + ' sources...';

            } else if (ev === 'worker_started') {
                updateProgressText.textContent = '[' + msg.index + '/' + msg.total + '] ' + msg.worker + '...';

            } else if (ev === 'worker_done') {
                var detail = msg.stored > 0 ? ' (+ ' + msg.stored + ' new)' : ' (no new)';
                updateProgressText.textContent = '[' + msg.index + '/' + msg.total + '] ' + msg.worker + detail;

            } else if (ev === 'worker_error') {
                updateProgressText.textContent = '[' + msg.index + '/' + msg.total + '] ' + msg.worker + ' error';

            } else if (ev === 'completed') {
                updateProgressText.textContent = 'Done! ' + msg.total_stored + ' new records from ' + msg.total_fetched + ' fetched';
                showToast('Update complete: ' + msg.total_stored + ' new records stored', 'success');
                resetUpdateBtn();
                // Refresh current view
                loadDateNews(dateInput ? dateInput.value : null);
                timeline.loadTimeline();
            }
        });
    }

    // Check if an update is already running on page load
    fetch('/api/update-data/status')
        .then(function(resp) { return resp.json(); })
        .then(function(data) {
            if (data.ok && data.data.running) {
                updating = true;
                updateBtn.disabled = true;
                updateBtn.querySelector('.updateBtnLabel').textContent = 'Updating...';
                updateProgress.style.display = 'inline-flex';
                updateProgressText.textContent = 'Update in progress...';
            }
        })
        .catch(function() {});

    // Load initial date
    initFilters();

    function loadDateNews(dateStr) {
        if (!dateStr) return;

        var listEl = document.getElementById('newsFeedList');
        listEl.innerHTML = '<div class="news-loading">Loading news...</div>';

        var asset = assetFilter ? assetFilter.value : 'both';
        var impact = impactFilter ? impactFilter.value : 'all';
        var currency = currencyFilter ? currencyFilter.value : 'all';

        var selectedSources = sourceMS ? sourceMS.getValues() : [];
        var selectedCategories = categoryMS ? categoryMS.getValues() : [];

        var ntz = window.NCTimezone;
        var tzOffset = ntz ? ntz.getOffsetString() : '+00:00';

        var apiUrl = '/api/news/date?date=' + dateStr + '&asset=' + asset + '&tz_offset=' + encodeURIComponent(tzOffset);
        if (selectedSources.length > 0) {
            apiUrl += '&source=' + selectedSources.join(',');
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

                    if (selectedCategories.length > 0) {
                        allNews = allNews.filter(function(n) {
                            return n.category && selectedCategories.indexOf(n.category.name) !== -1;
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
            timeStr = window.NCTimezone
                ? window.NCTimezone.formatDateTime(item.published_at)
                : new Date(item.published_at).toLocaleString('en-US', {
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: 'numeric', minute: '2-digit', hour12: true,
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

})();
