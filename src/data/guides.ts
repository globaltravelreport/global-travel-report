export interface GuideSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: {
    headers: string[];
    rows: string[][];
  };
}

export interface TravelGuide {
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  destination: string;
  author: string;
  lastChecked: string;
  lastCheckedIso: string;
  readingMinutes: number;
  keywords: string[];
  quickSummary: string[];
  sections: GuideSection[];
}

export const SITE_PUBLISHER_ABOUT_NOTE =
  'Global Travel Report is run by Rodney Pattison, who has extensive experience in the travel industry and has previously owned businesses. The publication focuses on clear, practical travel news and evergreen planning guides for Australian travellers.';

export const SITE_PUBLISHER_SHORT_NOTE =
  'Global Travel Report is run by Rodney Pattison, who has extensive experience in the travel industry.';

export const EVERGREEN_GUIDES: TravelGuide[] = [
  {
    slug: 'australian-passport-costs-processing-renewal',
    title: 'Australian Passport Guide: 2027 Fees, Processing Times and Renewal',
    shortTitle: 'Australian Passport Guide',
    description:
      'Australian passport fees from 1 January 2027: A$438 for a 10-year adult passport and A$221 for a child passport. See 2026 fees, processing times and renewal details.',
    category: 'Travel Safety',
    destination: 'Australia',
    author: 'Global Travel Report',
    lastChecked: '29 December 2026',
    lastCheckedIso: '2026-12-29',
    readingMinutes: 5,
    keywords: [
      'passport',
      'passports',
    ],
    quickSummary: [
      '10-year adult passport (aged 16+): A$438 from 1 January 2027; A$422 for applications lodged and paid up to 31 December 2026.',
      '5-year child passport (under 16) or optional 5-year senior adult passport (75+): A$221 from 1 January 2027; A$213 up to 31 December 2026.',
      'Routine processing: allow at least 6 weeks from lodgement and payment.',
      'Faster options: Fast Track (5-day processing) and Priority (2-day processing) cost extra. Neither timeframe includes postage or delivery; confirm the current surcharge with the Australian Passport Office.',
    ],
    sections: [
      {
        id: 'passport-fees',
        heading: 'Australian passport application fees',
        paragraphs: [
          'Passport application fees are set in Australian dollars. The 2027 fees below, published by Australian Government diplomatic posts, apply from 1 January 2027. The previous 2026 fees apply to applications lodged and paid up to 31 December 2026. The Government indexes passport fees annually, so confirm the fee with the Australian Passport Office when you lodge.',
        ],
        table: {
          headers: ['Passport or service', 'From 1 January 2027 (AUD)', 'Until 31 December 2026 (AUD)'],
          rows: [
            ['10-year validity Adult passport (aged 16 and over)', '$438', '$422'],
            ['5-year validity Child passport (under 16)', '$221', '$213'],
            ['5-year validity Adult passport (optional, aged 75 and over)', '$221', '$213'],
            ['Replacement passport', '$275', '$265'],
            ['Emergency passport overseas', '$275', '$265'],
            ['Fast Track service (5-day processing)', 'Confirm with Australian Passport Office', '+$107'],
            ['Priority service (2-day processing)', 'Confirm with Australian Passport Office', '+$308'],
            ['Overseas surcharge — Adult passport', '+$196', '+$189'],
            ['Overseas surcharge — Child passport', '+$96', '+$92'],
          ],
        },
        bullets: [
          'For 2027 applications made overseas, the official fee schedules list the lower overseas surcharge of A$96 for applicants aged 16 and 17.',
        ],
      },
      {
        id: 'processing-times',
        heading: 'Routine and urgent processing times',
        paragraphs: [
          'For routine applications lodged in Australia, the Australian Passport Office advises allowing at least 6 weeks from the day you lodge and pay. As at November 2026, more than 93% of travel documents were available within that 6-week window.',
          'The routine 6-week estimate includes up to 5 business days for a lodged application to reach the Australian Passport Office, up to 20 business days for processing, and up to 5 business days for postal delivery. Complex cases — such as child applications without full parental consent — are excluded from standard timeframes and can take longer.',
        ],
        bullets: [
          'Fast Track (5-day processing) and Priority (2-day processing) timeframes do not include postage or delivery times.',
          'Both faster timeframes start only once the Australian Passport Office has received all required identity and eligibility information.',
          'If you need to travel urgently for compassionate or compelling reasons (such as the death, serious illness or injury of an immediate family member), call the Australian Passport Office on 131 232 to arrange a passport office appointment and bring supporting evidence.',
          'If you are applying outside Australia, processing times vary by location; contact your nearest Australian embassy or consulate for local guidance.',
        ],
      },
      {
        id: 'lodging-and-payment',
        heading: 'Where to lodge and how to pay',
        paragraphs: [
          'Most Australians lodge applications through participating Australia Post outlets, while urgent or appointment-based applications are handled at Australian Passport Offices. Accepted payment methods differ depending on where you lodge.',
        ],
        bullets: [
          'Australia Post: accepts EFTPOS, MasterCard, Visa, AMEX or cash.',
          'Australian Passport Offices: accept EFTPOS, MasterCard and Visa only — cash is not accepted.',
          'Overseas applications: fees are normally charged in the local currency equivalent to the Australian dollar fee (including the overseas surcharge), usually by EFTPOS or credit card.',
        ],
      },
      {
        id: 'new-vs-renewal',
        heading: 'New adult applications vs renewals',
        paragraphs: [
          'Australian citizens who already hold, or previously held, an adult Australian passport can usually use the simpler renewal pathway rather than completing a full new application. First-time adult applicants — and applicants who do not meet renewal criteria — must provide original identity and citizenship documents when lodging.',
        ],
        bullets: [
          'New adult applications require original proof of Australian citizenship (and an original full Australian birth certificate if born in Australia), photo/signature/address identity documents, any name-change documents, two compliant passport photos and a guarantor or referee.',
          'All supporting documents must be originals and in English (or accompanied by a full translation from an approved translation service).',
          'Before booking international flights, check your passport expiry date and physical condition. Many popular destinations for Australians — including Indonesia (Bali) and Thailand — require at least 6 months of validity on arrival and strictly refuse entry for damaged passports.',
        ],
      },
    ],
  },
  {
    slug: 'bali-entry-rules-for-australians',
    title: 'Bali Entry Rules for Australians: Visa, Tourist Levy and Arrival Card',
    shortTitle: 'Bali Entry Rules Guide',
    description:
      'What Australian travellers need before flying to Bali: passport rules, the All Indonesia Arrival Card, e-VOA fees and extensions, and the IDR 150,000 Bali tourist levy.',
    category: 'Destinations',
    destination: 'Indonesia',
    author: 'Global Travel Report',
    lastChecked: '29 December 2026',
    lastCheckedIso: '2026-12-29',
    readingMinutes: 5,
    keywords: [
      'bali',
      'indonesia',
      'indonesian',
      'denpasar',
      'lombok',
      'jakarta',
      'garuda',
      'visa',
      'levy',
      'entry',
    ],
    quickSummary: [
      'Passport: must have at least 6 months validity on arrival, an onward or return ticket, and no physical damage (even minor tears or water marks can lead to refused entry).',
      'All Indonesia Arrival Card: mandatory online within 72 hours (3 days) before arrival.',
      'e-Visa on Arrival (e-VOA) / VOA: IDR 500,000 (plus a small online processing fee for e-VOA) for up to 30 days, extendable once for another 30 days.',
      'Bali Tourist Levy: IDR 150,000 per foreign tourist, paid separately from your visa.',
    ],
    sections: [
      {
        id: 'passport-requirements',
        heading: 'Passport validity and condition checks',
        paragraphs: [
          'Australian travellers entering Indonesia on an ordinary passport need at least 6 months of validity remaining from the date of entry, along with proof of a return flight to Australia or an onward ticket to another country. Smartraveller also recommends having at least 6 months of validity from your planned departure date to avoid transit or exit issues.',
          'Indonesian authorities enforce strict standards on passport condition. Even normal wear and tear — including water damage, loose binding, or minor rips and tears to pages — can result in being refused entry on arrival.',
        ],
      },
      {
        id: 'all-indonesia-arrival-card',
        heading: 'All Indonesia Arrival Card (within 72 hours)',
        paragraphs: [
          'Before arriving in Indonesia by plane, boat or land crossing, all international travellers must complete the All Indonesia Arrival Card online within 72 hours (3 days) of travel. The form also incorporates Indonesia’s mandatory health declaration.',
          'Use only official Indonesian government portals and watch out for lookalike third-party websites charging unnecessary handling fees. After completing the arrival card on the All Indonesia portal, you can proceed directly to your e-Visa on Arrival application, or apply separately through the Directorate General of Immigration e-Visa website.',
        ],
      },
      {
        id: 'evoa-and-voa',
        heading: 'e-Visa on Arrival (e-VOA) and Visa on Arrival',
        paragraphs: [
          'Australians visiting Bali for tourism, visiting family or friends, shopping or business meetings can use Indonesia’s e-Visa on Arrival (e-VOA) or obtain a regular Visa on Arrival (VOA) at designated international airports, seaports and land crossings. If you are connecting through Indonesia, check the visa requirements for your transit with Indonesian Immigration and your airline before travelling.',
        ],
        table: {
          headers: ['Requirement', 'Verified detail'],
          rows: [
            ['Official fee', 'IDR 500,000 (plus a small online processing fee for e-VOA)'],
            ['Length of stay', 'Up to 30 days'],
            ['Extension', 'Extendable once for up to another 30 days at a local Indonesian immigration office before the first 30 days expire'],
            ['When to apply online', 'At least 48 hours before travel (valid to enter within 90 days of issue)'],
            ['Visa conversion', 'Cannot be converted to another visa or stay permit'],
          ],
        },
        bullets: [
          'If you do not apply for an e-VOA at least 48 hours before departure, you can still apply for a regular VOA on arrival at designated entry points; carry cash as a backup at smaller regional checkpoints.',
          'Travellers using an Australian emergency passport can only obtain a VOA for tourism (B1) or official travel (B4) and must have 12 months of validity on arrival.',
        ],
      },
      {
        id: 'bali-tourist-levy',
        heading: 'Bali Tourist Levy (IDR 150,000)',
        paragraphs: [
          'Foreign tourists entering Bali must pay the Bali Provincial Government tourist levy of IDR 150,000 per person. This levy is completely separate from the IDR 500,000 e-VOA or VOA fee.',
          'Cashless payments can be made online before departure via the Bali Provincial Government’s official Love Bali website, or on arrival at designated payment counters at Bali’s airport and seaport. Certain visa holders and transit passengers may be exempt — check the Love Bali FAQs if you are unsure.',
        ],
      },
      {
        id: 'visa-conditions-and-id',
        heading: 'Important rules once you arrive in Bali',
        paragraphs: [
          'Entry conditions are actively enforced across tourist areas in Bali. Keep these practical rules in mind throughout your stay:',
        ],
        bullets: [
          'Carry photo ID (or a copy of your passport) when out and about — Indonesian immigration officers conduct random spot checks in tourist areas including Bali.',
          'Do not work, volunteer or conduct research on a tourist visa. Smartraveller specifically warns that Indonesian authorities may treat creating online content for revenue, sponsorship or commercial purposes as a breach of tourist visa conditions, even if it is published after you leave.',
          'Extend your 30-day stay before it expires if you plan to stay longer; overstaying can lead to fines, deportation and legal penalties.',
          'Check Smartraveller and your airline shortly before departure, as Indonesian entry rules can change at short notice.',
        ],
      },
    ],
  },
  {
    slug: 'thailand-entry-rules-for-australians',
    title: 'Thailand Entry Rules for Australians: Visa Exemption, TDAC and Entry Checklist',
    shortTitle: 'Thailand Entry Rules Guide',
    description:
      'Key Thailand entry requirements for Australian passport holders: the 30-day visa exemption, free Thailand Digital Arrival Card (TDAC), passport validity and E-Visa rules.',
    category: 'Destinations',
    destination: 'Thailand',
    author: 'Global Travel Report',
    lastChecked: '29 December 2026',
    lastCheckedIso: '2026-12-29',
    readingMinutes: 5,
    keywords: [
      'thailand',
      'thai',
      'bangkok',
      'phuket',
      'chiang mai',
      'koh samui',
      'suvarnabhumi',
      'don mueang',
      'tdac',
      'visa',
    ],
    quickSummary: [
      'Visa-free entry: Australians can enter Thailand under a 30-day visa exemption for tourism and short-term business travel. Australians entering through land borders may generally use this exemption no more than twice per calendar year.',
      'Thailand Digital Arrival Card (TDAC): mandatory within 3 days before arrival and completely free through the Thai Immigration Bureau website or official THIM app.',
      'Passport: must be valid for more than 6 months before entering Thailand.',
      'Supporting documents: be ready to show proof of accommodation, sufficient funds and an onward or return flight ticket.',
    ],
    sections: [
      {
        id: 'visa-exemption',
        heading: '30-day visa exemption for Australians',
        paragraphs: [
          'Australian passport holders visiting Thailand for tourism or short-term business travel can enter under a 30-day visa exemption (visa-free entry). The Tourism Authority of Thailand says travellers using the 30-day exemption at land-border immigration checkpoints may generally enter no more than twice per calendar year; Australia is not among the exempt nationalities listed. Smartraveller describes the possible two-entry limit more generally, so frequent visitors should confirm their situation with a Thai embassy or consulate. Thai immigration officers make the final entry decision.',
          'If you plan to stay longer than the visa-exempt period or are travelling for a purpose not covered by visa-free entry, apply in advance through the Official Thai E-Visa website. E-Visa applications must be lodged while you are outside Thailand; once approved, print the confirmation email to present to your airline and Thai immigration.',
        ],
      },
      {
        id: 'tdac-arrival-card',
        heading: 'Thailand Digital Arrival Card (TDAC)',
        paragraphs: [
          'All international travellers must submit a Thailand Digital Arrival Card (TDAC) within 3 days before arriving in Thailand. Submission is completely free of charge through the official Thai Immigration Bureau portal (tdac.immigration.go.th) or Thailand’s official THIM entry app.',
          'Be cautious of unofficial lookalike websites that charge a fee to submit the TDAC — the Thai Immigration Bureau confirms there is no fee required.',
        ],
      },
      {
        id: 'passport-and-documents',
        heading: 'Passport validity and border documents',
        paragraphs: [
          'Before boarding your flight from Australia, make sure your passport and supporting travel records meet Thai immigration checks. Entry decisions rest solely with Thai immigration officers.',
        ],
        table: {
          headers: ['Checklist item', 'Requirement'],
          rows: [
            ['Passport validity', 'More than 6 months remaining before entry'],
            ['Arrival card', 'Thailand Digital Arrival Card (TDAC) submitted within 3 days before arrival (free)'],
            ['Flight proof', 'Onward or return flight ticket'],
            ['Stay & funds', 'Proof of accommodation and sufficient funds for your stay'],
            ['Entry stamp', 'Must be obtained directly from an immigration officer at your point of entry'],
          ],
        },
      },
      {
        id: 'domestic-flights-and-overstays',
        heading: 'Practical rules during your stay in Thailand',
        paragraphs: [
          'A few operational rules regularly catch out first-time and repeat visitors to Thailand:',
        ],
        bullets: [
          'Domestic flights: foreign passengers must present their passport to board domestic flights within Thailand, or boarding may be refused.',
          'Bangkok airports: Bangkok has two international airports — Suvarnabhumi (BKK) and Don Mueang (DMK). Double-check which airport your domestic or onward flight departs from.',
          'Visa stamps and extensions: never use visa shops or unauthorised travel agents for entry stamps or visa extensions. Altered passports or counterfeit stamps can result in arrest, prosecution and deportation.',
          'Overstays: overstaying your permitted period triggers a fine payable before departure and can lead to arrest, detention, deportation and a ban on re-entering Thailand.',
          'Before travelling, check Smartraveller’s Thailand advice for regional safety updates (including current Do Not Travel and Reconsider Your Need to Travel border zones) and confirm the latest entry rules with the Royal Thai Embassy in Canberra or Consulate-General in Sydney.',
        ],
      },
    ],
  },
];

export function getGuideBySlug(slug: string): TravelGuide | undefined {
  return EVERGREEN_GUIDES.find((guide) => guide.slug === slug);
}

const GUIDE_TOPIC_PATTERNS: Record<string, RegExp> = {
  'australian-passport-costs-processing-renewal': /\bpassports?\b/i,
  'bali-entry-rules-for-australians': /\b(?:bali|balinese|indonesia|indonesian|denpasar|ubud|seminyak|canggu|lombok|jakarta)\b/i,
  'thailand-entry-rules-for-australians': /\b(?:thailand|thai|bangkok|phuket|chiang\s+mai|chiang\s+rai|koh\s+samui|krabi|pattaya|suvarnabhumi|don\s+mueang|tdac)\b/i,
};

// Passport stories specifically about another country's passport are not a match
// unless they also refer to Australia.
const FOREIGN_PASSPORT = /\b(?:us|u\.s\.|american|united\s+states|british|uk|canadian|indian|chinese|japanese|eu|european|new\s+zealand|singaporean)\s+passports?\b/i;

export function getMatchingGuidesForStory(
  story: {
    title?: string;
    category?: string;
    country?: string;
    tags?: string[];
  },
  maxGuides = 2
): TravelGuide[] {
  const title = story.title || '';
  const country = story.country || '';
  const tags = (story.tags || []).join(' ');
  const isPassport = 'australian-passport-costs-processing-renewal';

  const scored = EVERGREEN_GUIDES.map((guide) => {
    const pattern = GUIDE_TOPIC_PATTERNS[guide.slug];
    let score = 0;
    if (!pattern) return { guide, score };

    if (pattern.test(title)) score += 6;

    if (guide.slug === isPassport) {
      // Require a passport-specific topic; generic words such as airport or visa are not enough.
      if (score === 0 && (story.tags || []).some((tag) => /^\s*(?:australian\s+)?passports?\s*$/i.test(tag))) {
        score += 4;
      }
      if (score > 0 && FOREIGN_PASSPORT.test(title) && !/\b(?:australia|australian|aussies?)\b/i.test(title)) {
        score = 0;
      }
    } else {
      const destination = guide.destination.toLowerCase();
      if (country.toLowerCase().split(/[^a-z]+/).includes(destination)) score += 5;
      if (pattern.test(tags)) score += 3;
    }
    return { guide, score };
  })
    .filter((entry) => entry.score >= 3)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, maxGuides).map((entry) => entry.guide);
}
