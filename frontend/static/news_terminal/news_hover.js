// news_terminal/news_hover.js

window.NewsHoverPanel = class NewsHoverPanel {
    constructor(emptyEl, contentEl) {
        this.emptyEl = emptyEl;
        this.contentEl = contentEl;
        this.currentNews = [];
        this.onNewsClick = null;
    }

    async onCandleHovered(candleData) {
        const { time, end_time, symbol } = candleData.candle || candleData;

        const startISO = new Date(time * 1000).toISOString();
        const endISO = new Date(end_time * 1000).toISOString();
        const asset = (symbol === 'gold' || symbol === 'xauusd') ? 'gold' : 'nasdaq';

        try {
            const resp = await fetch(
                `/api/news/time-range?start=${startISO}&end=${endISO}&asset=${asset}&limit=50`
            );
            const data = await resp.json();

            if (data.ok) {
                this.currentNews = data.data.news;
                this._render(candleData.candle || candleData, data.data.news);
            }
        } catch (err) {
            console.error('Failed to fetch news for candle:', err);
        }
    }

    _render(candle, news) {
        this.emptyEl.style.display = 'none';
        this.contentEl.style.display = 'block';
        this.contentEl.innerHTML = '';

        const tz = window.NCTimezone?.getTimezone() || 'UTC';
        const timeStr = window.NCTimezone?.formatInTZ(candle.time, tz) || 'Unknown';

        const header = document.createElement('div');
        header.className = 'detail-candle-header';
        header.innerHTML = `
            <div class="detail-candle-time">${timeStr}</div>
            <div class="detail-candle-ohlc">
                <span class="ohlc-o">O: ${candle.open}</span>
                <span class="ohlc-h">H: ${candle.high}</span>
                <span class="ohlc-l">L: ${candle.low}</span>
                <span class="ohlc-c">C: ${candle.close}</span>
            </div>
            <div class="detail-news-count">${news.length} news event${news.length !== 1 ? 's' : ''} in this candle</div>
        `;
        this.contentEl.appendChild(header);

        if (news.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'detail-no-news';
            empty.innerHTML = '<div class="detail-no-news-text">No news events during this candle.</div>';
            this.contentEl.appendChild(empty);
            return;
        }

        const list = document.createElement('div');
        list.className = 'detail-news-list';

        news.forEach(item => {
            const el = document.createElement('div');
            el.className = `detail-news-item detail-news-item--${item.impact_level}`;

            const newsTimeStr = window.NCTimezone?.formatInTZ(item.published_at, tz) || '??';

            el.innerHTML = `
                <div class="detail-news-item-header">
                    <span class="detail-news-time">${newsTimeStr}</span>
                    <span class="detail-news-impact detail-news-impact--${item.impact_level}">${item.impact_level.toUpperCase()}</span>
                </div>
                <div class="detail-news-category" style="background:${item.category.color}">${item.category.name}</div>
                <div class="detail-news-title">${this._escapeHtml(item.title)}</div>
                ${item.summary ? `<div class="detail-news-summary">${this._escapeHtml(item.summary)}</div>` : ''}
                <div class="detail-news-source">${this._escapeHtml(item.source)}</div>
            `;

            el.addEventListener('click', () => {
                if (this.onNewsClick) this.onNewsClick(item);
            });

            list.appendChild(el);
        });

        this.contentEl.appendChild(list);
    }

    showEmpty() {
        this.emptyEl.style.display = '';
        this.contentEl.style.display = 'none';
    }

    _escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text || '';
        return div.innerHTML;
    }
};
