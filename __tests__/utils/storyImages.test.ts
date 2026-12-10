import {
  FALLBACK_STORY_IMAGES,
  assignUniqueStoryImages,
  getFallbackStoryImage,
  getUniqueStoryImageMap,
  imageKey,
} from '../../src/utils/storyImages';

const story = (id: string, imageUrl?: string) => ({ id, slug: `slug-${id}`, imageUrl });

describe('story images', () => {
  it('keeps each story\'s own photo when nothing repeats', () => {
    const map = getUniqueStoryImageMap([story('a', 'https://x.test/a.jpg'), story('b', 'https://x.test/b.jpg')]);
    expect(map.get('a')).toBe('https://x.test/a.jpg');
    expect(map.get('b')).toBe('https://x.test/b.jpg');
  });

  it('gives the repeat a different photo and the first story keeps its own', () => {
    const map = getUniqueStoryImageMap([
      story('a', 'https://images.unsplash.com/photo-1?w=1080&x=1'),
      story('b', 'https://images.unsplash.com/photo-1?w=800&x=2'), // same photo, different query string
    ]);
    expect(map.get('a')).toContain('photo-1');
    expect(imageKey(map.get('b')!)).not.toBe(imageKey(map.get('a')!));
  });

  it('fills missing photos and never repeats a photo on one page', () => {
    const stories = Array.from({ length: 12 }, (_, i) => story(String(i), i % 3 === 0 ? undefined : 'https://x.test/same.jpg'));
    const urls = Array.from(getUniqueStoryImageMap(stories).values());
    expect(urls).toHaveLength(12);
    expect(new Set(urls.map(imageKey)).size).toBe(12);
  });

  it('is deterministic for the same stories', () => {
    const stories = [story('a'), story('b'), story('c', 'https://x.test/c.jpg')];
    expect(Array.from(getUniqueStoryImageMap(stories))).toEqual(Array.from(getUniqueStoryImageMap(stories)));
    expect(getFallbackStoryImage({ id: 'a', slug: 'same' })).toBe(getFallbackStoryImage({ id: 'z', slug: 'same' }));
  });

  it('does not hand out a fallback that a later story already owns', () => {
    const owned = FALLBACK_STORY_IMAGES[0];
    const stories = [story('a'), story('b', owned)];
    const map = getUniqueStoryImageMap(stories);
    expect(map.get('b')).toBe(owned);
    expect(imageKey(map.get('a')!)).not.toBe(imageKey(owned));
  });

  it('assignUniqueStoryImages leaves already-unique stories untouched', () => {
    const stories = [story('a', 'https://x.test/a.jpg'), story('b', 'https://x.test/b.jpg')];
    const result = assignUniqueStoryImages(stories);
    expect(result[0]).toBe(stories[0]);
    expect(result[1]).toBe(stories[1]);
  });

  it('only uses plain URLs, nothing that needs Vercel image optimisation', () => {
    FALLBACK_STORY_IMAGES.forEach((url) => expect(url).not.toContain('/_next/image'));
  });
});
