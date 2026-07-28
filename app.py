import os
import logging
from flask import Flask, send_from_directory, render_template
from flask_cors import CORS
from config import Config
from api.news_routes import news_bp
from ws_handlers.handlers import init_socketio

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(name)s] %(levelname)s: %(message)s',
)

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

    exports_dir = Config.EXPORTS_DIR
    os.makedirs(exports_dir, exist_ok=True)

    try:
        from ingestion.scheduler import start_scheduler
        start_scheduler()
    except Exception as e:
        logger.warning(f"Scheduler failed to start: {e}")

    @app.route('/')
    def index():
        return render_template('news.html')

    @app.route('/news')
    def news_page():
        return render_template('news.html')

    @app.route('/terminal')
    def terminal_page():
        return render_template('index.html')

    @app.route('/api/export-manifest')
    def export_manifest():
        from flask import jsonify
        manifest = {'symbols': [], 'datasets_by_symbol': {}}

        if os.path.exists(exports_dir):
            for symbol_dir in os.listdir(exports_dir):
                symbol_path = os.path.join(exports_dir, symbol_dir)
                if os.path.isdir(symbol_path):
                    manifest['symbols'].append(symbol_dir)
                    manifest['datasets_by_symbol'][symbol_dir] = {}

                    manifest_file = os.path.join(symbol_path, 'manifest.json')
                    if os.path.exists(manifest_file):
                        import json
                        with open(manifest_file, 'r') as f:
                            manifest['datasets_by_symbol'][symbol_dir] = json.load(f)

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
