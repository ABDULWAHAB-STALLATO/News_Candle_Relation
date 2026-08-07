"""Rebuild chart exports from MT5 broker-time CSVs.

Each symbol lives in ``data/input/<symbol>/*.csv`` (MT5 tab-separated export).
Exports are written to ``data/exports/<symbol>/<symbol>_<gran>.json``.

Time handling:
- Intraday timeframes (M1..H4): broker/server time is converted to UTC using
  ``Config.BROKER_UTC_OFFSET`` and stored as unix timestamps (seconds).
- Daily/Weekly/Monthly: the broker date is stored as a "YYYY-MM-DD" string so
  charts render clean date labels.

Usage:
    python ingest_mt5_exports.py [symbol ...]   # defaults to all symbols
"""
import csv
import glob
import json
import os
import sys
from datetime import datetime, timedelta, timezone

from config import Config

GRANS = {
    'M1': ('1m', 1),
    'M5': ('5m', 5),
    'M15': ('15m', 15),
    'M30': ('30m', 30),
    'H1': ('1h', 60),
    'H4': ('4h', 240),
    'Daily': ('1d', 1440),
    'Weekly': ('1w', 10080),
    'Monthly': ('1mo', 43800),
}

INTRA_GRANS = {'1m', '5m', '15m', '30m', '1h', '4h'}
DATE_GRANS = {'1d', '1w', '1mo'}
SMALL_TF_GRANS = {'1m', '5m', '15m'}


def detect_gran(filename):
    stem = os.path.splitext(os.path.basename(filename))[0]
    suffix = stem.rsplit('_', 1)[-1] if '_' in stem else stem
    return GRANS.get(suffix)


def broker_to_utc_ts(date_str, time_str, offset_hours):
    dt = datetime.strptime(f'{date_str} {time_str}', '%Y.%m.%d %H:%M:%S')
    utc = dt - timedelta(hours=offset_hours)
    return int(utc.replace(tzinfo=timezone.utc).timestamp())


def parse_mt5_csv(path, gran_key, offset_hours):
    intraday = gran_key in INTRA_GRANS
    candles = []

    with open(path, newline='', encoding='utf-8-sig') as f:
        reader = csv.reader(f, delimiter='\t')
        next(reader, None)
        for row in reader:
            if not row:
                continue
            if intraday:
                if len(row) < 6:
                    continue
                date_str, time_str = row[0], row[1]
                o, h, l, c = row[2], row[3], row[4], row[5]
            else:
                if len(row) < 5:
                    continue
                date_str, time_str = row[0], None
                o, h, l, c = row[1], row[2], row[3], row[4]

            try:
                open_p = float(o)
                high_p = float(h)
                low_p = float(l)
                close_p = float(c)
            except (TypeError, ValueError):
                continue

            if gran_key in DATE_GRANS:
                ts = date_str.replace('.', '-')
            else:
                ts = broker_to_utc_ts(date_str, time_str, offset_hours)

            candles.append((ts, open_p, high_p, low_p, close_p))

    return candles


def apply_small_tf_cap(candles, gran_key, max_months):
    if gran_key not in SMALL_TF_GRANS or not max_months or not candles:
        return candles
    cutoff = candles[-1][0] - int(max_months * 30.44 * 86400)
    return [c for c in candles if c[0] >= cutoff]


def dedupe_and_sort(candles):
    seen = set()
    out = []
    for c in candles:
        if c[0] in seen:
            continue
        seen.add(c[0])
        out.append(c)
    out.sort(key=lambda c: c[0])
    return out


def write_export(symbol, gran_key, candles, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    payload = [
        {'time': ts, 'open': o, 'high': h, 'low': l, 'close': c}
        for ts, o, h, l, c in candles
    ]
    path = os.path.join(out_dir, f'{symbol}_{gran_key}.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(payload, f, separators=(',', ':'))
    return len(payload), os.path.getsize(path)


def rebuild_symbol(symbol, offset_hours=None, small_tf_max_months=None, on_progress=None):
    offset_hours = Config.BROKER_UTC_OFFSET if offset_hours is None else offset_hours
    small_tf_max_months = Config.SMALL_TF_MAX_MONTHS if small_tf_max_months is None else small_tf_max_months

    input_dir = os.path.join(Config.INPUT_DIR, symbol)
    out_dir = os.path.join(Config.EXPORTS_DIR, symbol)

    if not os.path.isdir(input_dir):
        return {
            'symbol': symbol, 'ok': False,
            'error': f'input directory missing: {input_dir}',
        }

    os.makedirs(out_dir, exist_ok=True)
    files = sorted(glob.glob(os.path.join(input_dir, '*.csv')))
    results = []

    for path in files:
        gran = detect_gran(path)
        if not gran:
            continue
        gran_key, minutes = gran

        candles = parse_mt5_csv(path, gran_key, offset_hours)
        candles = apply_small_tf_cap(candles, gran_key, small_tf_max_months)
        candles = dedupe_and_sort(candles)

        rows, size = write_export(symbol, gran_key, candles, out_dir)
        result = {
            'granularity': gran_key,
            'file': f'{symbol}_{gran_key}.json',
            'rows': rows,
            'size_bytes': size,
            'minutes': minutes,
        }
        results.append(result)
        if on_progress:
            on_progress(result)

    return {'symbol': symbol, 'ok': True, 'results': results}


def main():
    symbols = sys.argv[1:] or ['gold', 'nq']
    for symbol in symbols:
        result = rebuild_symbol(symbol)
        if not result['ok']:
            print(f"  {symbol}: SKIPPED ({result['error']})")
            continue
        print(f"  {symbol}:")
        for r in result['results']:
            print(f"    {r['file']}: {r['rows']} rows, {r['size_bytes']/1024:.1f} KB")
        if not result['results']:
            print("    (no CSV files found)")


if __name__ == '__main__':
    main()
