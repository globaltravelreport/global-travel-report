import robots from '../app/robots';

describe('robots.txt', () => {
  it('lists both the main sitemap and the server sitemap', () => {
    const { sitemap } = robots();
    const sitemaps = Array.isArray(sitemap) ? sitemap : [sitemap];

    expect(sitemaps).toEqual(expect.arrayContaining([
      expect.stringMatching(/\/sitemap\.xml$/),
      expect.stringMatching(/\/server-sitemap\.xml$/),
    ]));
  });
});
