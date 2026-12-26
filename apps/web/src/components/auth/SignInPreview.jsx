import { Box, Button, Typography } from '@mui/material';
import {
    ArrowBack as ArrowBackIcon,
    CollectionsBookmarkOutlined,
    BookmarkBorderRounded,
    HistoryRounded,
    InsightsOutlined,
} from '@mui/icons-material';
import { Panel } from '../layout/Page.jsx';

// What a signed-out visitor is told about each account feature: what it is
// for, in the product's own words, and a small example of the signed-in page.
// The example rows are illustrative, never the visitor's data.
const FEATURES = {
    binder: {
        icon: CollectionsBookmarkOutlined,
        title: 'Know what your binder is worth',
        body: 'List the cards you own and see their value at today’s prices. Sign in and your binder follows you between this site and the app.',
        points: ['Value over time for every binder', 'Add binder cards to a trade in one tap', 'Share a binder with a link'],
        rows: [
            { name: 'Command and Conquer', meta: '2 copies', value: '$96.40' },
            { name: 'Enlightened Strike', meta: '3 copies', value: '$41.25' },
            { name: 'Art of War', meta: '1 copy', value: '$18.10' },
        ],
        footer: { label: 'Binder value', value: '$155.75' },
    },
    wants: {
        icon: BookmarkBorderRounded,
        title: 'Keep a list of the cards you’re after',
        body: 'Save the cards you want and their current prices. Sign in and your Want List is ready at the table, on this site and in the app.',
        points: ['Current price on every card you want', 'Add wanted cards to a trade in one tap', 'Save a card from any price page'],
        rows: [
            { name: 'Fyendal’s Spring Tunic', meta: '1 copy', value: '$74.90' },
            { name: 'Crown of Providence', meta: '1 copy', value: '$52.30' },
            { name: 'Sink Below', meta: '3 copies', value: '$9.75' },
        ],
        footer: { label: 'Want List total', value: '$136.95' },
    },
    history: {
        icon: HistoryRounded,
        title: 'Keep a record of your trades',
        body: 'Save a trade from the calculator and look it up later, with the prices from the day you made it. Sign in to start your history.',
        points: ['Every card and price on both sides', 'Reopen a past trade in the calculator', 'Synced with the app'],
        rows: [
            { name: 'Trade at Friday armory', meta: '3 cards for 2 cards', value: 'You got $6.20 more' },
            { name: 'Trade with Sam', meta: '1 card for 4 cards', value: 'Even trade' },
            { name: 'Calling weekend', meta: '5 cards for 5 cards', value: 'You gave $3.75 more' },
        ],
    },
    stats: {
        icon: InsightsOutlined,
        title: 'See how your binder is doing',
        body: 'Your most valuable cards, the biggest movers and the binder’s value over time. Sign in to see the stats for your own cards.',
        points: ['Top cards by value', 'Biggest gains and drops', 'Value over time'],
        rows: [
            { name: 'Command and Conquer', meta: 'Most valuable', value: '$48.20' },
            { name: 'Art of War', meta: 'Biggest gain', value: '+12%' },
            { name: 'Enlightened Strike', meta: 'Biggest drop', value: '−4%' },
        ],
    },
};

const ExampleRows = ({ rows, footer }) => (
    <Box
        aria-hidden
        sx={{
            width: '100%',
            borderRadius: '12px',
            border: 1,
            borderColor: 'divider',
            bgcolor: 'surface.sunken',
            overflow: 'hidden',
            textAlign: 'left',
        }}
    >
        <Typography
            variant="overline"
            component="div"
            sx={{ color: 'text.secondary', px: 1.5, pt: 1, lineHeight: 1.6 }}
        >
            Example
        </Typography>
        {rows.map((row) => (
            <Box
                key={row.name}
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    px: 1.5,
                    py: 0.9,
                    borderTop: 1,
                    borderColor: 'divider',
                }}
            >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography noWrap sx={{ fontSize: '0.84375rem', fontWeight: 600, color: 'text.primary', lineHeight: 1.3 }}>
                        {row.name}
                    </Typography>
                    <Typography noWrap sx={{ fontSize: '0.75rem', color: 'text.secondary', lineHeight: 1.3 }}>
                        {row.meta}
                    </Typography>
                </Box>
                <Typography
                    sx={{
                        fontSize: '0.84375rem',
                        fontWeight: 700,
                        color: 'text.primary',
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                    }}
                >
                    {row.value}
                </Typography>
            </Box>
        ))}
        {footer && (
            <Box
                sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 1.5,
                    px: 1.5,
                    py: 1,
                    borderTop: 1,
                    borderColor: 'divider',
                    bgcolor: 'action.hover',
                }}
            >
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: 'text.secondary' }}>
                    {footer.label}
                </Typography>
                <Typography sx={{ fontSize: '0.9375rem', fontWeight: 800, color: 'text.primary', fontVariantNumeric: 'tabular-nums' }}>
                    {footer.value}
                </Typography>
            </Box>
        )}
    </Box>
);

/**
 * Signed-out state for an account page: says what the feature does and shows
 * an example of it, with sign-in as the one primary action.
 */
const SignInPreview = ({ feature, onSignIn, onBack, backLabel = 'Back to the trade' }) => {
    const { icon: Icon, title, body, points, rows, footer } = FEATURES[feature] || FEATURES.binder;
    return (
        <Panel sx={{ mt: { xs: 2, md: 6 }, p: { xs: 2.5, sm: 4 } }}>
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) minmax(0, 1fr)' },
                    gap: { xs: 3, sm: 4 },
                    alignItems: 'center',
                }}
            >
                <Box sx={{ minWidth: 0 }}>
                    <Box
                        sx={{
                            width: 44,
                            height: 44,
                            borderRadius: '12px',
                            display: 'grid',
                            placeItems: 'center',
                            bgcolor: 'action.selected',
                            color: 'primary.main',
                            mb: 1.5,
                        }}
                    >
                        <Icon sx={{ fontSize: '1.4rem' }} />
                    </Box>
                    <Typography variant="h4" component="h1" sx={{ color: 'text.primary', textWrap: 'balance' }}>
                        {title}
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1, maxWidth: '46ch' }}>
                        {body}
                    </Typography>
                    <Box component="ul" sx={{ m: 0, mt: 1.5, pl: 2.25, color: 'text.secondary' }}>
                        {points.map((point) => (
                            <Typography key={point} component="li" variant="body2" sx={{ py: 0.15 }}>
                                {point}
                            </Typography>
                        ))}
                    </Box>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 2.5 }}>
                        <Button variant="contained" size="large" onClick={onSignIn}>
                            Sign in
                        </Button>
                        {onBack && (
                            <Button
                                variant="text"
                                color="inherit"
                                size="large"
                                startIcon={<ArrowBackIcon />}
                                onClick={onBack}
                            >
                                {backLabel}
                            </Button>
                        )}
                    </Box>
                </Box>
                <ExampleRows rows={rows} footer={footer} />
            </Box>
        </Panel>
    );
};

export default SignInPreview;
