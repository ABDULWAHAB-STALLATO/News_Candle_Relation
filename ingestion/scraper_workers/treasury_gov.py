import logging
import re
import time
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

CATEGORY_MAP = {
    'bill': 'Yield',
    'auction': 'Yield',
    'treasury': 'Yield',
    'note': 'Yield',
    'bond': 'Yield',
    'securities': 'Yield',
    'debt': 'Yield',
    'fiscal': 'GDP',
    'deficit': 'GDP',
    'spending': 'GDP',
    'revenue': 'GDP',
}


class TreasuryGovWorker(BaseWorker):
    name = 'treasury_gov'
    source_name = 'US Treasury'
    schedule_minutes = 60
    backfill_priority = 4
    rate_limit_seconds = 3

    def _classify_item(self, title, content):
        text = (title + ' ' + (content or '')).lower()
        for keyword, category in CATEGORY_MAP.items():
            if keyword in text:
                return category
        return 'Yield'

    def _parse_date(self, text):
        text = text.strip()
        formats = [
            '%B %d, %Y', '%b %d, %Y', '%m/%d/%Y', '%Y-%m-%d',
            '%B %Y', '%b %Y', '%m/%Y', '%Y-%m',
        ]
        for fmt in formats:
            try:
                return datetime.strptime(text, fmt)
            except ValueError:
                continue
        return None

    def _parse_press_releases(self, html):
        items = []
        soup = BeautifulSoup(html, 'lxml')

        articles = soup.find_all('article') or soup.find_all('div', class_=re.compile(r'release|news|item', re.I))

        if not articles:
            links = soup.find_all('a', href=True)
            for link in links:
                text = link.get_text(strip=True)
                href = link['href']
                if not text or len(text) < 15:
                    continue

                is_treasury = any(kw in text.lower() for kw in [
                    'treasury', 'bill', 'note', 'bond', 'auction',
                    'securities', 'debt', 'fiscal', 'deficit',
                    'borrowing', 'refund', 'treasury offer',
                ])

                if is_treasury:
                    pub_dt = datetime.utcnow()
                    full_url = href if href.startswith('http') else f'https://home.treasury.gov{href}'

                    category = self._classify_item(text, None)
                    items.append(RawNewsItem(
                        title=f'Treasury: {text}',
                        content=None,
                        summary=text[:200],
                        published_at=pub_dt,
                        source_url=full_url,
                        source_guid=f'treasury_{hash(text)}',
                        raw_metadata={'category': category},
                    ))
        else:
            for article in articles:
                title_el = article.find(['h2', 'h3', 'h4', 'a'])
                title = title_el.get_text(strip=True) if title_el else ''
                if not title:
                    continue

                date_el = article.find('time') or article.find(class_=re.compile(r'date|time', re.I))
                pub_dt = None
                if date_el:
                    date_text = date_el.get('datetime') or date_el.get_text(strip=True)
                    if date_text:
                        pub_dt = self._parse_date(date_text)

                if not pub_dt:
                    pub_dt = datetime.utcnow()

                link_el = article.find('a', href=True)
                url = ''
                if link_el:
                    href = link_el['href']
                    url = href if href.startswith('http') else f'https://home.treasury.gov{href}'

                category = self._classify_item(title, None)
                items.append(RawNewsItem(
                    title=f'Treasury: {title}',
                    content=None,
                    summary=title[:200],
                    published_at=pub_dt,
                    source_url=url or 'https://home.treasury.gov/press-center/press-releases',
                    source_guid=f'treasury_{hash(title)}',
                    raw_metadata={'category': category},
                ))

        return items

    def fetch(self):
        all_items = []
        urls = [
            'https://home.treasury.gov/press-center/press-releases',
            'https://home.treasury.gov/press-center/press-releases?page=0',
        ]

        for url in urls:
            try:
                resp = requests.get(url, headers=HEADERS, timeout=30)
                resp.raise_for_status()
                items = self._parse_press_releases(resp.text)
                all_items.extend(items)
                logger.info(f"[treasury_gov] Fetched {len(items)} from {url}")
            except Exception as e:
                logger.error(f"[treasury_gov] Fetch failed for {url}: {e}")

            time.sleep(self.rate_limit_seconds)

        return all_items

    def backfill(self, start_date, end_date):
        all_items = []
        current = start_date
        page = 0
        max_pages = 50

        while current <= end_date and page < max_pages:
            try:
                url = f'https://home.treasury.gov/press-center/press-releases?page={page}'
                resp = requests.get(url, headers=HEADERS, timeout=30)
                if resp.status_code == 200:
                    items = self._parse_press_releases(resp.text)
                    filtered = [
                        item for item in items
                        if item.published_at and start_date <= item.published_at <= end_date
                    ]
                    all_items.extend(filtered)
                    logger.info(f"[treasury_gov] Backfill page {page}: {len(filtered)} items")

                    if not items:
                        break
                else:
                    break

            except Exception as e:
                logger.warning(f"[treasury_gov] Backfill error page {page}: {e}")
                break

            page += 1
            time.sleep(self.rate_limit_seconds)

        return all_items
