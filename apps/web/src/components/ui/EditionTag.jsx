import { Box } from '@mui/material';
import { formatEdition } from '../../utils/searchUtils.js';

/**
 * Print-run label for the sets that had two runs: "1st Ed" is solid, since it
 * is the scarcer and usually pricier run, and "Unlimited" is an outline. The
 * two read apart by shape as well as by word. Renders nothing for printings
 * without a run.
 */
const EditionTag = ({ subTypeName, sx }) => {
    const edition = formatEdition(subTypeName);
    if (!edition) return null;
    const first = edition.key === 'first';
    return (
        <Box
            component="span"
            sx={{
                display: 'inline-flex',
                alignItems: 'center',
                height: 18,
                px: 0.75,
                borderRadius: '6px',
                fontSize: '0.65rem',
                fontWeight: 700,
                lineHeight: 1,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                boxSizing: 'border-box',
                border: 1,
                borderColor: first ? 'text.primary' : 'text.secondary',
                bgcolor: first ? 'text.primary' : 'transparent',
                color: first ? 'background.paper' : 'text.secondary',
                ...sx,
            }}
        >
            {edition.label}
        </Box>
    );
};

export default EditionTag;
