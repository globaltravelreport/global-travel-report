import {
  applyAnalyticsConsent,
  buildGaInitScript,
  resolveAnalyticsConsent,
} from '../src/lib/consentMode';

describe('Google Consent Mode v2 helper', () => {
  it('defaults to granted for undecided or accepting visitors', () => {
    expect(resolveAnalyticsConsent(null)).toBe('granted');
    expect(resolveAnalyticsConsent('not-json')).toBe('granted');
    expect(
      resolveAnalyticsConsent(
        JSON.stringify({ preferences: { necessary: true, analytics: true } })
      )
    ).toBe('granted');
  });

  it('returns denied when visitor explicitly rejects analytics', () => {
    expect(
      resolveAnalyticsConsent(
        JSON.stringify({ preferences: { necessary: true, analytics: false } })
      )
    ).toBe('denied');
  });

  it('updates gtag consent and ga-disable flag on Reject and Accept', () => {
    const gtagMock = jest.fn();
    (window as unknown as Record<string, unknown>).gtag = gtagMock;

    applyAnalyticsConsent('G-K8BJQ43XFT', false);
    expect((window as unknown as Record<string, unknown>)['ga-disable-G-K8BJQ43XFT']).toBe(true);
    expect(gtagMock).toHaveBeenCalledWith('consent', 'update', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });

    applyAnalyticsConsent('G-K8BJQ43XFT', true);
    expect((window as unknown as Record<string, unknown>)['ga-disable-G-K8BJQ43XFT']).toBe(false);
    expect(gtagMock).toHaveBeenLastCalledWith('consent', 'update', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
  });

  it('builds an init script that honours stored Reject before gtag config', () => {
    const script = buildGaInitScript('G-K8BJQ43XFT');
    expect(script).toContain("gtag('consent', 'default'");
    expect(script).toContain('cookie_consent');
    expect(script).toContain('ga-disable-');
    expect(script).toContain('"G-K8BJQ43XFT"');
  });
});
