import logging
from classification.keyword_rules import classify as keyword_classify
from classification.llm_classifier import classify_with_llm

logger = logging.getLogger(__name__)


def classify_news(title, content=None, source_name='unknown'):
    result = keyword_classify(title, content)

    if result.get('needs_llm'):
        llm_result = classify_with_llm(title, content, source_name)
        if llm_result:
            asset_scope = llm_result.get('asset_scope', result['asset_scope'])
            if isinstance(asset_scope, str):
                asset_scope = [asset_scope]

            category_name = llm_result.get('category', result.get('category_name', 'Other'))
            impact = llm_result.get('impact_level', result['impact_level'])
            confidence = llm_result.get('confidence', result['confidence'])

            result.update({
                'asset_scope': asset_scope,
                'category_name': category_name,
                'impact_level': impact,
                'confidence': round(confidence, 2),
                'needs_llm': False,
            })
            logger.info(f"LLM classified '{title[:50]}...' -> {asset_scope}/{category_name}/{impact}")

    return result
