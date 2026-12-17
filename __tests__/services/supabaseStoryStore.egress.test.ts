/**
 * @jest-environment node
 */
import {
  STORY_DETAIL_SELECT,
  STORY_LIST_LIMIT,
  STORY_LIST_PAGE_SIZE,
  STORY_LIST_SELECT,
  SupabaseStoryStore,
} from '@/src/services/supabaseStoryStore';

describe('SupabaseStoryStore egress diet', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();

  beforeAll(() => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  });

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '[]',
    });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  function lastRequest(): { url: URL; init: RequestInit & { next?: { revalidate?: number; tags?: string[] } } } {
    expect(fetchMock).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0];
    return { url: new URL(String(url)), init: init || {} };
  }

  it('lists published stories without article HTML and with a public cache policy', async () => {
    await SupabaseStoryStore.getPublishedStories();
    const { url, init } = lastRequest();

    expect(url.pathname).toBe('/rest/v1/stories');
    expect(url.searchParams.get('select')).toBe(STORY_LIST_SELECT);
    expect(url.searchParams.get('select')).not.toMatch(/(^|,)content(,|$)/);
    expect(url.searchParams.get('limit')).toBe(String(STORY_LIST_PAGE_SIZE));
    expect(url.searchParams.get('offset')).toBeNull();
    expect(url.searchParams.get('status')).toBe('eq.published');
    expect(init.cache).toBeUndefined();
    expect(init.next).toEqual({ revalidate: 3600, tags: ['stories'] });
  });

  it('can scope homepage lists by recency and a tighter limit', async () => {
    await SupabaseStoryStore.getPublishedStories({
      limit: 24,
      publishedAfter: '2026-11-16T00:00:00.000Z',
    });
    const { url } = lastRequest();

    expect(url.searchParams.get('limit')).toBe('24');
    expect(url.searchParams.get('published_at')).toBe('gte.2026-11-16T00:00:00.000Z');
    expect(url.searchParams.get('select')).toBe(STORY_LIST_SELECT);
  });

  it('loads full article content only for a single story slug', async () => {
    await SupabaseStoryStore.getStoryBySlug('canadian-rockies-banff-and-jasper-adventure');
    const { url, init } = lastRequest();

    expect(url.searchParams.get('select')).toBe(STORY_DETAIL_SELECT);
    expect(url.searchParams.get('select')).toMatch(/(^|,)content(,|$)/);
    expect(url.searchParams.get('slug')).toBe('eq.canadian-rockies-banff-and-jasper-adventure');
    expect(url.searchParams.get('limit')).toBe('1');
    expect(init.next).toEqual({ revalidate: 3600, tags: ['stories'] });
  });

  it('keeps admin/repair reads uncached when content is requested', async () => {
    await SupabaseStoryStore.getPublishedStories({
      includeContent: true,
      cache: 'none',
      limit: 40,
    });
    const { url, init } = lastRequest();

    expect(url.searchParams.get('select')).toBe(STORY_DETAIL_SELECT);
    expect(url.searchParams.get('limit')).toBe('40');
    expect(init.cache).toBe('no-store');
    expect(init.next).toBeUndefined();
  });

  it('pages past the per-request row limit so older stories are not dropped from lists', async () => {
    const row = (n: number) => ({
      id: `story-${n}`,
      slug: `story-${n}`,
      title: `Story ${n}`,
      published_at: '2026-01-01T00:00:00.000Z',
      status: 'published',
    });
    const page1 = Array.from({ length: STORY_LIST_PAGE_SIZE }, (_, i) => row(i));
    const page2 = Array.from({ length: 163 }, (_, i) => row(STORY_LIST_PAGE_SIZE + i));
    fetchMock
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(page1) })
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(page2) });

    const stories = await SupabaseStoryStore.getPublishedStories();

    expect(stories).toHaveLength(STORY_LIST_PAGE_SIZE + 163);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = new URL(String(fetchMock.mock.calls[1][0]));
    expect(second.searchParams.get('offset')).toBe(String(STORY_LIST_PAGE_SIZE));
    expect(second.searchParams.get('order')).toContain('id.asc');
  });

  it('lists every published category past the per-request row limit', async () => {
    const page1 = Array.from({ length: STORY_LIST_PAGE_SIZE }, () => ({ category: 'Cruise' }));
    const page2 = Array.from({ length: 5 }, () => ({ category: 'Tours' }));
    fetchMock
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(page1) })
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(page2) });

    const categories = await SupabaseStoryStore.getPublishedCategories();

    expect(categories).toHaveLength(STORY_LIST_PAGE_SIZE + 5);
    expect(categories[categories.length - 1]).toBe('Tours');
  });
});
