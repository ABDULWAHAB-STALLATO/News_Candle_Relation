from database.connection import execute_query


def get_all():
    return execute_query(
        "SELECT id, name, color, icon FROM news_categories ORDER BY name"
    )


def get_by_name(name):
    rows = execute_query(
        "SELECT id, name, color, icon FROM news_categories WHERE name = :name",
        {'name': name}
    )
    return rows[0] if rows else None


def get_id_by_name(name):
    row = get_by_name(name)
    return row['id'] if row else None
