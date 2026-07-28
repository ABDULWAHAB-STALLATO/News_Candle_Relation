import re
import hashlib
import logging
from database.connection import execute_query

logger = logging.getLogger(__name__)


def compute_hash(title, content=None):
    normalized = re.sub(r'\s+', ' ', ((title or '') + ' ' + (content or '')).lower().strip())
    return hashlib.sha256(normalized.encode('utf-8')).hexdigest()


def _normalize_title(title):
    title = re.sub(r'^[A-Z]{3}:\s*', '', title)
    title = re.sub(r'[^\w\s]', '', title.lower())
    stopwords = {'the', 'a', 'an', 'is', 'was', 'for', 'in', 'on', 'at', 'to', 'of', 'and', 'or', 'but'}
    return ' '.join(w for w in title.split() if w not in stopwords)


def _jaccard_similarity(a, b):
    set_a = set(a.split())
    set_b = set(b.split())
    if not set_a or not set_b:
        return 0.0
    return len(set_a & set_b) / len(set_a | set_b)


def is_duplicate(title, content, source_id, source_guid, published_at, asset_scope):
    content_hash = compute_hash(title, content)

    existing = execute_query(
        "SELECT id FROM news WHERE content_hash = :h LIMIT 1",
        {'h': content_hash}
    )
    if existing:
        logger.debug(f"Hash duplicate: {title[:50]}")
        return True, existing[0]['id']

    if source_guid:
        existing = execute_query(
            "SELECT id FROM news WHERE source_id = :sid AND source_guid = :sg LIMIT 1",
            {'sid': source_id, 'sg': source_guid}
        )
        if existing:
            logger.debug(f"GUID duplicate: {source_guid}")
            return True, existing[0]['id']

    fuzzy_title = _normalize_title(title)
    existing = execute_query(
        """SELECT id, title FROM news
           WHERE DATE(published_at) = DATE(:pub)
             AND FIND_IN_SET(:asset, asset_scope) > 0
           ORDER BY ABS(TIMESTAMPDIFF(SECOND, published_at, :pub2))
           LIMIT 20""",
        {'pub': published_at, 'pub2': published_at, 'asset': asset_scope}
    )

    for row in existing:
        existing_norm = _normalize_title(row['title'])
        similarity = _jaccard_similarity(fuzzy_title, existing_norm)
        if similarity > 0.7:
            logger.debug(f"Fuzzy duplicate ({similarity:.2f}): {title[:50]}")
            return True, row['id']

    return False, None
