'use client';

import { useEffect } from 'react';
import {
  CookieConsentBanner,
  CookiePreferences,
  useCookieConsent,
} from '../src/components/ui/CookieConsentBanner';
import { applyAnalyticsConsent } from '../src/lib/consentMode';

const GA_ID = process.env.NEXT_PUBLIC_GA_ID || 'G-K8BJQ43XFT';

export function ClientLayoutWrapper() {
  const { canUseAnalytics: _canUseAnalytics } = useCookieConsent();

  useEffect(() => {
    const handleCookieConsent = (
      event: CustomEvent<{ preferences: CookiePreferences; action: string }>
    ) => {
      const { preferences } = event.detail;
      applyAnalyticsConsent(GA_ID, Boolean(preferences?.analytics));
    };

    window.addEventListener('cookieConsent', handleCookieConsent as EventListener);

    return () => {
      window.removeEventListener('cookieConsent', handleCookieConsent as EventListener);
    };
  }, []);

  return (
    <>
      <CookieConsentBanner />
    </>
  );
}
