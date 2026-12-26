import {
  calculateTotal,
  calculateLowTotal,
  calculateDiff,
  summarizeUnpriced,
  formatMoney,
  tradeVerdict,
} from '../../src/utils/trade.js';

describe('calculateTotal', () => {
  test('returns 0 for an empty list', () => {
    expect(calculateTotal([])).toBe(0);
  });

  test('multiplies price by quantity for a single item', () => {
    expect(calculateTotal([{ price: 10, quantity: 3 }])).toBe(30);
  });

  test('sums price * quantity across multiple items', () => {
    const list = [
      { price: 10, quantity: 2 }, // 20
      { price: 5.5, quantity: 4 }, // 22
      { price: 0.99, quantity: 1 }, // 0.99
    ];
    expect(calculateTotal(list)).toBeCloseTo(42.99, 2);
  });

  test('handles items with zero price or quantity', () => {
    const list = [
      { price: 0, quantity: 5 },
      { price: 12, quantity: 0 },
    ];
    expect(calculateTotal(list)).toBe(0);
  });
});

describe('calculateLowTotal', () => {
  test('returns 0 for an empty list', () => {
    expect(calculateLowTotal([])).toBe(0);
  });

  test('sums lowPrice * quantity and treats missing lows as 0', () => {
    const list = [
      { lowPrice: 2, quantity: 3 }, // 6
      { lowPrice: null, quantity: 2 }, // 0
      { price: 10, quantity: 1 }, // 0 (no lowPrice)
    ];
    expect(calculateLowTotal(list)).toBe(6);
  });
});

describe('calculateDiff', () => {
  test('returns the difference between have and want totals', () => {
    expect(calculateDiff(100, 60)).toBe(40);
  });

  test('returns a negative value when want exceeds have', () => {
    expect(calculateDiff(20, 50)).toBe(-30);
  });

  test('returns 0 when totals are equal', () => {
    expect(calculateDiff(75.25, 75.25)).toBe(0);
  });
});

describe('summarizeUnpriced', () => {
  test('counts cards with no market price and totals their Low', () => {
    const have = [
      { price: 10, lowPrice: 9, quantity: 2 },
      { price: 0, lowPrice: 5999.98, quantity: 1 },
    ];
    const want = [{ price: null, lowPrice: null, quantity: 3 }];
    expect(summarizeUnpriced(have, want)).toEqual({ count: 4, lowTotal: 5999.98 });
  });

  test('is empty when every card is priced', () => {
    expect(summarizeUnpriced([{ price: 1, quantity: 1 }], [])).toEqual({ count: 0, lowTotal: 0 });
  });
});

describe('formatMoney', () => {
  test('keeps whole amounts short and always shows both cent digits otherwise', () => {
    expect(formatMoney(12)).toBe('$12');
    expect(formatMoney(4.5)).toBe('$4.50');
    expect(formatMoney(1234.567)).toBe('$1,234.57');
    expect(formatMoney(null)).toBe('$0');
  });
});

describe('tradeVerdict', () => {
  // diff is what you give minus what you get.
  test('you are ahead when you get more than you give', () => {
    expect(tradeVerdict(-21)).toEqual({ side: 'you', text: 'You’re ahead by $21' });
    expect(tradeVerdict(-12.4)).toEqual({ side: 'you', text: 'You’re ahead by $12.40' });
  });

  test('they are ahead when you give more than you get', () => {
    expect(tradeVerdict(12.25)).toEqual({ side: 'them', text: 'They’re ahead by $12.25' });
    expect(tradeVerdict(1500)).toEqual({ side: 'them', text: 'They’re ahead by $1,500' });
  });

  test('a gap under a cent is an even trade, in either direction', () => {
    expect(tradeVerdict(0)).toEqual({ side: 'even', text: 'Even trade' });
    expect(tradeVerdict(0.004).side).toBe('even');
    expect(tradeVerdict(-0.009).side).toBe('even');
    expect(tradeVerdict(0.01).side).toBe('them');
    expect(tradeVerdict(-0.01).text).toBe('You’re ahead by $0.01');
  });

  test('an empty trade asks for cards instead of calling it even', () => {
    expect(tradeVerdict(0, { hasCards: false })).toEqual({
      side: 'empty',
      text: 'Add cards to see who’s ahead',
    });
  });

  test('treats a missing difference as even once there are cards', () => {
    expect(tradeVerdict(undefined).side).toBe('even');
    expect(tradeVerdict(NaN).side).toBe('even');
  });
});
