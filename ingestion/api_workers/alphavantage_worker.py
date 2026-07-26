import logging
from datetime import datetime, timedelta, timezone
from ingestion.base_worker import BaseWorker, RawNewsItem
from config import Config

logger = logging.getLogger(__name__)


class AlphaVantageWorker(BaseWorker):
    name = 'alphavantage_worker'
    source_name = 'Alpha Vantage'
    schedule_minutes = 60
    backfill_priority = 2
    rate_limit_seconds = 15

    INDICATORS = [
        ('TIME_SERIES_DAILY', 'Inflation', 'INFLATION'),
        ('TIME_SERIES_DAILY', 'GDP', 'GDP'),
    ]

    def fetch(self):
        import requests as req

        if not Config.ALPHAVANTAGE_KEY:
            return []

        items = []

        try:
            url = "https://www.alphavantage.co/query"
            params = {
                'function': 'NEWS_SENTIMENT',
                'apikey': Config.ALPHAVANTAGE_KEY,
                'limit': 20,
            }

            resp = req.get(url, params=params, timeout=15)
            resp.raise_for_status()
            data = resp.json()

            for feed in data.get('feed', []):
                title = feed.get('title', '')
                if not title:
                    continue

                summary = feed.get('summary', '')
                url_article = feed.get('url', '')
                pub_str = feed.get('time_published', '')

                try:
                    pub_dt = datetime.strptime(pub_str, '%Y%m%dT%H%M%S')
                except (ValueError, AttributeError):
                    pub_dt = datetime.utcnow()

                items.append(RawNewsItem(
                    title=title,
                    content=summary,
                    published_at=pub_dt,
                    source_url=url_article,
                    source_guid=url_article,
                    raw_metadata={
                        'sentiment': feed.get('overall_sentiment_score'),
                        'sentiment_label': feed.get('overall_sentiment_label'),
                    },
                ))
        except Exception as e:
            logger.warning(f"AlphaVantage: Error: {e}")

        return items

    def backfill(self, start_date, end_date):
        return self.fetch()
