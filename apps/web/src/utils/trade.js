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
