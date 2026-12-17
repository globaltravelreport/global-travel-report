/**
 * @jest-environment node
 */
const revalidateTag = jest.fn();
const revalidatePath = jest.fn();

jest.mock('next/cache', () => ({
  revalidateTag: (...args: unknown[]) => revalidateTag(...args),
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));

import {
  STORY_CACHE_DYNAMIC_PAGE_ROUTES,
  STORY_CACHE_REVALIDATE_SECONDS,
  STORY_CACHE_STATIC_PATHS,
  STORY_CACHE_TAG,
  revalidateStoryCache,
} from '@/src/lib/story-cache';
import { SupabaseStoryStore } from '@/src/services/supabaseStoryStore';

describe('story cache revalidation', () => {
  beforeEach(() => {
    revalidateTag.mockReset();
    revalidatePath.mockReset();
  });

  it('uses an hourly data-cache window for public story reads', () => {
    expect(STORY_CACHE_REVALIDATE_SECONDS).toBe(3600);
    expect(STORY_CACHE_TAG).toBe('stories');
  });

  it('invalidates the stories tag and every story listing path on publish', async () => {
    await revalidateStoryCache();

    expect(revalidateTag).toHaveBeenCalledWith('stories', 'max');
    const plainPaths = revalidatePath.mock.calls.filter((call) => call.length === 1).map((call) => call[0]);
    expect(plainPaths).toEqual(
      expect.arrayContaining([
        '/',
        '/stories',
        '/archive',
        '/categories',
        '/destinations',
        '/rss.xml',
        '/sitemap.xml',
        '/server-sitemap.xml',
        '/api/stories',
      ])
    );
    expect(plainPaths).toHaveLength(STORY_CACHE_STATIC_PATHS.length);
  });

  it('invalidates every generated category, country and destination page', async () => {
    await revalidateStoryCache();

    expect(STORY_CACHE_DYNAMIC_PAGE_ROUTES).toEqual([
      '/categories/[slug]',
      '/countries/[country]',
      '/destinations/[slug]',
    ]);
    expect(revalidatePath).toHaveBeenCalledWith('/categories/[slug]', 'page');
    expect(revalidatePath).toHaveBeenCalledWith('/countries/[country]', 'page');
    expect(revalidatePath).toHaveBeenCalledWith('/destinations/[slug]', 'page');
  });

  it('adds extra paths once without duplicating defaults', async () => {
    await revalidateStoryCache(['/stories/example-story', '/stories', '/stories/example-story']);

    const plainPaths = revalidatePath.mock.calls.filter((call) => call.length === 1).map((call) => call[0]);
    expect(plainPaths.filter((path) => path === '/stories/example-story')).toHaveLength(1);
    expect(plainPaths.filter((path) => path === '/stories')).toHaveLength(1);
  });

  it('never throws when revalidation is unavailable outside Next.js', async () => {
    revalidateTag.mockImplementation(() => {
      throw new Error('static generation store missing');
    });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(revalidateStoryCache()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith('Story cache revalidation skipped', 'static generation store missing');
    warn.mockRestore();
  });
});

describe('SupabaseStoryStore.upsertStory publish hook', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();

  beforeAll(() => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  });

  beforeEach(() => {
    revalidateTag.mockReset();
    revalidatePath.mockReset();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '[]' });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it('refreshes the published story and all listing/taxonomy pages after a write', async () => {
    await SupabaseStoryStore.upsertStory({
      id: 'story-1',
      slug: 'example-story',
      title: 'Example story',
    } as unknown as Parameters<typeof SupabaseStoryStore.upsertStory>[0]);

    expect(revalidateTag).toHaveBeenCalledWith('stories', 'max');
    expect(revalidatePath).toHaveBeenCalledWith('/stories/example-story');
    expect(revalidatePath).toHaveBeenCalledWith('/archive');
    expect(revalidatePath).toHaveBeenCalledWith('/server-sitemap.xml');
    expect(revalidatePath).toHaveBeenCalledWith('/api/stories');
    expect(revalidatePath).toHaveBeenCalledWith('/countries/[country]', 'page');
  });
});
