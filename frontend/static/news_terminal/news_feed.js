// news_terminal/news_feed.js

window.NewsFeed = class NewsFeed {
    constructor(container, countEl) {
        this.container = container;
        this.countEl = countEl;
        this.items = [];
        this.selectedId = null;
        this.onItemClick = null;
    }

    render(items) {
        this.items = items;
        if (this.countEl) {
            this.countEl.textContent = items.length + ' items';
        }
        this.container.innerHTML = '';

        if (items.length === 0) {
            this.container.innerHTML = '<div class="news-loading">No news events found.</div>';
            return;
        }

        items.forEach(item => {
            this.container.appendChild(this._createItem(item));
        });
    }

    _createItem(item) {
        var div = document.createElement('div');
        div.className = 'news-item news-item--' + (item.impact_level || 'low');
        div.dataset.id = item.id;
        div.dataset.time = item.published_at;

        // Time
        var time = document.createElement('span');
        time.className = 'news-item__time';
        time.textContent = this._formatTime(item.published_at);

        // Impact badge
        var impact = document.createElement('span');
        impact.className = 'news-item__impact';
        impact.textContent = (item.impact_level || 'low').toUpperCase();

        // Category tag
        var cat = document.createElement('span');
        cat.className = 'news-item__category';
        cat.style.backgroundColor = (item.category && item.category.color) ? item.category.color : '#94a3b8';
        cat.textContent = (item.category && item.category.name) ? item.category.name : 'Other';

        // Source tag - show actual source name
        var sourceTag = document.createElement('span');
        var srcName = item.source || '';
        var isEconEvent = srcName.indexOf('Forex Factory') !== -1 || srcName.indexOf('TradingView') !== -1;
        if (isEconEvent) {
            sourceTag.className = 'econ-tag';
            var shortSrc = srcName.replace(' Calendar', '').replace(' API', '');
            if (shortSrc.length > 8) shortSrc = shortSrc.substring(0, 8);
            sourceTag.innerHTML = '<span class="econ-tag-icon">&#128200;</span> ' + shortSrc;
        } else {
            sourceTag.className = 'news-tag';
            var shortNews = srcName.length > 8 ? srcName.substring(0, 8) : srcName;
            sourceTag.innerHTML = '<span class="news-tag-icon">&#128240;</span> ' + shortNews;
        }

        // Currency tag
        var currencyTag = null;
        var fullTitle = item.title || '';
        var colonIdx = fullTitle.indexOf(':');
        if (colonIdx > 0 && colonIdx < 5) {
            var cur = fullTitle.substring(0, colonIdx).trim().toUpperCase();
            if (cur.length === 3 && cur.match(/^[A-Z]{3}$/)) {
                currencyTag = document.createElement('span');
                currencyTag.className = 'currency-tag currency-tag--' + cur.toLowerCase();
                currencyTag.textContent = cur;
            }
        }

        // Title
        var title = document.createElement('div');
        title.className = 'news-item__title';
        title.textContent = item.clean_title || item.title;

        // Asset tags
        var assets = document.createElement('div');
        assets.className = 'news-item__assets';
        var scope = item.asset_scope || [];
        scope.forEach(function(a) {
            var tag = document.createElement('span');
            tag.className = 'news-item__asset-tag news-item__asset-tag--' + a;
            tag.textContent = a.toUpperCase();
            assets.appendChild(tag);
        });

        // Row 1: time + impact + cat + currency + source tag + assets
        div.appendChild(time);
        div.appendChild(impact);
        div.appendChild(cat);
        if (currencyTag) div.appendChild(currencyTag);
        div.appendChild(sourceTag);
        div.appendChild(assets);

        // Row 2: title
        div.appendChild(title);

        // Row 3: outcomes + market effect blocks
        if (item.actual_value || item.forecast_value || item.previous_value) {
            var outcomes = document.createElement('div');
            outcomes.className = 'news-item__outcomes';

            if (item.actual_value) {
                var actual = document.createElement('span');
                actual.className = 'outcome-value';
                actual.innerHTML = '<span class="outcome-label">A</span> <span class="outcome-num">' + this._escapeHtml(item.actual_value) + '</span>';
                outcomes.appendChild(actual);
            }
            if (item.forecast_value) {
                var forecast = document.createElement('span');
                forecast.className = 'outcome-value';
                forecast.innerHTML = '<span class="outcome-label">F</span> <span class="outcome-num">' + this._escapeHtml(item.forecast_value) + '</span>';
                outcomes.appendChild(forecast);
            }
            if (item.previous_value) {
                var prev = document.createElement('span');
                prev.className = 'outcome-value';
                prev.innerHTML = '<span class="outcome-label">P</span> <span class="outcome-num">' + this._escapeHtml(item.previous_value) + '</span>';
                outcomes.appendChild(prev);
            }

            // Market effect blocks
            if (window.NCMarketEffect) {
                var effectData = window.NCMarketEffect.calculate(
                    item.clean_title || item.title,
                    item.actual_value,
                    item.forecast_value,
                    item.previous_value
                );

                if (effectData.gold !== 'neutral' || effectData.nasdaq !== 'neutral') {
                    var effectBlocks = document.createElement('div');
                    effectBlocks.className = 'news-item__effect-blocks';

                    // Gold block
                    var goldBlock = document.createElement('div');
                    goldBlock.className = 'effect-block effect-block--gold effect-block--' + effectData.gold;
                    goldBlock.innerHTML = '<span class="effect-block__icon">' + (effectData.gold === 'bullish' ? '&#9650;' : '&#9660;') + '</span> <span class="effect-block__label">GOLD</span>';
                    goldBlock.title = effectData.explanation;
                    effectBlocks.appendChild(goldBlock);

                    // NASDAQ block
                    var nasdaqBlock = document.createElement('div');
                    nasdaqBlock.className = 'effect-block effect-block--nasdaq effect-block--' + effectData.nasdaq;
                    nasdaqBlock.innerHTML = '<span class="effect-block__icon">' + (effectData.nasdaq === 'bullish' ? '&#9650;' : '&#9660;') + '</span> <span class="effect-block__label">US100</span>';
                    nasdaqBlock.title = effectData.explanation;
                    effectBlocks.appendChild(nasdaqBlock);

                    outcomes.appendChild(effectBlocks);
                }
            }

            div.appendChild(outcomes);
        }

        // Row 4: why it matters (if available)
        if (item.why_it_matters) {
            var why = document.createElement('div');
            why.className = 'news-item__why';
            why.innerHTML = '<span class="why-label">Why:</span> ' + this._escapeHtml(item.why_it_matters);
            div.appendChild(why);
        }

        // Row 5: market effect (if available)
        if (item.market_effect) {
            var effect = document.createElement('div');
            effect.className = 'news-item__effect';
            effect.innerHTML = '<span class="effect-label">Effect:</span> ' + this._escapeHtml(item.market_effect);
            div.appendChild(effect);
        }

        var self = this;
        div.addEventListener('click', function() {
            self.selectedId = item.id;
            self.container.querySelectorAll('.news-item').forEach(function(el) {
                el.classList.toggle('news-item--selected', el.dataset.id == item.id);
            });
            if (self.onItemClick) self.onItemClick(item);
        });

        return div;
    }

    highlightByTime(timeISO) {
        this.container.querySelectorAll('.news-item').forEach(function(el) {
            el.classList.remove('news-item--highlighted');
        });
        var items = this.container.querySelectorAll('.news-item[data-time="' + timeISO + '"]');
        items.forEach(function(el) {
            el.classList.add('news-item--highlighted');
            el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
    }

    _formatTime(isoString) {
        if (!isoString) return '';
        if (window.NCTimezone) return window.NCTimezone.formatTime(isoString);
        var date = new Date(isoString);
        return date.toLocaleString('en-US', {
            hour: 'numeric', minute: '2-digit', hour12: true,
        });
    }

    _escapeHtml(str) {
        if (!str) return '';
        var div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
};
