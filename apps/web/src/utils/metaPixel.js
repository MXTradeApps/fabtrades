/**
 * Meta (Facebook) pixel: tells Meta that a visit from one of our ads arrived
 * and what it did, so Meta can measure the ads and aim them at people who
 * actually open the site.
 *
 * The pixel is an advertising cookie, so visitors in the UK, EU and the rest
 * of Europe are asked first and nothing loads until they say yes. Elsewhere it
 * loads straight away. Either way the choice is remembered and can be changed
 * from the privacy page.
 *
 * Nothing here may throw: an ad blocker or a missing pixel id must not affect
 * the app.
 */

const CONSENT_KEY = 'fabtrades-ad-consent';
const SCRIPT_URL = 'https://connect.facebook.net/en_US/fbevents.js';

let pixelId = null;
let started = false;

/** The visitor's saved choice: 'granted', 'denied' or null when never asked. */
export const adConsent = () => {
    try {
        const value = window.localStorage.getItem(CONSENT_KEY);
        return value === 'granted' || value === 'denied' ? value : null;
    } catch {
        return null;
    }
};

/**
 * Whether this visitor has to opt in first. There is no IP lookup in the
 * browser, so the device time zone stands in for location: every UK, EU and
 * EEA zone starts with "Europe/" or is an Atlantic/African territory below.
 * An unreadable time zone is treated as needing consent.
 */
export const needsAdConsent = (timeZone) => {
    let zone = timeZone;
    if (zone === undefined) {
        try {
            zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
            zone = null;
        }
    }
    if (!zone) return true;
    return (
        zone.startsWith('Europe/') ||
        ['Atlantic/Canary', 'Atlantic/Madeira', 'Atlantic/Azores', 'Atlantic/Reykjavik',
            'Atlantic/Faroe', 'Africa/Ceuta', 'Arctic/Longyearbyen', 'Asia/Nicosia',
            'Asia/Famagusta'].includes(zone)
    );
};

/** True when the consent banner should be on screen. */
export const shouldAskAdConsent = () =>
    Boolean(pixelId) && adConsent() === null && needsAdConsent();

const allowed = () => {
    const consent = adConsent();
    if (consent === 'denied') return false;
    return consent === 'granted' || !needsAdConsent();
};

const load = () => {
    if (started || !pixelId || typeof window === 'undefined') return;
    try {
        // Meta's standard loader: a queueing stub, then the real script.
        if (!window.fbq) {
            const fbq = function () {
                if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
                else fbq.queue.push(arguments);
            };
            fbq.push = fbq;
            fbq.loaded = true;
            fbq.version = '2.0';
            fbq.queue = [];
            window.fbq = fbq;
            if (!window._fbq) window._fbq = fbq;
            const script = document.createElement('script');
            script.async = true;
            script.src = SCRIPT_URL;
            document.head.appendChild(script);
        }
        window.fbq('init', pixelId);
        // Later page changes inside the app are picked up by the pixel itself.
        window.fbq('track', 'PageView');
        started = true;
    } catch {
        // Ignored on purpose; see above.
    }
};

/**
 * Remember the pixel id and start the pixel if this visitor allows it.
 * Does nothing without an id (local dev, previews, tests).
 */
export const initMetaPixel = ({ pixelId: id } = {}) => {
    if (!id || typeof window === 'undefined') return;
    pixelId = String(id);
    if (allowed()) load();
};

/** Save the visitor's answer to the banner and act on it. */
export const setAdConsent = (granted) => {
    try {
        window.localStorage.setItem(CONSENT_KEY, granted ? 'granted' : 'denied');
    } catch {
        // Private mode: the answer holds for this page only.
    }
    try {
        if (granted) {
            if (started) window.fbq('consent', 'grant');
            else load();
        } else if (started) {
            window.fbq('consent', 'revoke');
        }
    } catch {
        // Ignored on purpose; see above.
    }
};

/** Send one of our own events to Meta, if the pixel is running. */
export const trackMetaEvent = (name, params = {}) => {
    try {
        if (started && typeof window.fbq === 'function') {
            window.fbq('trackCustom', name, params);
        }
    } catch {
        // Ignored on purpose; see above.
    }
};

/** Test hook: forget the pixel id and running state. */
export const resetMetaPixelForTests = () => {
    pixelId = null;
    started = false;
};
