import { isKnownPlaceOfCountry, resolveDestination } from '../../src/utils/destinationRoutes';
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

  it('falls back to the country stories for a known city that no story names', () => {
    const result = resolveDestination('osaka-japan', stories);
    expect(result?.cityNamedInStories).toBe(false);
    // Only mentioned in the story body, not the title, excerpt or tags, and Paris is not in Australia.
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

  describe('known cities with no story that names them', () => {
    const countryOnly = [
      story({ slug: 'jp', title: 'Japan rail pass price rise', country: 'Japan' }),
      story({ slug: 'th', title: 'Thailand tourism campaign', country: 'Thailand' }),
      story({ slug: 'id', title: 'Indonesia visa changes', country: 'Indonesia' }),
    ];

    it.each(['tokyo-japan', 'bangkok-thailand', 'bali-indonesia', 'osaka-japan', 'kyoto-japan', 'phuket-thailand'])(
      'accepts the known city %s and shows the country\'s stories',
      (slug) => {
        const result = resolveDestination(slug, countryOnly);
        expect(result).not.toBeNull();
        expect(result?.cityNamedInStories).toBe(false);
        expect(result?.stories).toHaveLength(1);
      }
    );

    it('marks a destination as named when a story mentions the city', () => {
      expect(resolveDestination('tokyo-japan', stories)?.cityNamedInStories).toBe(true);
    });

    it('still rejects made-up cities and nonsense slugs', () => {
      for (const slug of ['a-b', 'made-up-xyz', 'made-up-slug', 'nonsense-place-fakeland', 'zzz-qqq', 'french-france', 'japanese-japan']) {
        expect(resolveDestination(slug, countryOnly)).toBeNull();
      }
    });

    it('rejects a known city whose country has no stories', () => {
      expect(resolveDestination('tokyo-japan', [story({ slug: 'au', title: 'Sydney', country: 'Australia' })])).toBeNull();
    });

    it('rejects a city that belongs to a different country', () => {
      expect(resolveDestination('tokyo-australia', countryOnly.concat(story({ slug: 'au', title: 'Sydney', country: 'Australia' })))).toBeNull();
    });
  });

  describe('isKnownPlaceOfCountry', () => {
    it('knows cities and regions, but not the country name or demonyms', () => {
      expect(isKnownPlaceOfCountry('tokyo', 'Japan')).toBe(true);
      expect(isKnownPlaceOfCountry('gold-coast', 'Australia')).toBe(true);
      expect(isKnownPlaceOfCountry('japan', 'Japan')).toBe(false);
      expect(isKnownPlaceOfCountry('japanese', 'Japan')).toBe(false);
      expect(isKnownPlaceOfCountry('tokyo', 'Thailand')).toBe(false);
      expect(isKnownPlaceOfCountry('tokyo', 'Atlantis')).toBe(false);
    });
  });

  it('returns null when there are no stories', () => {
    expect(resolveDestination('tokyo-japan', [])).toBeNull();
  });
});
