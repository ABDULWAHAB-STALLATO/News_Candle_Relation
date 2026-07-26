import json
import logging
from openai import OpenAI
from config import Config

logger = logging.getLogger(__name__)

_client = None

CLASSIFICATION_PROMPT = """You are a financial news classifier. Classify this news headline
for its relevance to two trading instruments: Gold (XAU/USD) and NASDAQ 100 (US100).

Headline: "{title}"
Content snippet: "{content}"
Source: {source}

Respond ONLY with valid JSON, no markdown:
{{
    "asset_scope": ["gold"] or ["nasdaq"] or ["gold", "nasdaq"],
    "category": "<one of: Interest Rate, Employment, Inflation, Geopolitical, Speech,
                  Earnings, Fed Speak, Tariffs, GDP, Trade Balance, PMI, Retail Sales,
                  Housing, Consumer, Monetary Policy, FOMC, CPI, PPI, Jobless Claims,
                  Yield, Market, Other>",
    "impact_level": "high" or "medium" or "low",
    "confidence": 0.0-1.0,
    "reasoning": "Brief one-line explanation"
}}

Rules:
- FOMC decisions, NFP, CPI surprises -> HIGH impact, affects BOTH
- Fed speeches, PMI, GDP -> MEDIUM-HIGH impact, affects BOTH
- Company earnings (NVIDIA, Apple, etc.) -> affects NASDAQ
- Gold-specific news (bullion, safe haven) -> affects GOLD
- If uncertain, include BOTH assets
- Geopolitical events typically affect BOTH"""


def _get_client():
    global _client
    if _client is None and Config.OPENAI_API_KEY:
        _client = OpenAI(api_key=Config.OPENAI_API_KEY)
    return _client


def classify_with_llm(title, content=None, source='unknown'):
    client = _get_client()
    if not client:
        return None

    try:
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{
                "role": "user",
                "content": CLASSIFICATION_PROMPT.format(
                    title=title,
                    content=(content or '')[:500],
                    source=source,
                )
            }],
            response_format={"type": "json_object"},
            max_tokens=200,
            temperature=0.1,
        )

        result = json.loads(response.choices[0].message.content)
        return result

    except Exception as e:
        logger.warning(f"LLM classification failed for '{title[:60]}': {e}")
        return None
