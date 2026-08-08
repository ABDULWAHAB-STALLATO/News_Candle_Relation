import json
import logging
import os
import threading
from datetime import datetime, date
from decimal import Decimal
from flask import Blueprint, request, jsonify
from classification.event_reference import get_event_explanation
from config import Config
from ingest_mt5_exports import rebuild_symbol
from models.news import (
    get_news_by_time_range,
    get_news_by_date,
    get_recent_news,
    search_news,
    get_timeline,
    get_news_markers,
    get_categories,
    get_sources,
)

logger = logging.getLogger(__name__)

news_bp = Blueprint('news', __name__)

# --- Update state tracking ---
_update_state = {
    'running': False,
    'started_at': None,
    'completed_at': None,
    'progress': [],
    'total_stored': 0,
    'total_fetched': 0,
    'worker_count': 0,
    'error': None,
}
_update_lock = threading.Lock()


def _wrap(data):
    return jsonify({'ok': True, 'data': data})


def _parse_sources(source):
    """Parse a comma-separated source param into (source_id, source_ids). Tolerates bad values."""
    if not source:
        return None, None
    parts = []
    for s in source.split(','):
        s = s.strip()
        if not s:
            continue
        try:
            parts.append(int(s))
        except (ValueError, TypeError):
            continue
    if len(parts) > 1:
        return None, parts
    if parts:
        return parts[0], None
    return None, None


def _local_hour(dt, tz_offset='+00:00'):
    try:
        sign = 1 if tz_offset[0] == '+' else -1
        parts = tz_offset[1:].split(':')
        offset_minutes = sign * (int(parts[0]) * 60 + int(parts[1]))
        from datetime import timedelta
        local_dt = dt + timedelta(minutes=offset_minutes)
        return local_dt.strftime('%I:%M %p').lstrip('0')
    except Exception:
        return dt.strftime('%H:%M')


def _news_item(r):
    dt = r['published_at']
    pub = dt.strftime('%Y-%m-%dT%H:%M:%SZ') if hasattr(dt, 'strftime') else str(dt)
    title = r['title']
    clean_title = title.split(': ', 1)[1] if ': ' in title else title

    explanation = get_event_explanation(clean_title)

    item = {
        'id': r['id'],
        'title': title,
        'clean_title': clean_title,
        'summary': r.get('summary'),
        'published_at': pub,
        'impact_level': r['impact_level'],
        'asset_scope': r['asset_scope'].split(',') if r['asset_scope'] else [],
        'source_url': r.get('source_url'),
        'category': {
            'id': r.get('category_id'),
            'name': r.get('category_name', 'Other'),
            'color': r.get('category_color', '#94a3b8'),
            'icon': r.get('category_icon'),
        },
        'source': r.get('source_name', ''),
        'actual_value': r.get('actual_value'),
        'forecast_value': r.get('forecast_value'),
        'previous_value': r.get('previous_value'),
    }

    if explanation:
        item['why_it_matters'] = explanation.get('why', '')
        item['market_effect'] = explanation.get('effect', '')
        item['event_frequency'] = explanation.get('frequency', '')

    return item


@news_bp.route('/api/news/time-range')
def api_time_range():
    start = request.args.get('start')
    end = request.args.get('end')
    asset = request.args.get('asset', 'gold')
    impact = request.args.get('impact')
    category = request.args.get('category')
    limit = min(int(request.args.get('limit', 50)), 200)
    source = request.args.get('source')

    if not start or not end:
        return jsonify({'ok': False, 'error': 'start and end required'}), 400

    source_id, source_ids = _parse_sources(source)

    rows = get_news_by_time_range(start, end, asset, impact, limit, source_id=source_id, source_ids=source_ids, category=category)
    news = [_news_item(r) for r in rows]

    return _wrap({
        'news': news,
        'query': {'start': start, 'end': end, 'asset': asset, 'total': len(news)},
    })


@news_bp.route('/api/news/date')
def api_date():
    date_str = request.args.get('date')
    asset = request.args.get('asset')
    source = request.args.get('source')
    tz_offset = request.args.get('tz_offset', '+00:00')

    if not date_str:
        return jsonify({'ok': False, 'error': 'date required'}), 400

    source_id, source_ids = _parse_sources(source)

    rows = get_news_by_date(date_str, asset, source_id=source_id, source_ids=source_ids, tz_offset=tz_offset)

    by_hour = {}
    categories = {}
    high_impact = 0

    for r in rows:
        dt = r['published_at']
        if hasattr(dt, 'strftime'):
            hour = _local_hour(dt, tz_offset)
        else:
            hour = '00'
        item = _news_item(r)

        if hour not in by_hour:
            by_hour[hour] = []
        by_hour[hour].append(item)

        cat_name = r['category_name']
        categories[cat_name] = categories.get(cat_name, 0) + 1
        if r['impact_level'] == 'high':
            high_impact += 1

    return _wrap({
        'date': date_str,
        'asset': asset or 'all',
        'total': len(rows),
        'by_hour': by_hour,
        'high_impact_count': high_impact,
        'categories': categories,
    })


@news_bp.route('/api/news/recent')
def api_recent():
    asset = request.args.get('asset')
    limit = min(int(request.args.get('limit', 20)), 100)
    since = request.args.get('since')

    rows = get_recent_news(asset, limit, since)
    news = []
    newest = None
    for r in rows:
        item = _news_item(r)
        if newest is None or item['published_at'] > newest:
            newest = item['published_at']
        news.append(item)

    return _wrap({'news': news, 'newest_timestamp': newest})


@news_bp.route('/api/news/search')
def api_search():
    q = request.args.get('q', '').strip()
    if not q:
        return jsonify({'ok': False, 'error': 'q (search query) required'}), 400

    result = search_news(
        q,
        asset=request.args.get('asset'),
        date_from=request.args.get('from'),
        date_to=request.args.get('to'),
        category=request.args.get('category'),
        impact=request.args.get('impact'),
        page=int(request.args.get('page', 1)),
        per_page=min(int(request.args.get('per_page', 20)), 100),
    )

    news = [_news_item(r) for r in result['news']]
    return _wrap({'news': news, 'pagination': result['pagination']})


@news_bp.route('/api/news/timeline/<int:year>/<int:month>')
def api_timeline(year, month):
    asset = request.args.get('asset')
    source = request.args.get('source')
    currency = request.args.get('currency')
    impact = request.args.get('impact')
    category = request.args.get('category')

    source_id, source_ids = _parse_sources(source)

    data = get_timeline(
        year, month, asset, source_id=source_id, source_ids=source_ids,
        currency=currency, impact=impact, category=category,
    )
    return _wrap(data)


@news_bp.route('/api/news/categories')
def api_categories():
    cats = get_categories()
    return _wrap({'categories': cats})


@news_bp.route('/api/news/sources')
def api_sources():
    sources = get_sources()
    return _wrap({'sources': sources})


@news_bp.route('/api/news-markers/<symbol>/<timeframe>/<int:start>/<int:end>')
def api_news_markers(symbol, timeframe, start, end):
    impact = request.args.get('impact')
    category = request.args.get('category')
    source = request.args.get('source')
    markers = get_news_markers(symbol, timeframe, start, end, impact=impact, category=category, source=source)
    return _wrap({'markers': markers})


@news_bp.route('/api/news/backfill/status')
def api_backfill_status():
    try:
        from ingestion.scheduler import get_all_workers
        workers = get_all_workers()
        status = {}
        for name, w in workers.items():
            status[name] = {
                'active': w.is_active,
                'schedule_minutes': w.schedule_minutes,
                'source_id': w.source_id,
                'backfill_priority': w.backfill_priority,
            }
        return _wrap({'workers': status})
    except Exception as e:
        return _wrap({'workers': {}, 'error': str(e)})


@news_bp.route('/api/health')
def api_health():
    return jsonify({'ok': True, 'status': 'healthy'})


def _broadcast_update(event, data):
    try:
        from ws_handlers.handlers import socketio
        socketio.emit('update_progress', {'event': event, **data}, namespace='/')
    except Exception:
        pass


def _discover_export_symbols():
    symbols = []
    if os.path.isdir(Config.INPUT_DIR):
        for name in sorted(os.listdir(Config.INPUT_DIR)):
            path = os.path.join(Config.INPUT_DIR, name)
            if os.path.isdir(path) and any(
                f.lower().endswith('.csv') for f in os.listdir(path)
            ):
                symbols.append(name)
    return symbols or ['gold', 'nq']


def _rebuild_all_exports():
    results = []
    for symbol in _discover_export_symbols():
        try:
            result = rebuild_symbol(symbol)
            results.append({'symbol': symbol, 'ok': result.get('ok', False), 'error': result.get('error')})
        except Exception as e:
            logger.error(f"Export rebuild {symbol} failed: {e}")
            results.append({'symbol': symbol, 'ok': False, 'error': str(e)})
    return results


def _run_update_workers():
    global _update_state
    from ingestion.scheduler import get_all_workers

    workers = get_all_workers()
    active_workers = {k: v for k, v in workers.items() if v.is_active}

    with _update_lock:
        _update_state['running'] = True
        _update_state['started_at'] = datetime.utcnow().isoformat()
        _update_state['completed_at'] = None
        _update_state['progress'] = []
        _update_state['total_stored'] = 0
        _update_state['total_fetched'] = 0
        _update_state['worker_count'] = len(active_workers)
        _update_state['error'] = None

    _broadcast_update('started', {
        'worker_count': len(active_workers),
        'workers': list(active_workers.keys()),
    })

    total_stored = 0
    total_fetched = 0

    for i, (name, worker) in enumerate(active_workers.items()):
        worker_entry = {
            'name': name,
            'status': 'running',
            'stored': 0,
            'fetched': 0,
            'error': None,
        }

        with _update_lock:
            _update_state['progress'].append(worker_entry)

        _broadcast_update('worker_started', {
            'worker': name,
            'index': i + 1,
            'total': len(active_workers),
        })

        try:
            items = worker.fetch()
            fetched = len(items) if items else 0
            stored = worker.process_items(items) if items else 0

            worker_entry['fetched'] = fetched
            worker_entry['stored'] = stored
            worker_entry['status'] = 'done'

            total_fetched += fetched
            total_stored += stored

            _broadcast_update('worker_done', {
                'worker': name,
                'fetched': fetched,
                'stored': stored,
                'index': i + 1,
                'total': len(active_workers),
            })

        except Exception as e:
            worker_entry['status'] = 'error'
            worker_entry['error'] = str(e)
            logger.error(f"Update worker {name} failed: {e}")

            _broadcast_update('worker_error', {
                'worker': name,
                'error': str(e),
                'index': i + 1,
                'total': len(active_workers),
            })

    # Rebuild chart candle exports so both terminals reflect updated data
    export_results = _rebuild_all_exports()

    with _update_lock:
        _update_state['running'] = False
        _update_state['completed_at'] = datetime.utcnow().isoformat()
        _update_state['total_stored'] = total_stored
        _update_state['total_fetched'] = total_fetched
        _update_state['exports'] = export_results

    _broadcast_update('completed', {
        'total_stored': total_stored,
        'total_fetched': total_fetched,
        'worker_count': len(active_workers),
        'exports_rebuilt': len(export_results),
    })

    logger.info(f"Update complete: {total_stored}/{total_fetched} stored/fetched from {len(active_workers)} workers; {len(export_results)} export(s) rebuilt")


@news_bp.route('/api/update-data', methods=['POST'])
def api_update_data():
    with _update_lock:
        if _update_state['running']:
            return jsonify({
                'ok': False,
                'error': 'Update already in progress',
                'started_at': _update_state['started_at'],
            }), 409

    thread = threading.Thread(target=_run_update_workers, daemon=True)
    thread.start()

    return jsonify({'ok': True, 'message': 'Update started'})


@news_bp.route('/api/update-data/status')
def api_update_data_status():
    with _update_lock:
        state = dict(_update_state)
        state['progress'] = list(state['progress'])
    return jsonify({'ok': True, 'data': state})
