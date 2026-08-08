"""
Database initialization script.
Creates the news_candle_relation database, runs schema.sql, and applies partitions.

Usage:
    python setup_db.py              # Full setup (schema + partitions)
    python setup_db.py --schema     # Schema only (no partitions)
    python setup_db.py --check      # Just check if DB is healthy
"""

import sys
import os
import argparse
import pymysql
from config import Config


def get_connection(database=None):
    return pymysql.connect(
        host=Config.DB_HOST,
        port=Config.DB_PORT,
        user=Config.DB_USER,
        password=Config.DB_PASSWORD,
        database=database,
        charset='utf8mb4',
        autocommit=True,
    )


def run_sql_file(conn, filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        sql = f.read()

    cursor = conn.cursor()
    for statement in sql.split(';'):
        stmt = statement.strip()
        if not stmt or stmt.startswith('--'):
            continue
        try:
            cursor.execute(stmt)
        except pymysql.err.ProgrammingError as e:
            if 'Duplicate' in str(e) or 'already exists' in str(e):
                continue
            raise
    cursor.close()


def check_database():
    print("Checking database connection...")
    try:
        conn = get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT VERSION()")
        version = cursor.fetchone()[0]
        print(f"  MySQL version: {version}")

        cursor.execute("SHOW DATABASES LIKE %s", (Config.DB_NAME,))
        if cursor.fetchone():
            print(f"  Database '{Config.DB_NAME}' exists")
        else:
            print(f"  Database '{Config.DB_NAME}' NOT found")
            cursor.close()
            conn.close()
            return False

        cursor.execute("USE %s" % Config.DB_NAME)
        cursor.execute("SHOW TABLES")
        tables = [row[0] for row in cursor.fetchall()]
        print(f"  Tables: {', '.join(tables)}")

        for table in ['news', 'news_categories', 'news_sources']:
            if table in tables:
                cursor.execute(f"SELECT COUNT(*) FROM {table}")
                count = cursor.fetchone()[0]
                print(f"    {table}: {count} rows")

        cursor.close()
        conn.close()
        print("Database check passed.")
        return True
    except Exception as e:
        print(f"Database check failed: {e}")
        return False


def init_database(apply_partitions=True):
    schema_path = os.path.join(os.path.dirname(__file__), 'database', 'schema.sql')
    migrations_dir = os.path.join(os.path.dirname(__file__), 'database', 'migrations')

    print(f"Connecting to MySQL at {Config.DB_HOST}:{Config.DB_PORT}...")

    conn = get_connection()
    print("Connected.")

    print(f"Running schema from {schema_path}...")
    run_sql_file(conn, schema_path)
    print("Schema applied successfully.")

    if os.path.isdir(migrations_dir):
        for fname in sorted(os.listdir(migrations_dir)):
            if not fname.endswith('.sql'):
                continue
            if not apply_partitions and 'partition' in fname:
                continue
            fpath = os.path.join(migrations_dir, fname)
            print(f"Applying migration {fname}...")
            try:
                run_sql_file(conn, fpath)
                print(f"  {fname} applied.")
            except Exception as e:
                print(f"  {fname} warning (may already exist): {e}")

    conn.close()
    print(f"\nDatabase '{Config.DB_NAME}' is ready.")
    print(f"  User: {Config.DB_USER}")
    print(f"  Host: {Config.DB_HOST}:{Config.DB_PORT}")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Initialize the news_candle_relation database')
    parser.add_argument('--schema', action='store_true', help='Apply schema only (skip partitions)')
    parser.add_argument('--check', action='store_true', help='Check database health')
    args = parser.parse_args()

    if args.check:
        ok = check_database()
        sys.exit(0 if ok else 1)
    else:
        init_database(apply_partitions=not args.schema)
