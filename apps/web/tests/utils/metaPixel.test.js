import {
    adConsent,
    initMetaPixel,
    needsAdConsent,
    resetMetaPixelForTests,
    setAdConsent,
    shouldAskAdConsent,
    trackMetaEvent,
} from '../../src/utils/metaPixel.js';

const mockTimeZone = (timeZone) =>
    jest.spyOn(Intl, 'DateTimeFormat').mockReturnValue({ resolvedOptions: () => ({ timeZone }) });

const pixelScripts = () => document.head.querySelectorAll('script[src*="fbevents.js"]');

describe('metaPixel', () => {
    beforeEach(() => {
        window.localStorage.clear();
        delete window.fbq;
        delete window._fbq;
        pixelScripts().forEach((node) => node.remove());
        resetMetaPixelForTests();
    });

    afterEach(() => jest.restoreAllMocks());

    it('asks for consent in the UK and Europe only', () => {
        expect(needsAdConsent('Europe/London')).toBe(true);
        expect(needsAdConsent('Europe/Berlin')).toBe(true);
        expect(needsAdConsent('Atlantic/Canary')).toBe(true);
        expect(needsAdConsent('America/New_York')).toBe(false);
        expect(needsAdConsent('Australia/Sydney')).toBe(false);
        expect(needsAdConsent(null)).toBe(true);
    });

    it('does nothing without a pixel id', () => {
        mockTimeZone('America/Chicago');
        initMetaPixel({});
        expect(window.fbq).toBeUndefined();
        expect(shouldAskAdConsent()).toBe(false);
    });

    it('loads straight away outside Europe', () => {
        mockTimeZone('America/Chicago');
        initMetaPixel({ pixelId: '123' });
        expect(pixelScripts()).toHaveLength(1);
        expect(Array.from(window.fbq.queue[0])).toEqual(['init', '123']);
        expect(Array.from(window.fbq.queue[1])).toEqual(['track', 'PageView']);
        expect(shouldAskAdConsent()).toBe(false);
    });

    it('waits for an answer in Europe and loads on Allow', () => {
        mockTimeZone('Europe/London');
        initMetaPixel({ pixelId: '123' });
        expect(window.fbq).toBeUndefined();
        expect(shouldAskAdConsent()).toBe(true);

        setAdConsent(true);
        expect(adConsent()).toBe('granted');
        expect(pixelScripts()).toHaveLength(1);
        expect(shouldAskAdConsent()).toBe(false);
    });

    it('stays off after No thanks, also on the next visit', () => {
        mockTimeZone('Europe/Paris');
        initMetaPixel({ pixelId: '123' });
        setAdConsent(false);
        expect(window.fbq).toBeUndefined();

        resetMetaPixelForTests();
        initMetaPixel({ pixelId: '123' });
        expect(window.fbq).toBeUndefined();
        expect(shouldAskAdConsent()).toBe(false);
    });

    it('respects a refusal outside Europe too', () => {
        mockTimeZone('America/Chicago');
        window.localStorage.setItem('fabtrades-ad-consent', 'denied');
        initMetaPixel({ pixelId: '123' });
        expect(window.fbq).toBeUndefined();
    });

    it('sends events only while the pixel is running', () => {
        mockTimeZone('America/Chicago');
        trackMetaEvent('add_to_trade', { side: 'have' });
        expect(window.fbq).toBeUndefined();

        initMetaPixel({ pixelId: '123' });
        trackMetaEvent('add_to_trade', { side: 'have' });
        expect(Array.from(window.fbq.queue[2])).toEqual(['trackCustom', 'add_to_trade', { side: 'have' }]);
    });
});
