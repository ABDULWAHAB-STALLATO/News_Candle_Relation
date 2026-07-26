# COMPLETE APPLICATION PLAN: News-Candle Relation Terminal

> A financial news + chart correlation application that stores ALL financial news data and maps it to historical candlestick chart data. Traders hover over ANY candle (past or present) and instantly see what news events occurred during that candle's time window.

---

# TABLE OF CONTENTS

1. [Architecture Overview](#1-architecture-overview)
2. [Tech Stack Decisions](#2-tech-stack-decisions)
3. [Project Structure](#3-project-structure)
4. [MySQL Database Schema](#4-mysql-database-schema)
5. [News Data Engine (Ingestion Pipeline)](#5-news-data-engine)
6. [Asset Classification System](#6-asset-classification-system)
7. [API Layer](#7-api-layer)
8. [WebSocket System (Real-Time)](#8-websocket-system)
9. [News Terminal Page (Frontend)](#9-news-terminal-page)
10. [Chart-News Integration & Sync](#10-chart-news-integration)
11. [Hover Interaction Logic](#11-hover-interaction-logic)
12. [Historical Backfill System](#12-historical-backfill)
13. [Edge Cases & Error Handling](#13-edge-cases)
14. [Implementation Phases](#14-implementation-phases)
15. [API Reference (All Endpoints)](#15-api-reference)

---

# 1. ARCHITECTURE OVERVIEW

## 1.1 High-Level System Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                        USER'S BROWSER                               │
│                                                                     │
│  ┌──────────────────────┐         ┌──────────────────────┐         │
│  │   CHART TERMINAL      │  sync   │   NEWS TERMINAL       │         │
│  │   (existing plan)     │◄──────►│   (NEW page)          │         │
│  │                       │  via    │                       │         │
│  │  TradingView LWC      │  BC +   │  News feed panel      │         │
│  │  Candlestick charts   │  WS     │  Hover news panel     │         │
│  │  XAU/USD + US100      │         │  Timeline view        │         │
│  └──────────┬────────────┘         └──────────┬────────────┘         │
│             │                                  │                     │
│             │  JSON candle files               │  REST + WebSocket   │
└─────────────┼──────────────────────────────────┼─────────────────────┘
              │                                  │
              ▼                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     FLASK BACKEND                                    │
│                                                                      │
│  ┌─────────────────┐  ┌─────────────────┐  ┌──────────────────────┐ │
│  │ Candle API       │  │ News API         │  │ WebSocket Server    │ │
│  │ (static files)   │  │ /api/news/*      │  │ (flask-socketio)    │ │
│  └────────┬─────────┘  └────────┬─────────┘  └──────────┬───────────┘ │
│           │                     │                        │           │
│  ┌────────┴─────────┐  ┌───────┴──────────┐  ┌─────────┴──────────┐ │
│  │ /data/exports/   │  │ MySQL Connector   │  │ News Broadcast     │ │
│  │ (JSON files)     │  │ (pymysql/sqlalchemy)│ │ (push to clients)  │ │
│  └──────────────────┘  └───────┬──────────┘  └────────────────────┘ │
│                                │                                     │
│  ┌─────────────────────────────┴───────────────────────────────────┐ │
│  │                    MySQL DATABASE                               │ │
│  │  ┌─────────┐ ┌──────────────┐ ┌───────────┐ ┌───────────────┐ │ │
│  │  │ news    │ │ news_assets  │ │ categories│ │ sources       │ │ │
│  │  └─────────┘ └──────────────┘ └───────────┘ └───────────────┘ │ │
│  └─────────────────────────────────────────────────────────────────┘ │
│                                                                      │
│  ┌─────────────────────────────────────────────────────────────────┐ │
│  │              INGESTION WORKERS (Background)                     │ │
│  │                                                                  │ │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │ │
│  │  │ API      │ │ Scraper  │ │ RSS      │ │ Twitter/X        │  │ │
│  │  │ Workers  │ │ Workers  │ │ Workers  │ │ Worker           │  │ │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────────────┘  │ │
│  │                                                                  │ │
│  │  ┌──────────────────────────────────────────────────────────┐  │ │
│  │  │           ASSET CLASSIFIER (Rules + LLM Fallback)        │  │ │
│  │  └──────────────────────────────────────────────────────────┘  │ │
│  └─────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
```

## 1.2 Data Flow

```
NEWS SOURCES                 INGESTION PIPELINE              DATABASE              FRONTEND
─────────────                ──────────────────              ────────              ────────
                                                                                    
FRED API ──────┐                                                                    
Alpha Vantage ──┤   Fetch ──► Parse ──► Classify ──► Dedup ──► Store ──► MySQL      
NewsAPI ────────┤      │         │          │          │                        
Forex Factory ─┤      │         │          │          │    ┌──────────────┐      
Investing.com ─┤      │         │          ▼          │    │ /api/news/   │──► News Terminal
BLS/BEA ───────┤      │         │    ┌──────────┐    │    │ /time-range  │    (hover panel)
Twitter/X ─────┤      │         │    │ keyword  │    │    └──────┬───────┘    
ForexLive RSS ─┘      │         │    │ rules +  │    │           │           
                      │         │    │ LLM API  │    │           ▼           
                      │         │    └──────────┘    │    Chart Terminal    
                      │         │          │          │    (hover triggers   
                      │         │          ▼          │     news query)      
                      │         │    Asset: Gold/     │                      
                      │         │    NASDAQ/Both      │                      
                      │         │                     │                      
                      ▼         ▼                     ▼                      
                 ┌──────────────────────────────────────────────┐            
                 │            DEDUPLICATION ENGINE              │            
                 │  Content hash + fuzzy title match + time    │            
                 │  window to prevent same news from multiple  │            
                 │  sources being stored as separate entries    │            
                 └──────────────────────────────────────────────┘            
```

## 1.3 Two-Page Architecture

The application has TWO separate pages that can run independently or be synced:

| Page | Purpose | URL |
|------|---------|-----|
| Chart Terminal | Candlestick charts with drawing tools, replay, simulation | `/terminal` |
| News Terminal | News feed, timeline, hover news panel, news search | `/news` |

**Sync Mechanism:**
- **BroadcastChannel API** (same browser, same origin) for cross-tab communication
- **WebSocket** as fallback and for cross-device sync
- **URL params** (`?sync=true&time=1719436800&asset=gold`) for deep-linking
- **Toggle key** `S` to enable/disable sync on either page
- When sync is ON: hovering a candle on Chart Terminal sends the candle's time range to News Terminal, which highlights/filters news for that range
- When sync is ON: clicking a news item on News Terminal scrolls the Chart Terminal to that time

---

# 2. TECH STACK DECISIONS

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **Backend** | Flask (Python 3.11+) | Per user preference, matches existing chart terminal |
| **Real-time** | Flask-SocketIO | WebSocket support for Flask, fallback to long-polling |
| **Database** | MySQL 8.0 | Per user requirement, proper indexing, partitioning |
| **ORM/Driver** | PyMySQL + SQLAlchemy Core (not ORM) | Raw SQL for performance-critical queries, SQLAlchemy for schema management |
| **Task Queue** | APScheduler (in-process) | For periodic scraping/API calls. Simple, no Redis dependency |
| **Scraping** | requests + BeautifulSoup4 | Lightweight, sufficient for most financial sites |
| **HTML Parsing** | lxml | Faster parsing for complex financial site HTML |
| **RSS** | feedparser | Standard RSS/Atom feed parsing |
| **LLM (classification)** | OpenAI API (gpt-4o-mini) | Cost-effective for classification tasks, ~$0.001/1000 headlines |
| **Frontend** | Vanilla JS (no framework) | Matches existing chart terminal architecture |
| **Charts** | TradingView Lightweight Charts | Already planned in chart terminal |
| **News Display** | Custom DOM (Vanilla JS) | Match terminal style, no framework needed |
| **CSS** | Existing design system from DESIGN_PLAN.md | Dark/light mode, all tokens already defined |
| **Hashing** | hashlib (SHA-256) | For deduplication content hashes |

### Python Dependencies

```
flask>=3.0
flask-socketio>=5.3
flask-cors>=4.0
pymysql>=1.1
sqlalchemy>=2.0
apscheduler>=3.10
requests>=2.31
beautifulsoup4>=4.12
lxml>=5.0
feedparser>=6.0
openai>=1.0
redis>=5.0              # Optional: for production task queue
python-dotenv>=1.0
```

---

# 3. PROJECT STRUCTURE

```
news_candle_relation/
├── app.py                          # Flask application entry point
├── config.py                       # Configuration (DB, API keys, etc.)
├── .env                            # Environment variables (API keys, DB creds)
│
├── database/
│   ├── schema.sql                  # Complete MySQL schema (all tables, indexes)
│   ├── migrations/                 # Schema migration scripts
│   │   ├── 001_initial.sql
│   │   └── 002_add_partitions.sql
│   └── connection.py               # MySQL connection pool manager
│
├── models/
│   ├── __init__.py
│   ├── news.py                     # News CRUD operations
│   ├── category.py                 # Category operations
│   └── source.py                   # Source operations
│
├── ingestion/
│   ├── __init__.py
│   ├── base_worker.py              # Abstract base for all ingestion workers
│   ├── scheduler.py                # APScheduler job definitions
│   │
│   ├── api_workers/
│   │   ├── __init__.py
│   │   ├── fred_worker.py          # FRED API (economic data + historical)
│   │   ├── alphavantage_worker.py  # Alpha Vantage economic indicators
│   │   ├── twelvedata_worker.py    # Twelve Data economic calendar
│   │   ├── newsapi_worker.py       # NewsAPI.org headlines
│   │   └── gnews_worker.py         # GNews API
│   │
│   ├── scraper_workers/
│   │   ├── __init__.py
│   │   ├── investing_com.py        # Investing.com economic calendar
│   │   ├── forex_factory.py        # Forex Factory calendar
│   │   ├── trading_economics.py    # TradingEconomics.com
│   │   ├── bls_gov.py             # Bureau of Labor Statistics
│   │   ├── bea_gov.py             # Bureau of Economic Analysis
│   │   ├── census_gov.py          # Census.gov
│   │   ├── ism_world.py           # ISM PMI data
│   │   ├── federal_reserve.py     # FOMC statements, speeches
│   │   └── treasury_gov.py        # US Treasury auctions
│   │
│   ├── rss_workers/
│   │   ├── __init__.py
│   │   ├── forexlive_rss.py       # ForexLive RSS feeds
│   │   └── livequawk_rss.py       # LiveSquawk RSS
│   │
│   ├── twitter_workers/
│   │   ├── __init__.py
│   │   └── twitter_worker.py      # Twitter/X API for financial accounts
│   │
│   └── backfill/
│       ├── __init__.py
│       ├── backfill_manager.py    # Orchestrates historical backfill
│       └── backfill_strategies.py # Per-source backfill logic
│
├── classification/
│   ├── __init__.py
│   ├── classifier.py              # Main classifier (rules + LLM)
│   ├── keyword_rules.py           # Keyword-based classification rules
│   ├── llm_classifier.py          # OpenAI API fallback classifier
│   └── asset_keywords.py          # Keyword dictionaries per asset
│
├── dedup/
│   ├── __init__.py
│   └── dedup_engine.py            # Deduplication logic
│
├── api/
│   ├── __init__.py
│   ├── news_routes.py             # /api/news/* endpoints
│   ├── sync_routes.py             # /api/sync/* endpoints (cross-tab)
│   └── health_routes.py           # /api/health endpoint
│
├── websocket/
│   ├── __init__.py
│   └── handlers.py                # SocketIO event handlers
│
├── frontend/
│   ├── static/                    # Same structure as chart terminal
│   │   ├── lightweight-charts.standalone.production.js
│   │   ├── styles.css             # Shared styles (from DESIGN_PLAN.md)
│   │   ├── dark_mode.css          # Shared dark mode (from DESIGN_PLAN.md)
│   │   │
│   │   ├── news_terminal/         # News Terminal specific
│   │   │   ├── news_app.js        # News terminal main entry
│   │   │   ├── news_feed.js       # News feed panel (list view)
│   │   │   ├── news_hover.js      # Hover news panel logic
│   │   │   ├── news_timeline.js   # Timeline visualization
│   │   │   ├── news_search.js     # Search/filter functionality
│   │   │   ├── news_sync.js       # Cross-tab sync (BroadcastChannel)
│   │   │   └── news_styles.css    # News terminal specific styles
│   │   │
│   │   └── shared/
│   │       ├── sync_manager.js    # Shared sync logic (BroadcastChannel + WS)
│   │       └── timezone_utils.js  # UTC conversion utilities
│   │
│   └── templates/
│       ├── index.html             # Chart terminal (existing plan)
│       └── news.html              # News terminal page
│
├── PLAN_FOR_CHART_TERMINAL.md     # Existing chart terminal plan
├── DESIGN_PLAN.md                 # Existing design/color plan
├── PLAN.md                        # This file
└── requirements.txt
```

---

# 4. MYSQL DATABASE SCHEMA

## 4.1 Complete Schema

```sql
-- ============================================================
-- DATABASE: news_candle_relation
-- ============================================================

CREATE DATABASE IF NOT EXISTS news_candle_relation
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE news_candle_relation;

-- ============================================================
-- TABLE: news_categories
-- Lookup table for news category tags
-- ============================================================
CREATE TABLE news_categories (
    id          TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(50) NOT NULL UNIQUE,
    color       VARCHAR(7) NOT NULL DEFAULT '#6366f1',   -- hex color for UI
    icon        VARCHAR(30) DEFAULT NULL,                 -- icon identifier
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Seed categories
INSERT INTO news_categories (name, color, icon) VALUES
('Interest Rate',    '#ef4444', 'rate'),
('Employment',       '#f59e0b', 'jobs'),
('Inflation',        '#f97316', 'cpi'),
('Geopolitical',     '#dc2626', 'geo'),
('Speech',           '#8b5cf6', 'speech'),
('Earnings',         '#10b981', 'earnings'),
('Fed Speak',        '#6366f1', 'fed'),
('Tariffs',          '#e11d48', 'tariff'),
('GDP',              '#3b82f6', 'gdp'),
('Trade Balance',    '#14b8a6', 'trade'),
('PMI',              '#a855f7', 'pmi'),
('Retail Sales',     '#06b6d4', 'retail'),
('Housing',          '#84cc16', 'housing'),
('Consumer',         '#fbbf24', 'consumer'),
('Monetary Policy',  '#7c3aed', 'policy'),
('FOMC',             '#4f46e5', 'fomc'),
('CPI',              '#ea580c', 'cpi'),
('PPI',              '#c2410c', 'ppi'),
('Jobless Claims',   '#d97706', 'claims'),
('Yield',            '#2563eb', 'yield'),
('Market',           '#64748b', 'market'),
('Other',            '#94a3b8', 'other');

-- ============================================================
-- TABLE: news_sources
-- Tracks where news was fetched from
-- ============================================================
CREATE TABLE news_sources (
    id          SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100) NOT NULL UNIQUE,
    source_type ENUM('api', 'scraper', 'rss', 'social', 'manual') NOT NULL,
    url         VARCHAR(500) DEFAULT NULL,
    reliability TINYINT UNSIGNED DEFAULT 5,   -- 1-10 scale
    is_active   TINYINT(1) DEFAULT 1,
    last_fetched_at DATETIME DEFAULT NULL,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Seed sources
INSERT INTO news_sources (name, source_type, url, reliability) VALUES
('FRED API',           'api',      'https://fred.stlouisfed.org', 10),
('Alpha Vantage',      'api',      'https://www.alphavantage.co', 8),
('Twelve Data',        'api',      'https://twelvedata.com', 7),
('NewsAPI',            'api',      'https://newsapi.org', 7),
('GNews',              'api',      'https://gnews.io', 6),
('Investing.com',      'scraper',  'https://www.investing.com', 9),
('Forex Factory',      'scraper',  'https://www.forexfactory.com', 8),
('TradingEconomics',   'scraper',  'https://tradingeconomics.com', 8),
('BLS',                'scraper',  'https://www.bls.gov', 10),
('BEA',                'scraper',  'https://www.bea.gov', 10),
('Census.gov',         'scraper',  'https://www.census.gov', 9),
('ISM',                'scraper',  'https://www.ismworld.org', 9),
('Federal Reserve',    'scraper',  'https://www.federalreserve.gov', 10),
('US Treasury',        'scraper',  'https://www.treasury.gov', 9),
('ForexLive RSS',      'rss',      'https://www.forexlive.com', 7),
('LiveSquawk',         'rss',      'https://www.livesquawk.com', 7),
('Twitter: @DeItaone', 'social',   'https://twitter.com/DeItaone', 8),
('Twitter: @FirstSquawk','social', 'https://twitter.com/FirstSquawk', 8),
('Twitter: @FinancialJuice','social','https://twitter.com/FinancialJuice', 7),
('Twitter: @federalreserve','social','https://twitter.com/federalreserve', 10),
('Twitter: @POTUS',    'social',   'https://twitter.com/POTUS', 9),
('Twitter: @realDonaldTrump','social','https://twitter.com/trump', 9);

-- ============================================================
-- TABLE: news
-- Core news table - every news entry lives here
-- ============================================================
CREATE TABLE news (
    id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    
    -- Content
    title           VARCHAR(500) NOT NULL,
    content         TEXT DEFAULT NULL,               -- full description/body
    summary         VARCHAR(1000) DEFAULT NULL,      -- short summary if available
    
    -- Timestamps (ALL UTC)
    published_at    DATETIME(3) NOT NULL,            -- millisecond precision
    ingested_at     DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),
    
    -- Classification
    category_id     TINYINT UNSIGNED NOT NULL,
    impact_level    ENUM('high', 'medium', 'low') NOT NULL DEFAULT 'medium',
    asset_scope     SET('gold', 'nasdaq') NOT NULL,  -- can be 'gold', 'nasdaq', or 'gold,nasdaq'
    
    -- Source tracking
    source_id       SMALLINT UNSIGNED NOT NULL,
    source_url      VARCHAR(1000) DEFAULT NULL,      -- direct link to original article
    source_guid     VARCHAR(500) DEFAULT NULL,        -- unique ID from source (for dedup)
    
    -- Deduplication
    content_hash    CHAR(64) NOT NULL,               -- SHA-256 of normalized title+content
    dedup_group_id  BIGINT UNSIGNED DEFAULT NULL,    -- links duplicate entries
    
    -- Data quality
    confidence      DECIMAL(3,2) DEFAULT 1.00,       -- classification confidence 0.00-1.00
    is_backfilled   TINYINT(1) DEFAULT 0,            -- was this from historical backfill?
    
    -- Indexing optimization
    published_date  DATE GENERATED ALWAYS AS (DATE(published_at)) STORED,
    
    -- Foreign keys
    FOREIGN KEY (category_id) REFERENCES news_categories(id),
    FOREIGN KEY (source_id) REFERENCES news_sources(id),
    
    -- Unique constraint for dedup (same source + same GUID)
    UNIQUE KEY uq_source_guid (source_id, source_guid),
    
    -- PRIMARY QUERY INDEX: "give me all gold/nasdaq news between time A and time B"
    -- This is THE most critical index for hover performance
    INDEX idx_news_published_asset (published_at, asset_scope),
    
    -- Impact filtering within time range
    INDEX idx_news_published_impact (published_at, impact_level),
    
    -- Category filtering
    INDEX idx_news_published_category (published_at, category_id),
    
    -- Date-only queries (for daily views)
    INDEX idx_news_date_asset (published_date, asset_scope),
    
    -- Dedup lookup
    INDEX idx_news_content_hash (content_hash),
    INDEX idx_news_dedup_group (dedup_group_id),
    
    -- Source-based queries (for backfill tracking)
    INDEX idx_news_source_published (source_id, published_at),
    
    -- Full-text search on title
    FULLTEXT INDEX ft_news_title (title),
    FULLTEXT INDEX ft_news_title_content (title, content)
    
) ENGINE=InnoDB
  ROW_FORMAT=COMPRESSED
  KEY_BLOCK_SIZE=8;
```

## 4.2 Table Partitioning Strategy

For the `news` table, partition by RANGE on `published_date` for fast historical lookups:

```sql
-- Partition news table by quarter for 2+ years of data
-- Covers: 2024-Q1 through 2027-Q4 (adjust as needed)
ALTER TABLE news PARTITION BY RANGE (TO_DAYS(published_date)) (
    PARTITION p_2024_q1 VALUES LESS THAN (TO_DAYS('2024-04-01')),
    PARTITION p_2024_q2 VALUES LESS THAN (TO_DAYS('2024-07-01')),
    PARTITION p_2024_q3 VALUES LESS THAN (TO_DAYS('2024-10-01')),
    PARTITION p_2024_q4 VALUES LESS THAN (TO_DAYS('2025-01-01')),
    PARTITION p_2025_q1 VALUES LESS THAN (TO_DAYS('2025-04-01')),
    PARTITION p_2025_q2 VALUES LESS THAN (TO_DAYS('2025-07-01')),
    PARTITION p_2025_q3 VALUES LESS THAN (TO_DAYS('2025-10-01')),
    PARTITION p_2025_q4 VALUES LESS THAN (TO_DAYS('2026-01-01')),
    PARTITION p_2026_q1 VALUES LESS THAN (TO_DAYS('2026-04-01')),
    PARTITION p_2026_q2 VALUES LESS THAN (TO_DAYS('2026-07-01')),
    PARTITION p_2026_q3 VALUES LESS THAN (TO_DAYS('2026-10-01')),
    PARTITION p_2026_q4 VALUES LESS THAN (TO_DAYS('2027-01-01')),
    PARTITION p_2027_q1 VALUES LESS THAN (TO_DAYS('2027-04-01')),
    PARTITION p_2027_q2 VALUES LESS THAN (TO_DAYS('2027-07-01')),
    PARTITION p_2027_q3 VALUES LESS THAN (TO_DAYS('2027-10-01')),
    PARTITION p_2027_q4 VALUES LESS THAN (TO_DAYS('2028-01-01')),
    PARTITION p_future VALUES LESS THAN MAXVALUE
);
```

## 4.3 Schema Diagram (Relationships)

```
news_categories (1) ──────< (M) news
                                  │
news_sources (1) ──────────< (M) news
                                  │
                                  │  asset_scope = SET('gold','nasdaq')
                                  │  (no junction table needed - MySQL SET type)
                                  │
news (M) >────── (M) news         │  (dedup_group_id self-references for duplicates)
     (self-ref via dedup_group_id)
```

**Why no junction table for assets?**
The `asset_scope` column uses MySQL `SET('gold','nasdaq')` which can store:
- `'gold'` — affects Gold only
- `'nasdaq'` — affects NASDAQ only
- `'gold,nasdaq'` — affects Both

This is efficient for the two-asset scope and avoids an extra JOIN. Queries use `FIND_IN_SET('gold', asset_scope) > 0` or `asset_scope & SET('gold')`.

## 4.4 Critical Query: The Hover Query

This is THE most performance-sensitive query in the entire system. It must execute in <100ms.

```sql
-- HOVER QUERY: Get all news for an asset within a candle's time window
-- Parameters: :asset ('gold' or 'nasdaq'), :start_time, :end_time

SELECT 
    n.id,
    n.title,
    n.summary,
    n.published_at,
    n.impact_level,
    n.asset_scope,
    nc.name AS category_name,
    nc.color AS category_color,
    nc.icon AS category_icon,
    ns.name AS source_name
FROM news n
JOIN news_categories nc ON nc.id = n.category_id
JOIN news_sources ns ON ns.id = n.source_id
WHERE n.published_at >= :start_time
  AND n.published_at <= :end_time
  AND FIND_IN_SET(:asset, n.asset_scope) > 0
ORDER BY n.published_at ASC;

-- This query uses the composite index:
-- idx_news_published_asset (published_at, asset_scope)
-- MySQL will do a range scan on published_at, then filter asset_scope
-- With partitioning, it further limits to the relevant quarter partition
-- Expected execution: 5-30ms for typical candle windows (1min-1day)
```

**Performance optimization notes:**
- Composite index on `(published_at, asset_scope)` covers this query (covering index)
- Partitioning by date prunes irrelevant quarters
- `ROW_FORMAT=COMPRESSED` reduces I/O
- Connection pooling via SQLAlchemy avoids connection overhead
- For very wide time ranges (>1 month), results are paginated (max 50 items)

---

# 5. NEWS DATA ENGINE

## 5.1 Worker Architecture

Each news source has a dedicated "worker" class that inherits from a base:

```python
# ingestion/base_worker.py
class BaseWorker:
    """Abstract base for all ingestion workers."""
    
    name: str              # Worker identifier
    source_id: int         # FK to news_sources.id
    schedule_minutes: int  # How often to run (e.g., 5, 15, 60)
    is_active: bool
    
    def fetch(self) -> list[RawNewsItem]:
        """Fetch raw news items from the source. Returns unprocessed items."""
        raise NotImplementedError
    
    def parse(self, raw_data) -> list[RawNewsItem]:
        """Parse raw response into standardized RawNewsItem format."""
        raise NotImplementedError
    
    def backfill(self, start_date, end_date) -> list[RawNewsItem]:
        """Fetch historical data for a date range. Override for sources that support it."""
        raise NotImplementedError


class RawNewsItem:
    title: str
    content: str | None
    published_at: datetime   # UTC
    source_url: str | None
    source_guid: str | None  # unique ID from the source
    raw_metadata: dict       # any extra fields from the source
```

## 5.2 Ingestion Pipeline (Per Item)

```
RawNewsItem
    │
    ▼
┌─────────────────────┐
│ 1. NORMALIZE         │  Clean title, strip HTML, normalize whitespace,
│                      │  parse timestamps to UTC
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│ 2. DEDUP CHECK       │  Compute SHA-256(content_hash) of normalized
│                      │  title + content. Check against existing hashes.
│                      │  Also check fuzzy title match (Levenshtein < 3).
└─────────┬───────────┘
          │
    ┌─────┴─────┐
    │           │
  New         Duplicate
    │           │
    ▼           ▼
┌─────────┐  ┌──────────────┐
│ 3.      │  │ Link to       │
│ CLASSIFY│  │ dedup_group_id│
│ (Rules  │  │ (merge into   │
│  + LLM) │  │  existing)    │
└────┬────┘  └──────────────┘
     │
     ▼
┌─────────────────────┐
│ 4. ENRICH            │  Add category_id, impact_level, asset_scope
│                      │  based on classification result
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│ 5. VALIDATE          │  Ensure required fields present,
│                      │  timestamp is within acceptable range
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│ 6. STORE             │  INSERT INTO news table
│                      │  (with ON DUPLICATE KEY handling)
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│ 7. BROADCAST         │  Push to connected clients via WebSocket
│                      │  if impact_level = 'high'
└─────────────────────┘
```

## 5.3 Scheduler Configuration

```python
# ingestion/scheduler.py
SCHEDULE = {
    # API Workers - frequent, reliable
    'fred_worker':           {'minutes': 60,  'backfill_priority': 1},
    'alphavantage_worker':   {'minutes': 60,  'backfill_priority': 2},
    'twelvedata_worker':     {'minutes': 30,  'backfill_priority': 3},
    'newsapi_worker':        {'minutes': 15,  'backfill_priority': 4},
    'gnews_worker':          {'minutes': 15,  'backfill_priority': 5},
    
    # Scraper Workers - moderate frequency
    'investing_com':         {'minutes': 15,  'backfill_priority': 1},
    'forex_factory':         {'minutes': 15,  'backfill_priority': 2},
    'trading_economics':     {'minutes': 30,  'backfill_priority': 3},
    'bls_gov':               {'minutes': 120, 'backfill_priority': 5},
    'bea_gov':               {'minutes': 120, 'backfill_priority': 5},
    'census_gov':            {'minutes': 120, 'backfill_priority': 6},
    'ism_world':             {'minutes': 120, 'backfill_priority': 6},
    'federal_reserve':       {'minutes': 60,  'backfill_priority': 1},
    'treasury_gov':          {'minutes': 60,  'backfill_priority': 4},
    
    # RSS Workers - frequent (near real-time)
    'forexlive_rss':         {'minutes': 5,   'backfill_priority': 7},
    'livequawk_rss':         {'minutes': 5,   'backfill_priority': 7},
    
    # Twitter Workers - frequent (near real-time)
    'twitter_worker':        {'minutes': 5,   'backfill_priority': 6},
}
```

---

# 6. ASSET CLASSIFICATION SYSTEM

## 6.1 Two-Tier Classification

Every incoming news item gets classified in two dimensions:
1. **Asset Scope**: Gold / NASDAQ / Both
2. **Category**: One of the 22 predefined categories

### Tier 1: Keyword Rules (Fast, Free, ~85% accuracy)

```python
# classification/keyword_rules.py

# Keywords that almost ALWAYS mean the news affects GOLD
GOLD_STRONG_KEYWORDS = [
    'gold', 'xau', 'xauusd', 'bullion', 'precious metal',
    'gold price', 'gold futures', 'gold etf', 'spdr gold',
    'safe haven', 'safe-haven', 'safe haven demand',
    'central bank gold', 'gold reserves',
]

# Keywords that almost ALWAYS mean the news affects NASDAQ
NASDAQ_STRONG_KEYWORDS = [
    'nasdaq', 'nasdaq 100', 'nasdaq100', 'us100', 'tech stocks',
    'magnificent seven', 'mag7', 'faang', 'big tech',
    'semiconductor', 'nvidia', 'apple', 'microsoft', 'google',
    'amazon', 'meta', 'tesla', 'amd', 'intc',
    'tech earnings', 'tech sector',
]

# Keywords that affect BOTH (macro events)
BOTH_STRONG_KEYWORDS = [
    'federal reserve', 'fed rate', 'fed decision', 'fomc',
    'interest rate', 'rate hike', 'rate cut', 'rate decision',
    'nonfarm payroll', 'nfp', 'non-farm', 'payroll',
    'cpi', 'inflation', 'consumer price',
    'ppi', 'producer price',
    'gdp', 'gross domestic product',
    'unemployment', 'jobless claims',
    'pmi', 'ism manufacturing', 'ism services',
    'tariff', 'trade war', 'trade deal', 'trade deficit',
    'debt ceiling', 'us debt', 'treasury',
    'dollar', 'dxy', 'us dollar index',
    'geopolitical', 'war', 'conflict', 'sanctions',
    'oil', 'crude', 'energy',
    'recession', 'economic growth',
    'retail sales', 'consumer spending',
    'housing', 'housing starts', 'existing home sales',
    'pce', 'personal consumption',
    'yield', 'treasury yield', 'bond yield', '10-year',
]

# Context-dependent keywords (affect different assets based on context)
CONTEXTUAL_RULES = [
    # Employment data affects both, but NFP has bigger gold impact
    {'keywords': ['nfp', 'nonfarm payroll'], 'asset': 'both', 'weight': 0.9},
    {'keywords': ['jobless claims'], 'asset': 'both', 'weight': 0.6},
    
    # Fed speak affects both but different magnitude
    {'keywords': ['fed chair', 'fed chair powell'], 'asset': 'both', 'weight': 0.95},
    
    # Earnings - depends on which company
    {'keywords': ['nvidia earnings'], 'asset': 'nasdaq', 'weight': 0.9},
    {'keywords': ['gold miners', 'goldcorp', 'newmont'], 'asset': 'gold', 'weight': 0.8},
    
    # Dollar strength affects both inversely
    {'keywords': ['dollar strengthens', 'dollar weakness'], 'asset': 'both', 'weight': 0.7},
    
    # Specific to gold
    {'keywords': ['india gold', 'china gold', 'russia gold'], 'asset': 'gold', 'weight': 0.85},
    
    # Specific to NASDAQ
    {'keywords': ['sec', 'antitrust', 'regulation tech'], 'asset': 'nasdaq', 'weight': 0.7},
]
```

### Tier 2: LLM Fallback (~98% accuracy, used when keywords are ambiguous)

```python
# classification/llm_classifier.py

CLASSIFICATION_PROMPT = """You are a financial news classifier. Classify this news headline 
for its relevance to two trading instruments: Gold (XAU/USD) and NASDAQ 100 (US100).

Headline: "{title}"
Content snippet: "{content}"
Source: {source}

Respond in JSON:
{{
    "asset_scope": ["gold"] | ["nasdaq"] | ["gold", "nasdaq"],
    "category": "<one of: Interest Rate, Employment, Inflation, Geopolitical, Speech, 
                  Earnings, Fed Speak, Tariffs, GDP, Trade Balance, PMI, Retail Sales, 
                  Housing, Consumer, Monetary Policy, FOMC, CPI, PPI, Jobless Claims, 
                  Yield, Market, Other>",
    "impact_level": "high" | "medium" | "low",
    "confidence": 0.0-1.0,
    "reasoning": "Brief explanation"
}}

Rules:
- FOMC decisions, NFP, CPI surprises → HIGH impact, affects BOTH
- Fed speeches, PMI, GDP → MEDIUM-HIGH impact, affects BOTH
- Company earnings (NVIDIA, Apple, etc.) → affects NASDAQ
- Gold-specific news (bullion, safe haven) → affects GOLD
- If uncertain, include BOTH assets
- Geopolitical events typically affect BOTH
"""

# Usage: Only called when keyword confidence < 0.5
def classify_with_llm(title: str, content: str, source: str) -> dict:
    response = openai_client.chat.completions.create(
        model="gpt-4o-mini",  # Cost-effective for classification
        messages=[{"role": "user", "content": CLASSIFICATION_PROMPT.format(...)}],
        response_format={"type": "json_object"},
        max_tokens=200,
        temperature=0.1  # Low temperature for consistent classification
    )
    return json.loads(response.choices[0].message.content)
```

### Classification Decision Flow

```
New headline arrives
        │
        ▼
┌─────────────────────┐
│ Check GOLD_STRONG   │──── match? ────► asset=Gold (confidence=0.9)
│ _KEYWORDS           │
└─────────┬───────────┘
          │ no match
          ▼
┌─────────────────────┐
│ Check NASDAQ_STRONG │──── match? ────► asset=NASDAQ (confidence=0.9)
│ _KEYWORDS           │
└─────────┬───────────┘
          │ no match
          ▼
┌─────────────────────┐
│ Check BOTH_STRONG   │──── match? ────► asset=Both (confidence=0.9)
│ _KEYWORDS           │
└─────────┬───────────┘
          │ no match
          ▼
┌─────────────────────┐
│ Check CONTEXTUAL    │──── match? ────► asset determined by rule
│ _RULES              │    (weight-based)
└─────────┬───────────┘
          │ no match / low confidence
          ▼
┌─────────────────────┐
│ LLM CLASSIFIER      │────────────────► asset determined by GPT-4o-mini
│ (gpt-4o-mini)       │    (confidence varies)
└─────────────────────┘

Cost estimate: ~85% resolved by rules (free), ~15% by LLM (~$0.001 per 1000 headlines)
```

---

# 7. API LAYER

## 7.1 News API Endpoints

### GET /api/news/time-range
**The hover query endpoint** - most critical, must be <100ms

```
Request:
  GET /api/news/time-range
  ?start=2024-06-27T00:00:00Z
  &end=2024-06-27T01:00:00Z
  &asset=gold
  &impact=high,medium     (optional filter)
  &limit=50               (default: 50, max: 200)

Response:
{
    "ok": true,
    "data": {
        "news": [
            {
                "id": 12345,
                "title": "Fed Powell signals pause on rate hikes",
                "summary": "Federal Reserve Chair Jerome Powell...",
                "published_at": "2024-06-27T00:15:00.000Z",
                "impact_level": "high",
                "asset_scope": ["gold", "nasdaq"],
                "category": {
                    "name": "Fed Speak",
                    "color": "#6366f1",
                    "icon": "fed"
                },
                "source": "Federal Reserve",
                "source_url": "https://..."
            }
        ],
        "query": {
            "start": "2024-06-27T00:00:00Z",
            "end": "2024-06-27T01:00:00Z",
            "asset": "gold",
            "total": 3
        }
    }
}
```

### GET /api/news/date
Get all news for a specific date, grouped by hour

```
Request:
  GET /api/news/date
  ?date=2024-06-27
  &asset=gold

Response:
{
    "ok": true,
    "data": {
        "date": "2024-06-27",
        "asset": "gold",
        "total": 47,
        "by_hour": {
            "00": [...],
            "01": [...]
        },
        "high_impact_count": 5,
        "categories": {
            "Fed Speak": 3,
            "Employment": 2
        }
    }
}
```

### GET /api/news/recent
Get latest news (for live feed / polling fallback)

```
Request:
  GET /api/news/recent
  ?asset=gold
  &limit=20
  &since=2024-06-27T12:00:00Z    (optional: only items after this time)

Response:
{
    "ok": true,
    "data": {
        "news": [...],
        "newest_timestamp": "2024-06-27T12:45:00.000Z"
    }
}
```

### GET /api/news/search
Full-text search across news

```
Request:
  GET /api/news/search
  ?q=fed+rate+decision
  &asset=both
  &from=2024-01-01
  &to=2024-12-31
  &category=FOMC
  &impact=high
  &page=1
  &per_page=20

Response:
{
    "ok": true,
    "data": {
        "news": [...],
        "pagination": {
            "page": 1,
            "per_page": 20,
            "total": 156,
            "pages": 8
        }
    }
}
```

### GET /api/news/candle/:symbol/:timeframe/:timestamp
Pre-computed news for a specific candle (optional optimization)

```
Request:
  GET /api/news/candle/xauusd/h1/1719436800

Response:
{
    "ok": true,
    "data": {
        "candle": {
            "symbol": "xauusd",
            "timeframe": "h1",
            "open_time": "2024-06-27T00:00:00Z",
            "close_time": "2024-06-27T01:00:00Z"
        },
        "news": [...],
        "stats": {
            "total": 3,
            "high_impact": 1,
            "categories": ["Fed Speak", "Employment"]
        }
    }
}
```

### GET /api/news/timeline/:year/:month
Get a month overview for the timeline view

```
Request:
  GET /api/news/timeline/2024/6
  &asset=gold

Response:
{
    "ok": true,
    "data": {
        "year": 2024,
        "month": 6,
        "days": {
            "1": {"total": 23, "high": 3},
            "2": {"total": 18, "high": 1},
            "27": {"total": 47, "high": 5}
        },
        "total_news": 892,
        "total_high_impact": 45
    }
}
```

## 7.2 Chart Terminal API Additions

### GET /api/news-markers/:symbol/:timeframe/:start/:end
Get news markers to display on the chart (high-impact events as pins/flags)

```
Request:
  GET /api/news-markers/xauusd/h1/1719350400/1719523200

Response:
{
    "ok": true,
    "data": {
        "markers": [
            {
                "time": 1719436800,
                "position": "aboveBar",
                "color": "#ef4444",
                "shape": "arrowDown",
                "text": "Fed Powell: Rate Pause",
                "category": "Fed Speak",
                "impact": "high",
                "news_id": 12345
            }
        ]
    }
}
```

## 7.3 Connection Pool Configuration

```python
# database/connection.py
from sqlalchemy import create_engine

engine = create_engine(
    "mysql+pymysql://user:pass@localhost/news_candle_relation",
    pool_size=10,           # Keep 10 persistent connections
    max_overflow=20,        # Allow 20 more under load
    pool_recycle=3600,      # Recycle connections after 1 hour
    pool_pre_ping=True,     # Verify connections before use
    connect_args={
        "connect_timeout": 5,
        "read_timeout": 10,
        "charset": "utf8mb4"
    }
)
```

---

# 8. WEBSOCKET SYSTEM

## 8.1 Flask-SocketIO Setup

```python
# websocket/handlers.py
from flask_socketio import SocketIO, emit, join_room, leave_room

socketio = SocketIO(
    app,
    cors_allowed_origins="*",
    async_mode='threading',
    ping_timeout=60,
    ping_interval=25
)

# Rooms:
# - "news:gold"    → subscribers to gold news
# - "news:nasdaq"  → subscribers to nasdaq news
# - "news:both"    → subscribers to all news
# - "sync:{tab_id}" → cross-tab sync channel

@socketio.on('subscribe')
def handle_subscribe(data):
    asset = data.get('asset', 'both')
    room = f"news:{asset}"
    join_room(room)
    emit('subscribed', {'asset': asset, 'room': room})

@socketio.on('unsubscribe')
def handle_unsubscribe(data):
    asset = data.get('asset', 'both')
    room = f"news:{asset}"
    leave_room(room)

@socketio.on('sync_candle_hover')
def handle_sync_hover(data):
    tab_id = data.get('tab_id')
    candle_data = data.get('candle')
    asset = data.get('asset')
    
    emit('candle_hovered', {
        'candle': candle_data,
        'asset': asset,
        'source_tab': tab_id
    }, room=f"sync:{tab_id}")

@socketio.on('sync_news_click')
def handle_sync_click(data):
    tab_id = data.get('tab_id')
    news_item = data.get('news')
    
    emit('news_item_clicked', {
        'news': news_item,
        'source_tab': tab_id
    }, room=f"sync:{tab_id}")

@socketio.on('join_sync')
def handle_join_sync(data):
    tab_id = data.get('tab_id')
    join_room(f"sync:{tab_id}")
    emit('sync_joined', {'tab_id': tab_id})

@socketio.on('leave_sync')
def handle_leave_sync(data):
    tab_id = data.get('tab_id')
    leave_room(f"sync:{tab_id}")

# Called by ingestion pipeline when new high-impact news arrives
def broadcast_news(news_item):
    asset_room = f"news:{news_item['asset_scope']}"
    socketio.emit('new_news', {
        'id': news_item['id'],
        'title': news_item['title'],
        'published_at': news_item['published_at'].isoformat(),
        'impact_level': news_item['impact_level'],
        'category': news_item['category'],
        'asset_scope': news_item['asset_scope'],
        'source': news_item['source_name']
    }, room=asset_room)
```

## 8.2 Client-Side WebSocket (News Terminal)

```javascript
// frontend/static/news_terminal/news_sync.js

class NewsSyncManager {
    constructor() {
        this.socket = null;
        this.tabId = crypto.randomUUID();
        this.syncEnabled = false;
        this.bc = null;
        
        this._initWebSocket();
        this._initBroadcastChannel();
    }
    
    _initWebSocket() {
        this.socket = io(window.location.origin, {
            transports: ['websocket', 'polling']
        });
        
        this.socket.on('connect', () => {
            this.socket.emit('join_sync', { tab_id: this.tabId });
        });
        
        this.socket.on('candle_hovered', (data) => {
            if (data.source_tab !== this.tabId && this.syncEnabled) {
                this._onCandleHoveredFromOtherTab(data);
            }
        });
        
        this.socket.on('news_item_clicked', (data) => {
            if (data.source_tab !== this.tabId && this.syncEnabled) {
                this._onNewsClickedFromOtherTab(data);
            }
        });
        
        this.socket.on('new_news', (data) => {
            this._onNewNewsLive(data);
        });
    }
    
    _initBroadcastChannel() {
        if ('BroadcastChannel' in window) {
            this.bc = new BroadcastChannel('news_candle_sync');
            this.bc.onmessage = (event) => {
                const data = event.data;
                if (data.tabId !== this.tabId && this.syncEnabled) {
                    this._handleCrossTabMessage(data);
                }
            };
        }
    }
    
    toggleSync() {
        this.syncEnabled = !this.syncEnabled;
        return this.syncEnabled;
    }
    
    broadcastCandleHover(candleData) {
        const msg = { tabId: this.tabId, type: 'candle_hover', candle: candleData };
        if (this.bc) this.bc.postMessage(msg);
        if (this.socket) this.socket.emit('sync_candle_hover', { 
            tab_id: this.tabId, 
            candle: candleData 
        });
    }
    
    broadcastNewsClick(newsData) {
        const msg = { tabId: this.tabId, type: 'news_click', news: newsData };
        if (this.bc) this.bc.postMessage(msg);
        if (this.socket) this.socket.emit('sync_news_click', { 
            tab_id: this.tabId, 
            news: newsData 
        });
    }
}
```

---

# 9. NEWS TERMINAL PAGE

## 9.1 HTML Structure

```html
<!-- frontend/templates/news.html -->
<!DOCTYPE html>
<html lang="en-GB">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>News Terminal</title>
    <link rel="stylesheet" href="/static/styles.css">
    <link rel="stylesheet" href="/static/dark_mode.css">
    <link rel="stylesheet" href="/static/news_terminal/news_styles.css">
    <script>
        (function(){try{var t=localStorage.getItem('kbt_theme');
        if(t==='dark')document.documentElement.setAttribute('data-theme','dark');
        }catch(e){}})();
    </script>
</head>
<body class="flex-column overflow-hidden">
    
    <!-- Same top bar as chart terminal (brand, timezone, dark mode) -->
    <header id="appTopBar" class="appTopBar">...</header>
    
    <!-- Main Toolbar -->
    <div id="controls">
        <!-- Row 1: Asset & Date Filters -->
        <div class="controlRow">
            <label>Asset</label>
            <select id="newsAssetFilter">
                <option value="gold">Gold (XAU/USD)</option>
                <option value="nasdaq">NASDAQ (US100)</option>
                <option value="both" selected>Both</option>
            </select>
            
            <label>Date</label>
            <input type="date" id="newsDate" value="2024-06-27">
            
            <label>Impact</label>
            <select id="newsImpactFilter">
                <option value="all" selected>All</option>
                <option value="high">High Only</option>
                <option value="high,medium">High + Medium</option>
            </select>
            
            <label>Category</label>
            <select id="newsCategoryFilter">
                <option value="all" selected>All Categories</option>
            </select>
        </div>
        
        <!-- Row 2: Search & Sync -->
        <div class="controlRow">
            <input type="text" id="newsSearch" placeholder="Search news..." style="flex:1">
            <button id="newsSearchBtn">Search</button>
            
            <button id="syncToggleBtn" class="sync-off" title="Toggle sync with Chart Terminal (S)">
                Sync: OFF
            </button>
            
            <button id="exportNewsBtn">Export CSV</button>
        </div>
    </div>
    
    <!-- Main Content Area (3-column layout) -->
    <div class="news-layout">
        
        <!-- LEFT: Timeline / Calendar -->
        <div class="news-timeline-panel" id="newsTimeline">
            <div class="timeline-header">
                <button id="timelinePrevMonth">&laquo;</button>
                <span id="timelineMonthLabel">June 2024</span>
                <button id="timelineNextMonth">&raquo;</button>
            </div>
            <div class="timeline-calendar" id="timelineCalendar"></div>
            <div class="timeline-stats" id="timelineStats"></div>
        </div>
        
        <!-- CENTER: News Feed -->
        <div class="news-feed-panel" id="newsFeed">
            <div class="news-feed-header">
                <span id="newsFeedTitle">News Feed</span>
                <span id="newsFeedCount" class="muted">0 items</span>
            </div>
            <div class="news-feed-list" id="newsFeedList"></div>
            <div class="news-feed-pagination" id="newsPagination"></div>
        </div>
        
        <!-- RIGHT: Hover Detail Panel -->
        <div class="news-detail-panel" id="newsDetail">
            <div class="detail-empty">
                <p>Hover a candle on the Chart Terminal to see news for that time period.</p>
                <p class="muted">Or click a news item to see details.</p>
            </div>
        </div>
    </div>
    
    <script src="https://cdnjs.cloudflare.com/ajax/libs/socket.io/4.7.4/socket.io.min.js"></script>
    <script src="/static/shared/sync_manager.js"></script>
    <script src="/static/shared/timezone_utils.js"></script>
    <script src="/static/news_terminal/news_sync.js"></script>
    <script src="/static/news_terminal/news_feed.js"></script>
    <script src="/static/news_terminal/news_timeline.js"></script>
    <script src="/static/news_terminal/news_hover.js"></script>
    <script src="/static/news_terminal/news_search.js"></script>
    <script src="/static/news_terminal/news_app.js"></script>
</body>
</html>
```

## 9.2 News Feed Rendering

```javascript
// frontend/static/news_terminal/news_feed.js

class NewsFeed {
    constructor(container) {
        this.container = container;
        this.items = [];
        this.selectedId = null;
    }
    
    renderItems(newsItems) {
        this.items = newsItems;
        this.container.innerHTML = '';
        
        newsItems.forEach(item => {
            const el = this._createNewsItem(item);
            this.container.appendChild(el);
        });
    }
    
    _createNewsItem(item) {
        const div = document.createElement('div');
        div.className = `news-item news-item--${item.impact_level}`;
        div.dataset.id = item.id;
        div.dataset.time = item.published_at;
        
        const time = document.createElement('span');
        time.className = 'news-item__time';
        time.textContent = this._formatTime(item.published_at);
        
        const impact = document.createElement('span');
        impact.className = `news-item__impact news-item__impact--${item.impact_level}`;
        impact.textContent = item.impact_level.toUpperCase();
        
        const cat = document.createElement('span');
        cat.className = 'news-item__category';
        cat.style.backgroundColor = item.category.color;
        cat.textContent = item.category.name;
        
        const title = document.createElement('div');
        title.className = 'news-item__title';
        title.textContent = item.title;
        
        const source = document.createElement('span');
        source.className = 'news-item__source';
        source.textContent = item.source;
        
        const assets = document.createElement('div');
        assets.className = 'news-item__assets';
        item.asset_scope.forEach(a => {
            const tag = document.createElement('span');
            tag.className = `news-item__asset-tag news-item__asset-tag--${a}`;
            tag.textContent = a.toUpperCase();
            assets.appendChild(tag);
        });
        
        div.append(time, impact, cat, title, source, assets);
        
        div.addEventListener('click', () => this._onItemClick(item));
        
        return div;
    }
    
    _formatTime(isoString) {
        const date = new Date(isoString);
        return date.toISOString().slice(11, 16);
    }
    
    _onItemClick(item) {
        this.selectedId = item.id;
        this.container.querySelectorAll('.news-item').forEach(el => {
            el.classList.toggle('news-item--selected', el.dataset.id == item.id);
        });
        window.newsDetail.showItem(item);
        window.syncManager.broadcastNewsClick({
            id: item.id,
            published_at: item.published_at
        });
    }
}
```

## 9.3 News Item CSS

```css
/* frontend/static/news_terminal/news_styles.css */

.news-layout {
    display: flex;
    flex: 1 1 auto;
    min-height: 0;
    gap: 0;
}

.news-timeline-panel {
    flex: 0 0 260px;
    border-right: 1px solid var(--dm-border, #e5e7eb);
    display: flex;
    flex-direction: column;
    overflow-y: auto;
}

.news-feed-panel {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-right: 1px solid var(--dm-border, #e5e7eb);
}

.news-detail-panel {
    flex: 0 0 380px;
    overflow-y: auto;
    padding: 12px;
}

.news-item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--dm-border, #f1f5f9);
    cursor: pointer;
    transition: background 0.12s ease;
}

.news-item:hover {
    background: var(--dm-surface-hi, #f8fafc);
}

.news-item--high { border-left: 3px solid #ef4444; }
.news-item--medium { border-left: 3px solid #f59e0b; }
.news-item--low { border-left: 3px solid #94a3b8; }

.news-item__time {
    font-size: 12px;
    font-weight: 600;
    color: var(--dm-text-2, #475569);
    min-width: 44px;
}

.news-item__impact {
    font-size: 9px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 4px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.news-item__impact--high { background: #fef2f2; color: #dc2626; }
.news-item__impact--medium { background: #fffbeb; color: #d97706; }
.news-item__impact--low { background: #f1f5f9; color: #64748b; }

.news-item__category {
    font-size: 10px;
    padding: 2px 8px;
    border-radius: 10px;
    color: #fff;
    font-weight: 500;
}

.news-item__title {
    flex: 1 1 100%;
    font-size: 13px;
    line-height: 1.4;
    color: var(--dm-text, #101828);
}

.news-item__source {
    font-size: 11px;
    color: var(--dm-text-muted, #94a3b8);
}

.news-item__assets { display: flex; gap: 4px; }

.news-item__asset-tag {
    font-size: 9px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 3px;
    letter-spacing: 0.5px;
}

.news-item__asset-tag--gold { background: #fef3c7; color: #92400e; }
.news-item__asset-tag--nasdaq { background: #dbeafe; color: #1e40af; }

[data-theme="dark"] .news-item__impact--high { background: rgba(239,68,68,0.15); color: #f87171; }
[data-theme="dark"] .news-item__impact--medium { background: rgba(245,158,11,0.15); color: #fbbf24; }
[data-theme="dark"] .news-item__impact--low { background: rgba(100,116,139,0.15); color: #94a3b8; }
[data-theme="dark"] .news-item__asset-tag--gold { background: rgba(245,158,11,0.15); color: #fbbf24; }
[data-theme="dark"] .news-item__asset-tag--nasdaq { background: rgba(59,130,246,0.15); color: #60a5fa; }
```

---

# 10. CHART-NEWS INTEGRATION & SYNC

## 10.1 Two Modes of Operation

### Mode 1: Independent (Sync OFF)
- Chart Terminal and News Terminal operate as separate pages
- User manually switches between tabs
- Each page is fully functional on its own

### Mode 2: Synced (Sync ON)
- Both pages open in separate browser tabs
- **Chart Terminal → News Terminal**: Hovering a candle sends the candle's time range to News Terminal, which filters/highlights news for that window
- **News Terminal → Chart Terminal**: Clicking a news item scrolls the chart to that time and highlights the corresponding candle

## 10.2 Sync Protocol

```
CHART TERMINAL TAB                    NEWS TERMINAL TAB
═════════════════                    ═════════════════

User hovers candle at 14:00-15:00
        │
        ▼
subscribeCrosshairMove() ──────► BroadcastChannel.postMessage({
  fires with candle data           type: 'candle_hover',
                                   time: 1719436800,
                                   symbol: 'xauusd',
                                   open: 2324.5,
                                   close: 2328.7
                                 })
                                       │
                                       ▼
                                 NewsSyncManager receives
                                 Calls fetch('/api/news/time-range?start=...&end=...&asset=gold')
                                       │
                                       ▼
                                 newsFeed.renderItems(response.data.news)
                                 newsHover.highlightTimeRange(14:00, 15:00)


User clicks "Fed Powell: Rate Pause" news item
        │
        ▼
NewsSyncManager.broadcastNewsClick() ──► BroadcastChannel.postMessage({
                                            type: 'news_click',
                                            published_at: '2024-06-27T14:15:00Z'
                                          })
                                               │
                                               ▼
                                         Chart Terminal receives
                                         chart.timeScale().scrollToPosition(
                                           timeToLogical(1719436800), 5
                                         )
                                         series.setMarkers([{
                                           time: 1719436800,
                                           position: 'aboveBar',
                                           color: '#ef4444',
                                           shape: 'circle',
                                           text: 'Fed Powell'
                                         }])
```

## 10.3 Sync Toggle Key

```javascript
// In both chart terminal and news terminal:

document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    
    if (e.key === 's' || e.key === 'S') {
        const syncEnabled = window.syncManager.toggleSync();
        updateSyncButton(syncEnabled);
        showToast(syncEnabled ? 'Sync ON — connected to other terminal' : 'Sync OFF');
    }
});

function updateSyncButton(enabled) {
    const btn = document.getElementById('syncToggleBtn');
    if (btn) {
        btn.textContent = enabled ? 'Sync: ON' : 'Sync: OFF';
        btn.className = enabled ? 'sync-on' : 'sync-off';
    }
}
```

---

# 11. HOVER INTERACTION LOGIC

## 11.1 Chart Terminal Side (Sending Hover Data)

```javascript
// In app_simulation_module.js (modified)

chart.subscribeCrosshairMove(({ time, point, seriesData }) => {
    if (!time) return;
    
    const candleData = series.data().find(d => d.time === time);
    if (!candleData) return;
    
    const candleStart = candleData.time;
    const candleEnd = candleStart + (granularityMinutes * 60);
    
    if (window.syncManager && window.syncManager.syncEnabled) {
        window.syncManager.broadcastCandleHover({
            time: candleStart,
            end_time: candleEnd,
            symbol: chartObj.symbolKey,
            granularity: chartObj.granularityKey,
            open: candleData.open,
            high: candleData.high,
            low: candleData.low,
            close: candleData.close
        });
    }
    
    if (chartObj.newsTooltipEnabled) {
        fetchNewsForCandle(chartObj, candleStart, candleEnd);
    }
});

async function fetchNewsForCandle(chartObj, startTime, endTime) {
    const url = `/api/news/time-range?start=${startTimeISO}&end=${endTimeISO}&asset=${chartObj.symbolKey}`;
    
    try {
        const resp = await fetch(url);
        const data = await resp.json();
        
        if (data.ok && data.data.news.length > 0) {
            showNewsTooltip(chartObj, data.data.news);
        } else {
            hideNewsTooltip(chartObj);
        }
    } catch (err) {
        // Silent fail
    }
}

function showNewsTooltip(chartObj, newsItems) {
    let tooltip = chartObj.newsTooltipEl;
    if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.className = 'chart-news-tooltip';
        chartObj.canvasEl.appendChild(tooltip);
        chartObj.newsTooltipEl = tooltip;
    }
    
    tooltip.innerHTML = newsItems.map(item => `
        <div class="tooltip-news-item tooltip-news-item--${item.impact_level}">
            <span class="tooltip-news-time">${formatTime(item.published_at)}</span>
            <span class="tooltip-news-impact">${item.impact_level}</span>
            <span class="tooltip-news-category" style="background:${item.category.color}">${item.category.name}</span>
            <div class="tooltip-news-title">${item.title}</div>
        </div>
    `).join('');
    
    tooltip.style.display = 'block';
}
```

## 11.2 Chart Terminal Side (Receiving News Click from News Terminal)

```javascript
if (window.syncManager) {
    window.syncManager.onNewsClick = (newsData) => {
        const timeUnix = Math.floor(new Date(newsData.published_at).getTime() / 1000);
        
        const chartObj = window.charts.find(c => 
            c.symbolKey === newsData.asset_scope || 
            c.symbolKey === 'both'
        );
        
        if (chartObj) {
            const logicalRange = chartObj.chart.timeScale().getVisibleLogicalRange();
            chartObj.chart.timeScale().scrollToPosition(
                timeUnix - (logicalRange.to - logicalRange.from) / 2, 
                0
            );
            
            chartObj.series.setMarkers([
                ...existingMarkers,
                {
                    time: timeUnix,
                    position: 'aboveBar',
                    color: '#ef4444',
                    shape: 'circle',
                    text: newsData.title.substring(0, 30) + '...'
                }
            ]);
        }
    };
}
```

## 11.3 News Terminal Side (Receiving Candle Hover)

```javascript
// frontend/static/news_terminal/news_hover.js

class NewsHoverPanel {
    constructor(detailPanel) {
        this.detailPanel = detailPanel;
        this.currentNews = [];
    }
    
    async onCandleHovered(candleData) {
        const { time, end_time, symbol } = candleData;
        
        const startISO = new Date(time * 1000).toISOString();
        const endISO = new Date(end_time * 1000).toISOString();
        const asset = symbol === 'gold' ? 'gold' : 'nasdaq';
        
        try {
            const resp = await fetch(
                `/api/news/time-range?start=${startISO}&end=${endISO}&asset=${asset}`
            );
            const data = await resp.json();
            
            if (data.ok) {
                this.currentNews = data.data.news;
                this._renderHoverPanel(candleData, data.data.news);
            }
        } catch (err) {
            console.error('Failed to fetch news for candle:', err);
        }
    }
    
    _renderHoverPanel(candle, news) {
        this.detailPanel.innerHTML = '';
        
        const header = document.createElement('div');
        header.className = 'detail-candle-header';
        header.innerHTML = `
            <div class="detail-candle-time">${new Date(candle.time * 1000).toISOString()}</div>
            <div class="detail-candle-ohlc">
                <span class="ohlc-o">O: ${candle.open}</span>
                <span class="ohlc-h">H: ${candle.high}</span>
                <span class="ohlc-l">L: ${candle.low}</span>
                <span class="ohlc-c">C: ${candle.close}</span>
            </div>
            <div class="detail-news-count">${news.length} news items in this candle</div>
        `;
        this.detailPanel.appendChild(header);
        
        if (news.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'detail-empty';
            empty.textContent = 'No news events during this candle.';
            this.detailPanel.appendChild(empty);
            return;
        }
        
        const list = document.createElement('div');
        list.className = 'detail-news-list';
        
        news.forEach(item => {
            const el = document.createElement('div');
            el.className = `detail-news-item detail-news-item--${item.impact_level}`;
            el.innerHTML = `
                <div class="detail-news-item-header">
                    <span class="detail-news-time">${new Date(item.published_at).toISOString().slice(11, 19)}</span>
                    <span class="detail-news-impact detail-news-impact--${item.impact_level}">
                        ${item.impact_level.toUpperCase()}
                    </span>
                </div>
                <div class="detail-news-category" style="background:${item.category.color}">
                    ${item.category.name}
                </div>
                <div class="detail-news-title">${item.title}</div>
                ${item.summary ? `<div class="detail-news-summary">${item.summary}</div>` : ''}
                <div class="detail-news-source">${item.source}</div>
            `;
            
            el.addEventListener('click', () => {
                window.syncManager.broadcastNewsClick(item);
            });
            
            list.appendChild(el);
        });
        
        this.detailPanel.appendChild(list);
    }
}
```

## 11.4 News Markers on Chart

```javascript
async function loadNewsMarkers(chartObj) {
    if (!chartObj.showNewsMarkers) return;
    
    const range = chartObj.chart.timeScale().getVisibleLogicalRange();
    if (!range) return;
    
    const visibleCandles = chartObj.displayData.filter(c => 
        c.time >= range.from && c.time <= range.to
    );
    
    if (visibleCandles.length === 0) return;
    
    const startTime = visibleCandles[0].time;
    const endTime = visibleCandles[visibleCandles.length - 1].time + (chartObj.granularity * 60);
    
    try {
        const resp = await fetch(
            `/api/news-markers/${chartObj.symbolKey}/${chartObj.granularityKey}/${startTime}/${endTime}`
        );
        const data = await resp.json();
        
        if (data.ok && data.data.markers.length > 0) {
            chartObj.series.setMarkers(data.data.markers);
        }
    } catch (err) {
        // Silent fail
    }
}

// Debounced reload on viewport change
chartObj.chart.timeScale().subscribeVisibleLogicalRangeChange(
    debounce(() => loadNewsMarkers(chartObj), 80)
);
```

---

# 12. HISTORICAL BACKFILL SYSTEM

## 12.1 Backfill Priority & Strategy

| Source | Backfill Depth | Strategy | Priority |
|--------|---------------|----------|----------|
| FRED API | 5+ years | API bulk download (all series) | P1 |
| Investing.com | 2 years | Scraper with date pagination | P1 |
| Forex Factory | 2 years | Scraper with month navigation | P1 |
| TradingEconomics | 2 years | Scraper with date range | P2 |
| NewsAPI | 1 month (free tier limit) | API with date params | P3 |
| GNews | 1 month (free tier limit) | API with date params | P3 |
| BLS | 3 years | BLS API v2 (bulk download) | P2 |
| BEA | 3 years | API with date range | P2 |
| Federal Reserve | 2 years | Scraper of statements/minutes page | P1 |
| US Treasury | 2 years | Scraper of auction results page | P3 |
| Twitter/X | 1 month (API limits) | Search API with date filter | P4 |
| ForexLive RSS | 1 month | RSS historical feed | P4 |

## 12.2 Backfill Orchestrator

```python
# ingestion/backfill/backfill_manager.py

class BackfillManager:
    def __init__(self):
        self.workers = self._load_workers()
        self.target_start = datetime(2022, 1, 1)
        self.target_end = datetime.utcnow()
    
    def run_full_backfill(self):
        for worker in sorted(self.workers, key=lambda w: w.backfill_priority):
            if not worker.is_active:
                continue
            
            last_fetched = self._get_last_fetched(worker.source_id)
            start_date = max(self.target_start, last_fetched or self.target_start)
            
            if start_date >= self.target_end:
                print(f"[{worker.name}] Already up to date.")
                continue
            
            print(f"[{worker.name}] Backfilling from {start_date} to {self.target_end}")
            
            for chunk_start, chunk_end in self._date_chunks(start_date, self.target_end):
                try:
                    items = worker.backfill(chunk_start, chunk_end)
                    processed = self._process_items(items, worker)
                    self._update_last_fetched(worker.source_id, chunk_end)
                    
                    print(f"  [{worker.name}] {chunk_start.date()} -> "
                          f"{chunk_end.date()}: {processed} items stored")
                    
                    time.sleep(worker.rate_limit_seconds)
                    
                except Exception as e:
                    print(f"  [{worker.name}] ERROR at {chunk_start}: {e}")
    
    def _date_chunks(self, start, end, chunk_days=30):
        current = start
        while current < end:
            chunk_end = min(current + timedelta(days=chunk_days), end)
            yield current, chunk_end
            current = chunk_end
    
    def _process_items(self, items, worker):
        count = 0
        for item in items:
            if self._is_duplicate(item):
                continue
            classification = classify_news(item.title, item.content, item.raw_metadata)
            self._store_news_item(item, classification, worker, is_backfilled=True)
            count += 1
        return count
```

## 12.3 Per-Source Backfill Strategies

### FRED API (Easiest - has bulk historical)
```python
# ingestion/api_workers/fred_worker.py
class FREDWorker(BaseWorker):
    FRED_SERIES = {
        'DFF':       {'category': 'Interest Rate', 'asset': 'both'},
        'CPIAUCSL':  {'category': 'CPI', 'asset': 'both'},
        'UNRATE':    {'category': 'Employment', 'asset': 'both'},
        'PAYEMS':    {'category': 'Employment', 'asset': 'both'},
        'GDP':       {'category': 'GDP', 'asset': 'both'},
        'T10Y2Y':    {'category': 'Yield', 'asset': 'both'},
        'DGS10':     {'category': 'Yield', 'asset': 'both'},
        'UMCSENT':   {'category': 'Consumer', 'asset': 'nasdaq'},
        'HOUST':     {'category': 'Housing', 'asset': 'both'},
    }
    
    def backfill(self, start_date, end_date):
        items = []
        for series_id, meta in self.FRED_SERIES.items():
            url = "https://api.stlouisfed.org/fred/series/observations"
            params = {
                'series_id': series_id,
                'api_key': self.api_key,
                'file_type': 'json',
                'observation_start': start_date.strftime('%Y-%m-%d'),
                'observation_end': end_date.strftime('%Y-%m-%d'),
            }
            resp = requests.get(url, params=params)
            data = resp.json()
            
            for obs in data.get('observations', []):
                if obs['value'] == '.':
                    continue
                items.append(RawNewsItem(
                    title=f"{meta['category']}: {series_id} = {obs['value']}",
                    content=f"FRED economic data release. Series: {series_id}, Value: {obs['value']}",
                    published_at=parse_fred_date(obs['date']),
                    source_url=f"https://fred.stlouisfed.org/series/{series_id}",
                    source_guid=f"fred_{series_id}_{obs['date']}",
                    raw_metadata={'series_id': series_id, 'value': obs['value']}
                ))
        return items
```

### Investing.com (Best historical calendar)
```python
# ingestion/scraper_workers/investing_com.py
class InvestingComWorker(BaseWorker):
    def backfill(self, start_date, end_date):
        items = []
        current = start_date
        
        while current <= end_date:
            url = "https://www.investing.com/economic-calendar/Service/getCalendarFilteredData"
            data = {
                'country[]': [5, 39, 32, 6, 37],
                'importance': [1, 2, 3],
                'timeZone': 28,
                'timeFilter': 'timeOnly',
                'currentTab': 'custom',
                'startDate': current.strftime('%d-%m-%Y'),
                'endDate': current.strftime('%d-%m-%Y'),
            }
            
            headers = {
                'User-Agent': 'Mozilla/5.0 ...',
                'X-Requested-With': 'XMLHttpRequest'
            }
            
            resp = requests.post(url, data=data, headers=headers)
            soup = BeautifulSoup(resp.text, 'lxml')
            
            for row in soup.select('tr.js-event-item'):
                title = row.select_one('.eventTitle').text.strip()
                time_str = row.select_one('.time').text.strip()
                actual = row.select_one('.act').text.strip()
                forecast = row.select_one('.fore').text.strip()
                importance = len(row.select('.icGray'))
                
                items.append(RawNewsItem(
                    title=title,
                    content=f"Actual: {actual}, Forecast: {forecast}",
                    published_at=parse_investing_datetime(current, time_str),
                    source_guid=f"investing_{title}_{current.strftime('%Y%m%d')}_{time_str}",
                    raw_metadata={'actual': actual, 'forecast': forecast, 'importance': importance}
                ))
            
            current += timedelta(days=1)
            time.sleep(2)
        
        return items
```

### Federal Reserve (FOMC statements, speeches, minutes)
```python
# ingestion/scraper_workers/federal_reserve.py
class FederalReserveWorker(BaseWorker):
    def backfill(self, start_date, end_date):
        items = []
        
        # 1. FOMC Statements page
        fomc_url = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"
        resp = requests.get(fomc_url)
        soup = BeautifulSoup(resp.text, 'lxml')
        
        for link in soup.select('a[href*="fomcminutes"]'):
            href = link['href']
            meeting_date = parse_fomc_date(link.text)
            
            if meeting_date and start_date <= meeting_date <= end_date:
                statement_resp = requests.get(f"https://www.federalreserve.gov{href}")
                statement_soup = BeautifulSoup(statement_resp.text, 'lxml')
                content = statement_soup.select_one('.col-xs-12').text.strip()
                
                items.append(RawNewsItem(
                    title=f"FOMC Statement - {meeting_date.strftime('%B %Y')}",
                    content=content[:2000],
                    published_at=meeting_date.replace(hour=18, tzinfo=timezone.utc),
                    source_url=f"https://www.federalreserve.gov{href}",
                    source_guid=f"fomc_statement_{meeting_date.strftime('%Y%m%d')}",
                    raw_metadata={'type': 'fomc_statement'}
                ))
        
        # 2. Fed speeches
        speeches_url = "https://www.federalreserve.gov/newsevents/speeches.htm"
        resp = requests.get(speeches_url)
        soup = BeautifulSoup(resp.text, 'lxml')
        
        for item_el in soup.select('.news__item'):
            date_el = item_el.select_one('.news__item-date')
            title_el = item_el.select_one('.news__item-title a')
            
            if date_el and title_el:
                speech_date = parse_us_date(date_el.text.strip())
                if speech_date and start_date <= speech_date <= end_date:
                    items.append(RawNewsItem(
                        title=title_el.text.strip(),
                        content=None,
                        published_at=speech_date.replace(hour=14, tzinfo=timezone.utc),
                        source_url=f"https://www.federalreserve.gov{title_el['href']}",
                        source_guid=f"fed_speech_{speech_date.strftime('%Y%m%d')}",
                        raw_metadata={'type': 'fed_speech'}
                    ))
        
        return items
```

## 12.4 Backfill Execution Plan

```
PHASE 1 (Day 1-2): Seed high-value structured sources
  ├── FRED API: Full 5-year history (automated, fast)
  ├── BLS API: 3-year NFP/CPI data
  ├── BEA API: GDP, trade data
  └── Federal Reserve: FOMC statements + speeches

PHASE 2 (Day 3-5): Scrape calendar sites
  ├── Investing.com: 2-year economic calendar
  ├── Forex Factory: 2-year calendar
  └── TradingEconomics: 2-year indicators

PHASE 3 (Day 6-7): Fill news gaps
  ├── NewsAPI: 1 month recent (free tier limit)
  ├── GNews: 1 month recent
  ├── ForexLive RSS: 1 month
  └── Twitter/X: 1 month (API limits)

PHASE 4 (Ongoing): Real-time ingestion
  └── All workers switch to real-time mode after backfill completes
```

---

# 13. EDGE CASES & ERROR HANDLING

## 13.1 Deduplication

**Problem**: Same news appears from multiple sources (e.g., NFP number from BLS + NewsAPI + ForexLive).

**Solution**: Three-layer deduplication:

```python
# dedup/dedup_engine.py

class DedupEngine:
    def __init__(self, db):
        self.db = db
    
    def is_duplicate(self, item: RawNewsItem) -> tuple[bool, int | None]:
        content_hash = self._compute_hash(item.title, item.content)
        
        # Layer 1: Exact content hash match
        existing = self.db.query_one(
            "SELECT id FROM news WHERE content_hash = %s LIMIT 1",
            (content_hash,)
        )
        if existing:
            return True, existing['id']
        
        # Layer 2: Source GUID match
        if item.source_guid:
            existing = self.db.query_one(
                "SELECT id FROM news WHERE source_id = %s AND source_guid = %s LIMIT 1",
                (item.source_id, item.source_guid)
            )
            if existing:
                return True, existing['id']
        
        # Layer 3: Fuzzy title match within 5-minute window
        fuzzy_title = self._normalize_title(item.title)
        existing = self.db.query_one(
            """SELECT id, title FROM news 
               WHERE ABS(TIMESTAMPDIFF(SECOND, published_at, %s)) < 300
                 AND asset_scope = %s
               ORDER BY ABS(TIMESTAMPDIFF(SECOND, published_at, %s))
               LIMIT 5""",
            (item.published_at, item.asset_scope, item.published_at)
        )
        
        if existing:
            existing_norm = self._normalize_title(existing['title'])
            similarity = self._jaccard_similarity(fuzzy_title, existing_norm)
            if similarity > 0.8:
                return True, existing['id']
        
        return False, None
    
    def _compute_hash(self, title: str, content: str | None) -> str:
        normalized = re.sub(r'\s+', ' ', (title + ' ' + (content or '')).lower().strip())
        return hashlib.sha256(normalized.encode('utf-8')).hexdigest()
    
    def _normalize_title(self, title: str) -> str:
        title = re.sub(r'[^\w\s]', '', title.lower())
        stopwords = {'the', 'a', 'an', 'is', 'was', 'for', 'in', 'on', 'at', 'to', 'of'}
        return ' '.join(w for w in title.split() if w not in stopwords)
    
    def _jaccard_similarity(self, a: str, b: str) -> float:
        set_a = set(a.split())
        set_b = set(b.split())
        if not set_a or not set_b:
            return 0.0
        return len(set_a & set_b) / len(set_a | set_b)
```

## 13.2 Timezone Handling

**Rule**: ALL timestamps stored as UTC in MySQL. Conversion to display timezone happens ONLY in the frontend.

```python
# Backend: Always UTC
from datetime import datetime, timezone

# When storing:
published_at = item.published_at.replace(tzinfo=None)  # Strip TZ before MySQL

# When querying:
# Always pass UTC times to the API
```

```javascript
// Frontend: Convert UTC to display timezone for display
function formatInTZ(utcUnix, tz) {
    return new Date(utcUnix * 1000).toLocaleString('en-GB', {
        timeZone: tz,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: false
    });
}
```

## 13.3 News Spanning Multiple Candles

**Problem**: A news event published at 14:55 falls in the 14:00-15:00 candle AND the 15:00-16:00 candle.

**Solution**: Query uses `published_at >= candle_start AND published_at <= candle_end`. The news appears ONLY in the candle it was published in. For **high-impact** events, we add a "bleed" flag that shows them in the candle immediately after as well:

```sql
SELECT 
    n.id, n.title, n.published_at, n.impact_level,
    CASE 
        WHEN n.published_at >= :candle_start AND n.published_at <= :candle_end THEN 'during'
        WHEN n.published_at > :candle_end 
             AND n.published_at <= DATE_ADD(:candle_end, INTERVAL :bleed_minutes MINUTE)
             AND n.impact_level = 'high' THEN 'after'
        ELSE NULL
    END as timing
FROM news n
WHERE (
    (n.published_at >= :candle_start AND n.published_at <= :candle_end)
    OR 
    (n.impact_level = 'high' 
     AND n.published_at > :candle_end 
     AND n.published_at <= DATE_ADD(:candle_end, INTERVAL :bleed_minutes MINUTE))
)
AND FIND_IN_SET(:asset, n.asset_scope) > 0
ORDER BY n.published_at ASC;
```

## 13.4 Missing Data Gaps

**Solution**:
- Frontend shows "No news events during this period" with a muted message
- Timeline view marks gaps (weekends, holidays) with a different background color
- API response includes `data_completeness` flag:

```json
{
    "ok": true,
    "data": {
        "news": [],
        "completeness": {
            "has_data": false,
            "backfill_status": "complete|partial|none",
            "known_gap": false,
            "gap_reason": "weekend|holiday|pre_backfill_start"
        }
    }
}
```

## 13.5 Rate Limiting & Error Recovery

```python
# ingestion/base_worker.py

class BaseWorker:
    MAX_RETRIES = 3
    RETRY_BACKOFF = [1, 5, 15]
    
    def safe_fetch(self):
        for attempt in range(self.MAX_RETRIES):
            try:
                return self.fetch()
            except requests.exceptions.HTTPError as e:
                if e.response.status_code == 429:
                    wait = int(e.response.headers.get('Retry-After', self.RETRY_BACKOFF[attempt]))
                    time.sleep(wait)
                elif e.response.status_code >= 500:
                    time.sleep(self.RETRY_BACKOFF[attempt])
                else:
                    raise
            except requests.exceptions.RequestException:
                time.sleep(self.RETRY_BACKOFF[attempt])
        
        self._log_error(f"Failed after {self.MAX_RETRIES} retries")
        return []
```

## 13.6 Empty Hover (No News in Candle)

```javascript
function renderEmptyHoverPanel(candleData) {
    detailPanel.innerHTML = `
        <div class="detail-empty">
            <div class="detail-empty-title">No News Events</div>
            <div class="detail-empty-text">
                No ${candleData.symbol.toUpperCase()} news during this candle's window.
            </div>
            <div class="detail-empty-hint">
                ${candleData.symbol === 'gold' ? 'Gold' : 'NASDAQ'} 
                candles during quiet periods typically show no news.
            </div>
        </div>
    `;
}
```

---

# 14. IMPLEMENTATION PHASES

## Phase 1: Database & Backend Foundation (Week 1)
- [ ] Create MySQL database and run schema.sql
- [ ] Set up Flask app with project structure
- [ ] Implement `database/connection.py` (connection pool)
- [ ] Implement `models/news.py` (CRUD operations)
- [ ] Implement `api/news_routes.py` (all endpoints)
- [ ] Test hover query performance (<100ms target)
- [ ] Set up `config.py` and `.env` with all API keys

## Phase 2: News Ingestion Pipeline (Week 2)
- [ ] Implement `ingestion/base_worker.py`
- [ ] Implement `classification/keyword_rules.py`
- [ ] Implement `classification/llm_classifier.py`
- [ ] Implement `dedup/dedup_engine.py`
- [ ] Implement top 3 API workers (FRED, NewsAPI, Twelve Data)
- [ ] Implement top 3 scraper workers (Investing.com, Forex Factory, Fed Reserve)
- [ ] Set up `ingestion/scheduler.py` with APScheduler
- [ ] Test: manually ingest 100 news items, verify dedup + classification

## Phase 3: Historical Backfill (Week 3)
- [ ] Implement `ingestion/backfill/backfill_manager.py`
- [ ] Run FRED API backfill (5 years of economic data)
- [ ] Run Investing.com calendar backfill (2 years)
- [ ] Run Forex Factory calendar backfill (2 years)
- [ ] Run Federal Reserve backfill (FOMC + speeches)
- [ ] Verify: hover over a candle from 2023, confirm news appears
- [ ] Index and optimize MySQL for backfilled data volume

## Phase 4: WebSocket & Real-Time (Week 3-4)
- [ ] Set up Flask-SocketIO in app.py
- [ ] Implement `websocket/handlers.py` (all events)
- [ ] Implement remaining API workers + scrapers
- [ ] Implement RSS workers (ForexLive, LiveSquawk)
- [ ] Implement Twitter/X worker
- [ ] Test: real-time news appears in feed within seconds of ingestion

## Phase 5: News Terminal Frontend (Week 4-5)
- [ ] Create `news.html` template
- [ ] Implement `news_feed.js` (news list rendering)
- [ ] Implement `news_timeline.js` (calendar/heatmap)
- [ ] Implement `news_hover.js` (hover panel when synced)
- [ ] Implement `news_search.js` (search + filters)
- [ ] Implement `news_styles.css` (complete styling)
- [ ] Implement `news_sync.js` (cross-tab sync)
- [ ] Dark mode support for all news components

## Phase 6: Chart Terminal Integration (Week 5-6)
- [ ] Modify chart terminal to support news sync
- [ ] Implement `sync_manager.js` (shared BroadcastChannel + WS)
- [ ] Add news markers (pins/flags) on chart
- [ ] Add news tooltip on candle hover (small popup)
- [ ] Add sync toggle key (S)
- [ ] Test: open both tabs, enable sync, hover candle -> news filters

## Phase 7: Polish & Optimization (Week 6-7)
- [ ] Performance test hover queries with 50K+ news items
- [ ] Add MySQL table partitions for production data volume
- [ ] Implement news export (CSV)
- [ ] Add loading states and error handling
- [ ] Add toast notifications for live news
- [ ] Responsive design adjustments
- [ ] Final dark mode polish
- [ ] Documentation

---

# 15. API REFERENCE (ALL ENDPOINTS)

## News API

| Endpoint | Method | Purpose | Performance |
|----------|--------|---------|-------------|
| `/api/news/time-range` | GET | **Hover query** - news in a time window, filtered by asset | <100ms |
| `/api/news/date` | GET | All news for a date, grouped by hour | <200ms |
| `/api/news/recent` | GET | Latest N news items (live feed) | <50ms |
| `/api/news/search` | GET | Full-text search with filters + pagination | <300ms |
| `/api/news/candle/:symbol/:tf/:ts` | GET | Pre-computed news for a specific candle | <100ms |
| `/api/news/timeline/:year/:month` | GET | Monthly overview (day-level counts) | <150ms |
| `/api/news/categories` | GET | List all news categories | <10ms |
| `/api/news/sources` | GET | List all news sources + status | <10ms |
| `/api/news/backfill/status` | GET | Backfill progress per source | <50ms |

## Chart Terminal API (Existing + Additions)

| Endpoint | Method | Purpose | Note |
|----------|--------|---------|------|
| `/api/export-manifest` | GET | Symbol/dataset discovery | Existing |
| `/data/exports/<path>` | GET | Serve static JSON candle files | Existing |
| `/api/news-markers/:sym/:tf/:start/:end` | GET | News markers for chart overlay | **New** |

## WebSocket Events

| Event | Direction | Purpose |
|-------|-----------|---------|
| `subscribe` | Client -> Server | Subscribe to news for an asset |
| `unsubscribe` | Client -> Server | Unsubscribe from news |
| `new_news` | Server -> Client | Push new high-impact news |
| `join_sync` | Client -> Server | Join cross-tab sync channel |
| `leave_sync` | Client -> Server | Leave sync channel |
| `sync_candle_hover` | Client -> Server | Candle hovered on chart |
| `candle_hovered` | Server -> Client | Forwarded candle hover (to other tab) |
| `sync_news_click` | Client -> Server | News item clicked |
| `news_item_clicked` | Server -> Client | Forwarded news click (to other tab) |

---

# APPENDIX A: Keyword Classification Reference

## Gold-Specific Keywords
```
gold, xau, xauusd, bullion, precious metal, gold price, gold futures,
gold etf, spdr gold, gld, safe haven, safe-haven demand, gold reserves,
central bank gold, gold demand, physical gold, gold mining, goldcorp,
newmont mining, barrick gold, gold spot, gold comex
```

## NASDAQ-Specific Keywords
```
nasdaq, nasdaq 100, nasdaq100, us100, tech stocks, technology sector,
magnificent seven, mag7, faang, big tech, semiconductor, chip,
nvidia, nvda, apple, aapl, microsoft, msft, google, googl, alphabet,
amazon, amzn, meta, facebook, tesla, tsla, amd, intel, intc,
qualcomm, qcom, broadcom, avago, adobe, adbe, salesforce, crm,
netflix, nflx, service now, now, snowflake, snow, palantir, pltr,
tech earnings, big tech earnings, semiconductor stocks
```

## Macro Keywords (Affects Both)
```
federal reserve, fed, fomc, interest rate, rate hike, rate cut,
rate decision, monetary policy, nonfarm payroll, nfp, non-farm,
payroll, cpi, inflation, consumer price, ppi, producer price,
gdp, gross domestic product, unemployment, jobless claims,
pmi, ism manufacturing, ism services, tariff, trade war, trade deal,
trade deficit, debt ceiling, us debt, treasury, dollar, dxy,
us dollar index, geopolitical, war, conflict, sanctions, oil, crude,
recession, economic growth, retail sales, consumer spending,
housing starts, existing home sales, pce, personal consumption,
yield, treasury yield, bond yield, 10-year, 2-year, yield curve,
quantitative easing, qe, quantitative tightening, qt, taper,
stimulus, fiscal policy, government spending, debt, deficit
```

---

# APPENDIX B: MySQL Index Performance Notes

The composite index `idx_news_published_asset (published_at, asset_scope)` is the single most important index in the system.

**Expected query plan:**
```
EXPLAIN SELECT ... FROM news n
WHERE n.published_at >= '2024-06-27 00:00:00'
  AND n.published_at <= '2024-06-27 01:00:00'
  AND FIND_IN_SET('gold', n.asset_scope) > 0;

+----+------+-------------------------+----------------------------+
| id | type | key                     | Extra                      |
+----+------+-------------------------+----------------------------+
| 1  | range| idx_news_published_asset| Using where; Using index   |
+----+------+-------------------------+----------------------------+
```

With 50,000 news items (2 years of data), a typical hover query on a 1-hour candle should scan ~5-20 rows and execute in **5-30ms**.
