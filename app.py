import os
import logging
from logging.handlers import RotatingFileHandler
import mimetypes
from flask import Flask, send_from_directory, render_template
from flask_cors import CORS

mimetypes.add_type('application/javascript', '.js')
mimetypes.add_type('text/css', '.css')
from config import Config
from api.news_routes import news_bp
from api.chart_routes import chart_bp
from ws_handlers.handlers import init_socketio

LOG_DIR = os.path.join(os.path.dirname(__file__), 'logs')
LOG_FILE = os.path.join(LOG_DIR, 'app.log')

os.makedirs(LOG_DIR, exist_ok=True)

formatter = logging.Formatter('%(asctime)s [%(name)s] %(levelname)s: %(message)s')

file_handler = RotatingFileHandler(
    LOG_FILE, maxBytes=10 * 1024 * 1024, backupCount=5, encoding='utf-8'
)
file_handler.setLevel(logging.INFO)
file_handler.setFormatter(formatter)

console_handler = logging.StreamHandler()
console_handler.setLevel(logging.INFO)
console_handler.setFormatter(formatter)

root_logger = logging.getLogger()
root_logger.setLevel(logging.INFO)
root_logger.addHandler(file_handler)
root_logger.addHandler(console_handler)

logger = logging.getLogger(__name__)


def create_app():
    app = Flask(
        __name__,
        static_folder=os.path.join(os.path.dirname(__file__), 'frontend', 'static'),
        template_folder=os.path.join(os.path.dirname(__file__), 'frontend', 'templates'),
    )
    app.config.from_object(Config)
    app.secret_key = Config.SECRET_KEY

    CORS(app)

    init_socketio(app)

    app.register_blueprint(news_bp)
    app.register_blueprint(chart_bp)

    exports_dir = Config.EXPORTS_DIR
    os.makedirs(exports_dir, exist_ok=True)

    try:
        from ingestion.scheduler import start_scheduler
        start_scheduler()
    except Exception as e:
        logger.warning(f"Scheduler failed to start: {e}")

    @app.after_request
    def no_cache_html(response):
        ct = response.headers.get('Content-Type', '')
        if ct.startswith('text/html'):
            response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
            response.headers['Pragma'] = 'no-cache'
            response.headers['Expires'] = '0'
        return response

    @app.route('/')
    def index():
        return render_template('news.html')

    @app.route('/news')
    def news_page():
        return render_template('news.html')

    @app.route('/terminal')
    def terminal_page():
        return render_template('index.html', broker_offset=Config.BROKER_UTC_OFFSET)

    @app.route('/api/export-manifest')
    def export_manifest():
        from flask import jsonify
        manifest = {'symbols': [], 'datasets_by_symbol': {}}

        if os.path.exists(exports_dir):
            for symbol_dir in sorted(os.listdir(exports_dir)):
                if symbol_dir.startswith('_'):
                    continue
                symbol_path = os.path.join(exports_dir, symbol_dir)
                if not os.path.isdir(symbol_path):
                    continue

                manifest['symbols'].append(symbol_dir)
                datasets = {}
                prefix = symbol_dir + '_'
                for fname in sorted(os.listdir(symbol_path)):
                    if not (fname.endswith('.json') and fname.startswith(prefix)):
                        continue
                    timeframe = fname[len(prefix):-5]
                    datasets[timeframe] = {
                        'mode': 'single_file',
                        'url': f'/data/exports/{symbol_dir}/{fname}',
                    }
                manifest['datasets_by_symbol'][symbol_dir] = {'datasets': datasets}

        return jsonify(manifest)

    @app.route('/data/exports/<path:filename>')
    def serve_export(filename):
        return send_from_directory(exports_dir, filename)

    return app


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app = create_app()
    socketio = app.extensions.get('socketio')
    if socketio:
        socketio.run(app, host='0.0.0.0', port=port, debug=False, allow_unsafe_werkzeug=True)
    else:
        app.run(host='0.0.0.0', port=port, debug=False)
