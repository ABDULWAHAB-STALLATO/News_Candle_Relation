import os
from urllib.parse import quote_plus
from dotenv import load_dotenv

load_dotenv()


class Config:
    SECRET_KEY = os.getenv('FLASK_SECRET_KEY', 'dev-secret-change-me')
    DEBUG = os.getenv('FLASK_ENV', 'development') == 'development'

    DB_HOST = os.getenv('DB_HOST', 'localhost')
    DB_PORT = int(os.getenv('DB_PORT', 3306))
    DB_USER = os.getenv('DB_USER', 'root')
    DB_PASSWORD = os.getenv('DB_PASSWORD', '')
    DB_NAME = os.getenv('DB_NAME', 'news_candle_relation')
    DB_URL = (
        f"mysql+pymysql://{DB_USER}:{quote_plus(DB_PASSWORD)}@{DB_HOST}:{DB_PORT}/{DB_NAME}"
        f"?charset=utf8mb4"
    )

    FRED_API_KEY = os.getenv('FRED_API_KEY', '')
    NEWSAPI_KEY = os.getenv('NEWSAPI_KEY', '')
    GNEWS_API_KEY = os.getenv('GNEWS_API_KEY', '')
    ALPHAVANTAGE_KEY = os.getenv('ALPHAVANTAGE_KEY', '')
    TWELVEDATA_KEY = os.getenv('TWELVEDATA_KEY', '')
    OPENAI_API_KEY = os.getenv('OPENAI_API_KEY', '')
    TWITTER_BEARER_TOKEN = os.getenv('TWITTER_BEARER_TOKEN', '')

    SOCKETIO_ASYNC_MODE = os.getenv('SOCKETIO_ASYNC_MODE', 'threading')

    EXPORTS_DIR = os.path.join(os.path.dirname(__file__), 'data', 'exports')
    INPUT_DIR = os.path.join(os.path.dirname(__file__), 'data', 'input')

    # MT5 data is stored in broker/server time; this is the offset from UTC
    # (e.g. 3 = broker clock is UTC+3). Intraday exports are converted to UTC.
    BROKER_UTC_OFFSET = int(os.getenv('BROKER_UTC_OFFSET', 3))

    # Cap small timeframe exports (1m, 5m, 15m) to the last N months to keep
    # browser downloads small. 0 = full history.
    SMALL_TF_MAX_MONTHS = int(os.getenv('SMALL_TF_MAX_MONTHS', 12))
