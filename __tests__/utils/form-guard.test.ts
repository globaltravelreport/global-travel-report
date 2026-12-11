/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

const mockCheck = jest.fn();
const mockConfigured = jest.fn();
jest.mock('@/src/services/supabaseStoryStore', () => ({
  SupabaseStoryStore: {
    isConfigured: () => mockConfigured(),
    checkFormRateLimit: (...a: unknown[]) => mockCheck(...a),
  },
}));

import { normalizeIpForRateLimit, checkFillTime, checkSharedRateLimit, countLinks, hashClientIp, isHoneypotFilled } from '@/utils/form-guard';

const req = (ip?: string) =>
  new NextRequest('http://localhost/api/x', { method: 'POST', headers: ip ? { 'x-forwarded-for': ip } : {} });

describe('form-guard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConfigured.mockReturnValue(true);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('detects a filled honeypot', () => {
    expect(isHoneypotFilled({ company_website: 'x' })).toBe(true);
    expect(isHoneypotFilled({ company_website: '  ' })).toBe(false);
    expect(isHoneypotFilled({})).toBe(false);
    expect(isHoneypotFilled(null)).toBe(false);
  });

  it('checks fill time', () => {
    const now = 1_000_000;
    expect(checkFillTime({ formStartedAt: now - 10_000 }, now)).toBe('ok');
    expect(checkFillTime({ formStartedAt: String(now - 10_000) }, now)).toBe('ok');
    expect(checkFillTime({ formStartedAt: now - 1000 }, now)).toBe('too_fast');
    expect(checkFillTime({ formStartedAt: now + 60_000 }, now)).toBe('too_fast');
    expect(checkFillTime({}, now)).toBe('missing');
    expect(checkFillTime({ formStartedAt: 'abc' }, now)).toBe('missing');
    expect(checkFillTime(null, now)).toBe('missing');
  });

  it('counts links', () => {
    expect(countLinks('see https://a.com and www.b.com', 'http://c.com')).toBe(3);
    expect(countLinks('no links here', undefined)).toBe(0);
  });

  it('hashes IPs with a salt and never returns the raw IP', () => {
    const h = hashClientIp('203.0.113.5');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain('203.0.113.5');
    expect(h).toBe(hashClientIp('203.0.113.5'));
    expect(h).not.toBe(hashClientIp('203.0.113.6'));
  });

  it('allows when the database says ok and blocks on ip_limit / global_limit', async () => {
    const opts = { form: 'contact', ipMax: 5, globalMax: 100 };
    mockCheck.mockResolvedValueOnce('ok');
    expect(await checkSharedRateLimit(req('203.0.113.5'), opts)).toBe(true);
    expect(mockCheck).toHaveBeenCalledWith(expect.objectContaining({ form: 'contact', ipMax: 5, globalMax: 100, windowSeconds: 3600 }));
    mockCheck.mockResolvedValueOnce('ip_limit');
    expect(await checkSharedRateLimit(req('203.0.113.5'), opts)).toBe(false);
    mockCheck.mockResolvedValueOnce('global_limit');
    expect(await checkSharedRateLimit(req('203.0.113.5'), opts)).toBe(false);
  });

  it('fails open and logs when the database check throws', async () => {
    mockCheck.mockRejectedValue(new Error('boom'));
    expect(await checkSharedRateLimit(req('203.0.113.5'), { form: 'contact', ipMax: 5, globalMax: 100 })).toBe(true);
    expect(console.error).toHaveBeenCalled();
  });

  it('skips the check when Supabase is not configured', async () => {
    mockConfigured.mockReturnValue(false);
    expect(await checkSharedRateLimit(req('203.0.113.5'), { form: 'contact', ipMax: 5, globalMax: 100 })).toBe(true);
    expect(mockCheck).not.toHaveBeenCalled();
  });

  it('only applies the global cap when the IP is unknown', async () => {
    mockCheck.mockResolvedValue('ok');
    await checkSharedRateLimit(req(), { form: 'contact', ipMax: 5, globalMax: 100 });
    expect(mockCheck).toHaveBeenCalledWith(expect.objectContaining({ ipMax: 100, globalMax: 100 }));
  });

  it('groups IPv6 addresses by /64 and leaves IPv4 alone', () => {
    expect(normalizeIpForRateLimit('203.0.113.5')).toBe('203.0.113.5');
    expect(normalizeIpForRateLimit('::ffff:203.0.113.5')).toBe('203.0.113.5');
    expect(normalizeIpForRateLimit('2a09:bac5:56bf:db9::15e:120')).toBe('2a09:bac5:56bf:db9::/64');
    expect(normalizeIpForRateLimit('2a09:bac5:56bf:0db9:1:2:3:4')).toBe('2a09:bac5:56bf:db9::/64');
    expect(normalizeIpForRateLimit('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(hashClientIp('2a09:bac5:56bf:db9::15e:120')).toBe(hashClientIp('2a09:bac5:56bf:db9:1:2:3:4'));
    expect(hashClientIp('2a09:bac5:56bf:db9::1')).not.toBe(hashClientIp('2a09:bac5:56bf:db8::1'));
  });
});
