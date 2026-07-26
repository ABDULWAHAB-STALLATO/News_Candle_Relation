import logging
from datetime import datetime, timedelta, timezone
from ingestion.base_worker import BaseWorker, RawNewsItem
from config import Config

logger = logging.getLogger(__name__)


class NewsAPIWorker(BaseWorker):
    name = 'newsapi_worker'
    source_name = 'NewsAPI'
    schedule_minutes = 15
    backfill_priority = 4
    rate_limit_seconds = 1

    QUERIES = [
        'gold price', 'XAUUSD', 'precious metals',
        'nasdaq', 'tech stocks', 'federal reserve',
        'NFP', 'CPI', 'inflation', 'interest rate',
        'FOMC', 'tariffs', 'recession',
    ]

    def fetch(self):
        import requests as req

        if not Config.NEWSAPI_KEY:
            logger.warning("NewsAPI: No API key configured")
            return []

        items = []
        from_date = (datetime.now(timezone.utc) - timedelta(hours=24)).strftime('%Y-%m-%d')

        for query in self.QUERIES[:5]:
            try:
                url = "https://newsapi.org/v2/everything"
                params = {
                    'q': query,
                    'from': from_date,
                    'sortBy': 'publishedAt',
                    'pageSize': 10,
                    'language': 'en',
                    'apiKey': Config.NEWSAPI_KEY,
                }

                resp = req.get(url, params=params, timeout=15)
                resp.raise_for_status()
                data = resp.json()

                for article in data.get('articles', []):
                    if not article.get('title') or article['title'] == '[Removed]':
                        continue

                    pub_str = article.get('publishedAt', '')
                    try:
                        pub_dt = datetime.fromisoformat(pub_str.replace('Z', '+00:00')).replace(tzinfo=None)
                    except (ValueError, AttributeError):
                        pub_dt = datetime.utcnow()

                    items.append(RawNewsItem(
                        title=article['title'],
                        content=article.get('description', '') or article.get('content', ''),
                        published_at=pub_dt,
                        source_url=article.get('url'),
                        source_guid=article.get('url', ''),
                        raw_metadata={'source_name': article.get('source', {}).get('name', '')},
                    ))
            except Exception as e:
                logger.warning(f"NewsAPI: Error with query '{query}': {e}")
                continue

        return items

    def backfill(self, start_date, end_date):
        import requests as req

        if not Config.NEWSAPI_KEY:
            return []

        items = []
        current = start_date

        while current <= end_date:
            next_day = min(current + timedelta(days=1), end_date)
            for query in self.QUERIES[:3]:
                try:
                    url = "https://newsapi.org/v2/everything"
                    params = {
                        'q': query,
                        'from': current.strftime('%Y-%m-%dT00:00:00Z'),
                        'to': next_day.strftime('%Y-%m-%dT23:59:59Z'),
                        'sortBy': 'publishedAt',
                        'pageSize': 50,
                        'language': 'en',
                        'apiKey': Config.NEWSAPI_KEY,
                    }

                    resp = req.get(url, params=params, timeout=15)
                    resp.raise_for_status()
                    data = resp.json()

                    for article in data.get('articles', []):
                        if not article.get('title') or article['title'] == '[Removed]':
                            continue

                        pub_str = article.get('publishedAt', '')
                        try:
                            pub_dt = datetime.fromisoformat(pub_str.replace('Z', '+00:00')).replace(tzinfo=None)
                        except (ValueError, AttributeError):
                            pub_dt = current

                        items.append(RawNewsItem(
                            title=article['title'],
                            content=article.get('description', '') or article.get('content', ''),
                            published_at=pub_dt,
                            source_url=article.get('url'),
                            source_guid=article.get('url', ''),
                        ))
                except Exception as e:
                    logger.warning(f"NewsAPI backfill error: {e}")

            current = next_day + timedelta(days=1)

        return items
