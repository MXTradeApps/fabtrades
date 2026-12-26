import React, { useCallback, useMemo, useState } from 'react';
import { 
    Box, 
    Typography, 
    Button, 
    Tooltip,
    IconButton,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Snackbar,
    Alert,
    FormControlLabel,
    Checkbox,
} from '@mui/material';
import { 
    Warning as WarningIcon,
    Clear as ClearIcon,
    CheckCircle as CheckCircleIcon,
    IosShare as IosShareIcon,
    DeleteSweepOutlined as ClearTradeIcon,
} from '@mui/icons-material';
import { formatMoney as money, summarizeUnpriced, tradeVerdict } from "../../utils/trade.js";
import ShareTradeDialog from "./ShareTradeDialog.jsx";
import { encodeTradeToURL } from "../../utils/urlEncoding.js";
import { confirmTrade } from "../../services/confirmTrade.js";
import { FreeLimits } from "../../utils/freeLimits.js";
import { useAuth } from "../../contexts/AuthContext.jsx";
import { tk, sideColor } from "../../theme/tokens.js";

// One side of the trade: label, card count, market total and observed Low.
const SideTotal = ({ label, count, market, low, tone, align = 'left', compact }) => (
    <Box sx={{ minWidth: 0, textAlign: align }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}>
            <Box aria-hidden sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: tone, flexShrink: 0 }} />
            <Typography
                component="span"
                sx={{ fontSize: compact ? '0.6875rem' : '0.75rem', fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' }}
            >
                {label} · {count} {count === 1 ? 'card' : 'cards'}
            </Typography>
        </Box>
        <Typography
            component="div"
            sx={{
                fontFamily: (t) => t.typography.h1.fontFamily,
                fontWeight: 750,
                fontStretch: '108%',
                fontSize: compact ? '1.125rem' : '1.375rem',
                lineHeight: 1.2,
                mt: 0.25,
                color: 'text.primary',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
            }}
        >
            {money(market)}
        </Typography>
        {low != null && Number(low) > 0 && (
            <Typography
                component="div"
                sx={{ fontSize: '0.6875rem', color: 'text.secondary', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
            >
                Low {money(low)}
            </Typography>
        )}
    </Box>
);

// Two-sided bar: how the market value splits between what you give and get.
const BalanceBar = ({ give, get, height = 6 }) => {
    const total = Number(give || 0) + Number(get || 0);
    const givePct = total > 0 ? (Number(give || 0) / total) * 100 : 50;
    return (
        <Box
            role="img"
            aria-label={total > 0 ? `You give ${Math.round(givePct)}% of the trade value` : 'No cards in the trade yet'}
            sx={{ display: 'flex', gap: '3px', height, width: '100%' }}
        >
            <Box sx={{ width: `${givePct}%`, minWidth: 3, borderRadius: 999, bgcolor: total > 0 ? sideColor.mine : 'action.hover', transition: 'width 240ms ease' }} />
            <Box sx={{ flex: 1, minWidth: 3, borderRadius: 999, bgcolor: total > 0 ? sideColor.theirs : 'action.hover', transition: 'width 240ms ease' }} />
        </Box>
    );
};

const TradeSummary = ({ 
    haveList, 
    wantList, 
    haveTotal, 
    wantTotal,
    haveLowTotal = 0,
    wantLowTotal = 0,
    diff,
    lowDiff = 0,
    isLandscape = false,
    clearURLTradeData,
    clearTrade,
    restoreTrade,
    urlTradeData,
    hasLoadedFromURL,
}) => {
    const { user } = useAuth();
    const [showClearConfirm, setShowClearConfirm] = useState(false);
    const [showShareTrade, setShowShareTrade] = useState(false);
    const [showConfirmDialog, setShowConfirmDialog] = useState(false);
    const [removeGiven, setRemoveGiven] = useState(true);
    const [addReceived, setAddReceived] = useState(true);
    const [confirming, setConfirming] = useState(false);
    const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

    // Calculate total card count including quantities
    const getTotalCardCount = (cardList) => {
        return cardList.reduce((sum, card) => sum + (card.quantity || 1), 0);
    };

    const haveCardCount = getTotalCardCount(haveList);
    const wantCardCount = getTotalCardCount(wantList);
    const hasCards = haveList.length > 0 || wantList.length > 0;

    // The trade post reads "Their cards" as Looking for and "My cards" as Have.
    const toPostItems = (list) =>
        list.map((card) => ({
            name: card.name,
            finish: card.subTypeName,
            quantity: card.quantity || 1,
            price: card.price || null,
        }));
    const postHave = useMemo(() => toPostItems(haveList), [haveList]);
    const postWant = useMemo(() => toPostItems(wantList), [wantList]);
    // A WTS post sells only the cards you have, so its link leaves the wants out.
    const getShareLink = useCallback(
        (mode) => encodeTradeToURL(haveList, mode === 'wts' ? [] : wantList),
        [haveList, wantList],
    );

    // Clearing is instant, so the snackbar carries the way back.
    const handleClearTrade = () => {
        const cleared = { have: haveList, want: wantList };
        clearTrade?.();
        clearURLTradeData?.();
        setSnackbar({
            open: true,
            message: 'Trade cleared',
            severity: 'info',
            undo: typeof restoreTrade === 'function'
                ? () => restoreTrade(cleared.have, cleared.want)
                : null,
        });
    };

    // Cards with no market price add $0 to the totals, so the verdict has to say so.
    const unpriced = useMemo(() => summarizeUnpriced(haveList, wantList), [haveList, wantList]);

    const handleClearTradeData = () => {
        clearURLTradeData();
        setShowClearConfirm(false);
    };

    const handleOpenConfirmDialog = () => {
        setRemoveGiven(haveCardCount > 0);
        setAddReceived(wantCardCount > 0);
        setShowConfirmDialog(true);
    };

    const handleConfirmTrade = async () => {
        setConfirming(true);
        const { data, error, trimmed } = await confirmTrade({
            haveList,
            wantList,
            totals: { haveTotal, wantTotal, diff },
            removeGivenFromBinder: removeGiven && haveCardCount > 0,
            addReceivedToBinder: addReceived && wantCardCount > 0,
        });
        setConfirming(false);

        // History is written before binder reconcile. If that succeeded, always
        // clear the calculator so a retry cannot create a duplicate history row.
        if (data) {
            setShowConfirmDialog(false);
            if (typeof clearTrade === 'function') {
                clearTrade();
            }
        }

        if (error) {
            setSnackbar({
                open: true,
                message:
                    error.message
                    || (data
                        ? 'Trade saved, but binder could not be updated'
                        : 'Failed to confirm trade'),
                severity: data ? 'warning' : 'error',
            });
            return;
        }

        setSnackbar(
            trimmed > 0
                ? {
                    open: true,
                    message: `Trade confirmed. The free plan keeps your last ${FreeLimits.savedTrades} trades.`,
                    severity: 'info',
                }
                : { open: true, message: 'Trade confirmed', severity: 'success' },
        );
    };

    const formatAge = (ageInDays) => {
        if (ageInDays < 1) return 'less than a day';
        if (ageInDays < 7) return `${Math.round(ageInDays)} day${Math.round(ageInDays) !== 1 ? 's' : ''}`;
        if (ageInDays < 30) return `${Math.round(ageInDays / 7)} week${Math.round(ageInDays / 7) !== 1 ? 's' : ''}`;
        return `${Math.round(ageInDays / 30)} month${Math.round(ageInDays / 30) !== 1 ? 's' : ''}`;
    };

    const marketDiffLabel = money(Math.abs(diff));
    const lowDiffLabel = `${lowDiff > 0 ? '+' : lowDiff < 0 ? '−' : ''}${money(Math.abs(lowDiff))}`;
    const showLowDiff = Math.abs(lowDiff) >= 0.01 || haveLowTotal > 0 || wantLowTotal > 0;
    const verdict = tradeVerdict(diff, { hasCards });
    const even = verdict.side === 'even' || verdict.side === 'empty';
    // The side that comes out ahead takes that side's colour; the words carry the meaning.
    const verdictColor = verdict.side === 'them'
        ? sideColor.theirs
        : verdict.side === 'you'
            ? sideColor.mine
            : verdict.side === 'even' ? 'text.primary' : 'text.secondary';

    const clearUrlButton = hasLoadedFromURL && urlTradeData && (
        <Tooltip title="Clear loaded trade data from URL">
            <IconButton
                size="small"
                onClick={() => setShowClearConfirm(true)}
                aria-label="Clear loaded trade data from URL"
                sx={{ color: 'warning.main', p: 0.5 }}
            >
                <ClearIcon fontSize="small" />
            </IconButton>
        </Tooltip>
    );

    const ageWarning = urlTradeData && urlTradeData.ageInDays > 7 && (
        <Box sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            px: 1.25,
            py: 0.75,
            borderRadius: '10px',
            bgcolor: 'action.hover',
            color: 'warning.main',
        }}>
            <WarningIcon sx={{ fontSize: '1rem' }} />
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Shared trade prices are {formatAge(urlTradeData.ageInDays)} old
            </Typography>
        </Box>
    );

    const unpricedWarning = unpriced.count > 0 && (
        <Box
            role="status"
            sx={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 0.75,
                px: 1.25,
                py: 0.875,
                borderRadius: '10px',
                border: 1,
                borderColor: 'warning.main',
                width: isLandscape ? 'auto' : '100%',
                boxSizing: 'border-box',
            }}
            data-testid="unpriced-warning"
        >
            <WarningIcon sx={{ fontSize: '1rem', color: 'warning.main', mt: '1px', flexShrink: 0 }} />
            <Typography sx={{ fontSize: '0.75rem', lineHeight: 1.4, color: 'text.primary', fontVariantNumeric: 'tabular-nums' }}>
                <Box component="span" sx={{ fontWeight: 700 }}>
                    {unpriced.count === 1 ? '1 card has' : `${unpriced.count} cards have`} no market price
                </Box>
                {' '}and {unpriced.count === 1 ? 'is' : 'are'} not counted in this difference.
                {unpriced.lowTotal > 0 && ` Lowest listing: ${money(unpriced.lowTotal)}.`}
            </Typography>
        </Box>
    );

    const clearTradeButton = hasCards && (
        <Button
            variant="text"
            color="inherit"
            size="small"
            startIcon={<ClearTradeIcon sx={{ fontSize: '1rem !important' }} />}
            onClick={handleClearTrade}
            fullWidth={isLandscape}
            sx={{ color: 'text.secondary' }}
            data-testid="clear-trade-button"
        >
            Clear trade
        </Button>
    );

    const confirmButton = user && (
        <Tooltip title="Record the trade and update your Binder">
            <span style={{ display: 'block' }}>
                <Button
                    variant="contained"
                    size={isLandscape ? 'large' : 'small'}
                    fullWidth={isLandscape}
                    startIcon={<CheckCircleIcon />}
                    onClick={handleOpenConfirmDialog}
                    disabled={!hasCards}
                >
                    Confirm Trade
                </Button>
            </span>
        </Tooltip>
    );

    const shareTradeButton = (
        <Button
            variant="outlined"
            color="inherit"
            size={isLandscape ? 'medium' : 'small'}
            startIcon={<IosShareIcon sx={{ fontSize: '1rem !important' }} />}
            onClick={() => setShowShareTrade(true)}
            disabled={!hasCards}
            fullWidth={isLandscape}
            sx={{ color: 'text.primary' }}
            data-testid="share-trade-button"
        >
            Share Trade
        </Button>
    );

    return (
        <>
        {isLandscape ? (
            <Box
                component="section"
                aria-label="Trade balance"
                sx={{
                    alignSelf: 'flex-start',
                    width: 312,
                    flexShrink: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    p: 2.5,
                    borderRadius: '16px',
                    border: 1,
                    borderColor: 'divider',
                    bgcolor: 'background.paper',
                    boxShadow: (t) => tk(t).shadowSm,
                }}
            >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography variant="overline" sx={{ color: 'text.secondary', lineHeight: 1.4 }}>
                        Trade balance
                    </Typography>
                    {clearUrlButton}
                </Box>

                <Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                        Difference
                    </Typography>
                    <Typography
                        component="div"
                        sx={{
                            fontFamily: (t) => t.typography.h1.fontFamily,
                            fontWeight: 800,
                            fontStretch: '112%',
                            fontSize: '2.25rem',
                            lineHeight: 1.1,
                            letterSpacing: '-0.02em',
                            color: 'text.primary',
                            fontVariantNumeric: 'tabular-nums',
                        }}
                    >
                        {even ? money(0) : marketDiffLabel}
                    </Typography>
                    <Typography role="status" sx={{ fontSize: '0.875rem', fontWeight: 650, color: verdictColor, mt: 0.25 }}>
                        {verdict.text}
                    </Typography>
                    {showLowDiff && (
                        <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary', mt: 0.25, fontVariantNumeric: 'tabular-nums' }}>
                            Low difference {lowDiffLabel}
                        </Typography>
                    )}
                </Box>

                <BalanceBar give={haveTotal} get={wantTotal} />

                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                    <SideTotal label="You give" count={haveCardCount} market={haveTotal} low={haveLowTotal} tone={sideColor.mine} />
                    <SideTotal label="You get" count={wantCardCount} market={wantTotal} low={wantLowTotal} tone={sideColor.theirs} align="right" />
                </Box>

                {unpricedWarning}
                {ageWarning}

                {confirmButton}
                {shareTradeButton}
                {clearTradeButton}
            </Box>
        ) : (
            <>
            {/* Verdict bar: sits between the two lists and pins to whichever
                edge of the screen it would otherwise scroll past, clear of the
                top bar and the bottom navigation. */}
            <Box
                component="section"
                aria-label="Trade verdict"
                data-testid="trade-verdict-bar"
                sx={{
                    position: 'sticky',
                    top: 'var(--shell-top)',
                    bottom: 'var(--shell-bottom)',
                    zIndex: 5,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.875,
                    pt: 1.25,
                    pb: 1.25,
                    pl: 'max(16px, env(safe-area-inset-left, 0px))',
                    pr: 'max(16px, env(safe-area-inset-right, 0px))',
                    bgcolor: 'background.paper',
                    borderTop: 1,
                    borderBottom: 1,
                    borderColor: 'divider',
                }}
            >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, minHeight: 24 }}>
                    <Typography
                        role="status"
                        sx={{
                            fontFamily: (t) => t.typography.h1.fontFamily,
                            fontWeight: verdict.side === 'empty' ? 600 : 750,
                            fontStretch: '106%',
                            fontSize: verdict.side === 'empty' ? '0.875rem' : '1rem',
                            lineHeight: 1.25,
                            color: verdictColor,
                            fontVariantNumeric: 'tabular-nums',
                            minWidth: 0,
                        }}
                    >
                        {verdict.text}
                    </Typography>
                    {unpriced.count > 0 && (
                        <Box
                            data-testid="unpriced-flag"
                            sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}
                        >
                            <WarningIcon aria-hidden sx={{ fontSize: '0.9375rem', color: 'warning.main' }} />
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'text.primary', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                                {unpriced.count} unpriced
                            </Typography>
                        </Box>
                    )}
                </Box>
                <BalanceBar give={haveTotal} get={wantTotal} height={4} />
            </Box>
            <Box
                component="section"
                aria-label="Trade balance"
                sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1.25,
                    px: 2,
                    py: 1.5,
                    bgcolor: 'background.paper',
                    borderBottom: 1,
                    borderColor: 'divider',
                }}
            >
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'start', gap: 1 }}>
                    <SideTotal label="You give" count={haveCardCount} market={haveTotal} low={haveLowTotal} tone={sideColor.mine} compact />
                    <Box sx={{ textAlign: 'center', minWidth: 0 }}>
                        {showLowDiff && (
                            <>
                                <Typography sx={{ fontSize: '0.6875rem', fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' }}>
                                    Low difference
                                </Typography>
                                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650, lineHeight: 1.5, color: 'text.secondary', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                                    {lowDiffLabel}
                                </Typography>
                            </>
                        )}
                    </Box>
                    <SideTotal label="You get" count={wantCardCount} market={wantTotal} low={wantLowTotal} tone={sideColor.theirs} align="right" compact />
                </Box>
                {unpricedWarning}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 1 }}>
                    {ageWarning}
                    {confirmButton}
                    {shareTradeButton}
                    {clearTradeButton}
                    {clearUrlButton}
                </Box>
            </Box>
            </>
        )}

        {/* Clear Confirmation Dialog */}
        <Dialog open={showClearConfirm} onClose={() => setShowClearConfirm(false)}>
            <DialogTitle>Clear Loaded Trade Data?</DialogTitle>
            <DialogContent>
                <Typography>
                    This will clear the trade data that was loaded from the URL and remove the URL parameters.
                    Your current trade will remain but won't be linked to the shared URL anymore.
                </Typography>
            </DialogContent>
            <DialogActions>
                <Button color="inherit" onClick={() => setShowClearConfirm(false)}>Cancel</Button>
                <Button onClick={handleClearTradeData} color="warning" variant="contained">
                    Clear
                </Button>
            </DialogActions>
        </Dialog>

        {showShareTrade && (
            <ShareTradeDialog
                open
                onClose={() => setShowShareTrade(false)}
                items={postHave}
                wants={postWant}
                getLink={getShareLink}
            />
        )}

        {/* Confirm Trade Dialog */}
        <Dialog
            open={showConfirmDialog}
            onClose={() => !confirming && setShowConfirmDialog(false)}
            fullWidth
            maxWidth="xs"
        >
            <DialogTitle>Confirm Trade</DialogTitle>
            <DialogContent>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                    You give {haveCardCount} {haveCardCount === 1 ? 'card' : 'cards'} ·
                    {' '}You get {wantCardCount} {wantCardCount === 1 ? 'card' : 'cards'}
                </Typography>
                <FormControlLabel
                    control={
                        <Checkbox
                            checked={removeGiven}
                            onChange={(e) => setRemoveGiven(e.target.checked)}
                            disabled={haveCardCount === 0 || confirming}
                        />
                    }
                    label={`Remove my ${haveCardCount} given ${haveCardCount === 1 ? 'card' : 'cards'} from Binder`}
                />
                <FormControlLabel
                    control={
                        <Checkbox
                            checked={addReceived}
                            onChange={(e) => setAddReceived(e.target.checked)}
                            disabled={wantCardCount === 0 || confirming}
                        />
                    }
                    label={
                        <Box>
                            <Typography component="span" variant="body1">
                                Add their {wantCardCount} {wantCardCount === 1 ? 'card' : 'cards'} to my Binder
                            </Typography>
                            <Typography variant="caption" color="text.secondary" display="block">
                                Uncheck for deck-bound pulls
                            </Typography>
                        </Box>
                    }
                />
            </DialogContent>
            <DialogActions>
                <Button color="inherit" onClick={() => setShowConfirmDialog(false)} disabled={confirming}>
                    Cancel
                </Button>
                <Button
                    variant="contained"
                    onClick={handleConfirmTrade}
                    disabled={confirming}
                    startIcon={<CheckCircleIcon />}
                >
                    {confirming ? 'Confirming…' : 'Confirm'}
                </Button>
            </DialogActions>
        </Dialog>

        <Snackbar
            open={snackbar.open}
            autoHideDuration={snackbar.undo ? 7000 : 3000}
            onClose={() => setSnackbar(s => ({ ...s, open: false }))}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
            <Alert
                onClose={() => setSnackbar(s => ({ ...s, open: false }))}
                severity={snackbar.severity}
                variant="filled"
                action={snackbar.undo ? (
                    <Button
                        color="inherit"
                        size="small"
                        onClick={() => {
                            snackbar.undo();
                            setSnackbar(s => ({ ...s, open: false }));
                        }}
                    >
                        Undo
                    </Button>
                ) : undefined}
                sx={{ width: '100%' }}
            >
                {snackbar.message}
            </Alert>
        </Snackbar>
        </>
    );
};

export default TradeSummary;
