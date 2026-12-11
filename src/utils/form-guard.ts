/**
 * Free, shared anti-spam helpers for the public forms (contact + story submission).
 */
import { createHmac } from 'crypto';
import type { NextRequest } from 'next/server';
import { getRequestIp } from '@/utils/request-ip';
import { SupabaseStoryStore } from '@/src/services/supabaseStoryStore';

/** Name of the hidden decoy field. Real visitors never see or fill it. */
export const HONEYPOT_FIELD = 'company_website';
/** Name of the field holding the time (ms since epoch) the form was shown. */
export const STARTED_AT_FIELD = 'formStartedAt';
/** Submissions faster than this after the form was shown are treated as bots. */
export const MIN_FILL_TIME_MS = 3000;
/** More links than this in free text is treated as spam. */
export const MAX_LINKS = 5;

export function isHoneypotFilled(body: unknown): boolean {
  if (!body || typeof body !== 'object') {
    return false;
  }
  const value = (body as Record<string, unknown>)[HONEYPOT_FIELD];
  return value !== undefined && value !== null && String(value).trim() !== '';
}

export type FillTimeResult = 'ok' | 'missing' | 'too_fast';

/**
 * Check how long the form was open. 'missing' means the timestamp is absent or
 * not a number (an old cached page, or a script posting directly).
 */
export function checkFillTime(body: unknown, now: number = Date.now()): FillTimeResult {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>)[STARTED_AT_FIELD] : undefined;
  const startedAt = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  if (!Number.isFinite(startedAt) || startedAt <= 0) {
    return 'missing';
  }
  return now - startedAt < MIN_FILL_TIME_MS ? 'too_fast' : 'ok';
}

export function countLinks(...texts: Array<string | undefined | null>): number {
  let total = 0;
  for (const text of texts) {
    if (typeof text === 'string') {
      total += (text.match(/https?:\/\/|www\./gi) || []).length;
    }
  }
  return total;
}

export function hasTooManyLinks(...texts: Array<string | undefined | null>): boolean {
  return countLinks(...texts) > MAX_LINKS;
}

/**
 * Rate-limit key for an IP. IPv6 visitors are grouped by their /64 network,
 * because one visitor can freely rotate through the addresses inside it.
 */
export function normalizeIpForRateLimit(ip: string): string {
  const value = ip.trim().toLowerCase().split('%')[0];
  if (!value.includes(':')) {
    return value;
  }

  // IPv4-mapped IPv6 (::ffff:1.2.3.4) is really an IPv4 address.
  const mapped = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) {
    return mapped[1];
  }

  const [head, tail] = value.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail === undefined ? [] : tail ? tail.split(':') : [];
  const missing = Math.max(0, 8 - headParts.length - tailParts.length);
  const groups = tail === undefined ? headParts : [...headParts, ...Array(missing).fill('0'), ...tailParts];
  const prefix = groups.slice(0, 4).map((g) => (g || '0').replace(/^0+(?=.)/, ''));
  while (prefix.length < 4) prefix.push('0');
  return `${prefix.join(':')}::/64`;
}

/** Salted (HMAC) hash of the client IP. The raw IP is never stored. */
export function hashClientIp(ip: string): string {
  const salt =
    process.env.FORM_RATE_LIMIT_SALT ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    'gtr-form-rate-limit';
  return createHmac('sha256', `gtr-form-rate-limit:${salt}`).update(normalizeIpForRateLimit(ip)).digest('hex');
}

export interface SharedRateLimitOptions {
  form: string;
  /** Max attempts per client IP per window. */
  ipMax: number;
  /** Max attempts across all IPs per window. */
  globalMax: number;
  windowSeconds?: number;
}

/**
 * Cross-instance rate limit backed by Supabase. Fails OPEN (allows the request,
 * logs the problem) so a database hiccup never blocks real visitors.
 * @returns true when the request may proceed
 */
export async function checkSharedRateLimit(req: NextRequest, options: SharedRateLimitOptions): Promise<boolean> {
  try {
    if (!SupabaseStoryStore.isConfigured()) {
      return true;
    }

    const ip = getRequestIp(req);
    const unknownIp = ip === 'unknown';
    const result = await SupabaseStoryStore.checkFormRateLimit({
      form: options.form,
      ipHash: hashClientIp(ip),
      // Without an IP, only the global cap applies.
      ipMax: unknownIp ? options.globalMax : options.ipMax,
      globalMax: options.globalMax,
      windowSeconds: options.windowSeconds ?? 3600,
    });

    if (result !== 'ok') {
      console.warn(`Form rate limit hit (${options.form}: ${result})`);
      return false;
    }
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message.split('{')[0].trim().slice(0, 120) : 'unknown error';
    console.error(`Form rate limit check failed, allowing request (${reason})`);
    return true;
  }
}
