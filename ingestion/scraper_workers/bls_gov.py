import logging
import requests
from datetime import datetime
from ingestion.base_worker import BaseWorker, RawNewsItem

logger = logging.getLogger(__name__)

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
                  '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Content-Type': 'application/json',
    'Accept': 'application/json',
}

BLS_API_URL = 'https://api.bls.gov/publicAPI/v2/timeseries/data/'

SERIES_CONFIG = {
    'CES0000000001': {
        'title': 'Total Nonfarm Employment',
        'unit': 'Thousands of Persons',
        'category': 'Employment',
    },
    'LNS14000000': {
        'title': 'Unemployment Rate',
        'unit': 'Percent',
        'category': 'Employment',
    },
    'CUSR0000SA0': {
        'title': 'Consumer Price Index for All Urban Consumers (CPI-U)',
        'unit': 'Index 1982-84=100',
        'category': 'Prices',
    },
}

MONTH_MAP = {
    'M01': 1, 'M02': 2, 'M03': 3, 'M04': 4,
    'M05': 5, 'M06': 6, 'M07': 7, 'M08': 8,
    'M09': 9, 'M10': 10, 'M11': 11, 'M12': 12,
}

MONTH_NAMES = {
    1: 'January', 2: 'February', 3: 'March', 4: 'April',
    5: 'May', 6: 'June', 7: 'July', 8: 'August',
    9: 'September', 10: 'October', 11: 'November', 12: 'December',
}


class BLSWorker(BaseWorker):
    name = 'bls_gov'
    source_name = 'BLS'
    schedule_minutes = 120
    backfill_priority = 6
    rate_limit_seconds = 6

    def _parse_series_id(self, series_id):
        period = ''
        year = 0
        if len(series_id) > 12:
            period = series_id[11:14]
            year_str = series_id[3:7] if series_id[0] == 'C' else series_id[7:11]
            try:
                year = int(year_str)
            except ValueError:
                pass
        return period, year

    def _build_items(self, api_response):
        results = []
        try:
            status = api_response.get('status', '')
            if status != 'REQUEST_SUCCEEDED':
                logger.warning(
                    f"[bls_gov] API status: {status} - "
                    f"message: {api_response.get('message', [])}"
                )

            for series in api_response.get('series', []):
                series_id = series.get('seriesID', '')
                config = SERIES_CONFIG.get(series_id, {})
                title = config.get('title', series_id)
                unit = config.get('unit', '')
                category = config.get('category', '')

                for entry in series.get('data', []):
                    period_code = entry.get('period', '')
                    year_str = entry.get('year', '')
                    value_str = entry.get('value', '')
                    footnotes = entry.get('footnotes', [])

                    if not period_code or period_code.startswith('S'):
                        continue

                    month = MONTH_MAP.get(period_code)
                    if not month or not year_str:
                        continue

                    try:
                        year = int(year_str)
                    except ValueError:
                        continue

                    try:
                        pub_dt = datetime(year, month, 15)
                    except ValueError:
                        pub_dt = datetime.utcnow()

                    try:
                        value = float(value_str)
                    except (ValueError, TypeError):
                        value = None

                    month_name = MONTH_NAMES.get(month, period_code)
                    display_title = f"{title} ({month_name} {year})"

                    content_parts = [
                        f"Series: {series_id}",
                        f"Indicator: {title}",
                        f"Period: {month_name} {year}",
                        f"Value: {value_str} {unit}" if value is not None
                        else f"Value: Not Available",
                    ]

                    seasonal = entry.get('seasonal', '')
                    if seasonal:
                        content_parts.append(f"Seasonal Adjustment: {seasonal}")

                    for fn in footnotes:
                        text = fn.get('text', '')
                        if text:
                            content_parts.append(f"Note: {text}")

                    footnotes_str = '_'.join(
                        fn.get('code', '') for fn in footnotes
                    )
                    guid = f"bls_{series_id}_{year}_{period_code}_{footnotes_str}".replace(
                        ' ', '_'
                    ).lower()

                    results.append(RawNewsItem(
                        title=display_title,
                        content='\n'.join(content_parts),
                        summary=f"{title}: {value_str} {unit} ({month_name} {year})",
                        published_at=pub_dt,
                        source_url='https://www.bls.gov/',
                        source_guid=guid,
                        raw_metadata={
                            'series_id': series_id,
                            'period': period_code,
                            'year': year_str,
                            'value': value_str,
                            'unit': unit,
                            'category': category,
                            'seasonal': seasonal,
                            'footnotes': [
                                fn.get('text', '') for fn in footnotes
                            ],
                        },
                    ))
        except Exception as e:
            logger.error(f"[bls_gov] Failed to build items: {e}")
        return results

    def _fetch_series(self, series_ids, start_year, end_year):
        try:
            payload = {
                'seriesid': series_ids,
                'startyear': str(start_year),
                'endyear': str(end_year),
            }
            resp = requests.post(
                BLS_API_URL,
                json=payload,
                headers=HEADERS,
                timeout=30,
            )
            resp.raise_for_status()
            return resp.json()
        except requests.exceptions.RequestException as e:
            logger.error(f"[bls_gov] API request failed: {e}")
            return {}
        except Exception as e:
            logger.error(f"[bls_gov] API parse failed: {e}")
            return {}

    def fetch(self):
        all_items = []
        try:
            now = datetime.utcnow()
            start_year = now.year - 1
            end_year = now.year

            api_resp = self._fetch_series(
                list(SERIES_CONFIG.keys()), start_year, end_year
            )
            if api_resp:
                all_items = self._build_items(api_resp)
            logger.info(f"[bls_gov] Fetched {len(all_items)} items")
        except Exception as e:
            logger.error(f"[bls_gov] Fetch failed: {e}")
        return all_items

    def backfill(self, start_date, end_date):
        all_items = []
        try:
            start_year = start_date.year
            end_year = end_date.year

            for chunk_start in range(start_year, end_year + 1, 10):
                chunk_end = min(chunk_start + 9, end_year)

                api_resp = self._fetch_series(
                    list(SERIES_CONFIG.keys()), chunk_start, chunk_end
                )
                if api_resp:
                    items = self._build_items(api_resp)
                    filtered = [
                        item for item in items
                        if item.published_at
                        and start_date <= item.published_at <= end_date
                    ]
                    all_items.extend(filtered)
                    logger.info(
                        f"[bls_gov] Backfill {chunk_start}-{chunk_end}: "
                        f"{len(filtered)} items"
                    )
                else:
                    logger.warning(
                        f"[bls_gov] No data for {chunk_start}-{chunk_end}"
                    )
        except Exception as e:
            logger.error(f"[bls_gov] Backfill failed: {e}")
        return all_items
