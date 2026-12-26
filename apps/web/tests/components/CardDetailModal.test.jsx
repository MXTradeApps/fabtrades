import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CardDetailModal from '../../src/components/cardDetail/CardDetailModal.jsx';
import { ThemeModeProvider } from '../../src/contexts/ThemeContext.jsx';
import { PriceProvider } from '../../src/contexts/PriceContext.jsx';
import { pricedPrinting, unpricedPrinting } from '../fixtures/printings.js';

const mockGetBinderEntries = jest.fn();
const mockUpsertEntry = jest.fn();
const mockPriceHistory = jest.fn();

jest.mock('../../src/contexts/AuthContext.jsx', () => ({
    useAuth: () => ({ user: null }),
}));

jest.mock('../../src/contexts/EntitlementContext.jsx', () => ({
    useEntitlement: () => ({ isPro: false, loading: false }),
}));

jest.mock('../../src/services/fabDb.js', () => ({
    priceHistory: (...args) => mockPriceHistory(...args),
}));

jest.mock('../../src/hooks/useCardData.jsx', () => {
    const { catalogFixture } = require('../fixtures/printings.js');
    return {
        useCardData: () => ({
            cards: catalogFixture,
            pricesUpdatedAt: '2026-08-14T12:00:00Z',
            cardIdLookup: {},
        }),
    };
});

jest.mock('../../src/services/binder.js', () => ({
    TRADE_BINDER_ID: 'system:trade',
    targetOwnedBinderId: () => 'system:trade',
    getBinderEntries: (...args) => mockGetBinderEntries(...args),
    upsertEntry: (...args) => mockUpsertEntry(...args),
}));

jest.mock('../../src/services/priceAlerts.js', () => ({
    listPriceAlertsForCard: () => Promise.resolve({ data: [], error: null }),
}));

jest.mock('../../src/components/auth/SignInDialog.jsx', () => ({
    __esModule: true,
    default: ({ open }) => (open ? <div data-testid="sign-in-dialog" /> : null),
}));

const renderModal = async ({
    printing = pricedPrinting,
    path = '/',
    addToTrade = null,
    side = null,
    onClose = jest.fn(),
    open = true,
    settle = true,
} = {}) => {
    const utils = render(
        <MemoryRouter initialEntries={[path]}>
            <ThemeProvider theme={createTheme()}>
                <ThemeModeProvider>
                    <PriceProvider>
                        <div data-testid="parent-page">Trade piles</div>
                        <CardDetailModal
                            open={open}
                            printing={printing}
                            onClose={onClose}
                            side={side}
                            addToTrade={addToTrade}
                        />
                    </PriceProvider>
                </ThemeModeProvider>
            </ThemeProvider>
        </MemoryRouter>,
    );
    if (open && settle) {
        await waitFor(() => {
            expect(screen.queryByTestId('price-history-loading')).not.toBeInTheDocument();
        });
    }
    return { ...utils, onClose, addToTrade };
};

describe('CardDetailModal', () => {
    beforeEach(() => {
        mockGetBinderEntries.mockResolvedValue({
            data: { binder: [], wants: [] },
            error: null,
        });
        mockUpsertEntry.mockResolvedValue({ data: {}, error: null });
        mockPriceHistory.mockResolvedValue([]);
    });

    test('shows identity and Prices over the parent page', async () => {
        await renderModal();
        expect(screen.getByTestId('parent-page')).toBeInTheDocument();
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Lightning Press' })).toBeInTheDocument();
        expect(screen.getAllByText(/Super Slam/).length).toBeGreaterThan(0);
        expect(screen.getByText('Prices')).toBeInTheDocument();
        expect(screen.getByText('TCGplayer')).toBeInTheDocument();
        expect(screen.getByText('CardMarket')).toBeInTheDocument();
        expect(screen.getByText('$12.50')).toBeInTheDocument();
        expect(screen.getByText('€10.20')).toBeInTheDocument();
    });

    test('inspects signed out without requiring an account', async () => {
        await renderModal();
        expect(screen.getByRole('heading', { name: 'Lightning Press' })).toBeInTheDocument();
        expect(screen.queryByText(/^Own /)).not.toBeInTheDocument();
        expect(screen.queryByTestId('sign-in-dialog')).not.toBeInTheDocument();
    });

    test('missing art still shows name and Prices', async () => {
        await renderModal({ printing: unpricedPrinting });
        expect(screen.getByRole('heading', { name: 'New Promo' })).toBeInTheDocument();
        expect(screen.getByLabelText('No art')).toBeInTheDocument();
        expect(screen.getByText('Prices')).toBeInTheDocument();
        expect(screen.getAllByText('—').length).toBeGreaterThan(0);
        expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
        expect(screen.queryByText('€0.00')).not.toBeInTheDocument();
    });

    test('dismiss via close control restores the parent', async () => {
        const { onClose } = await renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Close card details' }));
        expect(onClose).toHaveBeenCalled();
        expect(screen.getByTestId('parent-page')).toBeInTheDocument();
    });

    test('off the balancer both sides can be added, with a way back to the trade', async () => {
        const addToTrade = jest.fn(() => true);
        await renderModal({ path: '/sets/1', addToTrade });
        fireEvent.click(screen.getByRole('button', { name: 'Add to my cards' }));
        expect(addToTrade).toHaveBeenCalledWith('have', pricedPrinting);
        expect(screen.getByText('Added Lightning Press to my cards')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'View trade', hidden: true })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Want List' })).toBeInTheDocument();
    });

    test('on / Add to their cards adds to their side without closing', async () => {
        const addToTrade = jest.fn(() => true);
        await renderModal({ path: '/', addToTrade });
        const dialog = screen.getByRole('dialog');
        fireEvent.click(screen.getByRole('button', { name: 'Add to their cards' }));
        expect(addToTrade).toHaveBeenCalledWith('want', pricedPrinting);
        expect(screen.getByRole('dialog')).toBe(dialog);
        expect(screen.getByText('Added Lightning Press to their cards')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'View trade' })).not.toBeInTheDocument();
    });

    test('a card opened from the Have side leads with Add to my cards', async () => {
        const addToTrade = jest.fn(() => true);
        await renderModal({ path: '/', addToTrade, side: 'have' });
        const have = screen.getByRole('button', { name: 'Add to my cards' });
        const want = screen.getByRole('button', { name: 'Add to their cards' });
        expect(have.compareDocumentPosition(want) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(have).toHaveClass('MuiButton-contained');
        fireEvent.click(have);
        expect(addToTrade).toHaveBeenCalledWith('have', pricedPrinting);
    });

    test('failed Want List add does not toast success', async () => {
        mockGetBinderEntries.mockResolvedValueOnce({
            data: null,
            error: { message: 'You must be logged in to view your binder' },
        });
        // Signed-out path opens SignInDialog instead of upserting.
        await renderModal({ path: '/sets/1' });
        fireEvent.click(screen.getByRole('button', { name: 'Want List' }));
        expect(await screen.findByTestId('sign-in-dialog')).toBeInTheDocument();
        expect(screen.queryByText(/Added .* to Want List/)).not.toBeInTheDocument();
        expect(mockUpsertEntry).not.toHaveBeenCalled();
    });

    test('switching Version updates art and Prices to that Printing only', async () => {
        await renderModal({ printing: pricedPrinting });
        expect(screen.getByText('$12.50')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Rainbow Foil/ }));
        expect(screen.getByText('$40.00')).toBeInTheDocument();
        expect(screen.queryByText('$12.50')).not.toBeInTheDocument();
        expect(screen.getByLabelText(/Zoom art for Lightning Press/)).toBeInTheDocument();
    });

    test('history sits under Prices and does not hide it while loading', async () => {
        let resolve;
        mockPriceHistory.mockReturnValue(new Promise((r) => { resolve = r; }));
        await renderModal({ settle: false });
        expect(screen.getByText('Prices')).toBeInTheDocument();
        expect(screen.getByTestId('price-history-section')).toBeInTheDocument();
        expect(screen.getByTestId('price-history-loading')).toBeInTheDocument();
        const prices = screen.getByText('Prices');
        const history = screen.getByTestId('price-history-section');
        expect(prices.compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING)
            .toBeTruthy();
        const want = screen.getByRole('button', { name: 'Want List' });
        expect(history.compareDocumentPosition(want) & Node.DOCUMENT_POSITION_FOLLOWING)
            .toBeTruthy();
        const today = new Date();
        const isoDaysAgo = (n) => {
            const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - n);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
        };
        resolve([
            { captured_on: isoDaysAgo(20), tcg_low: 2, tcg_market: null, cm_low: null, cm_trend: null },
            { captured_on: isoDaysAgo(5), tcg_low: 4, tcg_market: null, cm_low: null, cm_trend: null },
        ]);
        expect(await screen.findByTestId('price-history-chart')).toBeInTheDocument();
        expect(screen.getByText('Prices')).toBeInTheDocument();
        expect(screen.queryByText('See full history with Pro')).not.toBeInTheDocument();
    });
    test('Price alert points to the mobile app instead of creating one', async () => {
        await renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Price alert' }));
        expect(await screen.findByText('Set price alerts in the app')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /App Store/ }))
            .toHaveAttribute('href', 'https://apps.apple.com/us/app/fabtrades/id6794308687');
        expect(screen.getByRole('link', { name: /Google Play/ }))
            .toHaveAttribute('href', 'https://play.google.com/store/apps/details?id=fabtrades.myapp');
        expect(screen.queryByTestId('sign-in-dialog')).not.toBeInTheDocument();
    });
});
