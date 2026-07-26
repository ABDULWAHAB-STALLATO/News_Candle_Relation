import logging
import requests
from datetime import datetime, timedelta
from bs4 import BeautifulSoup
from ingestion.base_worker import BaseWorker, RawNewsItem

logger = logging.getLogger(__name__)

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
                  '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}


class BEAWorker(BaseWorker):
    name = 'bea_gov'
    source_name = 'BEA'
    schedule_minutes = 120
    backfill_priority = 5
    rate_limit_seconds = 3

    INDICATORS = [
        {'id': 'NIC_15_01_01_10', 'title': 'GDP (Current Dollars)', 'category': 'GDP'},
        {'id': 'NIC_15_07_01_05', 'title': 'Real GDP (Chained 2017 Dollars)', 'category': 'GDP'},
        {'id': 'A191RL1Q225SBEA', 'title': 'Real GDP Growth Rate (Quarterly)', 'category': 'GDP'},
    ]

    def _parse_gdp_release(self, html):
        items = []
        soup = BeautifulSoup(html, 'lxml')

        tables = soup.find_all('table')
        for table in tables:
            rows = table.find_all('tr')
            for row in rows:
                cells = row.find_all(['td', 'th'])
                if len(cells) >= 2:
                    period_text = cells[0].get_text(strip=True)
                    value_text = cells[1].get_text(strip=True)
                    if period_text and value_text:
                        pub_dt = self._parse_period(period_text)
                        if pub_dt:
                            items.append(RawNewsItem(
                                title=f'BEA GDP Release: {period_text}',
                                content=f'BEA GDP data release. Period: {period_text}, Value: {value_text}',
                                summary=f'GDP: {period_text} = {value_text}',
                                published_at=pub_dt,
                                source_url='https://www.bea.gov/news/glance',
                                source_guid=f'bea_gdp_{period_text}',
                                raw_metadata={'value': value_text, 'period': period_text},
                            ))

        paragraphs = soup.find_all('p')
        for p in paragraphs:
            text = p.get_text(strip=True)
            if any(kw in text.lower() for kw in ['gdp', 'gross domestic', 'economic growth', 'bea']):
                if len(text) > 50:
                    pub_dt = datetime.utcnow()
                    items.append(RawNewsItem(
                        title=f'BEA: {text[:80]}...' if len(text) > 80 else f'BEA: {text}',
                        content=text[:2000],
                        summary=text[:200],
                        published_at=pub_dt,
                        source_url='https://www.bea.gov/news/glance',
                        source_guid=f'bea_news_{hash(text)}',
                        raw_metadata={},
                    ))

        return items

    def _parse_period(self, text):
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

    def fetch(self):
        all_items = []
        try:
            url = 'https://www.bea.gov/news/glance'
            resp = requests.get(url, headers=HEADERS, timeout=30)
            resp.raise_for_status()
            all_items = self._parse_gdp_release(resp.text)
            logger.info(f"[bea_gov] Fetched {len(all_items)} items from news/glance")
        except Exception as e:
            logger.error(f"[bea_gov] Fetch failed: {e}")

        try:
            url = 'https://www.bea.gov/news/2025/gross-domestic-product-third-quarter-2025-advance-estimate'
            resp = requests.get(url, headers=HEADERS, timeout=30)
            if resp.status_code == 200:
                items = self._parse_gdp_release(resp.text)
                all_items.extend(items)
                logger.info(f"[bea_gov] Fetched {len(items)} items from GDP release")
        except Exception:
            pass

        return all_items

    def backfill(self, start_date, end_date):
        all_items = []
        current = start_date
        while current <= end_date:
            try:
                url = f'https://www.bea.gov/news/{current.year}/{current.strftime("%B").lower()}-gross-domestic-product'
                resp = requests.get(url, headers=HEADERS, timeout=30)
                if resp.status_code == 200:
                    items = self._parse_gdp_release(resp.text)
                    filtered = [
                        item for item in items
                        if item.published_at and start_date <= item.published_at <= end_date
                    ]
                    all_items.extend(filtered)
                    logger.info(f"[bea_gov] Backfill {current.strftime('%Y-%m')}: {len(filtered)} items")
            except Exception as e:
                logger.warning(f"[bea_gov] Backfill error at {current.strftime('%Y-%m')}: {e}")

            if current.month == 12:
                current = current.replace(year=current.year + 1, month=1, day=1)
            else:
                current = current.replace(month=current.month + 1, day=1)

        return all_items
