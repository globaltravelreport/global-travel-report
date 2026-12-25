/**
 * @jest-environment node
 */
export {};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const nextConfig = require('../next.config.js');

type Header = { key: string; value: string };

async function headersFor(source: string): Promise<Header[]> {
  const rules: Array<{ source: string; headers: Header[] }> = await nextConfig.headers();
  return rules.filter((rule) => rule.source === source).flatMap((rule) => rule.headers);
}

function value(headers: Header[], key: string): string | undefined {
  return headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;
}

describe('Tier 1 Amber FOT CDN cache headers (next.config.js)', () => {
  it('caches /stories/:slug at the CDN for 7 days', async () => {
    expect(value(await headersFor('/stories/:slug'), 'Vercel-CDN-Cache-Control')).toBe(
      'public, s-maxage=604800, stale-while-revalidate=604800'
    );
  });

  it.each(['/categories/:slug', '/countries/:country', '/destinations/:slug'])(
    'caches %s at the CDN for 6 hours',
    async (source) => {
      expect(value(await headersFor(source), 'Vercel-CDN-Cache-Control')).toBe(
        'public, s-maxage=21600, stale-while-revalidate=86400'
      );
    }
  );

  it('caches /rss.xml for 6 hours', async () => {
    expect(value(await headersFor('/rss.xml'), 'Cache-Control')).toBe(
      'public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400'
    );
  });

  it('adds CDN caching for /sitemap.xml', async () => {
    const headers = await headersFor('/sitemap.xml');
    expect(value(headers, 'Vercel-CDN-Cache-Control')).toBe('public, s-maxage=21600, stale-while-revalidate=86400');
    expect(value(headers, 'CDN-Cache-Control')).toBe('public, s-maxage=21600, stale-while-revalidate=86400');
  });

  it.each(['/', '/stories', '/archive', '/categories', '/countries', '/destinations'])(
    'keeps listing page %s at 1 hour',
    async (source) => {
      expect(value(await headersFor(source), 'Cache-Control')).toBe(
        'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400'
      );
    }
  );
});
