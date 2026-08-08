import logging
from datetime import datetime, timedelta, timezone
from ingestion.base_worker import BaseWorker, RawNewsItem

logger = logging.getLogger(__name__)

IMPACT_MAP = {
    'high': 'high',
    'medium': 'medium',
    'low': 'low',
}

CATEGORY_MAP = {
    'interest rate': 'Interest Rate',
    'rate': 'Interest Rate',
    'fomc': 'FOMC',
    'fed': 'Fed Speak',
    'payroll': 'Employment',
    'employment': 'Employment',
    'unemployment': 'Employment',
    'jobless': 'Jobless Claims',
    'nfp': 'Employment',
    'cpi': 'CPI',
    'inflation': 'Inflation',
    'ppi': 'PPI',
    'gdp': 'GDP',
    'pmi': 'PMI',
    'ism': 'PMI',
    'retail': 'Retail Sales',
    'housing': 'Housing',
    'consumer': 'Consumer',
    'yield': 'Yield',
    'treasury': 'Yield',
    'trade': 'Trade Balance',
    'tariff': 'Tariffs',
    'speech': 'Speech',
    'oil': 'Market',
    'crude': 'Market',
    'dollar': 'Market',
}


def _classify_category(title):
    title_lower = title.lower()
    for keyword, category in CATEGORY_MAP.items():
        if keyword in title_lower:
            return category
    return 'Other'


def _classify_asset(country, title):
    title_lower = title.lower()
    if country == 'USD':
        return ['gold', 'nasdaq']
    if any(kw in title_lower for kw in ['gold', 'xau', 'bullion']):
        return ['gold']
    if any(kw in title_lower for kw in ['nasdaq', 'tech', 'nvidia', 'apple']):
        return ['nasdaq']
    if country in ('JPY', 'EUR', 'GBP', 'AUD', 'CAD', 'CHF', 'NZD'):
        return ['gold']
    return ['gold', 'nasdaq']


class ForexFactoryAPIWorker(BaseWorker):
    name = 'forex_factory_api'
    source_name = 'Forex Factory'
    schedule_minutes = 30
    backfill_priority = 1
    rate_limit_seconds = 1

    def fetch(self):
        import requests as req

        items = []
        try:
            url = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json'
            headers = {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Accept': 'application/json',
            }
            resp = req.get(url, headers=headers, timeout=15)
            resp.raise_for_status()
            data = resp.json()

            for event in data:
                title = event.get('title', '')
                if not title:
                    continue

                country = event.get('country', '')
                impact_str = event.get('impact', 'Low').lower()
                impact = IMPACT_MAP.get(impact_str, 'low')
                forecast = event.get('forecast', '')
                previous = event.get('previous', '')
                actual = event.get('actual', '')

                date_str = event.get('date', '')
                pub_dt = None
                if date_str:
                    try:
                        pub_dt = datetime.fromisoformat(date_str)
                        if pub_dt.tzinfo:
                            pub_dt = pub_dt.astimezone(timezone.utc).replace(tzinfo=None)
                    except (ValueError, TypeError):
                        continue

                if not pub_dt:
                    continue

                category_name = _classify_category(title)
                asset_scope = _classify_asset(country, title)

                content_parts = [f'Country: {country}']
                if actual:
                    content_parts.append(f'Actual: {actual}')
                if forecast:
                    content_parts.append(f'Forecast: {forecast}')
                if previous:
                    content_parts.append(f'Previous: {previous}')

                source_guid = f'ff_api_{country}_{title}_{pub_dt.strftime("%Y%m%d%H%M")}'

                items.append(RawNewsItem(
                    title=f'{country}: {title}',
                    content=', '.join(content_parts),
                    summary=f'{title} ({country}): Forecast={forecast}, Previous={previous}, Actual={actual}',
                    published_at=pub_dt,
                    source_url='https://www.forexfactory.com/calendar',
                    source_guid=source_guid,
                    raw_metadata={
                        'country': country,
                        'impact': impact,
                        'forecast': forecast,
                        'previous': previous,
                        'actual': actual,
                        'category_name': category_name,
                        'asset_scope': asset_scope,
                    },
                ))

            logger.info(f'[forex_factory_api] Fetched {len(items)} calendar events')
        except Exception as e:
            logger.error(f'[forex_factory_api] Fetch failed: {e}')

        return items

    def process_items(self, items, is_backfilled=False):
        stored = 0
        updated = 0
        for item in items:
            try:
                if not item.title or not item.published_at:
                    continue

                meta = item.raw_metadata or {}
                asset_str = ','.join(meta.get('asset_scope', ['gold', 'nasdaq']))

                from dedup.dedup_engine import is_duplicate
                dup, existing_id = is_duplicate(
                    item.title, item.content, self.source_id,
                    item.source_guid, item.published_at, asset_str
                )
                if dup:
                    if existing_id:
                        from models.news import extract_values, update_news_values
                        actual, forecast, previous = extract_values(item.to_dict())
                        if actual or forecast or previous:
                            update_news_values(existing_id, actual, forecast, previous)
                            updated += 1
                    continue

                classification = {
                    'category_name': meta.get('category_name', 'Other'),
                    'impact_level': meta.get('impact', 'medium'),
                    'asset_scope': meta.get('asset_scope', ['gold', 'nasdaq']),
                    'confidence': 0.9,
                }

                from models.news import insert_news
                insert_news(item.to_dict(), classification, self.source_id, is_backfilled)
                stored += 1

            except Exception as e:
                logger.error(f'[forex_factory_api] Error processing item: {e}')
                continue

        if stored > 0 or updated > 0:
            from models.source import update_last_fetched
            update_last_fetched(self.source_id)

        logger.info(f'[forex_factory_api] Stored {stored}, updated {updated}')
        return stored

    def backfill(self, start_date, end_date):
        return self.fetch()
