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

describe('Dec 2026 publishing regression cases', () => {
  it('classifies multi-destination listicles as Global instead of picking a single country', () => {
    const title = "Travel Off Path's 'Do Not Visit List': 7 Destinations You Should Skip In 2027";
    const body =
      'Spain has seen overtourism protests in Barcelona and Mallorca. Italy is capping crowds in Venice. ' +
      'Greece faces cruise congestion in Santorini. Japan is adding visitor taxes in Kyoto. ' +
      'Barcelona and Spain are named again as examples.';
    expect(inferCountry(body, title)).toBe('Global');
  });

  it('does not tag Holland America ship Nieuw Amsterdam at Half Moon Cay as Netherlands', () => {
    const title = 'Rough Water Stops Tender Reaching Nieuw Amsterdam at Half Moon Cay';
    const body =
      'Holland America Line ship Nieuw Amsterdam could not tender guests ashore at Half Moon Cay in the Bahamas due to rough swells.';
    expect(inferCountry(body, title)).toBe('Bahamas');
  });

  it('tags multi-country Stockholm-to-Norway sleeper train as Global', () => {
    const title = "2 Arctic Countries, 1 Sleeper Train: The Direct Overnight Route From Stockholm To Norway's Fjords Is Back";
    const body = 'The overnight rail service links Stockholm in Sweden directly with Norway and its western fjords.';
    expect(inferCountry(body, title)).toBe('Global');
  });

  it('maps French Polynesia to French Polynesia rather than France', () => {
    const title = 'Beyond Bora Bora: French Polynesia has nonstop flights';
    const body = 'Tahiti and Bora Bora in French Polynesia are seeing stronger nonstop air capacity.';
    expect(inferCountry(body, title)).toBe('French Polynesia');
  });

  it('classifies nonstop flights to passport-free paradise under Air Travel, not Travel Safety', () => {
    const title = "4 U.S. Cities Just Got New Nonstop Flights To America's Top Passport-Free Tropical Paradise";
    const body = 'Four U.S. cities now have direct nonstop flights to this passport-free tropical island.';
    expect(inferCategory(body, title)).toBe('Air Travel');
  });

  it('classifies travel marketing ROI under Travel News, not Travel Deals', () => {
    const title = 'Beyond the Last Click: Rethinking Travel Marketing ROI';
    const body = 'Travel brands are measuring marketing budget and incremental value across digital campaigns.';
    expect(inferCategory(body, title)).toBe('Travel News');
  });

  it('classifies climate investment under Sustainable Travel', () => {
    const title = 'Intrepid tops $1M in 2026 climate investment with 8 projects';
    const body = 'The operator funded climate and conservation projects supporting emissions reduction across destinations.';
    expect(inferCategory(body, title)).toBe('Sustainable Travel');
  });

  it('classifies Royal Caribbean dining policy changes under Cruise', () => {
    const title = 'Royal Caribbean Cracks Down on Dining Cancellations';
    const body = 'Royal Caribbean cruise guests on ships will face fees for late specialty dining cancellations.';
    expect(inferCategory(body, title)).toBe('Cruise');
  });
});
