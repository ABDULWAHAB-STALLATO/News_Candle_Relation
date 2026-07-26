import logging
import time
import requests
from datetime import datetime, timedelta, timezone
from ingestion.base_worker import BaseWorker, RawNewsItem
from config import Config

logger = logging.getLogger(__name__)

BASE_URL = 'https://api.twitter.com/2'

ACCOUNTS = [
    {'username': 'DeItaone', 'label': 'DeItaone (Breaking Markets)'},
    {'username': 'FirstSquawk', 'label': 'FirstSquawk (Breaking News)'},
    {'username': 'FinancialJuice', 'label': 'FinancialJuice (Markets)'},
    {'username': 'federalreserve', 'label': 'Federal Reserve'},
    {'username': 'POTUS', 'label': 'President of the United States'},
    {'username': 'realDonaldTrump', 'label': 'Former President Trump'},
]

SOURCE_MAP = {
    'DeItaone': 'Twitter: @DeItaone',
    'FirstSquawk': 'Twitter: @FirstSquawk',
    'FinancialJuice': 'Twitter: @FinancialJuice',
    'federalreserve': 'Twitter: @federalreserve',
    'POTUS': 'Twitter: @POTUS',
    'realDonaldTrump': 'Twitter: @realDonaldTrump',
}


class TwitterWorker(BaseWorker):
    name = 'twitter_worker'
    source_name = 'Twitter: @DeItaone'
    schedule_minutes = 5
    backfill_priority = 6
    rate_limit_seconds = 2

    def __init__(self):
        super().__init__()
        self._bearer_token = Config.TWITTER_BEARER_TOKEN

    def _get_headers(self):
        return {
            'Authorization': f'Bearer {self._bearer_token}',
            'Content-Type': 'application/json',
        }

    def _get_user_id(self, username):
        try:
            resp = requests.get(
                f'{BASE_URL}/users/by/username/{username}',
                headers=self._get_headers(),
                timeout=15,
            )
            resp.raise_for_status()
            data = resp.json()
            return data.get('data', {}).get('id')
        except Exception as e:
            logger.error(f"[twitter_worker] Failed to get user ID for {username}: {e}")
            return None

    def _fetch_recent_tweets(self, user_id, max_results=10):
        try:
            params = {
                'max_results': max_results,
                'tweet.fields': 'created_at,text,author_id',
                'expansions': 'author_id',
                'user.fields': 'username',
            }
            resp = requests.get(
                f'{BASE_URL}/users/{user_id}/tweets',
                headers=self._get_headers(),
                params=params,
                timeout=15,
            )
            resp.raise_for_status()
            return resp.json()
        except requests.exceptions.HTTPError as e:
            if e.response is not None and e.response.status_code == 429:
                retry_after = int(e.response.headers.get('Retry-After', 60))
                logger.warning(f"[twitter_worker] Rate limited, waiting {retry_after}s")
                time.sleep(retry_after)
                return {}
            logger.error(f"[twitter_worker] API error: {e}")
            return {}
        except Exception as e:
            logger.error(f"[twitter_worker] Request failed: {e}")
            return {}

    def _parse_tweets(self, data, username):
        items = []
        users = {u['id']: u['username'] for u in data.get('includes', {}).get('users', [])}

        for tweet in data.get('data', []):
            text = tweet.get('text', '')
            created_at = tweet.get('created_at')
            tweet_id = tweet.get('id', '')

            pub_dt = None
            if created_at:
                try:
                    pub_dt = datetime.fromisoformat(created_at.replace('Z', '+00:00')).replace(tzinfo=None)
                except (ValueError, TypeError):
                    pub_dt = datetime.utcnow()

            if not pub_dt:
                pub_dt = datetime.utcnow()

            source_name = SOURCE_MAP.get(username, f'Twitter: @{username}')
            items.append(RawNewsItem(
                title=f'@{username}: {text[:200]}',
                content=text,
                summary=text[:200],
                published_at=pub_dt,
                source_url=f'https://twitter.com/{username}/status/{tweet_id}',
                source_guid=f'twitter_{username}_{tweet_id}',
                raw_metadata={
                    'username': username,
                    'tweet_id': tweet_id,
                    'source_name': source_name,
                },
            ))

        return items

    def fetch(self):
        all_items = []
        if not self._bearer_token:
            logger.warning("[twitter_worker] No TWITTER_BEARER_TOKEN configured")
            return []

        for account in ACCOUNTS:
            username = account['username']
            user_id = self._get_user_id(username)
            if not user_id:
                continue

            data = self._fetch_recent_tweets(user_id, max_results=10)
            if data:
                items = self._parse_tweets(data, username)
                all_items.extend(items)
                logger.info(f"[twitter_worker] {username}: {len(items)} tweets")

            time.sleep(self.rate_limit_seconds)

        return all_items

    def backfill(self, start_date, end_date):
        logger.info("[twitter_worker] Backfill not supported due to API limitations")
        return []
