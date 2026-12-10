import { categoryHasStories, filterCategoriesWithStories, getCategoriesWithStories } from '../../src/utils/categoryAvailability';
import { SupabaseStoryStore } from '../../src/services/supabaseStoryStore';

jest.mock('../../src/services/supabaseStoryStore', () => ({
  SupabaseStoryStore: { isConfigured: jest.fn(), getPublishedCategories: jest.fn() },
}));

const store = SupabaseStoryStore as unknown as { isConfigured: jest.Mock; getPublishedCategories: jest.Mock };

beforeEach(() => {
  store.isConfigured.mockReset().mockReturnValue(true);
  store.getPublishedCategories.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it('lists only categories that have published stories (aliases count)', async () => {
  store.getPublishedCategories.mockResolvedValue(['Cruises', 'Air Travel', 'Air Travel']);
  const availability = await getCategoriesWithStories();
  expect(availability && Array.from(availability).sort()).toEqual(['air-travel', 'cruise']);
  expect(categoryHasStories(availability, 'cruise')).toBe(true);
  expect(categoryHasStories(availability, 'travel-safety')).toBe(false);
  expect(filterCategoriesWithStories([{ slug: 'cruise' }, { slug: 'tours' }], availability)).toEqual([{ slug: 'cruise' }]);
});

it('cannot tell during a database outage, so nothing is hidden', async () => {
  store.getPublishedCategories.mockRejectedValue(new Error('quota exceeded'));
  const availability = await getCategoriesWithStories();
  expect(availability).toBeNull();
  expect(categoryHasStories(availability, 'cruise')).toBe(true);
  expect(filterCategoriesWithStories([{ slug: 'cruise' }, { slug: 'tours' }], availability)).toHaveLength(2);
});

it('treats a completely empty database as unknown, not as "every category is empty"', async () => {
  store.getPublishedCategories.mockResolvedValue([]);
  expect(await getCategoriesWithStories()).toBeNull();
});

it('is unknown in production when Supabase is not configured', async () => {
  store.isConfigured.mockReturnValue(false);
  jest.replaceProperty(process.env, 'NODE_ENV', 'production');
  expect(await getCategoriesWithStories()).toBeNull();
});
