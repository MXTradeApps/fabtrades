export const calculateTotal = (list) =>
    list.reduce((sum, item) => sum + (item.price * item.quantity), 0);

/** Sum of lowPrice × quantity (missing lows count as 0). */
export const calculateLowTotal = (list) =>
    list.reduce(
        (sum, item) => sum + ((Number(item.lowPrice) || 0) * (item.quantity || 0)),
        0
    );

export const calculateDiff = (haveTotal, wantTotal) =>
    haveTotal - wantTotal;

/**
 * Lines the market total cannot see: no market price, so they add $0.
 * Returns how many cards that is and what their observed Low adds up to.
 */
export const summarizeUnpriced = (...lists) => {
    let count = 0;
    let lowTotal = 0;
    for (const list of lists) {
        for (const item of list || []) {
            if (Number(item.price) > 0) continue;
            const quantity = item.quantity || 1;
            count += quantity;
            lowTotal += (Number(item.lowPrice) || 0) * quantity;
        }
    }
    return { count, lowTotal };
};

// Whole amounts stay short ($12); anything with cents always shows both digits.
export const formatMoney = (value) => {
    const amount = Math.round(Number(value || 0) * 100) / 100;
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
        maximumFractionDigits: 2,
    }).format(amount);
};

/**
 * Who comes out ahead, in words. `diff` is what you give minus what you get at
 * market, so a positive diff means the other trader receives more value.
 * `side` is 'empty' | 'even' | 'you' | 'them'; a gap under a cent is even.
 * `format` turns the gap into money, for trades saved in another currency.
 */
export const tradeVerdict = (diff, { hasCards = true, format = formatMoney } = {}) => {
    if (!hasCards) return { side: 'empty', text: 'Add cards to see who’s ahead' };
    const gap = Number(diff) || 0;
    if (Math.abs(gap) < 0.01) return { side: 'even', text: 'Even trade' };
    const amount = format(Math.abs(gap));
    return gap > 0
        ? { side: 'them', text: `They’re ahead by ${amount}` }
        : { side: 'you', text: `You’re ahead by ${amount}` };
};
