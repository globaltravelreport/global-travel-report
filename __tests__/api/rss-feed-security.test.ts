/**
 * @jest-environment node
 */
const mockGetAllStories = jest.fn();

jest.mock('@/src/utils/stories', () => ({
  getAllStories: (...args: unknown[]) => mockGetAllStories(...args),
}));

import { GET as getRssFeed } from '../../app/api/feed/rss/route';

function makeStory(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `id-${index}`,
    slug: `story-${index}`,
    title: `Story ${index}`,
    excerpt: `Excerpt ${index}`,
    content: `<p>Content ${index}</p>`,
    publishedAt: new Date(Date.UTC(2026, 11, 31, 0, index)).toISOString(),
    category: 'Destinations',
    country: 'Australia',
    tags: ['travel'],
    featured: false,
    editorsPick: false,
    imageUrl: '',
    ...overrides,
  };
}

describe('GET /api/feed/rss hardening', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('clamps excessive limit values to 50 and handles invalid limit gracefully', async () => {
    const manyStories = Array.from({ length: 80 }, (_, i) => makeStory(i));
    mockGetAllStories.mockResolvedValue(manyStories);

    const highRes = await getRssFeed(new Request('https://www.globaltravelreport.com/api/feed/rss?limit=9999'));
    const highXml = await highRes.text();
    expect((highXml.match(/<item>/g) || []).length).toBe(50);

    const nanRes = await getRssFeed(new Request('https://www.globaltravelreport.com/api/feed/rss?limit=not-a-number'));
    const nanXml = await nanRes.text();
    expect((nanXml.match(/<item>/g) || []).length).toBe(20);
  });

  it('encodes and escapes category query parameter in atom:link and escapes CDATA terminators', async () => {
    mockGetAllStories.mockResolvedValue([
      makeStory(1, {
        excerpt: 'Watch out for ]]> breaking CDATA',
        content: '<p>Body ]]> test</p>',
        imageUrl: '',
      }),
    ]);

    const res = await getRssFeed(
      new Request('https://www.globaltravelreport.com/api/feed/rss?category=%22%3E%3Cscript%3Ealert(1)%3C/script%3E')
    );
    const xml = await res.text();

    expect(xml).not.toContain('<script>alert(1)</script>');
    expect(xml).not.toContain('/images/default-story.jpg');
    expect(xml).toContain('/images/fallback.jpg');
    expect(xml).toContain(']]]]><![CDATA[>');
  });
});
