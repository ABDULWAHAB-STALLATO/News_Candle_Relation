USE news_candle_relation;

-- Add released-data value columns to news (idempotent: setup_db tolerates "already exists")
ALTER TABLE news ADD COLUMN actual_value VARCHAR(30) DEFAULT NULL;
ALTER TABLE news ADD COLUMN forecast_value VARCHAR(30) DEFAULT NULL;
ALTER TABLE news ADD COLUMN previous_value VARCHAR(30) DEFAULT NULL;
