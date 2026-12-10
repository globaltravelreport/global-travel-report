import { getCountrySlugsWithStories, countryNameFromSlug } from '../../src/utils/countryRoutes';
import type { Story } from '../../types/Story';

const s = (country: string) => ({ country } as Story);

it('lists only countries that have stories, de-duplicated and sorted', () => {
  expect(getCountrySlugsWithStories([s('Japan'), s('Australia'), s('Japan'), s('New Zealand')]))
    .toEqual(['australia', 'japan', 'new-zealand']);
});

it('drops countries whose slug would not match the country page lookup', () => {
  // "U.S.A." slugifies to "usa", which the country page turns back into "Usa": no match, so the page 404s.
  expect(getCountrySlugsWithStories([s('U.S.A.'), s('Fiji')])).toEqual(['fiji']);
});

it('returns nothing when there are no stories', () => {
  expect(getCountrySlugsWithStories([])).toEqual([]);
});

it('converts a slug back to a name the same way the country page does', () => {
  expect(countryNameFromSlug('united-kingdom')).toBe('United Kingdom');
});
