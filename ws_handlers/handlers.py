import logging
from flask_socketio import SocketIO, emit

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
