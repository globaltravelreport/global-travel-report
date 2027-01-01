/**
 * @jest-environment node
 */
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { affiliatePartners } from '../src/data/affiliatePartners';
import { AffiliateService } from '../src/services/affiliateService';

jest.mock('@/utils/rate-limit', () => ({
  rateLimit: jest.fn().mockResolvedValue({ success: true }),
}));

jest.mock('@/lib/admin-auth', () => ({
  requireAdmin: jest.fn().mockResolvedValue({ authenticated: true }),
  isAuthorizationResponse: jest.fn().mockReturnValue(false),
}));

import { POST, GET } from '../app/api/analytics/affiliate-click/route';

describe('Affiliate click tracking API & logos', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('rejects requests missing productId or provider with 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/analytics/affiliate-click', {
      method: 'POST',
      body: JSON.stringify({ productId: 'only-product' }),
      headers: { 'content-type': 'application/json' },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('persists click to Supabase when configured', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';

    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 201, statusText: 'Created' });
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new NextRequest('http://localhost:3000/api/analytics/affiliate-click', {
      method: 'POST',
      body: JSON.stringify({
        productId: 'partner-trip-com',
        provider: 'Trip.com',
        source: 'affiliate-partners-section',
        url: 'https://trip.com',
      }),
      headers: { 'content-type': 'application/json', 'user-agent': 'JestTest' },
    });

    const res = await POST(req);
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.persisted).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.supabase.co/rest/v1/affiliate_clicks',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('degrades gracefully when Supabase is not configured', async () => {
    const req = new NextRequest('http://localhost:3000/api/analytics/affiliate-click', {
      method: 'POST',
      body: JSON.stringify({
        productId: 'saily-global-esim',
        provider: 'saily',
      }),
      headers: { 'content-type': 'application/json' },
    });

    const res = await POST(req);
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.persisted).toBe(false);
  });

  it('aggregates click statistics on admin GET', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          tracking_id: 'aff_1',
          product_id: 'partner-trip-com',
          provider: 'Trip.com',
          source: 'affiliate-partners-section',
          url: 'https://trip.com',
          referrer: '',
          user_agent: 'Chrome',
          session_id: 'abc',
          clicked_at: '2027-01-01T05:00:00.000Z',
          created_at: '2027-01-01T05:00:00.000Z',
        },
      ],
    }) as unknown as typeof fetch;

    const req = new NextRequest('http://localhost:3000/api/analytics/affiliate-click?limit=10');
    const res = await GET(req);
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.stats.totalClicks).toBe(1);
    expect(data.stats.clicksByProvider['Trip.com']).toBe(1);
  });

  it('ensures every affiliate partner and provider logo asset exists in public/', () => {
    const publicDir = path.join(process.cwd(), 'public');
    for (const partner of affiliatePartners) {
      const full = path.join(publicDir, partner.logo.replace(/^\//, ''));
      expect(fs.existsSync(full)).toBe(true);
    }
    const service = AffiliateService.getInstance();
    for (const id of ['saily', 'nordvpn']) {
      const provider = service.getProvider(id);
      expect(provider).toBeDefined();
      if (!provider) continue;
      const full = path.join(publicDir, provider.logoUrl.replace(/^\//, ''));
      expect(fs.existsSync(full)).toBe(true);
    }
  });
});
