-- Collection Stats "Value over time" timed out (3s anon statement timeout) on
-- any Binder past a few hundred Printings: every price row was a separate
-- heap fetch through (card_id, captured_on), about 97 pages per Printing.
--
-- 1. A covering index, so the function reads prices from the index alone
--    (a couple of pages per Printing rather than one per day).
-- 2. Vacuum the table after roughly each daily ingest. Index-only scans need
--    the visibility map, and the default insert threshold (20% of the table)
--    left the newest month of rows unmarked.
-- 3. The function now sums price changes instead of building a
--    Printing x day grid. Same arguments, same rows returned.
--
-- After applying, run once (cannot run inside a migration transaction):
--   VACUUM (ANALYZE) public.fab_price_history;

CREATE INDEX IF NOT EXISTS fab_price_history_card_day_prices_idx
  ON public.fab_price_history (card_id, captured_on)
  INCLUDE (tcg_market, tcg_low, cm_trend, cm_low);

ALTER TABLE public.fab_price_history SET (
  autovacuum_vacuum_insert_scale_factor = 0,
  autovacuum_vacuum_insert_threshold = 15000
);

-- Unchanged contract (see 20261115150000): a Printing with no snapshot on a
-- day carries its most recent price from the previous 7 days; with none in
-- that span it is left out of the day and counted in unpriced_copies. Days
-- where nothing is priced are omitted.
--
-- How: each priced snapshot holds from its own day until the Printing's next
-- priced snapshot, or 8 days later, whichever is first. It adds its value on
-- the first of those days and takes it away on the last; the running total of
-- those changes is the value held on each day.
CREATE OR REPLACE FUNCTION public.fab_collection_value_history(
  p_source text,
  p_card_ids text[],
  p_quantities integer[],
  p_days integer DEFAULT 90
)
RETURNS TABLE (
  captured_on date,
  total_value numeric,
  priced_copies integer,
  unpriced_copies integer
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_source IS DISTINCT FROM 'tcgplayer' AND p_source IS DISTINCT FROM 'cardmarket' THEN
    RAISE EXCEPTION 'fab_collection_value_history: p_source must be tcgplayer or cardmarket, got %', p_source;
  END IF;
  IF p_days IS NULL OR p_days < 7 OR p_days > 120 THEN
    RAISE EXCEPTION 'fab_collection_value_history: p_days must be between 7 and 120, got %', p_days;
  END IF;
  IF COALESCE(array_length(p_card_ids, 1), 0) <> COALESCE(array_length(p_quantities, 1), 0) THEN
    RAISE EXCEPTION 'fab_collection_value_history: p_card_ids and p_quantities must be the same length';
  END IF;
  IF COALESCE(array_length(p_card_ids, 1), 0) > 5000 THEN
    RAISE EXCEPTION 'fab_collection_value_history: at most 5000 Printings per call';
  END IF;

  RETURN QUERY
  WITH held AS (
    SELECT u.cid, SUM(u.qty)::integer AS qty
    FROM unnest(p_card_ids, p_quantities) AS u(cid, qty)
    WHERE u.cid IS NOT NULL AND u.qty > 0
    GROUP BY u.cid
  ),
  -- 7 extra leading days so the first day of the window can carry a price forward.
  px AS (
    SELECT
      h.card_id,
      h.captured_on AS day,
      CASE
        WHEN p_source = 'tcgplayer' THEN COALESCE(NULLIF(h.tcg_market, 0), NULLIF(h.tcg_low, 0))
        ELSE COALESCE(NULLIF(h.cm_trend, 0), NULLIF(h.cm_low, 0))
      END AS price
    FROM public.fab_price_history h
    WHERE h.card_id = ANY (ARRAY(SELECT hh.cid FROM held hh))
      AND h.captured_on >= current_date - p_days - 7
      AND h.captured_on <= current_date
  ),
  spans AS (
    SELECT
      p.card_id,
      p.day,
      p.price,
      LEAST(LEAD(p.day) OVER (PARTITION BY p.card_id ORDER BY p.day), p.day + 8) AS ends
    FROM px p
    WHERE p.price IS NOT NULL
  ),
  deltas AS (
    SELECT s.day, s.price * hh.qty AS dv, hh.qty AS dq
    FROM spans s JOIN held hh ON hh.cid = s.card_id
    UNION ALL
    SELECT s.ends, -s.price * hh.qty, -hh.qty
    FROM spans s JOIN held hh ON hh.cid = s.card_id
  ),
  per_day AS (
    SELECT d.day, SUM(d.dv) AS dv, SUM(d.dq) AS dq
    FROM deltas d
    GROUP BY d.day
  ),
  running AS (
    SELECT
      dd.day::date AS day,
      SUM(COALESCE(pd.dv, 0)) OVER (ORDER BY dd.day) AS total,
      SUM(COALESCE(pd.dq, 0)) OVER (ORDER BY dd.day) AS priced
    FROM generate_series(current_date - p_days - 7, current_date, interval '1 day') AS dd(day)
    LEFT JOIN per_day pd ON pd.day = dd.day::date
  )
  SELECT
    r.day,
    ROUND(r.total, 2),
    r.priced::integer,
    ((SELECT COALESCE(SUM(hh.qty), 0) FROM held hh) - r.priced)::integer
  FROM running r
  WHERE r.day >= current_date - p_days
    AND r.priced > 0
  ORDER BY r.day;
END;
$$;
