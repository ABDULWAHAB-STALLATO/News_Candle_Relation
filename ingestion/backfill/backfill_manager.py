import time
import logging
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)


class BackfillManager:
    BACKFILL_START = datetime(2022, 1, 1)

    def __init__(self):
        self.workers = self._load_workers()

    def _load_workers(self):
        from ingestion.api_workers.fred_worker import FREDWorker
        from ingestion.api_workers.newsapi_worker import NewsAPIWorker
        from ingestion.api_workers.twelvedata_worker import TwelveDataWorker
        from ingestion.api_workers.alphavantage_worker import AlphaVantageWorker
        from ingestion.api_workers.gnews_worker import GNewsWorker
        from ingestion.api_workers.forex_factory_api_worker import ForexFactoryAPIWorker
        from ingestion.scraper_workers.investing_com import InvestingComWorker
        from ingestion.scraper_workers.forex_factory import ForexFactoryWorker
        from ingestion.scraper_workers.federal_reserve import FederalReserveWorker
        from ingestion.scraper_workers.trading_economics import TradingEconomicsWorker
        from ingestion.scraper_workers.bls_gov import BLSWorker
        from ingestion.scraper_workers.bea_gov import BEAWorker
        from ingestion.scraper_workers.census_gov import CensusGovWorker
        from ingestion.scraper_workers.ism_world import ISMWorker
        from ingestion.scraper_workers.treasury_gov import TreasuryGovWorker
        from ingestion.rss_workers.forexlive_rss import ForexLiveRSSWorker
        from ingestion.rss_workers.livequawk_rss import LiveSquawkRSSWorker
        from ingestion.twitter_workers.twitter_worker import TwitterWorker

        workers = [
            FREDWorker(),
            ForexFactoryAPIWorker(),
            InvestingComWorker(),
            ForexFactoryWorker(),
            FederalReserveWorker(),
            BLSWorker(),
            BEAWorker(),
            TradingEconomicsWorker(),
            TwelveDataWorker(),
            ISMWorker(),
            CensusGovWorker(),
            TreasuryGovWorker(),
            NewsAPIWorker(),
            AlphaVantageWorker(),
            GNewsWorker(),
            ForexLiveRSSWorker(),
            LiveSquawkRSSWorker(),
            TwitterWorker(),
        ]

        return sorted(workers, key=lambda w: w.backfill_priority)

    def run_full_backfill(self, start_date=None, end_date=None):
        start = start_date or self.BACKFILL_START
        end = end_date or datetime.utcnow()

        logger.info(f"Starting backfill from {start.date()} to {end.date()}")

        for worker in self.workers:
            if not worker.is_active:
                logger.info(f"[{worker.name}] Skipped (inactive)")
                continue

            try:
                count = worker.run_backfill(start, end)
                logger.info(f"[{worker.name}] Backfill complete: {count} items stored")
            except Exception as e:
                logger.error(f"[{worker.name}] Backfill failed: {e}")

            time.sleep(2)

    def run_source_backfill(self, worker_name, start_date=None, end_date=None):
        start = start_date or self.BACKFILL_START
        end = end_date or datetime.utcnow()

        worker = None
        for w in self.workers:
            if w.name == worker_name:
                worker = w
                break

        if not worker:
            logger.error(f"Worker '{worker_name}' not found")
            return 0

        logger.info(f"Backfilling {worker.name} from {start.date()} to {end.date()}")

        try:
            count = worker.run_backfill(start, end)
            logger.info(f"[{worker.name}] Backfill complete: {count} items stored")
            return count
        except Exception as e:
            logger.error(f"[{worker.name}] Backfill failed: {e}")
            return 0

    def get_status(self):
        status = {}
        for worker in self.workers:
            status[worker.name] = {
                'active': worker.is_active,
                'priority': worker.backfill_priority,
                'schedule_minutes': worker.schedule_minutes,
                'source_name': worker.source_name,
            }
        return status
