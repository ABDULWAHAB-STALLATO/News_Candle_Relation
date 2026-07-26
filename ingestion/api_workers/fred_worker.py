import logging
from datetime import datetime
from ingestion.base_worker import BaseWorker, RawNewsItem
from config import Config

logger = logging.getLogger(__name__)


class FREDWorker(BaseWorker):
    name = 'fred_worker'
    source_name = 'FRED API'
    schedule_minutes = 60
    backfill_priority = 1
    rate_limit_seconds = 1

    FRED_SERIES = {
        'DFF': {
            'title': 'Federal Funds Effective Rate',
            'category': 'Interest Rate',
            'asset': 'both',
        },
        'CPIAUCSL': {
            'title': 'Consumer Price Index for All Urban Consumers',
            'category': 'CPI',
            'asset': 'both',
        },
        'UNRATE': {
            'title': 'Unemployment Rate',
            'category': 'Employment',
            'asset': 'both',
        },
        'PAYEMS': {
            'title': 'Total Nonfarm Payrolls',
            'category': 'Employment',
            'asset': 'both',
        },
        'GDP': {
            'title': 'Gross Domestic Product',
            'category': 'GDP',
            'asset': 'both',
        },
        'T10Y2Y': {
            'title': '10-Year minus 2-Year Treasury Yield Spread',
            'category': 'Yield',
            'asset': 'both',
        },
        'DGS10': {
            'title': '10-Year Treasury Constant Maturity Rate',
            'category': 'Yield',
            'asset': 'both',
        },
        'DGS2': {
            'title': '2-Year Treasury Constant Maturity Rate',
            'category': 'Yield',
            'asset': 'both',
        },
        'UMCSENT': {
            'title': 'University of Michigan Consumer Sentiment',
            'category': 'Consumer',
            'asset': 'nasdaq',
        },
        'HOUST': {
            'title': 'Housing Starts',
            'category': 'Housing',
            'asset': 'both',
        },
        'RSAFS': {
            'title': 'Advance Retail Sales',
            'category': 'Retail Sales',
            'asset': 'both',
        },
        'ICSA': {
            'title': 'Initial Jobless Claims',
            'category': 'Jobless Claims',
            'asset': 'both',
        },
        'FEDFUNDS': {
            'title': 'Federal Funds Effective Rate',
            'category': 'Interest Rate',
            'asset': 'both',
        },
        'DPCETRIM158SFRBCLE': {
            'title': 'Core PCE Price Index',
            'category': 'Inflation',
            'asset': 'both',
        },
    }

    def _make_title(self, series_id, value, date_str):
        meta = self.FRED_SERIES.get(series_id, {})
        readable = meta.get('title', series_id)
        return f"USD: {readable} = {value}% ({date_str})"

    def fetch(self):
        import requests as req

        items = []
        for series_id, meta in self.FRED_SERIES.items():
            try:
                url = "https://api.stlouisfed.org/fred/series/observations"
                params = {
                    'series_id': series_id,
                    'api_key': Config.FRED_API_KEY,
                    'file_type': 'json',
                    'sort_order': 'desc',
                    'limit': 5,
                }

                resp = req.get(url, params=params, timeout=15)
                resp.raise_for_status()
                data = resp.json()

                for obs in data.get('observations', []):
                    if obs['value'] == '.':
                        continue

                    dt = datetime.strptime(obs['date'], '%Y-%m-%d')
                    value = obs['value']
                    readable = meta.get('title', series_id)

                    items.append(RawNewsItem(
                        title=f"USD: {readable} = {value}",
                        content=f"FRED economic data: {readable} = {value} as of {obs['date']}",
                        published_at=dt,
                        source_url=f"https://fred.stlouisfed.org/series/{series_id}",
                        source_guid=f"fred_{series_id}_{obs['date']}",
                        raw_metadata={'series_id': series_id, 'value': value},
                    ))
            except Exception as e:
                logger.warning(f"FRED: Error fetching {series_id}: {e}")
                continue

        return items

    def backfill(self, start_date, end_date):
        import requests as req

        items = []
        for series_id, meta in self.FRED_SERIES.items():
            try:
                url = "https://api.stlouisfed.org/fred/series/observations"
                params = {
                    'series_id': series_id,
                    'api_key': Config.FRED_API_KEY,
                    'file_type': 'json',
                    'observation_start': start_date.strftime('%Y-%m-%d'),
                    'observation_end': end_date.strftime('%Y-%m-%d'),
                }

                resp = req.get(url, params=params, timeout=30)
                resp.raise_for_status()
                data = resp.json()

                for obs in data.get('observations', []):
                    if obs['value'] == '.':
                        continue

                    dt = datetime.strptime(obs['date'], '%Y-%m-%d')
                    value = obs['value']
                    readable = meta.get('title', series_id)

                    items.append(RawNewsItem(
                        title=f"USD: {readable} = {value}",
                        content=f"FRED economic data: {readable} = {value} as of {obs['date']}",
                        published_at=dt,
                        source_url=f"https://fred.stlouisfed.org/series/{series_id}",
                        source_guid=f"fred_{series_id}_{obs['date']}",
                        raw_metadata={'series_id': series_id, 'value': value},
                    ))
            except Exception as e:
                logger.warning(f"FRED backfill: Error fetching {series_id}: {e}")
                continue

        return items
