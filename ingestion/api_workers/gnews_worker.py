import logging
from datetime import datetime, timedelta, timezone
from ingestion.base_worker import BaseWorker, RawNewsItem
from config import Config

logger = logging.getLogger(__name__)


class GNewsWorker(BaseWorker):
    name = 'gnews_worker'
    source_name = 'GNews'
    schedule_minutes = 15
    backfill_priority = 5
    rate_limit_seconds = 1

    QUERIES = [
        'gold price XAUUSD',
        'nasdaq 100 tech stocks',
        'federal reserve interest rate',
        'NFP employment CPI inflation',
    ]

    def fetch(self):
        import requests as req

        if not Config.GNEWS_API_KEY:
            return []

        items = []
        from_date = (datetime.now(timezone.utc) - timedelta(hours=24))

        for query in self.QUERIES:
            try:
                url = "https://gnews.io/api/v4/search"
                params = {
                    'q': query,
                    'lang': 'en',
                    'max': 10,
                    'from': from_date.strftime('%Y-%m-%dT%H:%M:%SZ'),
                    'token': Config.GNEWS_API_KEY,
                }

                resp = req.get(url, params=params, timeout=15)
                resp.raise_for_status()
                data = resp.json()

                for article in data.get('articles', []):
                    title = article.get('title', '')
                    if not title:
                        continue

                    pub_str = article.get('publishedAt', '')
                    try:
                        pub_dt = datetime.fromisoformat(pub_str.replace('Z', '+00:00')).replace(tzinfo=None)
                    except (ValueError, AttributeError):
                        pub_dt = datetime.utcnow()

                    items.append(RawNewsItem(
                        title=title,
                        content=article.get('description', ''),
                        published_at=pub_dt,
                        source_url=article.get('url'),
                        source_guid=article.get('url', ''),
                    ))
            except Exception as e:
                logger.warning(f"GNews: Error with '{query}': {e}")
                continue

        return items

    def backfill(self, start_date, end_date):
        return self.fetch()
