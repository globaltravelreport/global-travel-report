export const COOKIE_CONSENT_STORAGE_KEY = 'cookie_consent';

export type AnalyticsConsentState = 'granted' | 'denied';

export interface StoredCookieConsent {
  preferences?: {
    necessary?: boolean;
    analytics?: boolean;
    marketing?: boolean;
    social?: boolean;
  };
  timestamp?: number;
}

/**
 * Determine whether analytics should be granted or denied from stored consent.
 *
 * Australian sites are not required to block measurement before an opt-in click,
 * so undecided visitors and visitors who accept analytics default to 'granted'.
 * An explicit Reject (preferences.analytics === false) is strictly honoured as 'denied'.
 */
export function resolveAnalyticsConsent(raw: string | null): AnalyticsConsentState {
  if (!raw) return 'granted';
  try {
    const parsed = JSON.parse(raw) as StoredCookieConsent;
    if (parsed && parsed.preferences && parsed.preferences.analytics === false) {
      return 'denied';
    }
  } catch {
    // Malformed storage value falls back to default policy.
  }
  return 'granted';
}

export function applyAnalyticsConsent(gaId: string, analyticsAllowed: boolean): void {
  if (typeof window === 'undefined' || !gaId) return;

  const win = window as unknown as Record<string, unknown> & {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  };

  win[`ga-disable-${gaId}`] = !analyticsAllowed;

  const state: AnalyticsConsentState = analyticsAllowed ? 'granted' : 'denied';
  if (typeof win.gtag === 'function') {
    win.gtag('consent', 'update', {
      analytics_storage: state,
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
  }
}

export function buildGaInitScript(gaId: string): string {
  const safeGaId = JSON.stringify(gaId);
  return `
            window.dataLayer = window.dataLayer || [];
            function gtag(){window.dataLayer.push(arguments);}
            window.gtag = gtag;
            var analyticsStorage = 'granted';
            try {
              var rawConsent = window.localStorage.getItem('${COOKIE_CONSENT_STORAGE_KEY}');
              if (rawConsent) {
                var parsedConsent = JSON.parse(rawConsent);
                if (parsedConsent && parsedConsent.preferences && parsedConsent.preferences.analytics === false) {
                  analyticsStorage = 'denied';
                  window['ga-disable-' + ${safeGaId}] = true;
                }
              }
            } catch (e) {}
            gtag('consent', 'default', {
              analytics_storage: analyticsStorage,
              ad_storage: 'denied',
              ad_user_data: 'denied',
              ad_personalization: 'denied'
            });
            if (analyticsStorage === 'granted') {
              gtag('js', new Date());
              gtag('config', ${safeGaId}, {
                anonymize_ip: true,
                allow_ad_features: false,
                allow_google_signals: false,
                allow_ad_personalization_signals: false
              });
            }
          `;
}
