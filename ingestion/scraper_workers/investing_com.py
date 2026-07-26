import time
import logging
import requests
from datetime import datetime, timedelta
from bs4 import BeautifulSoup
from ingestion.base_worker import BaseWorker, RawNewsItem

logger = logging.getLogger(__name__)

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
                  '(KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    'Connection': 'keep-alive',
    'Cache-Control': 'max-age=0',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-Ch-Ua': '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
    'X-Requested-With': 'XMLHttpRequest',
    'Origin': 'https://www.investing.com',
    'Referer': 'https://www.investing.com/economic-calendar/',
}

COUNTRIES = [5, 39, 32, 6, 37]
IMPORTANCE_LEVELS = [1, 2, 3]


class InvestingComWorker(BaseWorker):
    name = 'investing_com'
    source_name = 'Investing.com'
    schedule_minutes = 30
    backfill_priority = 2
    rate_limit_seconds = 3

    def _parse_event_row(self, row):
        items = []
        try:
            title_el = row.select_one('td.event a, td.event')
            if not title_el:
                return items
            title = title_el.get_text(strip=True)
            if not title:
                return items

            time_el = row.select_one('td.time')
            time_str = time_el.get_text(strip=True) if time_el else ''

            actual_el = row.select_one('td.actual')
            actual = actual_el.get_text(strip=True) if actual_el else ''

            forecast_el = row.select_one('td.forecast')
            forecast = forecast_el.get_text(strip=True) if forecast_el else ''

            importance_els = row.select('td.sentiment i.grayFullBullishIcon, '
                                        'td.sentiment i.grayFullBearishIcon, '
                                        'td.sentiment i.greenFullBullishIcon, '
                                        'td.sentiment i.redFullBearishIcon')
            importance = len(importance_els) if importance_els else 0

            link = ''
            link_el = row.select_one('td.event a[href]')
            if link_el:
                href = link_el.get('href', '')
                if href.startswith('/'):
                    link = 'https://www.investing.com' + href
                else:
                    link = href

            date_el = row.select_one('td.first.left')
            date_text = date_el.get_text(strip=True) if date_el else ''

            items.append({
                'title': title,
                'time': time_str,
                'actual': actual,
                'forecast': forecast,
                'importance': importance,
                'date': date_text,
                'link': link,
            })
        except Exception as e:
            logger.warning(f"[investing_com] Failed to parse row: {e}")
        return items

    def _build_items(self, html, fallback_date=None):
        results = []
        try:
            soup = BeautifulSoup(html, 'html.parser')
            rows = soup.select('tr.js-event-item, tr[data-event-id]')

            current_date = fallback_date

            for row in rows:
                date_cell = row.select_one('td.first.left')
                if date_cell and date_cell.get_text(strip=True):
                    date_text = date_cell.get_text(strip=True)
                    try:
                        now = datetime.utcnow()
                        parsed = datetime.strptime(
                            f"{date_text} {now.year}", '%B %d %Y'
                        )
                        current_date = parsed.strftime('%Y-%m-%d')
                    except ValueError:
                        current_date = date_text

                parsed_rows = self._parse_event_row(row)
                for pr in parsed_rows:
                    if pr['date']:
                        current_date = pr['date']

                    pub_dt = None
                    if current_date and pr['time']:
                        try:
                            time_parts = pr['time'].replace('.', ':').split(':')
                            h = int(time_parts[0])
                            m = int(time_parts[1]) if len(time_parts) > 1 else 0
                            ampm = pr['time'].lower()
                            if 'pm' in ampm and h < 12:
                                h += 12
                            elif 'am' in ampm and h == 12:
                                h = 0
                            date_str = current_date
                            if '/' in date_str:
                                parts = date_str.split('/')
                                if len(parts) == 3:
                                    date_str = f"{parts[2]}-{parts[0]:>02}-{parts[1]:>02}"
                            pub_dt = datetime.strptime(
                                f"{date_str} {h:02d}:{m:02d}", '%Y-%m-%d %H:%M'
                            )
                        except (ValueError, IndexError):
                            try:
                                pub_dt = datetime.strptime(current_date, '%Y-%m-%d')
                            except ValueError:
                                pub_dt = datetime.utcnow()
                    elif current_date:
                        try:
                            pub_dt = datetime.strptime(current_date, '%Y-%m-%d')
                        except ValueError:
                            pub_dt = datetime.utcnow()
                    else:
                        pub_dt = datetime.utcnow()

                    meta_parts = [pr['title'], current_date or 'nodate']
                    guid = f"investing_com_{'_'.join(meta_parts)}".replace(' ', '_').lower()

                    content_parts = [f"Event: {pr['title']}"]
                    if pr['actual']:
                        content_parts.append(f"Actual: {pr['actual']}")
                    if pr['forecast']:
                        content_parts.append(f"Forecast: {pr['forecast']}")
                    content_parts.append(f"Importance: {pr['importance']}/3")
                    if pr['time']:
                        content_parts.append(f"Time: {pr['time']}")

                    results.append(RawNewsItem(
                        title=pr['title'],
                        content='\n'.join(content_parts),
                        summary=f"{pr['title']} - {pr['time']} | Actual: {pr['actual']} | Forecast: {pr['forecast']}",
                        published_at=pub_dt,
                        source_url=pr['link'] or 'https://www.investing.com/economic-calendar/',
                        source_guid=guid,
                        raw_metadata={
                            'actual': pr['actual'],
                            'forecast': pr['forecast'],
                            'importance': pr['importance'],
                            'event_time': pr['time'],
                        },
                    ))
        except Exception as e:
            logger.error(f"[investing_com] Failed to build items: {e}")
        return results

    def fetch(self):
        all_items = []
        try:
            payload = {
                'country[]': COUNTRIES,
                'importance': IMPORTANCE_LEVELS,
                'timeZone': 28,
                'timeFilter': 'timeOnly',
                'currentTab': 'custom',
            }
            resp = requests.post(
                'https://www.investing.com/economic-calendar/Service/getCalendarFilteredData',
                data=payload,
                headers=HEADERS,
                timeout=30,
            )
            resp.raise_for_status()
            all_items = self._build_items(resp.text)
            logger.info(f"[investing_com] Fetched {len(all_items)} events")
        except requests.exceptions.RequestException as e:
            logger.error(f"[investing_com] Fetch request failed: {e}")
        except Exception as e:
            logger.error(f"[investing_com] Unexpected error in fetch: {e}")
        return all_items

    def backfill(self, start_date, end_date):
        all_items = []
        current = start_date
        try:
            while current <= end_date:
                date_str = current.strftime('%d-%m-%Y')
                payload = {
                    'country[]': COUNTRIES,
                    'importance': IMPORTANCE_LEVELS,
                    'timeZone': 28,
                    'timeFilter': 'timeOnly',
                    'currentTab': 'custom',
                    'startDate': date_str,
                    'endDate': date_str,
                }
                try:
                    resp = requests.post(
                        'https://www.investing.com/economic-calendar/Service/getCalendarFilteredData',
                        data=payload,
                        headers=HEADERS,
                        timeout=30,
                    )
                    resp.raise_for_status()
                    fallback = current.strftime('%Y-%m-%d')
                    day_items = self._build_items(resp.text, fallback_date=fallback)
                    all_items.extend(day_items)
                    logger.info(
                        f"[investing_com] Backfill {date_str}: {len(day_items)} events"
                    )
                except requests.exceptions.RequestException as e:
                    logger.warning(
                        f"[investing_com] Backfill request failed for {date_str}: {e}"
                    )
                except Exception as e:
                    logger.warning(
                        f"[investing_com] Backfill parse error for {date_str}: {e}"
                    )

                current += timedelta(days=1)
                time.sleep(2)
        except Exception as e:
            logger.error(f"[investing_com] Backfill failed: {e}")
        return all_items
