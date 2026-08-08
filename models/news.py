import hashlib
import re
from datetime import datetime
from database.connection import execute_query, execute_many


def compute_content_hash(title, content=None):
    normalized = re.sub(r'\s+', ' ', ((title or '') + ' ' + (content or '')).lower().strip())
    return hashlib.sha256(normalized.encode('utf-8')).hexdigest()


def extract_values(item):
    meta = item.get('raw_metadata') or {}
    actual = meta.get('actual') or meta.get('value') or ''
    forecast = meta.get('forecast') or ''
    previous = meta.get('previous') or ''
    return str(actual)[:30], str(forecast)[:30], str(previous)[:30]


def update_news_values(news_id, actual=None, forecast=None, previous=None):
    sql = """
        UPDATE news SET
            actual_value = COALESCE(NULLIF(:actual, ''), actual_value),
            forecast_value = COALESCE(NULLIF(:forecast, ''), forecast_value),
            previous_value = COALESCE(NULLIF(:previous, ''), previous_value)
        WHERE id = :id
    """
    return execute_query(sql, {
        'id': news_id,
        'actual': (actual or '')[:30],
        'forecast': (forecast or '')[:30],
        'previous': (previous or '')[:30],
    }, fetch=False)


def insert_news(item, classification, source_id, is_backfilled=False):
    content_hash = compute_content_hash(item.get('title'), item.get('content'))

    category_id = classification.get('category_id')
    if not category_id:
        cat_name = classification.get('category_name', 'Other')
        cat_row = execute_query(
            "SELECT id FROM news_categories WHERE name = :name", {'name': cat_name}
        )
        category_id = cat_row[0]['id'] if cat_row else 22  # 22 = 'Other'

    actual_value, forecast_value, previous_value = extract_values(item)

    sql = """
        INSERT INTO news (
            title, content, summary, published_at, category_id, impact_level,
            asset_scope, source_id, source_url, source_guid,
            content_hash, actual_value, forecast_value, previous_value,
            confidence, is_backfilled
        ) VALUES (
            :title, :content, :summary, :published_at, :category_id, :impact_level,
            :asset_scope, :source_id, :source_url, :source_guid,
            :content_hash, :actual_value, :forecast_value, :previous_value,
            :confidence, :is_backfilled
        )
        ON DUPLICATE KEY UPDATE
            actual_value = COALESCE(NULLIF(:actual_value, ''), actual_value),
            forecast_value = COALESCE(NULLIF(:forecast_value, ''), forecast_value),
            previous_value = COALESCE(NULLIF(:previous_value, ''), previous_value),
            id = LAST_INSERT_ID(id)
    """

    asset_list = classification.get('asset_scope', ['gold', 'nasdaq'])
    asset_set = ','.join(asset_list)

    params = {
        'title': item['title'][:500],
        'content': (item.get('content') or '')[:65000],
        'summary': (item.get('summary') or '')[:1000],
        'published_at': item['published_at'],
        'category_id': category_id,
        'impact_level': classification.get('impact_level', 'medium'),
        'asset_scope': asset_set,
        'source_id': source_id,
        'source_url': item.get('source_url'),
        'source_guid': item.get('source_guid'),
        'content_hash': content_hash,
        'actual_value': actual_value,
        'forecast_value': forecast_value,
        'previous_value': previous_value,
        'confidence': classification.get('confidence', 1.0),
        'is_backfilled': 1 if is_backfilled else 0,
    }

    return execute_query(sql, params, fetch=False)


def get_news_by_time_range(start, end, asset, impact=None, limit=50, source_id=None, source_ids=None, category=None):
    conditions = [
        "n.published_at >= :start",
        "n.published_at <= :end",
        "FIND_IN_SET(:asset, n.asset_scope) > 0",
    ]
    params = {'start': start, 'end': end, 'asset': asset, 'limit': limit}

    if source_ids:
        placeholders = ','.join(f":sid{i}" for i in range(len(source_ids)))
        conditions.append(f"n.source_id IN ({placeholders})")
        for i, sid in enumerate(source_ids):
            params[f'sid{i}'] = sid
    elif source_id:
        conditions.append("n.source_id = :source_id")
        params['source_id'] = source_id

    if impact:
        impacts = [i.strip() for i in impact.split(',')]
        placeholders = ','.join(f":imp{i}" for i in range(len(impacts)))
        conditions.append(f"n.impact_level IN ({placeholders})")
        for i, imp in enumerate(impacts):
            params[f'imp{i}'] = imp

    if category:
        cats = [c.strip() for c in category.split(',') if c.strip()]
        if cats:
            placeholders = ','.join(f":cat{i}" for i in range(len(cats)))
            conditions.append(f"nc.name IN ({placeholders})")
            for i, cat in enumerate(cats):
                params[f'cat{i}'] = cat

    where = ' AND '.join(conditions)

    sql = f"""
        SELECT
            n.id, n.title, n.summary, n.published_at, n.impact_level,
            n.asset_scope, n.source_url, n.confidence,
            n.actual_value, n.forecast_value, n.previous_value,
            nc.id AS category_id, nc.name AS category_name,
            nc.color AS category_color, nc.icon AS category_icon,
            ns.name AS source_name
        FROM news n
        JOIN news_categories nc ON nc.id = n.category_id
        JOIN news_sources ns ON ns.id = n.source_id
        WHERE {where}
        ORDER BY n.published_at ASC
        LIMIT :limit
    """
    return execute_query(sql, params)


def get_news_by_date(date_str, asset=None, source_id=None, source_ids=None, tz_offset='+00:00'):
    conditions = ["DATE(CONVERT_TZ(n.published_at, '+00:00', :tz)) = :date"]
    params = {'date': date_str, 'tz': tz_offset}

    if source_ids:
        placeholders = ','.join(f":sid{i}" for i in range(len(source_ids)))
        conditions.append(f"n.source_id IN ({placeholders})")
        for i, sid in enumerate(source_ids):
            params[f'sid{i}'] = sid
    elif source_id:
        conditions.append("n.source_id = :source_id")
        params['source_id'] = source_id

    if asset and asset != 'both':
        conditions.append("FIND_IN_SET(:asset, n.asset_scope) > 0")
        params['asset'] = asset

    where = ' AND '.join(conditions)

    sql = f"""
        SELECT
            n.id, n.title, n.summary, n.published_at, n.impact_level,
            n.asset_scope, n.source_url,
            n.actual_value, n.forecast_value, n.previous_value,
            nc.name AS category_name, nc.color AS category_color, nc.icon AS category_icon,
            ns.name AS source_name
        FROM news n
        JOIN news_categories nc ON nc.id = n.category_id
        JOIN news_sources ns ON ns.id = n.source_id
        WHERE {where}
        ORDER BY n.published_at ASC
    """
    return execute_query(sql, params)


def get_recent_news(asset=None, limit=20, since=None, source_id=None):
    conditions = []
    params = {'limit': limit}

    if source_id:
        conditions.append("n.source_id = :source_id")
        params['source_id'] = source_id

    if asset and asset != 'both':
        conditions.append("FIND_IN_SET(:asset, n.asset_scope) > 0")
        params['asset'] = asset

    if since:
        conditions.append("n.published_at > :since")
        params['since'] = since

    where = (' WHERE ' + ' AND '.join(conditions)) if conditions else ''

    sql = f"""
        SELECT
            n.id, n.title, n.summary, n.published_at, n.impact_level,
            n.asset_scope, n.source_url,
            n.actual_value, n.forecast_value, n.previous_value,
            nc.name AS category_name, nc.color AS category_color, nc.icon AS category_icon,
            ns.name AS source_name
        FROM news n
        JOIN news_categories nc ON nc.id = n.category_id
        JOIN news_sources ns ON ns.id = n.source_id
        {where}
        ORDER BY n.published_at DESC
        LIMIT :limit
    """
    return execute_query(sql, params)


def search_news(query_str, asset=None, date_from=None, date_to=None,
                category=None, impact=None, page=1, per_page=20):
    conditions = ["MATCH(n.title) AGAINST(:q IN BOOLEAN MODE)"]
    params = {'q': query_str, 'limit': per_page, 'offset': (page - 1) * per_page}

    if asset and asset != 'both':
        conditions.append("FIND_IN_SET(:asset, n.asset_scope) > 0")
        params['asset'] = asset

    if date_from:
        conditions.append("n.published_at >= :date_from")
        params['date_from'] = date_from

    if date_to:
        conditions.append("n.published_at <= :date_to")
        params['date_to'] = date_to

    if category and category != 'all':
        conditions.append("nc.name = :category")
        params['category'] = category

    if impact and impact != 'all':
        impacts = [i.strip() for i in impact.split(',')]
        placeholders = ','.join(f":imp{i}" for i in range(len(impacts)))
        conditions.append(f"n.impact_level IN ({placeholders})")
        for i, imp in enumerate(impacts):
            params[f'imp{i}'] = imp

    where = ' AND '.join(conditions)

    count_sql = f"""
        SELECT COUNT(*) AS total
        FROM news n
        JOIN news_categories nc ON nc.id = n.category_id
        WHERE {where}
    """
    count_result = execute_query(count_sql, params)
    total = count_result[0]['total'] if count_result else 0

    sql = f"""
        SELECT
            n.id, n.title, n.summary, n.published_at, n.impact_level,
            n.asset_scope, n.source_url,
            n.actual_value, n.forecast_value, n.previous_value,
            nc.name AS category_name, nc.color AS category_color, nc.icon AS category_icon,
            ns.name AS source_name
        FROM news n
        JOIN news_categories nc ON nc.id = n.category_id
        JOIN news_sources ns ON ns.id = n.source_id
        WHERE {where}
        ORDER BY n.published_at DESC
        LIMIT :limit OFFSET :offset
    """
    rows = execute_query(sql, params)

    return {
        'news': rows,
        'pagination': {
            'page': page,
            'per_page': per_page,
            'total': total,
            'pages': max(1, -(-total // per_page)),
        }
    }


def get_timeline(year, month, asset=None, source_id=None, source_ids=None, currency=None, impact=None, category=None):
    conditions = [
        "YEAR(n.published_date) = :year",
        "MONTH(n.published_date) = :month",
    ]
    params = {'year': year, 'month': month}

    if asset and asset != 'both':
        conditions.append("FIND_IN_SET(:asset, n.asset_scope) > 0")
        params['asset'] = asset

    if source_ids:
        placeholders = ','.join(f":sid{i}" for i in range(len(source_ids)))
        conditions.append(f"n.source_id IN ({placeholders})")
        for i, sid in enumerate(source_ids):
            params[f'sid{i}'] = sid
    elif source_id:
        conditions.append("n.source_id = :source_id")
        params['source_id'] = source_id

    if currency and currency != 'all':
        conditions.append("n.title LIKE :currency")
        params['currency'] = f'{currency}:%'

    if impact and impact != 'all':
        impacts = [i.strip() for i in impact.split(',')]
        placeholders = ','.join(f":imp{i}" for i in range(len(impacts)))
        conditions.append(f"n.impact_level IN ({placeholders})")
        for i, imp in enumerate(impacts):
            params[f'imp{i}'] = imp

    if category:
        cats = [c.strip() for c in category.split(',') if c.strip()]
        if cats:
            placeholders = ','.join(f":cat{i}" for i in range(len(cats)))
            conditions.append(f"nc.name IN ({placeholders})")
            for i, cat in enumerate(cats):
                params[f'cat{i}'] = cat

    where = ' AND '.join(conditions)

    sql = f"""
        SELECT
            DAY(n.published_date) AS day_num,
            COUNT(*) AS total,
            SUM(CASE WHEN n.impact_level = 'high' THEN 1 ELSE 0 END) AS high_impact
        FROM news n
        JOIN news_categories nc ON nc.id = n.category_id
        WHERE {where}
        GROUP BY DAY(n.published_date)
        ORDER BY day_num ASC
    """
    rows = execute_query(sql, params)

    days = {}
    total_news = 0
    total_high = 0
    for row in rows:
        d = str(row['day_num'])
        days[d] = {'total': row['total'], 'high': row['high_impact']}
        total_news += row['total']
        total_high += row['high_impact']

    return {
        'year': year,
        'month': month,
        'days': days,
        'total_news': total_news,
        'total_high_impact': total_high,
    }


def get_news_markers(symbol, timeframe, start_time, end_time, impact=None, category=None, source=None):
    asset = 'gold' if symbol in ('gold', 'xauusd') else 'nasdaq'

    conditions = [
        "n.published_at >= FROM_UNIXTIME(:start)",
        "n.published_at <= FROM_UNIXTIME(:end)",
        "FIND_IN_SET(:asset, n.asset_scope) > 0",
    ]
    params = {'start': start_time, 'end': end_time, 'asset': asset}

    if impact:
        impacts = [i.strip() for i in impact.split(',') if i.strip()]
        if impacts:
            placeholders = ','.join(f":imp{i}" for i in range(len(impacts)))
            conditions.append(f"n.impact_level IN ({placeholders})")
            for i, imp in enumerate(impacts):
                params[f'imp{i}'] = imp

    if category:
        cats = [c.strip() for c in category.split(',') if c.strip()]
        if cats:
            placeholders = ','.join(f":cat{i}" for i in range(len(cats)))
            conditions.append(f"nc.name IN ({placeholders})")
            for i, cat in enumerate(cats):
                params[f'cat{i}'] = cat

    if source:
        parts = [s.strip() for s in source.split(',') if s.strip()]
        try:
            ids = [int(s) for s in parts]
            if ids:
                placeholders = ','.join(f":src{i}" for i in range(len(ids)))
                conditions.append(f"n.source_id IN ({placeholders})")
                for i, sid in enumerate(ids):
                    params[f'src{i}'] = sid
        except ValueError:
            pass

    where = ' AND '.join(conditions)

    sql = f"""
        SELECT
            n.id, n.title, n.published_at, n.impact_level,
            nc.name AS category_name, nc.color AS category_color,
            ns.name AS source_name
        FROM news n
        JOIN news_categories nc ON nc.id = n.category_id
        JOIN news_sources ns ON ns.id = n.source_id
        WHERE {where}
        ORDER BY n.published_at ASC
        LIMIT 200
    """
    rows = execute_query(sql, params)

    impact_colors = {'high': '#ef4444', 'medium': '#f59e0b', 'low': '#94a3b8'}

    markers = []
    for row in rows:
        ts = int(row['published_at'].timestamp())
        short_title = (row['title'][:35] + '...') if len(row['title']) > 35 else row['title']
        markers.append({
            'time': ts,
            'position': 'aboveBar',
            'color': impact_colors.get(row['impact_level'], '#ef4444'),
            'shape': 'arrowDown',
            'text': short_title,
            'category': row['category_name'],
            'impact': row['impact_level'],
            'source': row['source_name'],
            'news_id': row['id'],
        })

    return markers


def get_categories():
    return execute_query(
        "SELECT id, name, color, icon FROM news_categories ORDER BY name"
    )


def get_sources():
    return execute_query(
        "SELECT id, name, source_type, url, reliability, is_active, last_fetched_at "
        "FROM news_sources ORDER BY name"
    )
