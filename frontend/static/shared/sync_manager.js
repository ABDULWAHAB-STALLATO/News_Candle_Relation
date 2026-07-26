// shared/sync_manager.js

window.NCSyncManager = class NCSyncManager {
    constructor() {
        this.socket = null;
        this.tabId = crypto.randomUUID();
        this.syncEnabled = false;
        this.bc = null;

        this.onCandleHovered = null;
        this.onNewsClicked = null;
        this.onNewNews = null;

        this._initWebSocket();
        this._initBroadcastChannel();
    }

    _initWebSocket() {
        try {
            this.socket = io(window.location.origin, {
                transports: ['websocket', 'polling'],
            });

            this.socket.on('connect', () => {
                console.log('[Sync] WebSocket connected');
                this.socket.emit('join_sync', { tab_id: this.tabId });
            });

            this.socket.on('candle_hovered', (data) => {
                if (data.source_tab !== this.tabId && this.syncEnabled && this.onCandleHovered) {
                    this.onCandleHovered(data);
                }
            });

            this.socket.on('news_item_clicked', (data) => {
                if (data.source_tab !== this.tabId && this.syncEnabled && this.onNewsClicked) {
                    this.onNewsClicked(data);
                }
            });

            this.socket.on('new_news', (data) => {
                if (this.onNewNews) this.onNewNews(data);
            });
        } catch (e) {
            console.warn('[Sync] WebSocket init failed:', e);
        }
    }

    _initBroadcastChannel() {
        if ('BroadcastChannel' in window) {
            this.bc = new BroadcastChannel('news_candle_sync');
            this.bc.onmessage = (event) => {
                const data = event.data;
                if (data.tabId === this.tabId) return;
                if (!this.syncEnabled) return;

                if (data.type === 'candle_hover' && this.onCandleHovered) {
                    this.onCandleHovered(data);
                } else if (data.type === 'news_click' && this.onNewsClicked) {
                    this.onNewsClicked(data);
                }
            };
        }
    }

    toggleSync() {
        this.syncEnabled = !this.syncEnabled;
        if (this.syncEnabled) {
            this.socket?.emit('join_sync', { tab_id: this.tabId });
        }
        return this.syncEnabled;
    }

    broadcastCandleHover(candleData) {
        if (!this.syncEnabled) return;
        const msg = { tabId: this.tabId, type: 'candle_hover', candle: candleData };
        this.bc?.postMessage(msg);
        this.socket?.emit('sync_candle_hover', { tab_id: this.tabId, candle: candleData });
    }

    broadcastNewsClick(newsData) {
        if (!this.syncEnabled) return;
        const msg = { tabId: this.tabId, type: 'news_click', news: newsData };
        this.bc?.postMessage(msg);
        this.socket?.emit('sync_news_click', { tab_id: this.tabId, news: newsData });
    }
};
