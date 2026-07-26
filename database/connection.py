from sqlalchemy import create_engine, text
from sqlalchemy.pool import QueuePool
from config import Config

_engine = None


def get_engine():
    global _engine
    if _engine is None:
        _engine = create_engine(
            Config.DB_URL,
            poolclass=QueuePool,
            pool_size=10,
            max_overflow=20,
            pool_recycle=3600,
            pool_pre_ping=True,
            connect_args={
                "connect_timeout": 5,
                "read_timeout": 10,
                "charset": "utf8mb4",
            },
        )
    return _engine


def execute_query(sql, params=None, fetch=True):
    engine = get_engine()
    with engine.connect() as conn:
        result = conn.execute(text(sql), params or {})
        if fetch:
            return [dict(row._mapping) for row in result]
        conn.commit()
        return result.rowcount


def execute_many(sql, params_list):
    engine = get_engine()
    with engine.connect() as conn:
        conn.execute(text(sql), params_list)
        conn.commit()


def close_engine():
    global _engine
    if _engine:
        _engine.dispose()
        _engine = None
