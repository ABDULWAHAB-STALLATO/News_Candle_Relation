// news_terminal/news_sync.js

window.NewsSync = class NewsSync {
    constructor(syncManager, hoverPanel, feed) {
        this.syncManager = syncManager;
        this.hoverPanel = hoverPanel;
        this.feed = feed;
        this._setupCallbacks();
        this._setupToggleKey();
        this._setupToggleButton();
    }

    _setupCallbacks() {
        this.syncManager.onCandleHovered = (data) => {
            this.hoverPanel.onCandleHovered(data);
            if (data.candle) {
                const tz = window.NCTimezone?.getTimezone() || 'UTC';
                const timeStr = window.NCTimezone?.formatInTZ(data.candle.time, tz);
                this.feed.highlightByTime(timeStr);
            }
        };

        this.syncManager.onNewsClicked = (data) => {
            const news = data.news;
            if (news && news.published_at) {
                this.feed.highlightByTime(news.published_at);
            }
        };

        this.syncManager.onNewNews = (data) => {
            this._showLiveNotification(data);
        };
    }

    _setupToggleKey() {
        document.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
            if (e.key === 's' || e.key === 'S') {
                e.preventDefault();
                const enabled = this.syncManager.toggleSync();
                this._updateButton(enabled);
                this._showToast(enabled ? 'Sync ON - connected to Chart Terminal' : 'Sync OFF');
            }
        });
    }

    _setupToggleButton() {
        document.getElementById('syncToggleBtn')?.addEventListener('click', () => {
            const enabled = this.syncManager.toggleSync();
            this._updateButton(enabled);
            this._showToast(enabled ? 'Sync ON - connected to Chart Terminal' : 'Sync OFF');
        });
    }

    _updateButton(enabled) {
        const btn = document.getElementById('syncToggleBtn');
        if (btn) {
            btn.textContent = enabled ? 'Sync: ON' : 'Sync: OFF';
            btn.className = enabled ? 'btn-primary sync-on' : 'btn-secondary sync-off';
        }
    }

    _showToast(msg) {
        const container = document.getElementById('toastContainer');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = 'nc-toast';
        toast.textContent = msg;
        container.appendChild(toast);
        setTimeout(() => toast.classList.add('nc-toast-show'), 10);
        setTimeout(() => {
            toast.classList.remove('nc-toast-show');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    _showLiveNotification(data) {
        if (data.impact_level === 'high') {
            this._showToast(`BREAKING: ${data.title}`);
        }
    }
};
