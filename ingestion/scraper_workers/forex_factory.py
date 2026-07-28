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
    'Sec-Fetch-User': '?1',
    'Sec-Ch-Ua': '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
    'Upgrade-Insecure-Requests': '1',
    'Referer': 'https://www.forexfactory.com/',
}

IMPACT_MAP = {
    'high': 3,
    'medium': 2,
    'low': 1,
}


def _parse_ff_impact(cell):
    classes = cell.get('class', [])
    if isinstance(classes, str):
        classes = classes.split()
    for cls in classes:
        if 'high' in cls or 'red' in cls:
            return 3
        if 'medium' in cls or 'orangered' in cls or 'fil' in cls:
            return 2
        if 'low' in cls or 'yellow' in cls:
            return 1
    color = cell.get('style', '')
    if 'red' in color.lower():
        return 3
    if 'orange' in color.lower():
        return 2
    if 'yellow' in color.lower():
        return 1
    return 0


class ForexFactoryWorker(BaseWorker):
    name = 'forex_factory'
    source_name = 'Forex Factory'
    schedule_minutes = 30
    backfill_priority = 3
    rate_limit_seconds = 5

    def _parse_calendar_page(self, html, fallback_date=None):
        results = []
        try:
            soup = BeautifulSoup(html, 'html.parser')
            calendar_table = soup.select_one('table.calendar__table')
            if not calendar_table:
                logger.warning("[forex_factory] No calendar table found")
                return results

            rows = calendar_table.select('tr.calendar__row')
            current_date = fallback_date

            for row in rows:
                date_cell = row.select_one('td.calendar__date span')
                if date_cell and date_cell.get_text(strip=True):
                    date_text = date_cell.get_text(strip=True)
                    try:
                        now = datetime.utcnow()
                        parsed = datetime.strptime(
                            f"{date_text} {now.year}", '%b %d %Y'
                        )
                        current_date = parsed.strftime('%Y-%m-%d')
                    except ValueError:
                        current_date = date_text

                time_cell = row.select_one('td.calendar__time span')
                event_time = time_cell.get_text(strip=True) if time_cell else ''

                currency_cell = row.select_one('td.calendar__currency')
                currency = currency_cell.get_text(strip=True) if currency_cell else ''

                event_cell = row.select_one('td.calendar__event span')
                event_title = event_cell.get_text(strip=True) if event_cell else ''
                if not event_title:
                    continue

                impact_cell = row.select_one('td.calendar__impact span')
                impact = _parse_ff_impact(impact_cell) if impact_cell else 0

                actual_cell = row.select_one('td.calendar__actual span')
                actual = actual_cell.get_text(strip=True) if actual_cell else ''

                forecast_cell = row.select_one('td.calendar__forecast span')
                forecast = forecast_cell.get_text(strip=True) if forecast_cell else ''

                previous_cell = row.select_one('td.calendar__previous span')
                previous = previous_cell.get_text(strip=True) if previous_cell else ''

                event_id_row = row.get('data-event-id', '') or row.get('id', '')

                pub_dt = None
                if current_date:
                    try:
                        date_obj = datetime.strptime(current_date, '%Y-%m-%d')
                        if event_time and event_time.lower() != 'all day':
                            try:
                                time_parts = event_time.replace('.', ':').split(':')
                                h = int(time_parts[0])
                                m = int(time_parts[1]) if len(time_parts) > 1 else 0
                                ampm = event_time.lower()
                                if 'pm' in ampm and h < 12:
                                    h += 12
                                elif 'am' in ampm and h == 12:
                                    h = 0
                                pub_dt = date_obj.replace(hour=h, minute=m)
                            except (ValueError, IndexError):
                                pub_dt = date_obj
                        else:
                            pub_dt = date_obj
                    except ValueError:
                        pub_dt = datetime.utcnow()
                else:
                    pub_dt = datetime.utcnow()

                guid_source = event_id_row if event_id_row else event_title
                guid = f"forex_factory_{guid_source}_{current_date or 'unknown'}".replace(
                    ' ', '_'
                ).lower()

                content_parts = [f"Event: {event_title}"]
                if currency:
                    content_parts[0] = f"[{currency}] {content_parts[0]}"
                if actual:
                    content_parts.append(f"Actual: {actual}")
                if forecast:
                    content_parts.append(f"Forecast: {forecast}")
                if previous:
                    content_parts.append(f"Previous: {previous}")
                impact_label = {3: 'High', 2: 'Medium', 1: 'Low', 0: 'None'}.get(
                    impact, 'None'
                )
                content_parts.append(f"Impact: {impact_label}")

                source_url = 'https://www.forexfactory.com/calendar'
                if event_id_row:
                    source_url = f"https://www.forexfactory.com/calendar?event={event_id_row}"

                results.append(RawNewsItem(
                    title=event_title,
                    content='\n'.join(content_parts),
                    summary=f"{event_title} - {event_time} | Impact: {impact_label}",
                    published_at=pub_dt,
                    source_url=source_url,
                    source_guid=guid,
                    raw_metadata={
                        'currency': currency,
                        'actual': actual,
                        'forecast': forecast,
                        'previous': previous,
                        'impact': impact,
                        'event_time': event_time,
                        'ff_event_id': event_id_row,
                    },
                ))
        except Exception as e:
            logger.error(f"[forex_factory] Failed to parse page: {e}")
        return results

    def fetch(self):
        all_items = []
        try:
            resp = requests.get(
                'https://www.forexfactory.com/calendar',
                headers=HEADERS,
                timeout=30,
            )
            resp.raise_for_status()
            raw_items = self._parse_calendar_page(resp.text)
            all_items = self._dedup_events(raw_items)
            logger.info(f"[forex_factory] Fetched {len(raw_items)} raw, {len(all_items)} after dedup")
        except requests.exceptions.RequestException as e:
            logger.error(f"[forex_factory] Fetch request failed: {e}")
        except Exception as e:
            logger.error(f"[forex_factory] Unexpected error in fetch: {e}")
        return all_items

    def backfill(self, start_date, end_date):
        all_items = []
        current = start_date.replace(day=1)
        try:
            while current <= end_date:
                year = current.year
                month = current.month
                url = f"https://www.forexfactory.com/calendar?month={year}.{month:02d}"
                try:
                    resp = requests.get(url, headers=HEADERS, timeout=30)
                    resp.raise_for_status()
                    month_items = self._parse_calendar_page(resp.text)
                    filtered = [
                        item for item in month_items
                        if item.published_at and start_date <= item.published_at <= end_date
                    ]
                    deduped = self._dedup_events(filtered)
                    all_items.extend(deduped)
                    logger.info(
                        f"[forex_factory] Backfill {year}-{month:02d}: "
                        f"{len(deduped)}/{len(month_items)} events"
                    )
                except requests.exceptions.RequestException as e:
                    logger.warning(
                        f"[forex_factory] Backfill request failed for {year}-{month:02d}: {e}"
                    )
                except Exception as e:
                    logger.warning(
                        f"[forex_factory] Backfill parse error for {year}-{month:02d}: {e}"
                    )

                if month == 12:
                    current = current.replace(year=year + 1, month=1)
                else:
                    current = current.replace(month=month + 1)
                time.sleep(3)
        except Exception as e:
            logger.error(f"[forex_factory] Backfill failed: {e}")
        return all_items

    def _dedup_events(self, items):
        seen = {}
        result = []
        for item in items:
            title_lower = item.title.strip().lower()
            date_key = item.published_at.strftime('%Y-%m-%d') if item.published_at else 'unknown'
            dedup_key = f"{title_lower}|{date_key}"

            if dedup_key in seen:
                continue

            seen[dedup_key] = True
            result.append(item)
        return result
