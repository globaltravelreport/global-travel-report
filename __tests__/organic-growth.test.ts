/**
 * @jest-environment node
 */
import { EVERGREEN_GUIDES, SITE_PUBLISHER_ABOUT_NOTE, SITE_PUBLISHER_SHORT_NOTE, getGuideBySlug, getMatchingGuidesForStory } from '@/src/data/guides';
import { isFillerOrHiddenStory, selectInArticleLinks, splitSanitizedHtmlForInArticleLinks } from '@/src/utils/internalLinks';
import { hasEditorialNoteOrSourceReference, isThinOrFormulaCopy, scoreAustralianRelevance } from '@/src/utils/publisherQuality';
import { DAILY_PUBLISHING_TARGET, computePipelineRunOutcome } from '@/src/utils/publishingHealth';
import { sanitizeStoryHtml } from '@/utils/sanitize';

describe('Organic growth bundle', () => {
  describe('Evergreen Australian travel guides', () => {
    it('ships 3 verified evergreen guides authored as Global Travel Report with Last checked 29 December 2026', () => {
      expect(EVERGREEN_GUIDES).toHaveLength(3);
      for (const guide of EVERGREEN_GUIDES) {
        expect(guide.author).toBe('Global Travel Report');
        expect(guide.lastChecked).toBe('29 December 2026');
        expect(guide.lastCheckedIso).toBe('2026-12-29');
        expect(guide.sections.length).toBeGreaterThanOrEqual(4);
        const fullText = JSON.stringify(guide);
        expect(fullText).not.toMatch(/editorial note|editor's note/i);
        expect(fullText).not.toMatch(/karryon|skift|simple flying|travel off path/i);
      }
      expect(getGuideBySlug('australian-passport-costs-processing-renewal')).toBeDefined();
      expect(getGuideBySlug('bali-entry-rules-for-australians')).toBeDefined();
      expect(getGuideBySlug('thailand-entry-rules-for-australians')).toBeDefined();
    });

    it('includes the approved factual publisher notes naming Rodney Pattison without personal details', () => {
      expect(SITE_PUBLISHER_ABOUT_NOTE).toContain('Rodney Pattison');
      expect(SITE_PUBLISHER_ABOUT_NOTE).toContain('extensive experience in the travel industry');
      expect(SITE_PUBLISHER_ABOUT_NOTE).toContain('previously owned businesses');
      expect(SITE_PUBLISHER_SHORT_NOTE).toContain('Rodney Pattison');
      expect(SITE_PUBLISHER_ABOUT_NOTE).not.toMatch(/@|phone|thailand|hammondville|1968/i);
    });

    it('matches destination guides contextually to relevant stories', () => {
      const baliGuides = getMatchingGuidesForStory({
        title: 'Jetstar adds extra Sydney to Bali flights for winter',
        category: 'Air Travel',
        country: 'Indonesia',
        tags: ['Bali', 'Flights'],
      });
      expect(baliGuides.map((g) => g.slug)).toContain('bali-entry-rules-for-australians');

      const thaiGuides = getMatchingGuidesForStory({
        title: 'Bangkok airport upgrades international arrivals',
        category: 'Destinations',
        country: 'Thailand',
      });
      expect(thaiGuides.map((g) => g.slug)).toContain('thailand-entry-rules-for-australians');
    });
  });

  describe('In-article internal links and sanitizer compatibility', () => {
    it('strictly excludes filler stories and hidden stories under 180 words', () => {
      const fillerByExcerpt = {
        slug: 'filler-1',
        title: 'Qantas update in Australia',
        category: 'Air Travel',
        excerpt: 'Qantas update in Australia: planning note for Australian travellers as details firm up.',
        wordCount: 185,
        status: 'published',
      };
      const fillerByBody = {
        slug: 'filler-2',
        title: 'Sydney hotel opening',
        category: 'Accommodation',
        excerpt: 'A normal excerpt.',
        content: 'Early reporting points to key supplier moves and schedule notes rather than a finished timetable.',
        wordCount: 190,
        status: 'published',
      };
      const hiddenShort = {
        slug: 'hidden-short',
        title: 'Short published post',
        category: 'Travel News',
        excerpt: 'A short post.',
        wordCount: 120,
        status: 'published',
      };
      const cleanStory = {
        slug: 'clean-story',
        title: 'Qantas adds extra Sydney to Tokyo flights for cherry blossom season',
        category: 'Air Travel',
        country: 'Japan',
        excerpt: 'Qantas will operate additional widebody services between Sydney and Tokyo from March.',
        wordCount: 340,
        status: 'published',
      };

      expect(isFillerOrHiddenStory(fillerByExcerpt)).toBe(true);
      expect(isFillerOrHiddenStory(fillerByBody)).toBe(true);
      expect(isFillerOrHiddenStory(hiddenShort)).toBe(true);
      expect(isFillerOrHiddenStory(cleanStory)).toBe(false);

      const bundle = selectInArticleLinks(
        { slug: 'current-story', title: 'Bali flight update for Australians', category: 'Air Travel', country: 'Indonesia' },
        [fillerByExcerpt, fillerByBody, hiddenShort, cleanStory]
      );
      expect(bundle.stories.map((s) => s.slug)).toEqual(['clean-story']);
      expect(bundle.guides.map((g) => g.slug)).toContain('bali-entry-rules-for-australians');
    });

    it('splits sanitized HTML cleanly after paragraph 2 when >= 4 paragraphs exist and preserves internal links in sanitizeStoryHtml', () => {
      const html = '<p>One.</p><p>Two.</p><p>Three.</p><p>Four.</p>';
      const split = splitSanitizedHtmlForInArticleLinks(html);
      expect(split.before).toBe('<p>One.</p><p>Two.</p>');
      expect(split.after).toBe('<p>Three.</p><p>Four.</p>');

      const shortSplit = splitSanitizedHtmlForInArticleLinks('<p>One.</p><p>Two.</p>');
      expect(shortSplit.after).toBeNull();

      const sanitized = sanitizeStoryHtml('<p>See our <a href="/guides/bali-entry-rules-for-australians">Bali guide</a> and <a href="/stories/clean-story">related story</a>.</p>');
      expect(sanitized).toContain('href="/guides/bali-entry-rules-for-australians"');
      expect(sanitized).toContain('href="/stories/clean-story"');
    });
  });

  describe('Daily publisher 3/day target, Australian relevance & guardrails', () => {
    it('sets DAILY_PUBLISHING_TARGET to 3 and classifies 3/3 as success and 2/3 as partial', () => {
      expect(DAILY_PUBLISHING_TARGET).toBe(3);
      expect(computePipelineRunOutcome({ published: 3, failed: 0 })).toBe('success');
      expect(computePipelineRunOutcome({ published: 2, failed: 0 })).toBe('partial');
      expect(computePipelineRunOutcome({ published: 0, failed: 0 })).toBe('failed');
    });

    it('scores Australian-relevant stories above US-domestic-only stories', () => {
      const auScore = scoreAustralianRelevance({
        title: 'Qantas launches direct Sydney to Bali seasonal flights from A$599',
        country: 'Australia',
        sourceFeedUrl: 'https://karryon.com.au/feed/',
      });
      const usScore = scoreAustralianRelevance({
        title: 'Americans can now use TSA PreCheck faster on Southwest Airlines',
        country: 'United States',
        sourceFeedUrl: 'https://example.com/feed/',
      });
      expect(auScore).toBeGreaterThan(usScore);
      expect(auScore).toBeGreaterThan(5);
    });

    it.each([
      'Delays were reported by passengers.',
      'The change was reported by Qantas.',
      'They relied on one source: a spokesperson.',
      'Delays were reported by the airport operator on Tuesday.',
      'Travellers reported by phone that queues were long.',
      'The disruption, according to the airline, affected Sydney flights.',
      'Karryon relaunched its website, and Travel Off Path published a destination list.',
    ])('allows natural phrasing: %s', (text) => {
      expect(hasEditorialNoteOrSourceReference(text)).toBe(false);
      const story = {
        slug: 'natural-phrasing',
        title: 'Qantas adds extra Sydney to Tokyo flights for summer',
        excerpt: text,
        content: text,
        category: 'Air Travel',
        wordCount: 280,
        status: 'published',
      };
      expect(isFillerOrHiddenStory(story)).toBe(false);
      expect(isThinOrFormulaCopy(story)).toBeNull();
    });

    it('keeps existing published stories eligible for links regardless of source phrasing', () => {
      expect(isFillerOrHiddenStory({
        slug: 'existing-story',
        title: 'Qantas adds extra Sydney to Tokyo flights for summer',
        excerpt: 'According to Karryon, Qantas will add flights between Sydney and Tokyo.',
        category: 'Air Travel',
        wordCount: 280,
        status: 'published',
      })).toBe(false);
    });

    it('rejects editorial notes, line-leading source credits, and known outlet attributions', () => {
      expect(hasEditorialNoteOrSourceReference('Editorial note: details verified.')).toBe(true);
      expect(hasEditorialNoteOrSourceReference("Editor's note: updated today.")).toBe(true);
      expect(hasEditorialNoteOrSourceReference('According to Karryon, fares rose.')).toBe(true);
      expect(hasEditorialNoteOrSourceReference('First paragraph.\n\nSource: Karryon')).toBe(true);
      expect(hasEditorialNoteOrSourceReference('<p>First paragraph.</p><p><strong>Source:</strong> Karryon</p>')).toBe(true);
      expect(hasEditorialNoteOrSourceReference('Editor’s note: updated today.')).toBe(true);
      expect(hasEditorialNoteOrSourceReference('Fares rose, as reported by Skift.')).toBe(true);
      expect(hasEditorialNoteOrSourceReference('Qantas will add three weekly flights from Sydney to Tokyo.')).toBe(false);

      expect(
        isThinOrFormulaCopy({
          title: 'Qantas adds Sydney to Tokyo flights',
          excerpt: 'Qantas will operate extra flights between Sydney and Tokyo from March.',
          content: 'Qantas confirmed extra flights. Editorial note: check airline website.',
        })
      ).toBe('editorial-note-or-source-ref');
    });
  });

  describe('Curated permanent redirects in next.config.js', () => {
    it('redirects known removed mock URLs without blanket 404 or EgyptAir redirects', async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const nextConfig = require('../next.config.js');
      const redirects = await nextConfig.redirects();
      const map = new Map(redirects.map((r: { source: string; destination: string; permanent: boolean }) => [r.source, r]));

      expect(map.get('/stories/best-hotels-paris')).toEqual({
        source: '/stories/best-hotels-paris',
        destination: '/categories/accommodation',
        permanent: true,
      });
      expect(map.get('/stories/great-barrier-reef')).toEqual({
        source: '/stories/great-barrier-reef',
        destination: '/countries/australia',
        permanent: true,
      });
      expect(map.get('/stories/bangkok-street-food')).toEqual({
        source: '/stories/bangkok-street-food',
        destination: '/guides/thailand-entry-rules-for-australians',
        permanent: true,
      });

      // Ensure no blanket wildcard redirect and no EgyptAir redirect
      expect(redirects.some((r: { source: string }) => r.source.startsWith('/stories/') && (r.source.includes('*') || r.source.includes(':')))).toBe(false);
      expect(redirects.some((r: { source: string }) => /egyptair/i.test(r.source))).toBe(false);
    });
  });
});

describe('Independent review follow-ups', () => {
  it('shows 2027 passport fees and limits 2026 fees to 31 December 2026', () => {
    const guide = getGuideBySlug('australian-passport-costs-processing-renewal')!;
    expect(guide.title).toContain('2027');
    expect(guide.description).toContain('A$438');
    expect(guide.description).toContain('1 January 2027');
    expect(guide.quickSummary.join(' ')).toContain('A$422');
    const table = guide.sections.find((section) => section.id === 'passport-fees')!.table!;
    expect(table.headers).toEqual(['Passport or service', 'From 1 January 2027 (AUD)', 'Until 31 December 2026 (AUD)']);
    expect(table.rows[0]).toEqual(['10-year validity Adult passport (aged 16 and over)', '$438', '$422']);
    expect(JSON.stringify(guide)).not.toContain('439');
  });

  it.each([
    { title: 'New visa rules for UK visitors', category: 'Travel Safety', country: 'United Kingdom', tags: ['visa', 'entry'] },
    { title: 'International departures rise at Sydney Airport', category: 'Air Travel', country: 'Australia', tags: ['airport', 'departure'] },
    { title: 'Qantas renews its domestic fleet', category: 'Air Travel', country: 'Australia', tags: ['renewal'] },
  ])('does not add guides for generic travel terms: $title', (story) => {
    expect(getMatchingGuidesForStory(story)).toEqual([]);
  });

  it('links only the topic-specific guide', () => {
    expect(getMatchingGuidesForStory({
      title: 'Australian passport prices to rise from January',
      category: 'Travel Safety',
      country: 'Australia',
    }).map((g) => g.slug)).toEqual(['australian-passport-costs-processing-renewal']);
    expect(getMatchingGuidesForStory({
      title: 'Bangkok airport upgrades international arrivals',
      category: 'Destinations',
      country: 'Thailand',
    }).map((g) => g.slug)).toEqual(['thailand-entry-rules-for-australians']);
    expect(getMatchingGuidesForStory({
      title: 'Balance restored at British passport office',
      category: 'Travel News',
      country: 'United Kingdom',
    })).toEqual([]);
  });
});
