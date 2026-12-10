import { resolveDestination } from '../../src/utils/destinationRoutes';
import type { Story } from '../../types/Story';

const story = (overrides: Partial<Story>) =>
  ({
    id: overrides.slug,
    slug: 'story',
    title: 'Title',
    excerpt: 'Excerpt',
    content: 'Content',
    publishedAt: '2026-12-01T00:00:00.000Z',
    country: 'Japan',
    tags: [],
    ...overrides,
  }) as Story;

const stories = [
  story({ slug: 'a', title: 'Tokyo hotel opens near Shibuya', country: 'Japan', publishedAt: '2026-12-01T00:00:00.000Z' }),
  story({ slug: 'b', title: 'Rail pass changes', excerpt: 'New fares for Tokyo travellers', country: 'Japan', publishedAt: '2026-12-05T00:00:00.000Z' }),
  story({ slug: 'c', title: 'Queenstown ski season', country: 'New Zealand' }),
  story({ slug: 'd', title: 'Sydney hotel debut', country: 'Australia', content: 'Mentions Paris once in the body.' }),
];

describe('resolveDestination', () => {
  it('finds a city in a country that has stories about it, newest first', () => {
    const result = resolveDestination('tokyo-japan', stories);
    expect(result?.city).toBe('Tokyo');
    expect(result?.country).toBe('Japan');
    expect(result?.stories.map((s) => s.slug)).toEqual(['b', 'a']);
  });

  it('handles countries with hyphens in the slug', () => {
    expect(resolveDestination('queenstown-new-zealand', stories)?.country).toBe('New Zealand');
  });

  it('returns null for made-up slugs', () => {
    expect(resolveDestination('made-up-slug', stories)).toBeNull();
    expect(resolveDestination('zzz-qqq', stories)).toBeNull();
    expect(resolveDestination('nonsense-place-fakeland', stories)).toBeNull();
  });

  it('returns null when the country has stories but none about the city', () => {
    expect(resolveDestination('osaka-japan', stories)).toBeNull();
    // Only mentioned in the story body, not the title, excerpt or tags.
    expect(resolveDestination('paris-australia', stories)).toBeNull();
  });

  it('returns null for a city that is only a fragment of another word', () => {
    expect(resolveDestination('tok-japan', stories)).toBeNull();
    expect(resolveDestination('a-japan', stories)).toBeNull();
  });

  it('returns null for slugs without a city, empty slugs and non-canonical casing', () => {
    expect(resolveDestination('japan', stories)).toBeNull();
    expect(resolveDestination('', stories)).toBeNull();
    expect(resolveDestination('Tokyo-Japan', stories)).toBeNull();
    expect(resolveDestination('europe', stories)).toBeNull();
  });

  it('returns null when there are no stories', () => {
    expect(resolveDestination('tokyo-japan', [])).toBeNull();
  });
});
