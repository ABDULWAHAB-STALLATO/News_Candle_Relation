from datetime import datetime
from database.connection import execute_query


def get_all():
    return execute_query(
        "SELECT id, name, source_type, url, reliability, is_active, last_fetched_at "
        "FROM news_sources ORDER BY name"
    )


def get_by_name(name):
    rows = execute_query(
        "SELECT id, name, source_type FROM news_sources WHERE name = :name",
        {'name': name}
    )
    return rows[0] if rows else None


def get_id_by_name(name):
    row = get_by_name(name)
    return row['id'] if row else None


def update_last_fetched(source_id):
    execute_query(
        "UPDATE news_sources SET last_fetched_at = :now WHERE id = :id",
        {'now': datetime.utcnow(), 'id': source_id},
        fetch=False,
    )
