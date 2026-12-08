-- FairWheels: MySQL 8 schema for cleaned CarDekho used-car listings.
-- Load data/processed/listings_clean.csv with LOAD DATA (see sql/README in main README).
CREATE TABLE IF NOT EXISTS listings (
    listing_id     INT            NOT NULL PRIMARY KEY,
    name           VARCHAR(120)   NOT NULL,
    year           SMALLINT       NOT NULL,
    selling_price  INT            NOT NULL,   -- INR
    km_driven      INT            NOT NULL,
    fuel           VARCHAR(10)    NOT NULL,   -- Diesel / Petrol / CNG / LPG
    seller_type    VARCHAR(20)    NOT NULL,   -- Individual / Dealer / Trustmark Dealer
    transmission   VARCHAR(10)    NOT NULL,   -- Manual / Automatic
    owner          VARCHAR(25)    NOT NULL,
    seats          TINYINT        NOT NULL,
    brand          VARCHAR(30)    NOT NULL,
    model          VARCHAR(60)    NOT NULL,
    age_years      TINYINT        NOT NULL,   -- 2020 snapshot year minus model year
    owner_rank     TINYINT        NOT NULL,   -- 1 = first owner ... 4 = fourth & above
    mileage_kmpl   DECIMAL(5,2)   NOT NULL,
    engine_cc      SMALLINT       NOT NULL,
    max_power_bhp  DECIMAL(6,2)   NOT NULL,
    price_lakh     DECIMAL(8,4)   NOT NULL,
    km_per_year    DECIMAL(10,2)  NOT NULL,
    INDEX idx_model_year (model, year),
    INDEX idx_brand (brand)
);

-- Fair-price predictions written back by scripts/03_analysis.py (out-of-fold, so no leakage).
CREATE TABLE IF NOT EXISTS fair_price (
    listing_id     INT            NOT NULL PRIMARY KEY,
    fair_price     INT            NOT NULL,
    gap_pct        DECIMAL(7,2)   NOT NULL,  -- (asking - fair) / fair * 100
    verdict        VARCHAR(20)    NOT NULL,  -- Overpriced / Fair / Too cheap - inspect
    FOREIGN KEY (listing_id) REFERENCES listings(listing_id)
);
