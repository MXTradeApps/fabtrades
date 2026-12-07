-- Trending: leave art cards out of the catalog-wide lists.
--
-- Art cards (GEM Pack double sided art cards, Antiquity Pack and High Seas art
-- cards, set art cards) are collectibles that cannot be played. They trade at
-- $1 to $5 on a handful of listings, so a single sale moves them 100%+ and
-- they crowd real cards out of Rising and Falling.
--
-- How the catalog marks them: TCGplayer gives every art card the rarity
-- 'None' and no card type. Two set art cards carry the rarity 'Token' instead
-- and are caught by their name ("... Art Card"). Extended Art and Alternate
-- Art printings are real cards with a real rarity and stay in.
--
-- The filter applies only when p_card_ids is NULL, which is the catalog-wide
-- Trending list. When a caller passes its own card ids (the "Your binders"
-- strip and Collection Stats price moves), art cards the person owns still
-- show, because those lists are about their collection.
--
-- Both functions keep their signature, columns, caps and ranking, so every
-- released app version keeps working and picks the change up with no update:
--   fab_trending_movers  web Trending, web Collection Stats, mobile after 1.0.5
--   fab_recent_movers    mobile 1.0.5 Trending, mobile Collection Stats
-- Each body is otherwise identical to 20261116140000 and 20260826154500.

CREATE OR REPLACE FUNCTION public.fab_trending_movers(
  p_source text,
  p_days integer DEFAULT 7,
  p_sort text DEFAULT 'percent',
  p_min_price numeric DEFAULT 0,
  p_card_ids text[] DEFAULT NULL,
  p_limit integer DEFAULT 10
)
RETURNS TABLE (
  direction text,
  rank integer,
  direction_total integer,
  price_kind text,
  card_id text,
  name text,
  set_name text,
  finish text,
  image_url text,
  start_price numeric,
  start_on date,
  latest_price numeric,
  percent_change numeric,
  amount_change numeric,
  history numeric[]
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_latest date;
BEGIN
  IF p_source IS DISTINCT FROM 'tcgplayer' AND p_source IS DISTINCT FROM 'cardmarket' THEN
    RAISE EXCEPTION 'fab_trending_movers: p_source must be tcgplayer or cardmarket, got %', p_source;
  END IF;
  IF p_days IS NULL OR p_days < 2 OR p_days > 90 THEN
    RAISE EXCEPTION 'fab_trending_movers: p_days must be between 2 and 90, got %', p_days;
  END IF;
  IF p_sort IS DISTINCT FROM 'percent' AND p_sort IS DISTINCT FROM 'amount' THEN
    RAISE EXCEPTION 'fab_trending_movers: p_sort must be percent or amount, got %', p_sort;
  END IF;
  IF p_limit IS NOT NULL AND p_limit < 1 THEN
    RAISE EXCEPTION 'fab_trending_movers: p_limit must be positive, got %', p_limit;
  END IF;
  IF p_card_ids IS NOT NULL AND cardinality(p_card_ids) = 0 THEN
    RETURN;
  END IF;

  SELECT max(h.captured_on) INTO v_latest
  FROM public.fab_price_history h
  WHERE h.captured_on >= CURRENT_DATE - 2;
  IF v_latest IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH obs AS (
    SELECT
      h.card_id AS cid,
      h.captured_on AS day,
      CASE WHEN p_source = 'tcgplayer' THEN h.tcg_low ELSE h.cm_low END AS low,
      CASE WHEN p_source = 'tcgplayer' THEN h.tcg_market ELSE h.cm_trend END AS mkt
    FROM public.fab_price_history h
    WHERE (
        h.captured_on BETWEEN (v_latest - p_days - 2) AND (v_latest - p_days)
        OR h.captured_on = v_latest
      )
      AND (p_card_ids IS NULL OR h.card_id = ANY (p_card_ids))
  ),
  start_low AS (
    SELECT DISTINCT ON (o.cid) o.cid, o.day AS s_on, o.low AS s_price
    FROM obs o
    WHERE o.day <= v_latest - p_days AND o.low IS NOT NULL
    ORDER BY o.cid, o.day DESC
  ),
  start_mkt AS (
    SELECT DISTINCT ON (o.cid) o.cid, o.day AS s_on, o.mkt AS s_price
    FROM obs o
    WHERE o.day <= v_latest - p_days AND o.mkt IS NOT NULL
    ORDER BY o.cid, o.day DESC
  ),
  latest AS (
    SELECT o.cid, o.low, o.mkt
    FROM obs o
    WHERE o.day = v_latest
  ),
  cand AS (
    SELECT 'gainer'::text AS dir, 'low'::text AS kind, sl.cid, sl.s_on, sl.s_price, l.low AS l_price
    FROM start_low sl
    JOIN latest l ON l.cid = sl.cid
    WHERE l.low > sl.s_price
    UNION ALL
    SELECT 'loser'::text, 'market'::text, sm.cid, sm.s_on, sm.s_price, l.mkt
    FROM start_mkt sm
    JOIN latest l ON l.cid = sm.cid
    WHERE l.mkt < sm.s_price
  ),
  scored AS (
    SELECT
      cd.dir,
      cd.kind,
      c.id AS cid,
      c.name AS c_name,
      st.name AS c_set,
      COALESCE(c.sub_type_name, '') AS c_finish,
      c.image_url AS c_image,
      cd.s_on,
      cd.s_price,
      cd.l_price,
      (cd.l_price - cd.s_price) AS amt,
      (cd.l_price - cd.s_price) / cd.s_price AS pct
    FROM cand cd
    JOIN public.fab_cards c ON c.id = cd.cid
    JOIN public.fab_sets st ON st.group_id = c.set_id
    WHERE c.is_sealed = false
      AND (p_card_ids IS NOT NULL OR (c.rarity IS DISTINCT FROM 'None' AND c.name NOT ILIKE '%art card%'))
      AND cd.s_price >= 1
      AND cd.s_price <= 10000
      AND cd.l_price <= 10000
      AND abs((cd.l_price - cd.s_price) / cd.s_price) <= 10
      AND GREATEST(cd.s_price, cd.l_price) >= COALESCE(p_min_price, 0)
  ),
  ranked AS (
    SELECT
      sc.*,
      ROW_NUMBER() OVER (
        PARTITION BY sc.dir
        ORDER BY
          CASE WHEN p_sort = 'amount' THEN abs(sc.amt) ELSE abs(sc.pct) END DESC,
          sc.cid ASC
      ) AS rn,
      COUNT(*) OVER (PARTITION BY sc.dir) AS total
    FROM scored sc
  )
  SELECT
    r.dir,
    r.rn::integer,
    r.total::integer,
    r.kind,
    r.cid,
    r.c_name,
    r.c_set,
    r.c_finish,
    r.c_image,
    r.s_price,
    r.s_on,
    r.l_price,
    r.pct,
    r.amt,
    (
      SELECT array_agg(
        CASE
          WHEN r.kind = 'low' THEN
            CASE WHEN p_source = 'tcgplayer' THEN h.tcg_low ELSE h.cm_low END
          ELSE
            CASE WHEN p_source = 'tcgplayer' THEN h.tcg_market ELSE h.cm_trend END
        END
        ORDER BY h.captured_on
      )
      FROM public.fab_price_history h
      WHERE h.card_id = r.cid
        AND h.captured_on >= r.s_on
        AND CASE
          WHEN r.kind = 'low' THEN
            CASE WHEN p_source = 'tcgplayer' THEN h.tcg_low ELSE h.cm_low END
          ELSE
            CASE WHEN p_source = 'tcgplayer' THEN h.tcg_market ELSE h.cm_trend END
        END IS NOT NULL
    )
  FROM ranked r
  WHERE p_limit IS NULL OR r.rn <= p_limit
  ORDER BY r.dir, r.rn;
END;
$$;

COMMENT ON FUNCTION public.fab_trending_movers(text, integer, text, numeric, text[], integer) IS
  'Trending page movers: risers by catalog Low, fallers by Market/Trend, with window, sort, price floor and sparkline history. Catalog-wide lists leave out art cards.';

GRANT EXECUTE ON FUNCTION public.fab_trending_movers(text, integer, text, numeric, text[], integer) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.fab_recent_movers(
  p_source text,
  p_card_ids text[] DEFAULT NULL
)
RETURNS TABLE (
  direction text,
  rank integer,
  card_id text,
  name text,
  set_name text,
  finish text,
  image_url text,
  start_low numeric,
  start_on date,
  latest_low numeric,
  percent_change numeric,
  amount_change numeric
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_source IS DISTINCT FROM 'tcgplayer' AND p_source IS DISTINCT FROM 'cardmarket' THEN
    RAISE EXCEPTION 'fab_recent_movers: p_source must be tcgplayer or cardmarket, got %', p_source;
  END IF;

  IF p_card_ids IS NOT NULL AND cardinality(p_card_ids) = 0 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH start_obs AS (
    SELECT DISTINCT ON (h.card_id)
      h.card_id,
      h.captured_on AS start_on,
      CASE
        WHEN p_source = 'tcgplayer' THEN h.tcg_low
        ELSE h.cm_low
      END AS start_low
    FROM public.fab_price_history h
    WHERE h.captured_on BETWEEN (CURRENT_DATE - 5) AND (CURRENT_DATE - 3)
      AND CASE
        WHEN p_source = 'tcgplayer' THEN h.tcg_low
        ELSE h.cm_low
      END IS NOT NULL
      AND (p_card_ids IS NULL OR h.card_id = ANY (p_card_ids))
    ORDER BY h.card_id, h.captured_on DESC
  ),
  eligible AS (
    SELECT
      c.id AS card_id,
      c.name,
      s.name AS set_name,
      COALESCE(c.sub_type_name, '') AS finish,
      c.image_url,
      so.start_on,
      so.start_low,
      CASE
        WHEN p_source = 'tcgplayer' THEN p.tcg_low
        ELSE p.cm_low
      END AS latest_low
    FROM start_obs so
    JOIN public.fab_cards c ON c.id = so.card_id
    JOIN public.fab_sets s ON s.group_id = c.set_id
    JOIN public.fab_card_prices p ON p.card_id = c.id
    WHERE c.is_sealed = false
      AND (p_card_ids IS NOT NULL OR (c.rarity IS DISTINCT FROM 'None' AND c.name NOT ILIKE '%art card%'))
      AND so.start_low >= 1
      AND so.start_low <= 10000
      AND CASE
        WHEN p_source = 'tcgplayer' THEN p.tcg_low
        ELSE p.cm_low
      END IS NOT NULL
      AND CASE
        WHEN p_source = 'tcgplayer' THEN p.tcg_low
        ELSE p.cm_low
      END <= 10000
      AND CASE
        WHEN p_source = 'tcgplayer' THEN p.tcg_low
        ELSE p.cm_low
      END IS DISTINCT FROM so.start_low
  ),
  scored AS (
    SELECT
      e.*,
      (e.latest_low - e.start_low) AS amount_change,
      (e.latest_low - e.start_low) / e.start_low AS percent_change
    FROM eligible e
    WHERE abs((e.latest_low - e.start_low) / e.start_low) <= 10
  ),
  ranked AS (
    SELECT
      CASE WHEN sc.percent_change > 0 THEN 'gainer' ELSE 'loser' END AS direction,
      sc.card_id,
      sc.name,
      sc.set_name,
      sc.finish,
      sc.image_url,
      sc.start_low,
      sc.start_on,
      sc.latest_low,
      sc.percent_change,
      sc.amount_change,
      ROW_NUMBER() OVER (
        PARTITION BY CASE WHEN sc.percent_change > 0 THEN 'gainer' ELSE 'loser' END
        ORDER BY
          CASE WHEN sc.percent_change > 0 THEN sc.percent_change END DESC,
          CASE WHEN sc.percent_change < 0 THEN sc.percent_change END ASC,
          sc.card_id ASC
      ) AS rank
    FROM scored sc
  )
  SELECT
    r.direction,
    r.rank::integer,
    r.card_id,
    r.name,
    r.set_name,
    r.finish,
    r.image_url,
    r.start_low,
    r.start_on,
    r.latest_low,
    r.percent_change,
    r.amount_change
  FROM ranked r
  WHERE r.rank <= 10
  ORDER BY r.direction, r.rank;
END;
$$;

COMMENT ON FUNCTION public.fab_recent_movers(text, text[]) IS
  'Rank recent Low movers. Eligibility, window, floor, outlier cap, and order must match packages/contracts/recent_movers.json. Catalog-wide lists also leave out art cards (SQL only).';
