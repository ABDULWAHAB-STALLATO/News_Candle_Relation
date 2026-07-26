from classification.asset_keywords import (
    GOLD_STRONG, NASDAQ_STRONG, BOTH_MACRO,
    CONTEXTUAL_RULES, CATEGORY_KEYWORDS, IMPACT_KEYWORDS,
)


def _text_matches(text, keywords):
    text_lower = text.lower()
    for kw in keywords:
        if kw in text_lower:
            return True
    return False


def classify_asset(title, content=None):
    text = (title + ' ' + (content or '')).lower()

    gold_score = sum(1 for kw in GOLD_STRONG if kw in text)
    nasdaq_score = sum(1 for kw in NASDAQ_STRONG if kw in text)
    both_score = sum(1 for kw in BOTH_MACRO if kw in text)

    best_asset = None
    best_score = 0

    for rule in CONTEXTUAL_RULES:
        for kw in rule['keywords']:
            if kw in text:
                score = rule['weight'] * 2
                if score > best_score:
                    best_score = score
                    best_asset = rule['asset']

    if gold_score > 0 or nasdaq_score > 0 or both_score > 0:
        assets = set()
        if gold_score > 0:
            assets.add('gold')
        if nasdaq_score > 0:
            assets.add('nasdaq')
        if both_score > 0:
            assets.update(['gold', 'nasdaq'])
        if best_asset == 'gold':
            assets.add('gold')
        elif best_asset == 'nasdaq':
            assets.add('nasdaq')
        elif best_asset == 'both':
            assets.update(['gold', 'nasdaq'])

        if not assets:
            assets = {'gold', 'nasdaq'}

        return sorted(assets), max(gold_score, nasdaq_score, both_score) / max(len(BOTH_MACRO), 1)

    if best_asset:
        if best_asset == 'both':
            return ['gold', 'nasdaq'], best_score / 10
        return [best_asset], best_score / 10

    return ['gold', 'nasdaq'], 0.1


def classify_category(title, content=None):
    text = (title + ' ' + (content or '')).lower()

    scores = {}
    for cat_name, keywords in CATEGORY_KEYWORDS.items():
        score = sum(1 for kw in keywords if kw in text)
        if score > 0:
            scores[cat_name] = score

    if scores:
        best = max(scores, key=scores.get)
        return best

    return 'Other'


def classify_impact(title, content=None):
    text = (title + ' ' + (content or '')).lower()

    high_matches = sum(1 for kw in IMPACT_KEYWORDS['high'] if kw in text)
    medium_matches = sum(1 for kw in IMPACT_KEYWORDS['medium'] if kw in text)

    if high_matches >= 2:
        return 'high'
    if high_matches >= 1:
        return 'high'
    if medium_matches >= 1:
        return 'medium'
    return 'low'


def classify(title, content=None):
    asset_scope, asset_confidence = classify_asset(title, content)
    category_name = classify_category(title, content)
    impact_level = classify_impact(title, content)

    confidence = min(0.95, max(0.3, asset_confidence + 0.5))

    needs_llm = confidence < 0.5 and asset_confidence < 0.2

    return {
        'asset_scope': asset_scope,
        'category_name': category_name,
        'impact_level': impact_level,
        'confidence': round(confidence, 2),
        'needs_llm': needs_llm,
    }
