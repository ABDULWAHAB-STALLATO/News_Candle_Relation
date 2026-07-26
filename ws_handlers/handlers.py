import logging
from flask_socketio import SocketIO, emit, join_room, leave_room

logger = logging.getLogger(__name__)

socketio = SocketIO(
    cors_allowed_origins="*",
    async_mode='threading',
    ping_timeout=60,
    ping_interval=25,
)


def init_socketio(app):
    socketio.init_app(app)
    _register_handlers()
    return socketio


def _register_handlers():
    @socketio.on('connect')
    def handle_connect():
        logger.debug(f"Client connected: {__import__('flask').request.sid}")

    @socketio.on('disconnect')
    def handle_disconnect():
        logger.debug(f"Client disconnected")

    @socketio.on('subscribe')
    def handle_subscribe(data):
        asset = data.get('asset', 'both')
        room = f"news:{asset}"
        join_room(room)
        emit('subscribed', {'asset': asset, 'room': room})

    @socketio.on('unsubscribe')
    def handle_unsubscribe(data):
        asset = data.get('asset', 'both')
        room = f"news:{asset}"
        leave_room(room)

    @socketio.on('join_sync')
    def handle_join_sync(data):
        tab_id = data.get('tab_id')
        if tab_id:
            join_room(f"sync:{tab_id}")
            emit('sync_joined', {'tab_id': tab_id})

    @socketio.on('leave_sync')
    def handle_leave_sync(data):
        tab_id = data.get('tab_id')
        if tab_id:
            leave_room(f"sync:{tab_id}")

    @socketio.on('sync_candle_hover')
    def handle_sync_hover(data):
        tab_id = data.get('tab_id')
        candle_data = data.get('candle')
        asset = data.get('asset')
        if tab_id and candle_data:
            emit('candle_hovered', {
                'candle': candle_data,
                'asset': asset,
                'source_tab': tab_id,
            }, room=f"sync:{tab_id}")

    @socketio.on('sync_news_click')
    def handle_sync_click(data):
        tab_id = data.get('tab_id')
        news_item = data.get('news')
        if tab_id and news_item:
            emit('news_item_clicked', {
                'news': news_item,
                'source_tab': tab_id,
            }, room=f"sync:{tab_id}")


def broadcast_news(news_item):
    asset_scope = news_item.get('asset_scope', 'gold,nasdaq')
    for asset in asset_scope.split(','):
        room = f"news:{asset.strip()}"
        socketio.emit('new_news', {
            'id': news_item.get('id'),
            'title': news_item.get('title'),
            'published_at': str(news_item.get('published_at', '')),
            'impact_level': news_item.get('impact_level'),
            'category': news_item.get('category'),
            'asset_scope': asset_scope,
            'source': news_item.get('source_name'),
        }, room=room)
