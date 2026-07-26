import logging
from datetime import datetime
from ingestion.base_worker import BaseWorker, RawNewsItem

logger = logging.getLogger(__name__)


class LiveSquawkRSSWorker(BaseWorker):
    name = 'livesquawk_rss_worker'
    source_name = 'LiveSquawk'
    schedule_minutes = 5
    backfill_priority = 7

    FEED_URL = 'https://www.livesquawk.com/feed/'

    def fetch(self):
        import feedparser

        try:
            feed = feedparser.parse(self.FEED_URL)
        except Exception as e:
            logger.error(f"LiveSquawk RSS: Feed fetch failed: {e}")
            return []

        items = []
        for entry in feed.entries:
            try:
                title = entry.get('title', '').strip()
                if not title:
                    continue

                summary = entry.get('summary', '').strip()

                link = entry.get('link', '')

                published_at = None
                if hasattr(entry, 'published_parsed') and entry.published_parsed:
                    published_at = datetime(*entry.published_parsed[:6])
                elif hasattr(entry, 'updated_parsed') and entry.updated_parsed:
                    published_at = datetime(*entry.updated_parsed[:6])

                if not published_at:
                    published_at = datetime.utcnow()

                items.append(RawNewsItem(
                    title=title,
                    content=summary,
                    summary=summary,
                    published_at=published_at,
                    source_url=link,
                    source_guid=entry.get('id', link),
                    raw_metadata={'feed': 'livesquawk'},
                ))
            except Exception as e:
                logger.warning(f"LiveSquawk RSS: Error parsing entry: {e}")
                continue

        return items
