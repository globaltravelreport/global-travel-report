import { NextRequest, NextResponse } from 'next/server';
import { getRequestIp } from '@/src/utils/request-ip';
import { isAuthorizationResponse, requireAdmin } from '@/lib/admin-auth';
import { rateLimit } from '@/utils/rate-limit';

const MAX_FIELD_LENGTH = 500;

function cleanField(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, MAX_FIELD_LENGTH) : '';
}

function getSupabaseConfig(): { url: string; serviceKey: string } | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !serviceKey) return null;
  return { url: url.replace(/\/+$/, ''), serviceKey };
}

interface AffiliateClickRecord {
  tracking_id: string;
  product_id: string;
  provider: string;
  source: string;
  url: string;
  referrer: string;
  user_agent: string;
  session_id: string;
  clicked_at: string;
}

/**
 * Affiliate Click Tracking API
 * POST /api/analytics/affiliate-click
 *
 * Server-side endpoint for tracking affiliate link clicks, persisted to
 * Supabase (public.affiliate_clicks) with graceful degradation when
 * storage is unavailable.
 */
export async function POST(request: NextRequest) {
  try {
    const limited = await rateLimit(request, { maxRequests: 60, windowMs: 60 * 1000 });
    if (!limited.success) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const body = await request.json();
    const {
      productId,
      provider,
      source,
      timestamp,
      userAgent,
      referrer,
      url,
    } = body;

    if (!productId || !provider || typeof productId !== 'string' || typeof provider !== 'string') {
      return NextResponse.json(
        { error: 'Missing required fields: productId, provider' },
        { status: 400 }
      );
    }

    const parsedDate = typeof timestamp === 'string' ? new Date(timestamp) : new Date();
    const clickedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const trackingId = generateTrackingId();
    const record: AffiliateClickRecord = {
      tracking_id: trackingId,
      product_id: cleanField(productId),
      provider: cleanField(provider),
      source: cleanField(source) || 'unknown',
      url: cleanField(url),
      referrer: cleanField(referrer || request.headers.get('referer')),
      user_agent: cleanField(userAgent || request.headers.get('user-agent')),
      // Visitor IP addresses are not stored; only an anonymous hashed session id.
      session_id: generateSessionId(request),
      clicked_at: clickedAt,
    };

    const persisted = await storeAffiliateClick(record);

    return NextResponse.json({
      success: true,
      persisted,
      message: 'Affiliate click tracked successfully',
      trackingId,
    });
  } catch (error) {
    console.error('[affiliate-click] POST error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

function generateSessionId(request: NextRequest): string {
  const userAgent = request.headers.get('user-agent') || '';
  const ip = getRequestIp(request);

  const sessionString = `${ip}-${userAgent}`.substring(0, 50);
  let hash = 0;
  for (let i = 0; i < sessionString.length; i++) {
    const char = sessionString.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}

function generateTrackingId(): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `aff_${timestamp}_${random}`;
}

async function storeAffiliateClick(record: AffiliateClickRecord): Promise<boolean> {
  const config = getSupabaseConfig();
  if (!config) {
    return false;
  }

  try {
    const response = await fetch(`${config.url}/rest/v1/affiliate_clicks`, {
      method: 'POST',
      headers: {
        apikey: config.serviceKey,
        Authorization: `Bearer ${config.serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(record),
      cache: 'no-store',
    });

    if (!response.ok) {
      console.error(
        `[affiliate-click] Supabase insert failed: ${response.status} ${response.statusText}`
      );
      return false;
    }

    return true;
  } catch (error) {
    console.error('[affiliate-click] Failed to persist click:', error);
    return false;
  }
}

/**
 * GET endpoint to retrieve affiliate click statistics (admin-only).
 */
export async function GET(request: NextRequest) {
  const authorization = await requireAdmin();
  if (isAuthorizationResponse(authorization)) return authorization;

  try {
    const { searchParams } = new URL(request.url);
    const provider = searchParams.get('provider');
    const parsedLimit = parseInt(searchParams.get('limit') || '100', 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 1000) : 100;

    const config = getSupabaseConfig();
    let clicks: Array<{
      trackingId: string;
      productId: string;
      provider: string;
      source: string;
      url: string;
      referrer: string;
      userAgent: string;
      sessionId: string;
      timestamp: string;
      storedAt: string;
    }> = [];

    if (config) {
      const params = new URLSearchParams({
        select: 'tracking_id,product_id,provider,source,url,referrer,user_agent,session_id,clicked_at,created_at',
        order: 'clicked_at.desc',
        limit: String(limit),
      });
      if (provider) {
        params.set('provider', `eq.${provider.slice(0, MAX_FIELD_LENGTH)}`);
      }

      const response = await fetch(
        `${config.url}/rest/v1/affiliate_clicks?${params.toString()}`,
        {
          headers: {
            apikey: config.serviceKey,
            Authorization: `Bearer ${config.serviceKey}`,
            Accept: 'application/json',
          },
          cache: 'no-store',
        }
      );

      if (response.ok) {
        const rows = (await response.json()) as Array<Record<string, string>>;
        clicks = rows.map((row) => ({
          trackingId: row.tracking_id,
          productId: row.product_id,
          provider: row.provider,
          source: row.source,
          url: row.url || '',
          referrer: row.referrer || '',
          userAgent: row.user_agent || '',
          sessionId: row.session_id,
          timestamp: row.clicked_at,
          storedAt: row.created_at,
        }));
      } else {
        console.error(
          `[affiliate-click] Supabase read failed: ${response.status} ${response.statusText}`
        );
      }
    }

    const stats = {
      totalClicks: clicks.length,
      clicksByProvider: clicks.reduce<Record<string, number>>((acc, click) => {
        acc[click.provider] = (acc[click.provider] || 0) + 1;
        return acc;
      }, {}),
      clicksBySource: clicks.reduce<Record<string, number>>((acc, click) => {
        acc[click.source] = (acc[click.source] || 0) + 1;
        return acc;
      }, {}),
      recentClicks: clicks.slice(0, 10),
    };

    return NextResponse.json({
      success: true,
      stats,
      clicks,
    });
  } catch (error) {
    console.error('[affiliate-click] GET error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
