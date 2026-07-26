import time
import logging
import requests
from datetime import datetime
from bs4 import BeautifulSoup
from ingestion.base_worker import BaseWorker, RawNewsItem

logger = logging.getLogger(__name__)

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
                  '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.5',
}

FOMC_URL = 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'
SPEECHES_URL = 'https://www.federalreserve.gov/newsevents/speeches.htm'
BASE_URL = 'https://www.federalreserve.gov'


class FederalReserveWorker(BaseWorker):
    name = 'federal_reserve'
    source_name = 'Federal Reserve'
    schedule_minutes = 60
    backfill_priority = 5
    rate_limit_seconds = 5

    def _scrape_fomc(self):
        items = []
        try:
            resp = requests.get(FOMC_URL, headers=HEADERS, timeout=30)
            resp.raise_for_status()
            soup = BeautifulSoup(resp.text, 'html.parser')

            panels = soup.select('div.panel, div.card, section.fomc')
            if not panels:
                panels = [soup]

            for panel in panels:
                headings = panel.select('h2, h3, h4, div.panel-title')
                for heading in headings:
                    heading_text = heading.get_text(strip=True)
                    if not heading_text:
                        continue

                    date_str = ''
                    statement_url = ''
                    minutes_url = ''

                    links = heading.find_all('a', href=True)
                    for link in links:
                        href = link.get('href', '')
                        link_text = link.get_text(strip=True).lower()
                        if 'statement' in link_text or 'pdf' in href.lower():
                            if href.startswith('/'):
                                statement_url = BASE_URL + href
                            elif href.startswith('http'):
                                statement_url = href
                        if 'minutes' in link_text:
                            if href.startswith('/'):
                                minutes_url = BASE_URL + href
                            elif href.startswith('http'):
                                minutes_url = href

                    content_parts = [f"FOMC: {heading_text}"]

                    pub_dt = datetime.utcnow()
                    import re
                    date_match = re.search(
                        r'(January|February|March|April|May|June|July|August|'
                        r'September|October|November|December)\s+\d{1,2}(?:\s*[-–]\s*\d{1,2})?,?\s*\d{4}',
                        heading_text
                    )
                    if date_match:
                        date_part = date_match.group(0)
                        try:
                            clean = date_part.replace('–', '-').strip()
                            if '-' in clean.split(',')[0].split()[-1]:
                                start_day = re.search(r'(\d{1,2})\s*[-–]', clean)
                                month = re.search(
                                    r'(January|February|March|April|May|June|July|'
                                    r'August|September|October|November|December)', clean
                                )
                                year = re.search(r'(\d{4})', clean)
                                if start_day and month and year:
                                    clean = f"{month.group(0)} {start_day.group(1)}, {year.group(1)}"
                            pub_dt = datetime.strptime(clean, '%B %d, %Y')
                        except ValueError:
                            try:
                                pub_dt = datetime.strptime(date_part, '%B %d, %Y')
                            except ValueError:
                                pub_dt = datetime.utcnow()

                    if statement_url:
                        content_parts.append(f"Statement: {statement_url}")
                    if minutes_url:
                        content_parts.append(f"Minutes: {minutes_url}")

                    guid = f"federal_reserve_fomc_{heading_text[:80]}".replace(
                        ' ', '_'
                    ).lower()

                    items.append(RawNewsItem(
                        title=f"FOMC - {heading_text}",
                        content='\n'.join(content_parts),
                        summary=f"FOMC: {heading_text}",
                        published_at=pub_dt,
                        source_url=statement_url or FOMC_URL,
                        source_guid=guid,
                        raw_metadata={
                            'type': 'fomc',
                            'statement_url': statement_url,
                            'minutes_url': minutes_url,
                        },
                    ))

            event_divs = soup.select('div.fomc-event, div.event')
            for event_div in event_divs:
                title_el = event_div.select_one('strong, b, h3, h4')
                title = title_el.get_text(strip=True) if title_el else ''
                if not title or title in [i.title for i in items]:
                    continue

                date_el = event_div.select_one('span.date, time, p')
                date_text = date_el.get_text(strip=True) if date_el else ''

                link_el = event_div.select_one('a[href]')
                link_url = ''
                if link_el:
                    href = link_el.get('href', '')
                    if href.startswith('/'):
                        link_url = BASE_URL + href
                    elif href.startswith('http'):
                        link_url = href

                pub_dt = datetime.utcnow()
                if date_text:
                    import re
                    dm = re.search(
                        r'(January|February|March|April|May|June|July|August|'
                        r'September|October|November|December)\s+\d{1,2},?\s*\d{4}',
                        date_text
                    )
                    if dm:
                        try:
                            pub_dt = datetime.strptime(dm.group(0), '%B %d, %Y')
                        except ValueError:
                            pass

                guid = f"federal_reserve_fomc_{title[:60]}_{date_text[:20]}".replace(
                    ' ', '_'
                ).lower()

                items.append(RawNewsItem(
                    title=f"FOMC - {title}",
                    content=f"Event: {title}\nDate: {date_text}",
                    summary=f"FOMC: {title}",
                    published_at=pub_dt,
                    source_url=link_url or FOMC_URL,
                    source_guid=guid,
                    raw_metadata={'type': 'fomc_event', 'date_text': date_text},
                ))

        except requests.exceptions.RequestException as e:
            logger.error(f"[federal_reserve] FOMC request failed: {e}")
        except Exception as e:
            logger.error(f"[federal_reserve] FOMC scrape failed: {e}")
        return items

    def _scrape_speeches(self):
        items = []
        try:
            resp = requests.get(SPEECHES_URL, headers=HEADERS, timeout=30)
            resp.raise_for_status()
            soup = BeautifulSoup(resp.text, 'html.parser')

            speech_items = soup.select(
                'div.news__item, div.event-item, li.speech, '
                'div.row.event, article'
            )
            if not speech_items:
                speech_items = soup.select('div.content a[href*="speeches"]')

            for item_el in speech_items:
                title_el = item_el.select_one(
                    'h3 a, h4 a, a.title, a.news__title, a.event-title, '
                    'a[href*="speeches"], h3, h4, strong'
                )
                title = ''
                link_url = ''
                if title_el:
                    title = title_el.get_text(strip=True)
                    if title_el.name == 'a':
                        href = title_el.get('href', '')
                        if href.startswith('/'):
                            link_url = BASE_URL + href
                        elif href.startswith('http'):
                            link_url = href

                if not title:
                    continue

                date_el = item_el.select_one(
                    'span.news__date, span.date, time, '
                    'p.date, div.date, span.event-date'
                )
                date_text = date_el.get_text(strip=True) if date_el else ''

                speaker_el = item_el.select_one(
                    'span.speaker, span.news__speaker, p.speaker'
                )
                speaker = speaker_el.get_text(strip=True) if speaker_el else ''

                pub_dt = datetime.utcnow()
                if date_text:
                    import re
                    dm = re.search(
                        r'(January|February|March|April|May|June|July|August|'
                        r'September|October|November|December)\s+\d{1,2},?\s*\d{4}',
                        date_text
                    )
                    if dm:
                        try:
                            pub_dt = datetime.strptime(dm.group(0), '%B %d, %Y')
                        except ValueError:
                            pass

                content_parts = [f"Speech: {title}"]
                if speaker:
                    content_parts.append(f"Speaker: {speaker}")
                if date_text:
                    content_parts.append(f"Date: {date_text}")
                if link_url:
                    content_parts.append(f"URL: {link_url}")

                guid = f"federal_reserve_speech_{title[:60]}".replace(
                    ' ', '_'
                ).lower()

                items.append(RawNewsItem(
                    title=f"Speech - {title}" if speaker else title,
                    content='\n'.join(content_parts),
                    summary=f"{speaker}: {title}" if speaker else title,
                    published_at=pub_dt,
                    source_url=link_url or SPEECHES_URL,
                    source_guid=guid,
                    raw_metadata={
                        'type': 'speech',
                        'speaker': speaker,
                        'date_text': date_text,
                    },
                ))

        except requests.exceptions.RequestException as e:
            logger.error(f"[federal_reserve] Speeches request failed: {e}")
        except Exception as e:
            logger.error(f"[federal_reserve] Speeches scrape failed: {e}")
        return items

    def fetch(self):
        all_items = []
        try:
            all_items.extend(self._scrape_fomc())
            time.sleep(self.rate_limit_seconds)
            all_items.extend(self._scrape_speeches())
            logger.info(f"[federal_reserve] Fetched {len(all_items)} items total")
        except Exception as e:
            logger.error(f"[federal_reserve] Fetch failed: {e}")
        return all_items

    def backfill(self, start_date, end_date):
        all_items = []
        try:
            year = start_date.year
            while year <= end_date.year:
                year_url = f"https://www.federalreserve.gov/monetarypolicy/fomccalendars{year}.htm"
                try:
                    resp = requests.get(year_url, headers=HEADERS, timeout=30)
                    if resp.status_code == 200:
                        soup = BeautifulSoup(resp.text, 'html.parser')
                        panels = soup.select('div.panel, div.card, section.fomc')
                        if not panels:
                            panels = [soup]

                        for panel in panels:
                            headings = panel.select('h2, h3, h4')
                            for heading in headings:
                                heading_text = heading.get_text(strip=True)
                                if not heading_text:
                                    continue

                                import re
                                dm = re.search(
                                    r'(January|February|March|April|May|June|July|August|'
                                    r'September|October|November|December)\s+\d{1,2},?\s*\d{4}',
                                    heading_text
                                )
                                if dm:
                                    try:
                                        pub_dt = datetime.strptime(dm.group(0), '%B %d, %Y')
                                        if not (start_date <= pub_dt <= end_date):
                                            continue
                                    except ValueError:
                                        pass

                                link_el = heading.select_one('a[href]')
                                link_url = ''
                                if link_el:
                                    href = link_el.get('href', '')
                                    if href.startswith('/'):
                                        link_url = BASE_URL + href
                                    elif href.startswith('http'):
                                        link_url = href

                                guid = f"federal_reserve_fomc_{heading_text[:80]}_{year}".replace(
                                    ' ', '_'
                                ).lower()

                                all_items.append(RawNewsItem(
                                    title=f"FOMC - {heading_text}",
                                    content=f"FOMC: {heading_text}",
                                    summary=f"FOMC: {heading_text}",
                                    published_at=pub_dt if dm else datetime(year, 1, 1),
                                    source_url=link_url or year_url,
                                    source_guid=guid,
                                    raw_metadata={'type': 'fomc', 'year': year},
                                ))
                except requests.exceptions.RequestException as e:
                    logger.warning(
                        f"[federal_reserve] Year {year} request failed: {e}"
                    )
                except Exception as e:
                    logger.warning(
                        f"[federal_reserve] Year {year} parse failed: {e}"
                    )

                time.sleep(self.rate_limit_seconds)
                year += 1

            speech_page = 0
            max_pages = 20
            while speech_page < max_pages:
                if speech_page == 0:
                    url = SPEECHES_URL
                else:
                    url = f"{SPEECHES_URL}?page={speech_page}"

                try:
                    resp = requests.get(url, headers=HEADERS, timeout=30)
                    if resp.status_code != 200:
                        break

                    soup = BeautifulSoup(resp.text, 'html.parser')
                    speech_els = soup.select(
                        'div.news__item, div.event-item, article'
                    )
                    if not speech_els:
                        break

                    found_older = False
                    for el in speech_els:
                        date_el = el.select_one(
                            'span.news__date, span.date, time'
                        )
                        date_text = date_el.get_text(strip=True) if date_el else ''
                        import re
                        dm = re.search(
                            r'(January|February|March|April|May|June|July|August|'
                            r'September|October|November|December)\s+\d{1,2},?\s*\d{4}',
                            date_text
                        )
                        if dm:
                            try:
                                pub_dt = datetime.strptime(dm.group(0), '%B %d, %Y')
                                if pub_dt < start_date:
                                    found_older = True
                                    break
                                if pub_dt > end_date:
                                    continue
                            except ValueError:
                                pass

                        title_el = el.select_one('a[href], h3, h4')
                        if not title_el:
                            continue
                        title = title_el.get_text(strip=True)
                        if not title:
                            continue

                        link_url = ''
                        if title_el.name == 'a':
                            href = title_el.get('href', '')
                            if href.startswith('/'):
                                link_url = BASE_URL + href
                            elif href.startswith('http'):
                                link_url = href

                        speaker_el = el.select_one('span.speaker, span.news__speaker')
                        speaker = speaker_el.get_text(strip=True) if speaker_el else ''

                        pub_dt_val = pub_dt if dm else datetime.utcnow()
                        content_parts = [f"Speech: {title}"]
                        if speaker:
                            content_parts.append(f"Speaker: {speaker}")

                        guid = f"federal_reserve_speech_{title[:60]}".replace(
                            ' ', '_'
                        ).lower()

                        all_items.append(RawNewsItem(
                            title=f"Speech - {title}" if speaker else title,
                            content='\n'.join(content_parts),
                            summary=f"{speaker}: {title}" if speaker else title,
                            published_at=pub_dt_val,
                            source_url=link_url or SPEECHES_URL,
                            source_guid=guid,
                            raw_metadata={
                                'type': 'speech',
                                'speaker': speaker,
                                'date_text': date_text,
                            },
                        ))

                    if found_older:
                        break

                    speech_page += 1
                    time.sleep(self.rate_limit_seconds)
                except requests.exceptions.RequestException as e:
                    logger.warning(
                        f"[federal_reserve] Speeches page {speech_page} failed: {e}"
                    )
                    break
                except Exception as e:
                    logger.warning(
                        f"[federal_reserve] Speeches page {speech_page} parse failed: {e}"
                    )
                    break

            logger.info(f"[federal_reserve] Backfill: {len(all_items)} items total")
        except Exception as e:
            logger.error(f"[federal_reserve] Backfill failed: {e}")
        return all_items
