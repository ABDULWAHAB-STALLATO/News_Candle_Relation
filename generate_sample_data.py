"""Generate sample candle data for chart terminal testing."""
import json
import os
import random
from datetime import datetime, timedelta, timezone

EXPORTS_DIR = os.path.join(os.path.dirname(__file__), 'data', 'exports')


def generate_candles(symbol, base_price, start_date, end_date, granularity_minutes):
    candles = []
    current = start_date
    price = base_price

    while current < end_date:
        volatility = base_price * 0.002
        change = random.gauss(0, volatility)
        open_p = price
        high_p = open_p + abs(random.gauss(0, volatility * 0.7))
        low_p = open_p - abs(random.gauss(0, volatility * 0.7))
        close_p = open_p + change

        candles.append({
            'time': int(current.timestamp()),
            'time_ISO': current.strftime('%Y-%m-%dT%H:%M:%SZ'),
            'open': round(open_p, 2),
            'high': round(max(open_p, high_p, close_p), 2),
            'low': round(min(open_p, low_p, close_p), 2),
            'close': round(close_p, 2),
        })

        price = close_p
        current += timedelta(minutes=granularity_minutes)

    return candles


def create_manifest(symbol, datasets):
    manifest = {}
    for gran_key, info in datasets.items():
        manifest[gran_key] = {
            'url': f'/data/exports/{symbol}/{symbol.upper()}_{gran_key}.json',
            'filename': f'{symbol.upper()}_{gran_key}.json',
            'mode': 'single_file',
            'min_time_utc': info['min_time'],
            'max_time_utc': info['max_time'],
            'updated_at': info['max_time'],
            'size_bytes': info['size_bytes'],
        }
    return manifest


def main():
    random.seed(42)

    configs = {
        'gold': {'base_price': 2350.0, 'symbol': 'gold'},
        'nasdaq': {'base_price': 19500.0, 'symbol': 'nasdaq'},
    }

    granularities = {
        'm15': 15,
        'm30': 30,
        'h1': 60,
        'h4': 240,
        'd': 1440,
    }

    start = datetime(2024, 1, 1, tzinfo=timezone.utc)
    end = datetime(2026, 7, 26, tzinfo=timezone.utc)

    for symbol, config in configs.items():
        symbol_dir = os.path.join(EXPORTS_DIR, symbol)
        os.makedirs(symbol_dir, exist_ok=True)

        datasets = {}
        for gran_key, minutes in granularities.items():
            candles = generate_candles(symbol, config['base_price'], start, end, minutes)

            filepath = os.path.join(symbol_dir, f'{config["symbol"].upper()}_{gran_key}.json')
            with open(filepath, 'w') as f:
                json.dump(candles, f)

            size = os.path.getsize(filepath)
            datasets[gran_key] = {
                'min_time': candles[0]['time_ISO'] if candles else '',
                'max_time': candles[-1]['time_ISO'] if candles else '',
                'size_bytes': size,
            }
            print(f'  {symbol}/{gran_key}: {len(candles)} candles ({size:,} bytes)')

        manifest = create_manifest(symbol, datasets)
        manifest_path = os.path.join(symbol_dir, 'manifest.json')
        with open(manifest_path, 'w') as f:
            json.dump(manifest, f, indent=2)
        print(f'  {symbol}/manifest.json written')


if __name__ == '__main__':
    main()
