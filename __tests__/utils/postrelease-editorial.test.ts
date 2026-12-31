import { hasIncompleteListicle, isNonTravelMilitaryStory, isThinOrFormulaCopy } from '../../src/utils/publisherQuality';

const stories = [
  {
    "slug": "viking-expands-mekong-cruise-tour-9dfcfbcf",
    "title": "Viking expands Mekong cruise-tour",
    "excerpt": "Viking opens bookings on 70 new departures of its Magnificent Mekong cruise-tour for Australians",
    "content": "As Vietnam continues to grow in popularity among Australian travellers, Viking is responding with more options for exploring the region. The cruise operator has opened bookings on 70 new departures of its 15-day Magnificent Mekong cruise-tour, which will run between December 2028 and December 2029.\n\nThe Magnificent Mekong cruise-tour is a 15-day journey that combines eight days cruising the Mekong River with seven nights in hotels across Hanoi, Siem Reap, and Ho Chi Minh City. The itinerary includes 16 guided tours across Vietnam and Cambodia, taking in notable sites such as the temples of Angkor Wat and Ta Prohm, as well as Phnom Penh by cyclo.\n\nGuests on the Magnificent Mekong cruise-tour will sail aboard either the Viking Saigon or its identical sister ship, the Viking Tonle. Both ships are purpose-built for the Mekong River and carry just 80 guests in 40 outside staterooms, offering a quieter and more destination-focused river voyage experience.\n\nThe cruise-tour is fully escorted, with local guides, an internal flight, and most meals included in the fare. Prices for the Vietnam and Cambodia journey start from $13,595 per person. Travel advisors can also extend the Viking trip with optional three-night stays in Hanoi and Ha Long Bay before the sailing, or in Bangkok afterwards.\n\nWith the release of 2029 dates, the booking window is now open well ahead of departure, giving advisors a chance to plan and secure preferred cabins for their clients. This is particularly important on a small ship like the Viking Saigon or Viking Tonle, where popular departures can sell through quickly.\n\nFor Australians planning a trip to Vietnam and Cambodia, the expanded options offered by Viking provide a convenient and comprehensive way to explore the region. The early release of 2029 dates also allows for more flexibility in planning, making it easier to organise a longer trip through Vietnam and Cambodia.",
    "category": "Cruise"
  },
  {
    "slug": "a-10-warthog-s-30mm-cannon-fires-3-900-rounds-25fcc762",
    "title": "A-10 Warthog's 30mm Cannon Fires 3,900 Rounds",
    "excerpt": "The A-10 Warthog's cannon fires 3,900 rounds per minute, making it effective",
    "content": "The Fairchild Republic A-10 Thunderbolt II, also known as the Warthog, is a formidable aircraft with a unique feature: its 30mm cannon. This nose-mounted weapon, the General Electric GAU-8/A Avenger, is a hydraulically driven, seven-barrel rotary cannon that fires 3,900 rounds per minute.\n\nThe design of the A-10 was centered around this powerful cannon, with the entire jet shaped to accommodate its capabilities. The cannon's firing mechanism is distinct from most other systems, relying on hydraulic power rather than gas pressure or recoil from fired cartridges to cycle.\n\nThe A-10's cannon is capable of generating an average recoil force of 10,000 pounds-force, which is more than the maximum thrust of one of the aircraft's two GE TF34 turbofan engines. To mitigate this force, engineers mounted the gun system slightly left of the fuselage centerline, allowing the aircraft to maintain its crosshairs aligned with the jet's centerline.\n\nDespite attempts to retire the A-10, the aircraft is slated to remain in active service through at least 2030. Its long loiter endurance and low-speed stability make it an effective platform for combat operations, particularly when paired with inexpensive, laser-guided 70 mm rockets. The A-10's cannon has proven to be a valuable asset in modern asymmetric conflicts, where it can be used to destroy small drone targets with a single burst.\n\nThe cost-effectiveness of the A-10's cannon is a significant advantage in these conflicts. Firing a short burst of 30-mm shells costs only a few thousand dollars, whereas an AIM-9X Sidewinder missile can cost around $450,000. This makes the A-10 an attractive option for taking out cheap, one-way attack drones, which can cost less than $50,000.\n\nThe A-10's slow flight speed also makes it well-suited for gun runs, allowing pilots to comfortably sit behind a drone and take it out with a single burst. As the aircraft continues to prove its value in combat operations, it is likely to remain a vital part of the US Air Force's arsenal for years to come.",
    "category": "Air Travel"
  },
  {
    "slug": "7-coolest-us-neighborhoods-to-visit-in-2027-ea945832",
    "title": "7 Coolest US Neighborhoods to Visit in 2027",
    "excerpt": "Discover the 7 coolest US neighborhoods to visit in 2027, featuring newly opened waterfront parks and chef-driven market halls",
    "content": "When planning a US city break, many travellers stick to familiar areas, but in 2027, some of the coolest neighborhoods are worth exploring. Instead of visiting the usual tourist spots, consider heading to one of the 7 distinct US districts that are experiencing a breakout moment.\n\nOne such neighborhood is the Platinum Triangle in Anaheim, California. For years, visiting Anaheim meant theme parks, but with the opening of OCVIBE, a 100-acre walkable entertainment district, travellers can enjoy live music, cocktails, and chef-driven dining without buying a theme park pass.\n\nThe Platinum Triangle is home to the Katella Commons Market Hall, a massive food hall with 21 distinct kitchens and 6 bar and lounge concepts. The area is also set to feature a 5,000-capacity concert hall, designed by Populous, which will host mid-sized music events.\n\nAnother neighborhood worth visiting is Mott Haven and the Lower Concourse Waterfront in the Bronx, New York. This area is often overlooked by travellers, but with the opening of the Hip Hop Museum, it's set to become a cultural hub. The museum will be located in Bronx Point, along the Harlem River, and will provide a unique insight into the history of hip-hop.\n\nThese neighborhoods, along with five others, are set to become the coolest places to visit in the US in 2027. With their unique blend of culture, entertainment, and dining options, they're sure to appeal to travellers looking for a new experience. Whether you're interested in music, food, or history, there's something for everyone in these up-and-coming neighborhoods.\n\nWhen planning your trip, be sure to research each neighborhood thoroughly to make the most of your visit. With new openings and events happening throughout the year, it's essential to stay up-to-date with the latest information to ensure you don't miss out on any of the action.",
    "category": "Destinations"
  }
];

function get(prefix: string) {
  const story = stories.find((s) => s.slug.startsWith(prefix));
  if (!story) throw new Error(prefix);
  return story;
}

describe('30 December post-release editorial issues', () => {
  const military = get('a-10-');
  const list = get('7-coolest-');
  const cruise = get('viking-');

  it('rejects the published military story without affecting travel stories', () => {
    expect(isNonTravelMilitaryStory(military)).toBe(true);
    expect(isNonTravelMilitaryStory(list)).toBe(false);
    expect(isNonTravelMilitaryStory(cruise)).toBe(false);
  });

  it.each([
    ['NT launches military tourism campaign', 'Visitors can join tours of historic military sites.'],
    ['Middle East conflict closes airspace', 'Airlines cancelled passenger flights after missile attacks.'],
    ['Riverside museum restores historic fighter jet', 'The museum will display the fighter jet next month.'],
    ['Airlines offer discounts to military families', 'Several airlines have introduced military discounts.'],
    ['From New York to New Zealand: Otahuna Lodge’s Hall Cannon', 'The historic lodge is a destination for travellers.'],
    ['African safari park welcomes new warthogs', 'Five warthogs have joined the reserve.'],
  ])('keeps relevant travel coverage: %s', (title, content) => {
    expect(isNonTravelMilitaryStory({ title, content })).toBe(false);
  });

  it('detects a numbered headline that omits promised items', () => {
    expect(hasIncompleteListicle(list)).toBe(true);
    expect(hasIncompleteListicle(cruise)).toBe(false);
  });

  it.each([
    ['Anaheim and the Bronx attract visitors with new attractions', list.content],
    ['7 Coolest US Neighborhoods to Visit in 2027', 'Anaheim, the Bronx, Oakland, Seattle, Austin, Denver and Miami are on the list.'],
    ['Four US cities gain new nonstop flights to Hawaii', 'Honolulu, along with three others, gained flights.'],
    ['10 Best Places To Visit In Australia', 'The list includes Sydney and other coastal cities.'],
  ])('allows complete or non-list coverage: %s', (title, content) => {
    expect(hasIncompleteListicle({ title, content })).toBe(false);
  });

  it('does not change eligibility of existing stories for internal links', () => {
    expect(isThinOrFormulaCopy(military, { forExistingLinks: true })).toBeNull();
    expect(isThinOrFormulaCopy(list, { forExistingLinks: true })).toBeNull();
  });
});
