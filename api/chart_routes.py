import logging
import os
import threading
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from config import Config
from ingest_mt5_exports import rebuild_symbol

logger = logging.getLogger(__name__)

chart_bp = Blueprint('chart', __name__)

_state = {
    'running': False,
    'symbol': None,
    'started_at': None,
    'completed_at': None,
    'progress': [],
    'result': None,
    'error': None,
}
_lock = threading.Lock()


def _now_iso():
    return datetime.now(timezone.utc).isoformat()


def _discover_symbols():
    symbols = []
    if os.path.isdir(Config.INPUT_DIR):
        for name in sorted(os.listdir(Config.INPUT_DIR)):
            path = os.path.join(Config.INPUT_DIR, name)
            if not os.path.isdir(path):
                continue
            has_csv = any(
                f.lower().endswith('.csv') for f in os.listdir(path)
            )
            if has_csv:
                symbols.append(name)
    return symbols or ['gold', 'nq']


def _run_rebuild(symbols):
    results = []
    errors = []

    for symbol in symbols:
        def on_progress(item, _sym=symbol):
            with _lock:
                _state['progress'].append(dict(item, symbol=_sym))

        try:
            result = rebuild_symbol(symbol, on_progress=on_progress)
            results.append(result)
        except Exception as e:
            logger.error(f"Rebuild {symbol} failed: {e}")
            errors.append(f'{symbol}: {e}')

    with _lock:
        _state['running'] = False
        _state['completed_at'] = _now_iso()
        _state['result'] = {'symbols': results}
        _state['error'] = '; '.join(errors) if errors else None


@chart_bp.route('/api/chart/rebuild', methods=['POST'])
def api_rebuild():
    symbol = (request.args.get('symbol') or '').strip().lower()

    if symbol in ('', 'all'):
        symbols = _discover_symbols()
        label = 'all'
    else:
        symbols = [symbol]
        label = symbol

    with _lock:
        if _state['running']:
            return jsonify({'ok': False, 'error': 'rebuild already running', 'running': True}), 409
        _state['running'] = True
        _state['symbol'] = label
        _state['started_at'] = _now_iso()
        _state['completed_at'] = None
        _state['progress'] = []
        _state['result'] = None
        _state['error'] = None

    threading.Thread(target=_run_rebuild, args=(symbols,), daemon=True).start()
    return jsonify({'ok': True, 'message': f'Rebuilding exports for {label}'})


@chart_bp.route('/api/chart/rebuild/status')
def api_rebuild_status():
    with _lock:
        state = {
            'running': _state['running'],
            'symbol': _state['symbol'],
            'started_at': _state['started_at'],
            'completed_at': _state['completed_at'],
            'progress': list(_state['progress']),
            'result': _state['result'],
            'error': _state['error'],
        }
    return jsonify({'ok': True, 'data': state})
