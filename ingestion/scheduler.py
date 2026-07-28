import logging
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger

logger = logging.getLogger(__name__)

scheduler = BackgroundScheduler()

_worker_registry = {}


def register_worker(worker_instance):
    _worker_registry[worker_instance.name] = worker_instance


def _run_worker(name):
    worker = _worker_registry.get(name)
    if worker and worker.is_active:
        try:
            worker.run()
        except Exception as e:
            logger.error(f"Scheduler error for {name}: {e}")


def start_scheduler():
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
        NewsAPIWorker(),
        TwelveDataWorker(),
        AlphaVantageWorker(),
        GNewsWorker(),
        InvestingComWorker(),
        # ForexFactoryWorker disabled - ForexFactoryAPIWorker covers same data more reliably
        # ForexFactoryWorker(),
        FederalReserveWorker(),
        TradingEconomicsWorker(),
        BLSWorker(),
        BEAWorker(),
        CensusGovWorker(),
        ISMWorker(),
        TreasuryGovWorker(),
        ForexLiveRSSWorker(),
        LiveSquawkRSSWorker(),
        TwitterWorker(),
    ]

    for w in workers:
        register_worker(w)
        scheduler.add_job(
            _run_worker,
            trigger=IntervalTrigger(minutes=w.schedule_minutes),
            args=[w.name],
            id=f"worker_{w.name}",
            name=f"Worker: {w.name}",
            replace_existing=True,
            max_instances=1,
        )
        logger.info(f"Scheduled {w.name} every {w.schedule_minutes}m")

    scheduler.start()
    logger.info("Scheduler started")


def stop_scheduler():
    if scheduler.running:
        scheduler.shutdown(wait=False)
        logger.info("Scheduler stopped")


def get_worker(name):
    return _worker_registry.get(name)


def get_all_workers():
    return dict(_worker_registry)
