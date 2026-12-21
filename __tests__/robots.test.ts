import robots from '../app/robots';

describe('robots.txt', () => {
  it('lists only the main sitemap', () => {
    const { sitemap } = robots();
    const sitemaps = Array.isArray(sitemap) ? sitemap : [sitemap];

    expect(sitemaps).toEqual([expect.stringMatching(/\/sitemap\.xml$/)]);
    expect(sitemaps.some((entry) => String(entry).includes('server-sitemap'))).toBe(false);
  });
});
