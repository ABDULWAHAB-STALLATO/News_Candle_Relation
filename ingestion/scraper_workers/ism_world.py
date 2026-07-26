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

MONTH_MAP = {
    'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
    'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12,
    'january': 1, 'february': 2, 'march': 3, 'april': 4,
    'june': 6, 'july': 7, 'august': 8, 'september': 9,
    'october': 10, 'november': 11, 'december': 12,
}


class ISMWorker(BaseWorker):
    name = 'ism_world'
    source_name = 'ISM'
    schedule_minutes = 120
    backfill_priority = 6
    rate_limit_seconds = 3

    REPORT_URLS = [
        'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/',
        'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/manufacturing/',
        'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/services/',
    ]

    def _parse_date(self, text):
        text = text.strip().lower()
        for month_name, month_num in MONTH_MAP.items():
            if month_name in text:
                year = None
                for word in text.split():
                    clean = re.sub(r'[^\d]', '', word)
                    if clean and len(clean) == 4:
                        year = int(clean)
                        break
                if year:
                    try:
                        return datetime(year, month_num, 1)
                    except ValueError:
                        pass
        return None

    def _parse_report_page(self, html):
        items = []
        soup = BeautifulSoup(html, 'lxml')

        title_el = soup.find('h1')
        title = title_el.get_text(strip=True) if title_el else 'ISM Report'

        date_el = soup.find('time') or soup.find(class_=re.compile(r'date|time|posted', re.I))
        pub_dt = None
        if date_el:
            date_text = date_el.get('datetime') or date_el.get_text(strip=True)
            if date_text:
                try:
                    pub_dt = datetime.fromisoformat(date_text.replace('Z', '+00:00')).replace(tzinfo=None)
                except (ValueError, TypeError):
                    pub_dt = self._parse_date(date_text)

        if not pub_dt:
            pub_dt = datetime.utcnow()

        content_el = soup.find('article') or soup.find('main') or soup.find('div', class_=re.compile(r'content|body', re.I))
        content = content_el.get_text(separator='\n', strip=True)[:2000] if content_el else None

        items.append(RawNewsItem(
            title=title,
            content=content,
            summary=title[:200],
            published_at=pub_dt,
            source_url='https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/',
            source_guid=f'ism_{pub_dt.strftime("%Y%m_%H%M")}',
            raw_metadata={'type': 'ism_report_on_business'},
        ))

        return items

    def _parse_indicator_releases(self, html):
        items = []
        soup = BeautifulSoup(html, 'lxml')

        links = soup.find_all('a', href=True)
        seen = set()
        for link in links:
            text = link.get_text(strip=True)
            href = link['href']

            if not text or len(text) < 15:
                continue

            is_pmi = any(kw in text.lower() for kw in [
                'manufacturing', 'services', 'pmi', 'ism', 'report on business',
                'purchasing managers', 'non-manufacturing', 'ism services',
                'ism manufacturing',
            ])

            if is_pmi and text not in seen:
                seen.add(text)
                pub_dt = self._parse_date(text) or datetime.utcnow()

                full_url = href if href.startswith('http') else f'https://www.ismworld.org{href}'

                category = 'PMI'
                if 'service' in text.lower() or 'non-manufacturing' in text.lower():
                    category = 'PMI'

                items.append(RawNewsItem(
                    title=f'ISM: {text}',
                    content=None,
                    summary=text[:200],
                    published_at=pub_dt,
                    source_url=full_url,
                    source_guid=f'ism_{hash(text)}',
                    raw_metadata={'category': category},
                ))

        return items

    def fetch(self):
        all_items = []
        try:
            url = 'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/'
            resp = requests.get(url, headers=HEADERS, timeout=30)
            resp.raise_for_status()
            items = self._parse_indicator_releases(resp.text)
            all_items.extend(items)
            logger.info(f"[ism_world] Fetched {len(items)} indicator releases")
        except Exception as e:
            logger.error(f"[ism_world] Fetch failed: {e}")

        for report_url in self.REPORT_URLS:
            try:
                resp = requests.get(report_url, headers=HEADERS, timeout=30)
                if resp.status_code == 200:
                    items = self._parse_report_page(resp.text)
                    all_items.extend(items)
                time.sleep(self.rate_limit_seconds)
            except Exception:
                continue

        return all_items

    def backfill(self, start_date, end_date):
        all_items = []
        current = start_date
        while current <= end_date:
            try:
                month_name = current.strftime('%B').lower()
                url = f'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/{current.year}/{month_name}/'
                resp = requests.get(url, headers=HEADERS, timeout=30)
                if resp.status_code == 200:
                    items = self._parse_indicator_releases(resp.text)
                    filtered = [
                        item for item in items
                        if item.published_at and start_date <= item.published_at <= end_date
                    ]
                    all_items.extend(filtered)
                    logger.info(f"[ism_world] Backfill {current.strftime('%Y-%m')}: {len(filtered)} items")
            except Exception as e:
                logger.warning(f"[ism_world] Backfill error at {current.strftime('%Y-%m')}: {e}")

            if current.month == 12:
                current = current.replace(year=current.year + 1, month=1, day=1)
            else:
                current = current.replace(month=current.month + 1, day=1)

            time.sleep(self.rate_limit_seconds)

        return all_items
