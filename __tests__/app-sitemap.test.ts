import sitemap from '../app/sitemap';
import { getAllStories } from '../src/utils/stories';
import type { Story } from '../types/Story';

jest.mock('../src/utils/stories', () => ({
  getAllStories: jest.fn()
}));

const mockedGetAllStories = getAllStories as jest.MockedFunction<typeof getAllStories>;

const story: Story = {
  id: 'story-1',
  slug: 'japan-cruise-update',
  title: 'Japan Cruise Update',
  excerpt: 'An update for travellers considering a cruise in Japan.',
  content: 'A sufficiently long story body for sitemap generation.',
  author: 'Global Travel Report',
  publishedAt: '2026-06-19T00:00:00.000Z',
  updatedAt: '2026-06-19T01:00:00.000Z',
  category: 'Cruise',
  country: 'Japan',
  tags: ['cruise', 'japan'],
  featured: false,
  editorsPick: false,
  imageUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e'
};

describe('sitemap', () => {
  beforeEach(() => {
    mockedGetAllStories.mockResolvedValue([story]);
  });

  it('serialises story image entries as URLs and excludes missing tag routes', async () => {
    const entries = await sitemap();
    const storyEntry = entries.find((entry) => entry.url.endsWith(`/stories/${story.slug}`));

    expect(storyEntry).toMatchObject({
      images: [story.imageUrl],
      lastModified: new Date(story.updatedAt!)
    });
    expect(entries.some((entry) => entry.url.includes('/tags/'))).toBe(false);
  });

  it('does not refresh unchanged static pages with the current timestamp', async () => {
    const entries = await sitemap();
    const home = entries.find((entry) => entry.url === 'https://www.globaltravelreport.com');

    expect(home).toBeDefined();
    expect(home).not.toHaveProperty('lastModified');
  });

  it('escapes XML special characters in page and image URLs without double-escaping', async () => {
    const specialImage = "/images/c.jpg?a=1&unknown=2&b=<c>&d=\"e\"&f='g'";
    mockedGetAllStories.mockResolvedValue([
      { ...story, id: '1', slug: 'raw-image', imageUrl: 'https://images.example.com/a.jpg?auto=format&q=80&w=2400' },
      { ...story, id: '2', slug: 'escaped-image', imageUrl: 'https://images.example.com/b.jpg?auto=format&amp;q=80&#38;w=2400' },
      { ...story, id: '3', slug: 'special-image', imageUrl: specialImage },
      { ...story, id: '4', slug: 'story&slug', imageUrl: '/images/relative.jpg?a=1&b=2' },
    ]);

    const entries = await sitemap();
    const bySlug = (slug: string) => entries.find((entry) => entry.url.includes('/stories/' + slug));
    expect(bySlug('raw-image')?.images).toEqual(['https://images.example.com/a.jpg?auto=format&amp;q=80&amp;w=2400']);
    expect(bySlug('escaped-image')?.images).toEqual(['https://images.example.com/b.jpg?auto=format&amp;q=80&#38;w=2400']);
    expect(bySlug('story&amp;slug')?.images).toEqual(['https://www.globaltravelreport.com/images/relative.jpg?a=1&amp;b=2']);

    // Use Next.js's own serializer to verify the XML that /sitemap.xml serves.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { resolveSitemap } = require('next/dist/build/webpack/loaders/metadata/resolve-route-data');
    const xml: string = resolveSitemap(entries);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(Array.from(doc.getElementsByTagName('image:loc')).map((el) => el.textContent)).toEqual([
      'https://images.example.com/a.jpg?auto=format&q=80&w=2400',
      'https://images.example.com/b.jpg?auto=format&q=80&w=2400',
      'https://www.globaltravelreport.com' + specialImage,
      'https://www.globaltravelreport.com/images/relative.jpg?a=1&b=2',
    ]);
    expect(Array.from(doc.getElementsByTagName('loc')).map((el) => el.textContent))
      .toContain('https://www.globaltravelreport.com/stories/story&slug');
    expect(xml).not.toContain('&amp;amp;');
  });
});
