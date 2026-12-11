/**
 * reCAPTCHA verification utilities
 */

import config from '@/src/config';

/**
 * reCAPTCHA verification response
 */
interface RecaptchaResponse {
  success: boolean;
  challenge_ts?: string;
  hostname?: string;
  score?: number;
  action?: string;
  error_codes?: string[];
}

export interface RecaptchaCheckOptions {
  /** v3 only: the action the page asked for. Rejected when Google reports a different one. */
  expectedAction?: string;
  /** Hostnames the token may have been solved on (a leading "." allows subdomains too). */
  allowedHostnames?: string[];
}

const DEFAULT_ALLOWED_HOSTNAMES = ['globaltravelreport.com', 'www.globaltravelreport.com'];

/** Hostnames a reCAPTCHA token may come from. Extra ones can be added with RECAPTCHA_ALLOWED_HOSTNAMES (comma separated). */
export function getAllowedRecaptchaHostnames(): string[] {
  const extra = (process.env.RECAPTCHA_ALLOWED_HOSTNAMES || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  const hosts = [...DEFAULT_ALLOWED_HOSTNAMES, ...extra];

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (siteUrl) {
    try {
      hosts.push(new URL(siteUrl).hostname.toLowerCase());
    } catch {
      // ignore a malformed site URL
    }
  }

  if (process.env.NODE_ENV !== 'production') {
    hosts.push('localhost', '127.0.0.1');
  }

  return Array.from(new Set(hosts));
}

/**
 * Decide whether Google's siteverify answer is good enough.
 * - Always needs success=true.
 * - v3 (has a score): score >= minScore, and the action must match when one is expected.
 * - v2 (no score): success only.
 * - When Google reports a hostname it must be one of ours.
 */
export function evaluateRecaptchaResponse(
  data: RecaptchaResponse,
  minScore: number,
  options: RecaptchaCheckOptions = {}
): boolean {
  if (!data || data.success !== true) {
    return false;
  }

  if (data.hostname) {
    const allowed = options.allowedHostnames ?? getAllowedRecaptchaHostnames();
    const host = data.hostname.toLowerCase();
    const hostOk = allowed.some((a) => (a.startsWith('.') ? host.endsWith(a) : host === a));
    if (!hostOk) {
      console.error(`reCAPTCHA rejected: unexpected hostname "${host.slice(0, 100)}"`);
      return false;
    }
  }

  if (data.score !== undefined) {
    if (data.score < minScore) {
      return false;
    }
    if (options.expectedAction && data.action !== options.expectedAction) {
      console.error('reCAPTCHA rejected: unexpected action');
      return false;
    }
  }

  return true;
}

/**
 * Verify a reCAPTCHA token
 * @param token - The reCAPTCHA token to verify
 * @param minScore - Minimum score required for v3 reCAPTCHA (0.0 to 1.0)
 * @param options - Optional expected action and allowed hostnames
 * @returns Promise resolving to a boolean indicating if the token is valid
 */
export async function verifyRecaptcha(
  token: string,
  minScore: number = 0.5,
  options: RecaptchaCheckOptions = {}
): Promise<boolean> {
  try {
    // Check if we're in development mode
    const isDevelopment = process.env.NODE_ENV === 'development';

    // Get the secret key from environment variables
    const secretKey = config.api.recaptcha.secretKey;

    // Skip verification in development mode if no key is provided
    if (!secretKey) {
      if (isDevelopment) {
        console.log('Development mode: Skipping reCAPTCHA verification');
        return true; // Auto-pass in development
      } else {
        console.error('reCAPTCHA secret key is not configured');
        return false;
      }
    }

    // Skip verification if token is missing (likely in development)
    if (!token) {
      if (isDevelopment) {
        console.log('Development mode: No reCAPTCHA token provided, skipping verification');
        return true; // Auto-pass in development
      } else {
        console.error('No reCAPTCHA token provided');
        return false;
      }
    }

    // Make the verification request to Google's API
    const response = await fetch(
      'https://www.google.com/recaptcha/api/siteverify',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ secret: secretKey, response: token }).toString(),
      }
    );

    // Parse the response
    const data = await response.json() as RecaptchaResponse;

    // v3: score (and action); v2: success. Both: hostname.
    return evaluateRecaptchaResponse(data, minScore, options);
  } catch (_error) {
    // Check if we're in development mode
    if (process.env.NODE_ENV === 'development') {
      console.log('Development mode: reCAPTCHA error, bypassing verification');
      return true; // Auto-pass in development
    }

    console.error(_error);
    return false;
  }
}

/**
 * Log reCAPTCHA verification details (for debugging)
 * @param token - The reCAPTCHA token to verify
 * @returns Promise resolving to the full reCAPTCHA response
 */
export async function getRecaptchaDetails(token: string): Promise<RecaptchaResponse | null> {
  try {
    // Check if we're in development mode
    const isDevelopment = process.env.NODE_ENV === 'development';

    // Get the secret key from environment variables
    const secretKey = config.api.recaptcha.secretKey;

    // Return mock data in development mode if no key is provided
    if (!secretKey) {
      if (isDevelopment) {
        console.log('Development mode: Returning mock reCAPTCHA details');
        return {
          success: true,
          score: 1.0,
          action: 'mock_action',
          challenge_ts: new Date().toISOString(),
          hostname: 'localhost'
        };
      } else {
        console.error('reCAPTCHA secret key is not configured');
        return null;
      }
    }

    // Return mock data if token is missing (likely in development)
    if (!token) {
      if (isDevelopment) {
        console.log('Development mode: No reCAPTCHA token provided, returning mock details');
        return {
          success: true,
          score: 1.0,
          action: 'mock_action',
          challenge_ts: new Date().toISOString(),
          hostname: 'localhost'
        };
      } else {
        console.error('No reCAPTCHA token provided');
        return null;
      }
    }

    // Make the verification request to Google's API
    const response = await fetch(
      'https://www.google.com/recaptcha/api/siteverify',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: `secret=${secretKey}&response=${token}`,
      }
    );

    // Parse and return the full response
    return await response.json() as RecaptchaResponse;
  } catch (_error) {
    // Return mock data in development mode
    if (process.env.NODE_ENV === 'development') {
      console.log('Development mode: reCAPTCHA error, returning mock details');
      return {
        success: true,
        score: 1.0,
        action: 'mock_action',
        challenge_ts: new Date().toISOString(),
        hostname: 'localhost'
      };
    }

    console.error(_error);
    return null;
  }
}
