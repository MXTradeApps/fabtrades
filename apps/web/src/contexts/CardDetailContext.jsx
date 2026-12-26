import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { addCardToTradeDraft } from '../utils/tradeDraft.js';
import { trackEvent } from '../utils/analytics.js';

const CardDetailContext = createContext(null);

export const useCardDetail = () => {
    const context = useContext(CardDetailContext);
    if (!context) {
        throw new Error('useCardDetail must be used within a CardDetailProvider');
    }
    return context;
};

/**
 * One app-shell session for the card detail overlay.
 * openDetail replaces the current Printing; it never stacks a second dialog.
 * Its optional `side` records which side of the trade the Printing was opened
 * from, so the overlay can default to adding it back to that side.
 *
 * addToTrade works from any page. While the calculator is mounted it registers
 * its own add (live state); everywhere else the Printing goes into the saved
 * trade draft, which the calculator loads the next time it opens.
 */
export const CardDetailProvider = ({ children }) => {
    const [open, setOpen] = useState(false);
    const [printing, setPrinting] = useState(null);
    const [side, setSide] = useState(null);
    const tradeAddRef = useRef(null);

    const openDetail = useCallback((next, options = {}) => {
        if (!next?._uniqueId) return;
        setPrinting(next);
        setSide(options.side === 'have' || options.side === 'want' ? options.side : null);
        setOpen(true);
    }, []);

    const closeDetail = useCallback(() => {
        setOpen(false);
        setPrinting(null);
        setSide(null);
    }, []);

    /** The calculator registers `(side, { label, card }) => void` while mounted. */
    const registerTradeAdd = useCallback((fn) => {
        tradeAddRef.current = typeof fn === 'function' ? fn : null;
        return () => {
            if (tradeAddRef.current === fn) tradeAddRef.current = null;
        };
    }, []);

    const addToTrade = useCallback((tradeSide, card) => {
        if (!card?._uniqueId || (tradeSide !== 'have' && tradeSide !== 'want')) return false;
        if (tradeAddRef.current) {
            tradeAddRef.current(tradeSide, { label: card.displayName || card.name, card });
            return true;
        }
        addCardToTradeDraft(tradeSide, {
            uniqueId: card._uniqueId,
            name: card.displayName || card.name || 'Card',
            subTypeName: card.subTypeName || 'Normal',
            quantity: 1,
            price: card.marketPrice,
        });
        trackEvent('add_to_trade', { side: tradeSide });
        return true;
    }, []);

    const value = useMemo(
        () => ({
            open,
            printing,
            side,
            openDetail,
            closeDetail,
            registerTradeAdd,
            addToTrade,
        }),
        [open, printing, side, openDetail, closeDetail, registerTradeAdd, addToTrade],
    );

    return (
        <CardDetailContext.Provider value={value}>
            {children}
        </CardDetailContext.Provider>
    );
};
