jest.mock('../../src/config/env.js', () => ({
    requireSupabaseConfig: () => ({
        url: 'https://example.supabase.co',
        key: 'anon-key',
    }),
}));

import { collectionValueHistory, mergeValueHistoryRows } from '../../src/services/fabDb.js';

const copiesOf = (count) => {
    const copies = {};
    for (let i = 0; i < count; i += 1) copies[`p${String(i).padStart(4, '0')}-Normal`] = 1;
    return copies;
};

describe('fabDb.collectionValueHistory', () => {
    beforeEach(() => {
        global.fetch = jest.fn();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('a small Binder is one request with ids and copies in step', async () => {
        const rows = [{ captured_on: '2026-12-01', total_value: 12.5, priced_copies: 3, unpriced_copies: 0 }];
        global.fetch.mockResolvedValue({ ok: true, json: async () => rows });

        const result = await collectionValueHistory('tcgplayer', { b: 2, a: 1, gone: 0 }, { days: 90 });

        expect(result).toEqual(rows);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        const [url, init] = global.fetch.mock.calls[0];
        expect(url).toBe('https://example.supabase.co/rest/v1/rpc/fab_collection_value_history');
        expect(JSON.parse(init.body)).toEqual({
            p_source: 'tcgplayer',
            p_card_ids: ['a', 'b'],
            p_quantities: [1, 2],
            p_days: 90,
        });
    });

    test('no held cards makes no request', async () => {
        expect(await collectionValueHistory('tcgplayer', {})).toEqual([]);
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('a large Binder is split into requests and the days are added up', async () => {
        global.fetch.mockImplementation(async (_url, init) => {
            const { p_card_ids: ids } = JSON.parse(init.body);
            return {
                ok: true,
                json: async () => [
                    { captured_on: '2026-12-01', total_value: ids.length * 0.1, priced_copies: ids.length, unpriced_copies: 0 },
                    { captured_on: '2026-12-02', total_value: ids.length * 0.2, priced_copies: ids.length, unpriced_copies: 0 },
                ],
            };
        });

        const result = await collectionValueHistory('tcgplayer', copiesOf(1000));

        const sizes = global.fetch.mock.calls.map(([, init]) => JSON.parse(init.body).p_card_ids.length);
        expect(sizes.sort((a, b) => a - b)).toEqual([250, 250, 250, 250]);
        const sent = global.fetch.mock.calls.flatMap(([, init]) => JSON.parse(init.body).p_card_ids);
        expect(new Set(sent).size).toBe(1000);
        expect(result).toEqual([
            { captured_on: '2026-12-01', total_value: 100, priced_copies: 1000, unpriced_copies: 0 },
            { captured_on: '2026-12-02', total_value: 200, priced_copies: 1000, unpriced_copies: 0 },
        ]);
    });

    test('one failed request fails the whole load', async () => {
        global.fetch
            .mockResolvedValueOnce({ ok: true, json: async () => [] })
            .mockResolvedValue({ ok: false, status: 500 });

        await expect(collectionValueHistory('tcgplayer', copiesOf(900))).rejects.toThrow('500');
    });
});

describe('mergeValueHistoryRows', () => {
    test('keeps a day only some chunks returned and sorts oldest first', () => {
        const merged = mergeValueHistoryRows([
            [{ captured_on: '2026-12-02', total_value: '1.10', priced_copies: 1, unpriced_copies: 1 }],
            [
                { captured_on: '2026-12-01', total_value: '2.20', priced_copies: 2, unpriced_copies: 0 },
                { captured_on: '2026-12-02', total_value: '2.20', priced_copies: 2, unpriced_copies: 0 },
            ],
        ]);
        expect(merged).toEqual([
            { captured_on: '2026-12-01', total_value: 2.2, priced_copies: 2, unpriced_copies: 0 },
            { captured_on: '2026-12-02', total_value: 3.3, priced_copies: 3, unpriced_copies: 1 },
        ]);
    });
});
