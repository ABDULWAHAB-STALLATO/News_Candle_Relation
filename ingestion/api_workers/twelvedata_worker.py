import logging
from datetime import datetime, timedelta, timezone
from ingestion.base_worker import BaseWorker, RawNewsItem
from config import Config

logger = logging.getLogger(__name__)


class TwelveDataWorker(BaseWorker):
    name = 'twelvedata_worker'
    source_name = 'Twelve Data'
    schedule_minutes = 30
    backfill_priority = 3
    rate_limit_seconds = 2

    def fetch(self):
        import requests as req

        if not Config.TWELVEDATA_KEY:
            return []

        items = []

        try:
            url = "https://api.twelvedata.com/economic-calendar"
            params = {
                'country': 'US',
                'apikey': Config.TWELVEDATA_KEY,
            }
            resp = req.get(url, params=params, timeout=15)

            if resp.status_code == 404:
                logger.info("TwelveData: Economic calendar not available on free tier, skipping")
                return []

            resp.raise_for_status()
            data = resp.json()

            for event in data.get('data', []):
                try:
                    dt_str = event.get('datetime', '')
                    dt = datetime.strptime(dt_str, '%Y-%m-%d %H:%M:%S')
                except (ValueError, AttributeError):
                    continue

                title = event.get('event', 'Economic Event')
                country = event.get('country', 'US')
                actual = event.get('actual', '')
                forecast = event.get('forecast', '')
                previous = event.get('previous', '')

                content_parts = [f"Country: {country}"]
                if actual:
                    content_parts.append(f"Actual: {actual}")
                if forecast:
                    content_parts.append(f"Forecast: {forecast}")
                if previous:
                    content_parts.append(f"Previous: {previous}")

                items.append(RawNewsItem(
                    title=f"{title} ({country})",
                    content=', '.join(content_parts),
                    published_at=dt,
                    source_url="https://twelvedata.com/economic-calendar",
                    source_guid=f"twelve_{title}_{dt.strftime('%Y%m%d%H%M')}",
                ))
        except Exception as e:
            logger.warning(f"TwelveData: Error: {e}")

        return items

    def backfill(self, start_date, end_date):
        return self.fetch()
