-- FairWheels analysis queries (MySQL 8 compatible; tested with DuckDB via scripts/02_run_sql.py).
-- Each query starts with a "-- name:" line so the runner can save its result.

-- name: q01_market_overview
SELECT COUNT(*)                         AS listings,
       COUNT(DISTINCT brand)            AS brands,
       COUNT(DISTINCT model)            AS models,
       ROUND(AVG(selling_price) / 100000, 2) AS avg_price_lakh,
       ROUND(AVG(km_driven), 0)         AS avg_km,
       ROUND(AVG(age_years), 1)         AS avg_age_years
FROM listings;

-- name: q02_brand_value
SELECT brand,
       COUNT(*)                                   AS listings,
       ROUND(AVG(selling_price) / 100000, 2)      AS avg_price_lakh,
       ROUND(AVG(age_years), 1)                   AS avg_age,
       ROUND(AVG(km_driven), 0)                   AS avg_km
FROM listings
GROUP BY brand
HAVING COUNT(*) >= 50
ORDER BY listings DESC;

-- name: q03_price_by_age_band
SELECT CASE WHEN age_years <= 2 THEN '0-2 yrs'
            WHEN age_years <= 5 THEN '3-5 yrs'
            WHEN age_years <= 8 THEN '6-8 yrs'
            WHEN age_years <= 11 THEN '9-11 yrs'
            ELSE '12+ yrs' END                     AS age_band,
       COUNT(*)                                    AS listings,
       ROUND(AVG(selling_price) / 100000, 2)       AS avg_price_lakh,
       ROUND(AVG(km_driven), 0)                    AS avg_km
FROM listings
GROUP BY 1
ORDER BY MIN(age_years);

-- name: q04_owner_penalty_same_model_year
-- Compare each listing with the average first-owner price of the same model and year.
WITH first_owner AS (
    SELECT model, year, AVG(selling_price) AS fo_avg, COUNT(*) AS n
    FROM listings WHERE owner_rank = 1
    GROUP BY model, year HAVING COUNT(*) >= 3
)
SELECT l.owner,
       COUNT(*)                                                  AS listings,
       ROUND(AVG(l.selling_price / f.fo_avg - 1) * 100, 1)       AS avg_gap_vs_first_owner_pct
FROM listings l
JOIN first_owner f ON f.model = l.model AND f.year = l.year
GROUP BY l.owner, l.owner_rank
ORDER BY l.owner_rank;

-- name: q05_same_car_price_spread
-- "Same car, different price": spread of asking prices inside one model + year.
SELECT model, year,
       COUNT(*)                                        AS listings,
       ROUND(MIN(selling_price) / 100000, 2)           AS min_lakh,
       ROUND(AVG(selling_price) / 100000, 2)           AS avg_lakh,
       ROUND(MAX(selling_price) / 100000, 2)           AS max_lakh,
       ROUND(MAX(selling_price) * 1.0 / MIN(selling_price), 2) AS max_to_min_ratio
FROM listings
GROUP BY model, year
HAVING COUNT(*) >= 15
ORDER BY max_to_min_ratio DESC
LIMIT 15;

-- name: q06_seller_type_mix
SELECT seller_type,
       COUNT(*)                                   AS listings,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS share_pct,
       ROUND(AVG(selling_price) / 100000, 2)      AS avg_price_lakh,
       ROUND(AVG(age_years), 1)                   AS avg_age
FROM listings
GROUP BY seller_type
ORDER BY listings DESC;

-- name: q07_high_usage_flags
-- Usage intensity = km_driven / age. Bands are an analyst assumption (8k-15k km/yr treated as normal private use).
SELECT CASE WHEN km_per_year < 8000  THEN 'a) Low (<8k km/yr)'
            WHEN km_per_year < 15000 THEN 'b) Normal (8-15k)'
            WHEN km_per_year < 25000 THEN 'c) Heavy (15-25k)'
            ELSE 'd) Very heavy (25k+, likely taxi/fleet)' END AS usage_band,
       COUNT(*)                                       AS listings,
       ROUND(AVG(selling_price) / 100000, 2)          AS avg_price_lakh,
       ROUND(AVG(age_years), 1)                       AS avg_age
FROM listings
GROUP BY 1
ORDER BY 1;

-- name: q08_top_models_rank
SELECT model, listings, avg_price_lakh,
       RANK() OVER (ORDER BY listings DESC) AS popularity_rank
FROM (
    SELECT model, COUNT(*) AS listings, ROUND(AVG(selling_price) / 100000, 2) AS avg_price_lakh
    FROM listings GROUP BY model
) t
ORDER BY popularity_rank
LIMIT 12;

-- name: q09_verdict_by_seller
-- Needs the fair_price table (run scripts/03_analysis.py first).
SELECT l.seller_type,
       COUNT(*)                                                         AS listings,
       ROUND(100.0 * SUM(CASE WHEN f.verdict = 'Overpriced' THEN 1 ELSE 0 END) / COUNT(*), 1)          AS overpriced_pct,
       ROUND(100.0 * SUM(CASE WHEN f.verdict = 'Too cheap - inspect' THEN 1 ELSE 0 END) / COUNT(*), 1) AS too_cheap_pct,
       ROUND(AVG(f.gap_pct), 1)                                         AS avg_gap_pct
FROM listings l JOIN fair_price f ON f.listing_id = l.listing_id
GROUP BY l.seller_type
ORDER BY listings DESC;

-- name: q10_most_overpriced_models
SELECT l.model,
       COUNT(*)                                                 AS listings,
       ROUND(100.0 * SUM(CASE WHEN f.verdict = 'Overpriced' THEN 1 ELSE 0 END) / COUNT(*), 1) AS overpriced_pct,
       ROUND(AVG(l.selling_price - f.fair_price) / 1000, 1)     AS avg_gap_thousand_inr
FROM listings l JOIN fair_price f ON f.listing_id = l.listing_id
GROUP BY l.model
HAVING COUNT(*) >= 40
ORDER BY overpriced_pct DESC
LIMIT 10;
