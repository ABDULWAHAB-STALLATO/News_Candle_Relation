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
