import logging
import re
import requests
from datetime import datetime
from bs4 import BeautifulSoup
from ingestion.base_worker import BaseWorker, RawNewsItem

logger = logging.getLogger(__name__)

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
                  '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}

RELEASE_URLS = [
    'https://www.census.gov/economic-indicators/',
    'https://www.census.gov/retail/',
    'https://www.census.gov/construction/',
]

CATEGORY_MAP = {
    'retail trade': 'Retail Sales',
    'retail sales': 'Retail Sales',
    'advance economic': 'GDP',
    'gdp': 'GDP',
    'housing starts': 'Housing',
    'building permits': 'Housing',
    'new residential': 'Housing',
    'construction': 'Housing',
    'trade balance': 'Trade Balance',
    'international trade': 'Trade Balance',
    'trade deficit': 'Trade Balance',
    'wholesale trade': 'Trade Balance',
    'manufacturers shipments': 'PMI',
    'inventory': 'Market',
}


class CensusGovWorker(BaseWorker):
    name = 'census_gov'
    source_name = 'Census.gov'
    schedule_minutes = 120
    backfill_priority = 6
    rate_limit_seconds = 3

    def _classify_release(self, title):
        title_lower = title.lower()
        for keyword, category in CATEGORY_MAP.items():
            if keyword in title_lower:
                return category
        return 'Other'

    def _parse_date(self, text):
        month_names = {
            'january': 1, 'february': 2, 'march': 3, 'april': 4,
            'may': 5, 'june': 6, 'july': 7, 'august': 8,
            'september': 9, 'october': 10, 'november': 11, 'december': 12,
        }
        text = text.lower().strip()
        for month_name, month_num in month_names.items():
            if month_name in text:
                year = None
                for word in text.split():
                    if word.isdigit() and len(word) == 4:
                        year = int(word)
                        break
                if year:
                    try:
                        return datetime(year, month_num, 15)
                    except ValueError:
                        pass
        return None

    def _parse_indicator_page(self, html):
        items = []
        soup = BeautifulSoup(html, 'lxml')

        links = soup.find_all('a', href=True)
        for link in links:
            href = link['href']
            text = link.get_text(strip=True)

            if not text or len(text) < 10:
                continue

            is_release = any(kw in text.lower() for kw in [
                'advance', 'estimate', 'release', 'quarterly',
                'monthly', 'annual', 'gdp', 'retail', 'housing',
                'trade', 'construction', 'wholesale',
            ])

            if is_release:
                category = self._classify_release(text)
                pub_dt = datetime.utcnow()

                full_url = href
                if href.startswith('/'):
                    full_url = f'https://www.census.gov{href}'

                items.append(RawNewsItem(
                    title=f'Census: {text}',
                    content=None,
                    summary=text[:200],
                    published_at=pub_dt,
                    source_url=full_url,
                    source_guid=f'census_{hash(text)}',
                    raw_metadata={'category': category},
                ))

        return items

    def fetch(self):
        all_items = []
        try:
            url = 'https://www.census.gov/economic-indicators/'
            resp = requests.get(url, headers=HEADERS, timeout=30)
            resp.raise_for_status()
            items = self._parse_indicator_page(resp.text)
            all_items.extend(items)
            logger.info(f"[census_gov] Fetched {len(items)} indicators")
        except Exception as e:
            logger.error(f"[census_gov] Fetch failed: {e}")

        for release_url in RELEASE_URLS:
            try:
                resp = requests.get(release_url, headers=HEADERS, timeout=30)
                if resp.status_code == 200:
                    items = self._parse_indicator_page(resp.text)
                    all_items.extend(items)
            except Exception:
                continue

        return all_items

    def backfill(self, start_date, end_date):
        return self.fetch()
