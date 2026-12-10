import { getStoryBySlug } from '../../src/utils/stories';
import { StoryDatabase } from '../../src/services/storyDatabase';

jest.mock('../../src/services/storyDatabase', () => ({
  StoryDatabase: { getInstance: jest.fn() },
}));

const readStories = jest.fn();
const readSlug = jest.fn();

beforeEach(() => {
  jest.replaceProperty(process.env, 'NODE_ENV', 'production');
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  (StoryDatabase.getInstance as jest.Mock).mockReturnValue({
    getAllStories: readStories, getRecentStories: readStories, getStoryBySlug: readSlug,
  });
  readStories.mockReset().mockResolvedValue([]);
  readSlug.mockReset();
});
afterEach(() => jest.restoreAllMocks());

describe('getStoryBySlug({ strict: true }) - lets pages tell "missing" from "database down"', () => {
  it('returns null for a story that really does not exist (page can 404)', async () => {
    readSlug.mockResolvedValue(null);
    await expect(getStoryBySlug('nope', { strict: true })).resolves.toBeNull();
  });

  it('throws during a database outage so a real story is never turned into a 404', async () => {
    readSlug.mockRejectedValue(new Error('database unavailable'));
    await expect(getStoryBySlug('real-story', { strict: true })).rejects.toThrow('database unavailable');
  });

  it('still returns a story that exists', async () => {
    readSlug.mockResolvedValue({ id: '1', slug: 'real-story', title: 'Real', content: 'body' });
    await expect(getStoryBySlug('real-story', { strict: true })).resolves.toMatchObject({ slug: 'real-story' });
  });

  it('default (non-strict) behaviour is unchanged: outage still returns null', async () => {
    readSlug.mockRejectedValue(new Error('database unavailable'));
    await expect(getStoryBySlug('real-story')).resolves.toBeNull();
  });
});
