import time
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
    'Accept-Language': 'en-US,en;q=0.5',
    'Referer': 'https://tradingeconomics.com/calendar',
}


class TradingEconomicsWorker(BaseWorker):
    name = 'trading_economics'
    source_name = 'TradingEconomics'
    schedule_minutes = 30
    backfill_priority = 4
    rate_limit_seconds = 5

    def _parse_calendar_table(self, html, fallback_date=None):
        results = []
        try:
            soup = BeautifulSoup(html, 'html.parser')
            table = soup.select_one('table#calendar, table.table')
            if not table:
                table = soup.select_one('table')
            if not table:
                logger.warning("[trading_economics] No calendar table found")
                return results

            rows = table.select('tr')
            current_date = fallback_date

            for row in rows:
                cells = row.select('td')
                if len(cells) < 4:
                    continue

                date_cell = row.select_one('td.date, td:nth-child(1)')
                if date_cell:
                    date_text = date_cell.get_text(strip=True)
                    if date_text and any(
                        c.isalpha() for c in date_text
                    ):
                        try:
                            now = datetime.utcnow()
                            parsed = datetime.strptime(
                                f"{date_text} {now.year}", '%B %d, %Y'
                            )
                            current_date = parsed.strftime('%Y-%m-%d')
                        except ValueError:
                            try:
                                parsed = datetime.strptime(
                                    f"{date_text} {now.year}", '%b %d, %Y'
                                )
                                current_date = parsed.strftime('%Y-%m-%d')
                            except ValueError:
                                current_date = date_text

                time_cell = row.select_one('td.time, td:nth-child(2)')
                event_time = time_cell.get_text(strip=True) if time_cell else ''

                country_cell = row.select_one('td.country, td:nth-child(3)')
                country = country_cell.get_text(strip=True) if country_cell else ''

                event_cell = row.select_one('td.event, td:nth-child(4)')
                event_title = event_cell.get_text(strip=True) if event_cell else ''
                if not event_title:
                    continue

                actual_cell = row.select_one('td.actual, td:nth-child(5)')
                actual = actual_cell.get_text(strip=True) if actual_cell else ''

                forecast_cell = row.select_one('td.forecast, td:nth-child(6)')
                forecast = forecast_cell.get_text(strip=True) if forecast_cell else ''

                previous_cell = row.select_one('td.previous, td:nth-child(7)')
                previous = previous_cell.get_text(strip=True) if previous_cell else ''

                importance_cell = row.select_one('td.importance, td.impact')
                importance = 0
                if importance_cell:
                    stars = importance_cell.select('i, span.star')
                    importance = len(stars)
                    if importance == 0:
                        text = importance_cell.get_text(strip=True)
                        importance = text.count('\u2605') or text.count('*')

                event_link = ''
                event_a = event_cell.select_one('a[href]') if event_cell else None
                if event_a:
                    href = event_a.get('href', '')
                    if href.startswith('/'):
                        event_link = 'https://tradingeconomics.com' + href
                    elif href.startswith('http'):
                        event_link = href

                pub_dt = None
                if current_date:
                    try:
                        date_obj = datetime.strptime(current_date, '%Y-%m-%d')
                        if event_time:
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

                safe_title = event_title.replace(' ', '_')[:50]
                guid = f"tradingeconomics_{safe_title}_{current_date or 'unknown'}".lower()

                content_parts = [f"Event: {event_title}"]
                if country:
                    content_parts[0] = f"[{country}] {content_parts[0]}"
                if actual:
                    content_parts.append(f"Actual: {actual}")
                if forecast:
                    content_parts.append(f"Forecast: {forecast}")
                if previous:
                    content_parts.append(f"Previous: {previous}")
                content_parts.append(f"Importance: {importance}/3")
                if event_time:
                    content_parts.append(f"Time: {event_time}")

                source_url = event_link or 'https://tradingeconomics.com/calendar'

                results.append(RawNewsItem(
                    title=event_title,
                    content='\n'.join(content_parts),
                    summary=f"{event_title} - {event_time} | Importance: {importance}/3",
                    published_at=pub_dt,
                    source_url=source_url,
                    source_guid=guid,
                    raw_metadata={
                        'country': country,
                        'actual': actual,
                        'forecast': forecast,
                        'previous': previous,
                        'importance': importance,
                        'event_time': event_time,
                    },
                ))
        except Exception as e:
            logger.error(f"[trading_economics] Failed to parse table: {e}")
        return results

    def fetch(self):
        all_items = []
        try:
            resp = requests.get(
                'https://tradingeconomics.com/calendar',
                headers=HEADERS,
                timeout=30,
            )
            resp.raise_for_status()
            all_items = self._parse_calendar_table(resp.text)
            logger.info(f"[trading_economics] Fetched {len(all_items)} events")
        except requests.exceptions.RequestException as e:
            logger.error(f"[trading_economics] Fetch request failed: {e}")
        except Exception as e:
            logger.error(f"[trading_economics] Unexpected error in fetch: {e}")
        return all_items

    def backfill(self, start_date, end_date):
        all_items = []
        try:
            start_str = start_date.strftime('%Y-%m-%d')
            end_str = end_date.strftime('%Y-%m-%d')
            url = (
                f"https://tradingeconomics.com/calendar"
                f"?d1={start_str}&d2={end_str}"
            )
            resp = requests.get(url, headers=HEADERS, timeout=30)
            resp.raise_for_status()
            all_items = self._parse_calendar_table(resp.text)
            logger.info(
                f"[trading_economics] Backfill {start_str} to {end_str}: "
                f"{len(all_items)} events"
            )

            soup = BeautifulSoup(resp.text, 'html.parser')
            next_links = soup.select('a.paging, a[href*="page="]')
            for link_el in next_links[1:]:
                page_url = link_el.get('href', '')
                if not page_url:
                    continue
                if page_url.startswith('/'):
                    page_url = 'https://tradingeconomics.com' + page_url

                try:
                    time.sleep(self.rate_limit_seconds)
                    page_resp = requests.get(page_url, headers=HEADERS, timeout=30)
                    page_resp.raise_for_status()
                    page_items = self._parse_calendar_table(page_resp.text)
                    all_items.extend(page_items)
                    logger.info(
                        f"[trading_economics] Backfill page: {len(page_items)} events"
                    )
                except requests.exceptions.RequestException as e:
                    logger.warning(
                        f"[trading_economics] Backfill page request failed: {e}"
                    )
                except Exception as e:
                    logger.warning(
                        f"[trading_economics] Backfill page parse error: {e}"
                    )
        except requests.exceptions.RequestException as e:
            logger.error(f"[trading_economics] Backfill request failed: {e}")
        except Exception as e:
            logger.error(f"[trading_economics] Backfill failed: {e}")
        return all_items
