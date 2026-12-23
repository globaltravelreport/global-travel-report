/**
 * @jest-environment node
 */
import { config, requiresAuthSession } from '../proxy';

/** Turn a Next.js matcher entry into a RegExp (supports ':name*' and inline regex groups). */
function matcherToRegExp(pattern: string): RegExp {
  const body = pattern
    .replace(/\/:([A-Za-z0-9_]+)\*/g, '(?:/.*)?')
    .replace(/\/:([A-Za-z0-9_]+)/g, '/[^/]+');
  return new RegExp('^' + body + '$');
}

const matches = (pathname: string) =>
  (config.matcher as string[]).some((m) => matcherToRegExp(m).test(pathname));

describe('proxy matcher', () => {
  it('skips public pages, public APIs and feeds so they never invoke the proxy', () => {
    for (const p of [
      '/',
      '/stories',
      '/stories/canadian-rockies',
      '/categories',
      '/categories/cruise',
      '/countries',
      '/countries/australia',
      '/destinations',
      '/destinations/sydney-australia',
      '/archive',
      '/rss.xml',
      '/api/stories',
      '/api/stories/canadian-rockies',
      '/api/feed/rss',
      '/api/cron/dailyAutoPublisher',
      '/search',
    ]) {
      expect(matches(p)).toBe(false);
    }
  });

  it('still runs on every route that refreshes a Supabase session', () => {
    for (const p of [
      '/admin',
      '/admin/story-drafts',
      '/admin/login',
      '/login',
      '/dashboard',
      '/auth/callback',
      '/api/admin/publish',
      '/api/admin/check-auth',
      '/api/auth/session',
    ]) {
      expect(matches(p)).toBe(true);
      expect(requiresAuthSession(p)).toBe(true);
    }
  });
});
