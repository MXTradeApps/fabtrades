/**
 * Read-only access to the shared Supabase card/price database (see
 * docs/mobile/DATABASE.md). This replaces the old committed CSV/JSON price
 * files under public/price-guide — the daily "Update FAB Prices" GitHub
 * Action ingests TCGCSV data straight into the database, and every surface
 * (web, mobile, build scripts) reads from there.
 *
 * Dependency-free on purpose: it runs both in the browser (Vite bundle) and
 * in Node 18+ (scripts/generateCatalog.js and scripts/generateSeoPages.js at
 * build time).
 *
 * At runtime the browser normally reads none of this: `fetchCatalog()` prefers
 * the static snapshot the build produces, and only falls back to these queries.
 * See the bottom of this file.
 */

// The publishable key is safe to ship in clients: all card/price tables are
// public read-only via RLS. Only the pipeline's service_role key can write. Which
// project it points at is what matters, so it comes from the environment.
import { requireSupabaseConfig } from '../config/env.js';

const PAGE_SIZE = 1000; // PostgREST caps a single response at 1000 rows.

const restFetch = async (pathAndQuery, headers = {}, { method = 'GET', body, signal } = {}) => {
    // Resolved per request rather than at import, so a misconfigured deploy reports
    // the missing variable instead of failing to load the module.
    const { url, key } = requireSupabaseConfig();
    const response = await fetch(`${url}/rest/v1/${pathAndQuery}`, {
        method,
        // Prices change on every pipeline run. A cached GET of `updated_at` or of
        // the catalog itself would keep the previous ingest on screen.
        cache: 'no-store',
        headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...headers
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        ...(signal ? { signal } : {}),
    });
    if (!response.ok) {
        throw new Error(`FAB database request failed (${response.status}): ${pathAndQuery}`);
    }
    return response;
};

const restGet = async (pathAndQuery, options = {}) =>
    (await restFetch(pathAndQuery, {}, options)).json();

// Only the columns the web app actually consumes. Note the absences: the view
// also exposes clean_name, tcgplayer_url and modified_on, but nothing renders
// them, and across ~17k printings they are a fifth of the payload.
const CARD_COLUMNS = [
    'id', 'product_id', 'set_id', 'name', 'image_url',
    'sub_type_name', 'rarity', 'collector_number',
    'card_type', 'card_sub_type', 'card_class', 'talent', 'pitch', 'cost',
    'power', 'defense', 'life', 'intellect', 'set_name',
    'tcg_low', 'tcg_mid', 'tcg_high', 'tcg_market', 'tcg_direct_low',
    'cm_avg', 'cm_low', 'cm_trend', 'cm_avg_foil', 'cm_low_foil', 'cm_trend_foil'
].join(',');

const catalogPage = (offset) =>
    `fab_cards_with_prices?select=${CARD_COLUMNS}` +
    `&is_sealed=eq.false&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`;

/**
 * Map a fab_cards_with_prices row to the row shape the app has always used
 * (the old consolidated-data.json / TCGCSV column names), so downstream code
 * (card objects, set grouping, SEO pages) is source-agnostic.
 */
const mapRowToLegacyShape = (row) => ({
    productId: row.product_id,
    name: row.name || '',
    groupId: row.set_id,
    imageUrl: row.image_url || '',
    lowPrice: row.tcg_low,
    midPrice: row.tcg_mid,
    highPrice: row.tcg_high,
    marketPrice: row.tcg_market,
    directLowPrice: row.tcg_direct_low,
    cardmarketTrend: row.cm_trend,
    cardmarketLow: row.cm_low,
    cardmarketAvg: row.cm_avg,
    cardmarketTrendFoil: row.cm_trend_foil,
    cardmarketLowFoil: row.cm_low_foil,
    cardmarketAvgFoil: row.cm_avg_foil,
    subTypeName: row.sub_type_name || '',
    extRarity: row.rarity || '',
    extNumber: row.collector_number || '',
    extCardType: row.card_type || '',
    extCardSubType: row.card_sub_type || '',
    extClass: row.card_class || '',
    extIntellect: row.intellect,
    extLife: row.life,
    extCost: row.cost,
    extPitchValue: row.pitch,
    extPower: row.power,
    extDefenseValue: row.defense,
    extTalent: row.talent || '',
    // The per-printing DB primary key ("<productId>-<subtype>") — stable
    // across ingests, used for card lookups and share-URL encoding.
    _uniqueId: row.id,
    _setName: row.set_name || ''
});

/**
 * All (non-sealed) card printings with current prices, in legacy row shape.
 *
 * The catalog is ~17 pages, and discovering the end by walking them one at a
 * time costs a full round trip per page. Asking PostgREST to report the total
 * in `Content-Range` on the first request turns the remaining sixteen into a
 * single parallel batch.
 */
export const fetchCatalogRows = async () => {
    const response = await restFetch(catalogPage(0), { Prefer: 'count=exact' });
    const firstPage = await response.json();
    const pages = [firstPage];

    if (firstPage.length === PAGE_SIZE) {
        const total = Number(String(response.headers.get('content-range') || '').split('/')[1]);
        let nextOffset = PAGE_SIZE;

        if (Number.isFinite(total) && total > PAGE_SIZE) {
            const offsets = [];
            for (let offset = PAGE_SIZE; offset < total; offset += PAGE_SIZE) offsets.push(offset);
            pages.push(...await Promise.all(offsets.map((offset) => restGet(catalogPage(offset)))));
            nextOffset = PAGE_SIZE + offsets.length * PAGE_SIZE;
        }

        // Either the count header was missing, or rows were inserted after it was
        // taken. Walk whatever is left the slow way rather than truncate.
        for (; pages[pages.length - 1].length === PAGE_SIZE; nextOffset += PAGE_SIZE) {
            pages.push(await restGet(catalogPage(nextOffset)));
        }
    }

    return pages.flat().map(mapRowToLegacyShape);
};

/** All sets (TCGplayer groups) with browse metadata. */
export const fetchSetGroups = async () => {
    const rows = await restGet(
        'fab_sets?select=group_id,name,set_number,abbreviation,published_on,is_supplemental,modified_on' +
        '&order=group_id.asc'
    );
    return rows.map((row) => ({
        groupId: row.group_id,
        name: row.name || '',
        setNumber: row.set_number,
        abbreviation: row.abbreviation || '',
        publishedOn: row.published_on || null,
        isSupplemental: !!row.is_supplemental,
        modifiedOn: row.modified_on || null
    }));
};

/**
 * Sets that have a logo stored in the database. Kept apart from `fetchSetGroups`
 * on purpose: that query feeds the catalog snapshot and must keep working against
 * a database that predates the `logo_url` column, while callers of this one treat
 * a failure as "no stored logos".
 */
export const fetchSetLogos = async (options = {}) => {
    const rows = await restGet('fab_sets?select=group_id,name,logo_url&logo_url=not.is.null', options);
    return rows.map((row) => ({
        groupId: row.group_id,
        name: row.name || '',
        logoUrl: row.logo_url
    }));
};

/** ISO timestamp of the most recent price ingest, or null when unavailable. */
export const fetchPricesUpdatedAt = async () => {
    const rows = await restGet(
        'fab_card_prices?select=updated_at&order=updated_at.desc&limit=1'
    );
    return rows[0]?.updated_at || null;
};

/**
 * Ranked recent Low movers for a marketplace. Omit [cardIds] for catalog-wide;
 * pass owned Printing ids to rank only those. Does not default a bad source.
 *
 * @param {'tcgplayer'|'cardmarket'} source
 * @param {string[]} [cardIds]
 */
export const recentMovers = async (source, cardIds) => {
    const body = { p_source: source };
    if (cardIds !== undefined) {
        body.p_card_ids = cardIds;
    }
    const response = await restFetch('rpc/fab_recent_movers', {}, { method: 'POST', body });
    return response.json();
};

/**
 * Trending page movers (`fab_trending_movers`) over [days]: risers by catalog
 * Low, fallers by Market (CardMarket: Trend), ranked by percent or amount, with
 * a price floor and per-row daily price history for sparklines. Pass [cardIds] to restrict to those Printings
 * and [limit] null for every eligible row.
 *
 * @param {'tcgplayer'|'cardmarket'} source
 * @param {{ days?: number, sort?: 'percent'|'amount', minPrice?: number, cardIds?: string[], limit?: number|null }} [opts]
 */
export const trendingMovers = async (source, {
    days = 7,
    sort = 'percent',
    minPrice = 0,
    cardIds,
    limit = 10,
} = {}) => {
    const body = {
        p_source: source,
        p_days: days,
        p_sort: sort,
        p_min_price: minPrice,
        p_limit: limit,
    };
    if (cardIds !== undefined) body.p_card_ids = cardIds;
    const response = await restFetch('rpc/fab_trending_movers', {}, { method: 'POST', body });
    return response.json();
};

// Printings per `fab_collection_value_history` request, and how many requests
// run at once. One request for a whole large Binder ran past the database's
// 3 second limit for signed-out-key requests, so the chart never loaded.
const VALUE_HISTORY_CHUNK = 400;
const VALUE_HISTORY_PARALLEL = 3;

/** Adds per-chunk value history rows together by day, oldest first. */
export const mergeValueHistoryRows = (chunks) => {
    const byDay = new Map();
    for (const rows of chunks) {
        for (const row of Array.isArray(rows) ? rows : []) {
            const day = String(row?.captured_on || '').slice(0, 10);
            if (!day) continue;
            const sum = byDay.get(day) || { cents: 0, priced: 0, unpriced: 0 };
            // Whole cents, so adding chunks cannot drift off the 2-decimal totals.
            sum.cents += Math.round(Number(row.total_value || 0) * 100);
            sum.priced += Number(row.priced_copies || 0);
            sum.unpriced += Number(row.unpriced_copies || 0);
            byDay.set(day, sum);
        }
    }
    return [...byDay.keys()].sort().map((day) => {
        const sum = byDay.get(day);
        return {
            captured_on: day,
            total_value: sum.cents / 100,
            priced_copies: sum.priced,
            unpriced_copies: sum.unpriced,
        };
    });
};

/**
 * Daily total value of the given holdings (`fab_collection_value_history`):
 * today's copies valued at each past day's price (TCGplayer Market, else Low;
 * CardMarket Trend, else Low). Rows are `{ captured_on, total_value,
 * priced_copies, unpriced_copies }`, oldest first.
 *
 * Large Binders are sent a few hundred Printings at a time and the daily
 * totals added up here. A day where one chunk has no priced card only counts
 * the other chunks; `unpriced_copies` on such a day leaves that chunk out.
 *
 * @param {'tcgplayer'|'cardmarket'} source
 * @param {Record<string, number>} copies printing id to copies held
 * @param {{ days?: number }} [opts]
 */
export const collectionValueHistory = async (source, copies, { days = 90 } = {}) => {
    const ids = Object.keys(copies || {}).filter((id) => Number(copies[id]) > 0).sort();
    if (!ids.length) return [];
    const chunks = [];
    for (let i = 0; i < ids.length; i += VALUE_HISTORY_CHUNK) {
        chunks.push(ids.slice(i, i + VALUE_HISTORY_CHUNK));
    }
    const fetchChunk = async (chunkIds) => {
        const body = {
            p_source: source,
            p_card_ids: chunkIds,
            p_quantities: chunkIds.map((id) => Math.round(Number(copies[id]))),
            p_days: days,
        };
        const response = await restFetch('rpc/fab_collection_value_history', {}, { method: 'POST', body });
        return response.json();
    };
    const results = new Array(chunks.length);
    let next = 0;
    const worker = async () => {
        while (next < chunks.length) {
            const index = next;
            next += 1;
            results[index] = await fetchChunk(chunks[index]);
        }
    };
    await Promise.all(
        Array.from({ length: Math.min(VALUE_HISTORY_PARALLEL, chunks.length) }, worker),
    );
    return chunks.length === 1 ? results[0] : mergeValueHistoryRows(results);
};

/**
 * Daily catalog snapshots for one Printing (`fab_price_history`). Empty list
 * is success (no snapshots yet), not an error. Window clipping is client-side.
 *
 * @param {string} printingId fab_cards.id (`<product_id>-<subtype>`)
 * @param {{ signal?: AbortSignal }} [opts]
 */
export const priceHistory = async (printingId, { signal } = {}) => {
    const id = encodeURIComponent(printingId);
    return restGet(
        `fab_price_history?select=card_id,captured_on,tcg_low,tcg_market,cm_low,cm_trend`
            + `&card_id=eq.${id}&order=captured_on.asc`,
        { signal },
    );
};

/**
 * Displayable recent Low change for requested Printing ids. Always sends
 * [cardIds] (empty array is zero rows). Rejects a null ids list so the
 * client cannot catalog-scan. Does not default a bad source.
 *
 * @param {'tcgplayer'|'cardmarket'} source
 * @param {string[]} cardIds
 */
export const printingRecentChanges = async (source, cardIds) => {
    if (cardIds == null) {
        throw new Error('printingRecentChanges: p_card_ids must not be null');
    }
    const response = await restFetch(
        'rpc/fab_printing_recent_changes',
        {},
        { method: 'POST', body: { p_source: source, p_card_ids: cardIds } },
    );
    return response.json();
};

/**
 * Shape of the prebuilt snapshot described below. Bumping it makes a deploy
 * ignore any snapshot written by an older build rather than misread it.
 */
export const CATALOG_SNAPSHOT_VERSION = 1;

/** Everything the app needs at startup, with `_setNumber` joined onto cards. */
export const fetchCatalogFromDatabase = async () => {
    const [rows, sets, pricesUpdatedAt] = await Promise.all([
        fetchCatalogRows(),
        fetchSetGroups(),
        fetchPricesUpdatedAt()
    ]);
    const setNumberByGroupId = new Map(
        sets.map((s) => [String(s.groupId), s.setNumber])
    );
    for (const row of rows) {
        row._setNumber = setNumberByGroupId.get(String(row.groupId)) || 0;
    }
    return { version: CATALOG_SNAPSHOT_VERSION, rows, sets, pricesUpdatedAt };
};

/**
 * URL of the catalog snapshot baked into this build, or null when there isn't
 * one. `vite.config.js` substitutes the literal; under plain Node (the SEO
 * generator) and Jest the identifier is simply absent, hence the `typeof`.
 */
const snapshotUrl = () =>
    (typeof __CATALOG_URL__ === 'undefined' ? null : __CATALOG_URL__);

const fetchCatalogSnapshot = async (url) => {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Catalog snapshot request failed (${response.status})`);
    }
    const snapshot = await response.json();
    if (snapshot?.version !== CATALOG_SNAPSHOT_VERSION || !Array.isArray(snapshot.rows)) {
        throw new Error('Catalog snapshot is malformed or from an incompatible build');
    }
    return snapshot;
};

/**
 * True when a pipeline run has written prices newer than the build-time snapshot.
 * Missing live timestamp means we cannot tell, so the snapshot stands.
 */
export function catalogSnapshotIsStale(snapshotUpdatedAt, liveUpdatedAt) {
    if (!liveUpdatedAt) return false;
    if (!snapshotUpdatedAt) return true;
    const live = Date.parse(liveUpdatedAt);
    const baked = Date.parse(snapshotUpdatedAt);
    if (Number.isNaN(live) || Number.isNaN(baked)) return liveUpdatedAt !== snapshotUpdatedAt;
    return live > baked;
}

/**
 * Resolves to the live catalog when the pipeline has published prices newer than
 * [snapshot], or to null when the snapshot is current or that cannot be told.
 * Never rejects: a failed check or read leaves the snapshot on screen.
 */
const fetchNewerCatalog = async (snapshot, liveUpdatedAtPromise) => {
    try {
        const liveUpdatedAt = await liveUpdatedAtPromise;
        if (!catalogSnapshotIsStale(snapshot.pricesUpdatedAt, liveUpdatedAt)) return null;
        console.info('[catalog] Pipeline prices are newer than this build; reading the database.');
        return await fetchCatalogFromDatabase();
    } catch (error) {
        console.warn('[catalog] Could not refresh prices from the database.', error);
        return null;
    }
};

/**
 * The catalog, preferring the snapshot `scripts/generateCatalog.js` writes at
 * build time.
 *
 * Reading it live costs eighteen paginated requests against PostgREST. The
 * snapshot is one immutable, CDN-served file instead. It is only as fresh as the
 * last deploy, though, and the price pipeline can run without that deploy
 * happening. Every load therefore checks `fab_card_prices.updated_at`, and a
 * newer timestamp means the catalog is read from the database so the site shows
 * those prices.
 *
 * How that read is delivered depends on [onRefresh]:
 *
 * - With it, the snapshot is returned as soon as it has downloaded, so search
 *   works straight away with the prices of the last deploy. The freshness check
 *   and any database read carry on in the background, and [onRefresh] receives
 *   the live catalog once, if and when it turns out to be newer.
 * - Without it, the call waits and resolves with whichever catalog is current.
 *
 * Falling back to the database also keeps `vite dev` working without a build
 * step, and covers a client whose cached bundle outlived the deploy its
 * snapshot shipped in.
 *
 * @param {{
 *   snapshotUrl?: string|null,
 *   onRefresh?: (catalog: object) => void
 * }} [options] Tests pass a snapshot URL. Production omits it and uses the URL
 *   baked into the build.
 */
export const fetchCatalog = async ({ snapshotUrl: url = snapshotUrl(), onRefresh } = {}) => {
    if (url) {
        try {
            // Started alongside the snapshot so a stale one costs no extra wait.
            const liveUpdatedAt = fetchPricesUpdatedAt().catch((error) => {
                console.warn('[catalog] Could not check price freshness.', error);
                return null;
            });
            const snapshot = await fetchCatalogSnapshot(url);
            const newer = fetchNewerCatalog(snapshot, liveUpdatedAt);
            if (onRefresh) {
                newer.then((catalog) => {
                    if (catalog) onRefresh(catalog);
                });
                return snapshot;
            }
            return (await newer) || snapshot;
        } catch (error) {
            console.warn('[catalog] Falling back to a direct database read.', error);
        }
    }
    return fetchCatalogFromDatabase();
};
