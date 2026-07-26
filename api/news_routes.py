import json
import logging
from datetime import datetime, date
from decimal import Decimal
from flask import Blueprint, request, jsonify
from classification.event_reference import get_event_explanation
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


def _wrap(data):
    return jsonify({'ok': True, 'data': data})


def _news_item(r):
    dt = r['published_at']
    pub = dt.isoformat() if hasattr(dt, 'isoformat') else str(dt)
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
    limit = min(int(request.args.get('limit', 50)), 200)
    source = request.args.get('source')

    if not start or not end:
        return jsonify({'ok': False, 'error': 'start and end required'}), 400

    source_id = int(source) if source else None
    rows = get_news_by_time_range(start, end, asset, impact, limit, source_id=source_id)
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

    if not date_str:
        return jsonify({'ok': False, 'error': 'date required'}), 400

    source_id = int(source) if source else None
    rows = get_news_by_date(date_str, asset, source_id=source_id)

    by_hour = {}
    categories = {}
    high_impact = 0

    for r in rows:
        dt = r['published_at']
        hour = dt.strftime('%H') if hasattr(dt, 'strftime') else '00'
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

    source_id = int(source) if source else None
    data = get_timeline(year, month, asset, source_id=source_id, currency=currency, impact=impact)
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
    markers = get_news_markers(symbol, timeframe, start, end)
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
