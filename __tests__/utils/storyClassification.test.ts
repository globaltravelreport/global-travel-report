import {
  countryAppearsInTitle,
  getCountryCopyContext,
  inferCategory,
  inferCountry
} from '@/src/utils/storyClassification';

describe('inferCountry', () => {
  it('maps the NH Collection Sydney story to Australia even when the body mentions Italy first', () => {
    const title = 'NH Collection to make Asia Pacific debut with Sydney hotel';
    const body =
      'The brand recently marked its debut in one of Italy\'s most renowned Alpine destinations, ' +
      'NH Collection Courmayeur Mont Blanc. Premium city view rooms will open in the new tower.';
    expect(inferCountry(body, title)).toBe('Australia');
  });

  it.each([
    ['Sydney hotel opens its doors to travellers', 'Australia'],
    ['Rome airport adds new security lanes for summer', 'Italy'],
    ['Barcelona port protest disrupts cruise guests', 'Spain'],
    ['Ras Al Khaimah wants to be 80% premium by 2030', 'United Arab Emirates'],
    ['San Diego cruise port: terminals and parking', 'United States']
  ])('maps the title "%s" to %s', (title, expected) => {
    expect(inferCountry('', title)).toBe(expected);
  });

  it('does not treat "Indian Ocean" as India', () => {
    expect(inferCountry('Cruises across the Indian Ocean are returning. The Indian Ocean season starts soon.', 'Cruise season')).toBe('Global');
  });

  it('does not treat "globally" as Global-by-substring or any other country', () => {
    expect(inferCountry('The brand is recognised globally and expanding globally.', 'Brand expands')).toBe('Global');
  });

  it('matches whole words only', () => {
    // "Indiana" and "Chinatown" must not be India or China; "Thailand" must not match "Thai" twice.
    expect(inferCountry('A weekend in Indiana, then lunch near the old Chinatown.', 'Weekend guide')).toBe('Global');
  });

  it('returns Global when two countries tie', () => {
    expect(inferCountry('', 'Paris and Rome')).toBe('Global');
    expect(inferCountry('Rome. Paris.', '')).toBe('Global');
  });

  it('returns Global for a single passing body mention', () => {
    expect(inferCountry('The group also operates a hotel in Italy.', 'Chain unveils new brand')).toBe('Global');
  });

  it('uses repeated body mentions when the title names no place', () => {
    expect(inferCountry('Tokyo hotels are filling. Kyoto is next. Japan expects record arrivals.', 'Record spring ahead')).toBe('Japan');
  });

  it('treats "Australian travellers" as an audience, not a place', () => {
    expect(inferCountry('Australian travellers can now book. Australian agents get a bonus.', 'Resort reopens')).toBe('Global');
    expect(inferCountry('The Australian dollar slid. Australian airlines cut routes.', 'Resort reopens')).toBe('Australia');
  });

  it('does not let a short alias match inside a longer one', () => {
    expect(inferCountry('', 'New South Wales rail strike')).toBe('Australia');
  });
});

describe('inferCategory', () => {
  it('keeps a hotel story in Accommodation when the body also mentions bar, wine and restaurant', () => {
    const title = 'NH Collection to make Asia Pacific debut with Sydney hotel';
    const body = 'The new hotel will include a restaurant, a rooftop bar and a wine cellar.';
    expect(inferCategory(body, title)).toBe('Accommodation');
  });

  it('still returns Food & Drink for a genuine dining story', () => {
    expect(inferCategory('The restaurant serves local cuisine with a wine list.', 'New restaurant opens with wine pairing menu')).toBe('Food & Drink');
  });

  it('keeps one-argument behaviour for plain text', () => {
    expect(inferCategory('A new cruise ship will sail on its first voyage.')).toBe('Cruise');
    expect(inferCategory('nothing relevant here')).toBe('Travel News');
  });
});

describe('copy helpers', () => {
  it('only names the country in copy when the title identifies it', () => {
    expect(countryAppearsInTitle('Italy', 'NH Collection to make Asia Pacific debut with Sydney hotel')).toBe(false);
    expect(countryAppearsInTitle('Australia', 'NH Collection to make Asia Pacific debut with Sydney hotel')).toBe(true);
    expect(countryAppearsInTitle('Global', 'Anything')).toBe(false);
  });

  it('adds " in Country" only when it adds information', () => {
    expect(getCountryCopyContext('Italy', 'NH Collection to make Asia Pacific debut with Sydney hotel')).toEqual({ inTitle: false, where: '' });
    expect(getCountryCopyContext('Australia', 'NH Collection to make Asia Pacific debut with Sydney hotel')).toEqual({ inTitle: true, where: ' in Australia' });
    expect(getCountryCopyContext('Japan', 'Japan overhauls tax-free shopping')).toEqual({ inTitle: true, where: '' });
    expect(getCountryCopyContext('Global', 'Anything')).toEqual({ inTitle: false, where: '' });
  });
});
