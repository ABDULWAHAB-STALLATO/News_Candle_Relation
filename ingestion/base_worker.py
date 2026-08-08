import time
import logging
import requests
from abc import ABC, abstractmethod
from datetime import datetime
from models.news import insert_news, update_news_values, extract_values
from models.source import get_id_by_name, update_last_fetched
from classification.classifier import classify_news
from dedup.dedup_engine import is_duplicate

logger = logging.getLogger(__name__)


class RawNewsItem:
    __slots__ = ['title', 'content', 'summary', 'published_at',
                 'source_url', 'source_guid', 'raw_metadata']

    def __init__(self, title, content=None, summary=None, published_at=None,
                 source_url=None, source_guid=None, raw_metadata=None):
        self.title = title
        self.content = content
        self.summary = summary
        self.published_at = published_at
        self.source_url = source_url
        self.source_guid = source_guid
        self.raw_metadata = raw_metadata or {}

    def to_dict(self):
        return {
            'title': self.title,
            'content': self.content,
            'summary': self.summary,
            'published_at': self.published_at,
            'source_url': self.source_url,
            'source_guid': self.source_guid,
            'raw_metadata': self.raw_metadata,
        }


class BaseWorker(ABC):
    name = 'base'
    source_name = None
    schedule_minutes = 60
    backfill_priority = 10
    rate_limit_seconds = 2
    is_active = True
    MAX_RETRIES = 3
    RETRY_BACKOFF = [1, 5, 15]

    def __init__(self):
        self._source_id = None

    @property
    def source_id(self):
        if self._source_id is None:
            self._source_id = get_id_by_name(self.source_name)
        return self._source_id

    @abstractmethod
    def fetch(self):
        raise NotImplementedError

    def backfill(self, start_date, end_date):
        return []

    def safe_fetch(self):
        for attempt in range(self.MAX_RETRIES):
            try:
                return self.fetch()
            except requests.exceptions.HTTPError as e:
                if e.response is not None and e.response.status_code == 429:
                    wait = int(e.response.headers.get('Retry-After', self.RETRY_BACKOFF[attempt]))
                    logger.warning(f"[{self.name}] Rate limited, waiting {wait}s")
                    time.sleep(wait)
                elif e.response is not None and e.response.status_code >= 500:
                    time.sleep(self.RETRY_BACKOFF[attempt])
                else:
                    logger.error(f"[{self.name}] Client error: {e}")
                    raise
            except requests.exceptions.RequestException as e:
                logger.warning(f"[{self.name}] Request failed (attempt {attempt+1}): {e}")
                time.sleep(self.RETRY_BACKOFF[attempt])

        logger.error(f"[{self.name}] Failed after {self.MAX_RETRIES} retries")
        return []

    def process_items(self, items, is_backfilled=False):
        stored = 0
        updated = 0
        for item in items:
            try:
                if not item.title or not item.published_at:
                    continue

                asset_str = ','.join(['gold', 'nasdaq'])
                dup, existing_id = is_duplicate(
                    item.title, item.content, self.source_id,
                    item.source_guid, item.published_at, asset_str
                )
                if dup:
                    if existing_id:
                        actual, forecast, previous = extract_values(item.to_dict())
                        if actual or forecast or previous:
                            update_news_values(existing_id, actual, forecast, previous)
                            updated += 1
                    continue

                classification = classify_news(
                    item.title, item.content, self.source_name
                )

                insert_news(item.to_dict(), classification, self.source_id, is_backfilled)
                stored += 1

            except Exception as e:
                logger.error(f"[{self.name}] Error processing item: {e}")
                continue

        if stored > 0 or updated > 0:
            update_last_fetched(self.source_id)

        logger.info(f"[{self.name}] Stored {stored}, updated {updated}")
        return stored

    def run(self):
        if not self.is_active or not self.source_id:
            return 0

        logger.info(f"[{self.name}] Fetching...")
        try:
            items = self.fetch()
            count = self.process_items(items)
            logger.info(f"[{self.name}] Stored {count}/{len(items)} items")
            return count
        except Exception as e:
            logger.error(f"[{self.name}] Run failed: {e}")
            return 0

    def run_backfill(self, start_date, end_date):
        if not self.is_active or not self.source_id:
            return 0

        logger.info(f"[{self.name}] Backfilling {start_date.date()} to {end_date.date()}")
        try:
            items = self.backfill(start_date, end_date)
            count = self.process_items(items, is_backfilled=True)
            logger.info(f"[{self.name}] Backfill stored {count}/{len(items)} items")
            return count
        except Exception as e:
            logger.error(f"[{self.name}] Backfill failed: {e}")
            return 0
