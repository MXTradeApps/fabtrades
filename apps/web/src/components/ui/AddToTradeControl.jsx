import { useState } from 'react';
import { Box, ButtonBase, IconButton, Menu, MenuItem } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { sideColor } from '../../theme/tokens.js';

const SIDES = [
    { side: 'have', short: 'Mine', label: 'Add to my cards', color: sideColor.mine },
    { side: 'want', short: 'Theirs', label: 'Add to their cards', color: sideColor.theirs },
];

/**
 * Row control for putting a Printing straight into the trade from a price
 * list. Wide rows show both sides as one-tap buttons; `compact` rows (phones)
 * fold them behind a single full-size plus button.
 */
const AddToTradeControl = ({ cardName, onAdd, compact = false }) => {
    const [anchor, setAnchor] = useState(null);

    if (compact) {
        return (
            <>
                <IconButton
                    aria-label={`Add ${cardName} to trade`}
                    aria-haspopup="menu"
                    onClick={(event) => setAnchor(event.currentTarget)}
                    sx={{
                        width: 44,
                        height: 44,
                        mr: -1,
                        color: 'primary.main',
                    }}
                >
                    <AddRoundedIcon />
                </IconButton>
                <Menu
                    anchorEl={anchor}
                    open={Boolean(anchor)}
                    onClose={() => setAnchor(null)}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                    transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                >
                    {SIDES.map(({ side, label }) => (
                        <MenuItem
                            key={side}
                            onClick={() => {
                                setAnchor(null);
                                onAdd(side);
                            }}
                            sx={{ minHeight: 44 }}
                        >
                            {label}
                        </MenuItem>
                    ))}
                </Menu>
            </>
        );
    }

    return (
        <Box sx={{ display: 'flex', gap: 0.5, justifyContent: 'flex-end' }}>
            {SIDES.map(({ side, short, label, color }) => (
                <ButtonBase
                    key={side}
                    aria-label={`${label}: ${cardName}`}
                    title={label}
                    onClick={() => onAdd(side)}
                    sx={{
                        height: 28,
                        px: 0.9,
                        gap: 0.25,
                        borderRadius: '8px',
                        border: 1,
                        borderColor: 'divider',
                        color: 'text.secondary',
                        fontSize: '0.75rem',
                        fontWeight: 650,
                        whiteSpace: 'nowrap',
                        transition: 'color 120ms ease, border-color 120ms ease, background-color 120ms ease',
                        // Each side keeps its own color: copper is mine, slate is theirs.
                        '&:hover': { color, borderColor: color, bgcolor: 'action.hover' },
                    }}
                >
                    <AddRoundedIcon sx={{ fontSize: '0.95rem' }} />
                    {short}
                </ButtonBase>
            ))}
        </Box>
    );
};

export default AddToTradeControl;
