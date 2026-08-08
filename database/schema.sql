CREATE DATABASE IF NOT EXISTS news_candle_relation
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE news_candle_relation;

-- ============================================================
-- news_categories
-- ============================================================
CREATE TABLE IF NOT EXISTS news_categories (
    id          TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(50) NOT NULL UNIQUE,
    color       VARCHAR(7) NOT NULL DEFAULT '#6366f1',
    icon        VARCHAR(30) DEFAULT NULL,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT IGNORE INTO news_categories (name, color, icon) VALUES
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
-- news_sources
-- ============================================================
CREATE TABLE IF NOT EXISTS news_sources (
    id              SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name            VARCHAR(100) NOT NULL UNIQUE,
    source_type     ENUM('api','scraper','rss','social','manual') NOT NULL,
    url             VARCHAR(500) DEFAULT NULL,
    reliability     TINYINT UNSIGNED DEFAULT 5,
    is_active       TINYINT(1) DEFAULT 1,
    last_fetched_at DATETIME DEFAULT NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT IGNORE INTO news_sources (name, source_type, url, reliability) VALUES
('FRED API',              'api',     'https://fred.stlouisfed.org',           10),
('Alpha Vantage',         'api',     'https://www.alphavantage.co',           8),
('Twelve Data',           'api',     'https://twelvedata.com',                7),
('NewsAPI',               'api',     'https://newsapi.org',                   7),
('GNews',                 'api',     'https://gnews.io',                      6),
('Investing.com',         'scraper', 'https://www.investing.com',             9),
('Forex Factory',         'scraper', 'https://www.forexfactory.com',          8),
('TradingView Calendar',  'scraper', 'https://www.tradingview.com/economic-calendar/', 8),
('TradingEconomics',      'scraper', 'https://tradingeconomics.com',          8),
('BLS',                   'scraper', 'https://www.bls.gov',                   10),
('BEA',                   'scraper', 'https://www.bea.gov',                   10),
('Census.gov',            'scraper', 'https://www.census.gov',               9),
('ISM',                   'scraper', 'https://www.ismworld.org',             9),
('Federal Reserve',       'scraper', 'https://www.federalreserve.gov',       10),
('US Treasury',           'scraper', 'https://www.treasury.gov',             9),
('ForexLive RSS',         'rss',     'https://www.forexlive.com',            7),
('LiveSquawk',            'rss',     'https://www.livesquawk.com',           7),
('Twitter: @DeItaone',    'social',  'https://twitter.com/DeItaone',         8),
('Twitter: @FirstSquawk', 'social',  'https://twitter.com/FirstSquawk',      8),
('Twitter: @FinancialJuice','social','https://twitter.com/FinancialJuice',    7),
('Twitter: @federalreserve','social','https://twitter.com/federalreserve',   10),
('Twitter: @POTUS',       'social',  'https://twitter.com/POTUS',            9),
('Twitter: @realDonaldTrump','social','https://twitter.com/trump',           9);

-- ============================================================
-- news (core table)
-- ============================================================
CREATE TABLE IF NOT EXISTS news (
    id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    title           VARCHAR(500) NOT NULL,
    content         TEXT DEFAULT NULL,
    summary         VARCHAR(1000) DEFAULT NULL,

    published_at    DATETIME(3) NOT NULL,
    ingested_at     DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),

    category_id     TINYINT UNSIGNED NOT NULL,
    impact_level    ENUM('high','medium','low') NOT NULL DEFAULT 'medium',
    asset_scope     SET('gold','nasdaq') NOT NULL,

    source_id       SMALLINT UNSIGNED NOT NULL,
    source_url      VARCHAR(1000) DEFAULT NULL,
    source_guid     VARCHAR(500) DEFAULT NULL,

    content_hash    CHAR(64) NOT NULL,
    dedup_group_id  BIGINT UNSIGNED DEFAULT NULL,

    actual_value    VARCHAR(30) DEFAULT NULL,
    forecast_value  VARCHAR(30) DEFAULT NULL,
    previous_value  VARCHAR(30) DEFAULT NULL,

    confidence      DECIMAL(3,2) DEFAULT 1.00,
    is_backfilled   TINYINT(1) DEFAULT 0,

    published_date  DATE GENERATED ALWAYS AS (DATE(published_at)) STORED,

    FOREIGN KEY (category_id) REFERENCES news_categories(id),
    FOREIGN KEY (source_id)   REFERENCES news_sources(id),

    UNIQUE KEY uq_source_guid (source_id, source_guid),

    INDEX idx_news_published_asset   (published_at, asset_scope),
    INDEX idx_news_published_impact  (published_at, impact_level),
    INDEX idx_news_published_category(published_at, category_id),
    INDEX idx_news_date_asset        (published_date, asset_scope),
    INDEX idx_news_content_hash      (content_hash),
    INDEX idx_news_dedup_group       (dedup_group_id),
    INDEX idx_news_source_published  (source_id, published_at),

    FULLTEXT INDEX ft_news_title       (title),
    FULLTEXT INDEX ft_news_title_content(title, content)

) ENGINE=InnoDB
  ROW_FORMAT=COMPRESSED
  KEY_BLOCK_SIZE=8;
