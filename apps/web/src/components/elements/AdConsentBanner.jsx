import { useState } from 'react';
import { Box, Button, Link, Typography } from '@mui/material';
import { setAdConsent, shouldAskAdConsent } from '../../utils/metaPixel.js';

/**
 * Asks visitors in the UK and Europe whether the Meta pixel may run. Shown
 * once; the answer is remembered. Everything else on the site works the same
 * whichever they choose.
 */
const AdConsentBanner = () => {
    const [open, setOpen] = useState(() => shouldAskAdConsent());
    if (!open) return null;

    const answer = (granted) => {
        setAdConsent(granted);
        setOpen(false);
    };

    return (
        <Box
            role="dialog"
            aria-label="Advertising cookie choice"
            sx={{
                position: 'fixed',
                left: 12,
                right: 12,
                bottom: 'calc(12px + env(safe-area-inset-bottom))',
                zIndex: (theme) => theme.zIndex.snackbar,
                mx: 'auto',
                maxWidth: 560,
                p: 2,
                borderRadius: 2,
                bgcolor: 'background.paper',
                border: 1,
                borderColor: 'divider',
                boxShadow: 6,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 1.5
            }}
        >
            <Typography variant="body2" sx={{ flex: '1 1 260px' }}>
                May we use a Meta (Facebook) cookie to see whether our ads bring
                people here? The site works the same either way.{' '}
                <Link href="/privacy" underline="always">Privacy policy</Link>
            </Typography>
            <Box sx={{ display: 'flex', gap: 1 }}>
                <Button size="small" onClick={() => answer(false)}>No thanks</Button>
                <Button size="small" variant="contained" onClick={() => answer(true)}>Allow</Button>
            </Box>
        </Box>
    );
};

export default AdConsentBanner;
