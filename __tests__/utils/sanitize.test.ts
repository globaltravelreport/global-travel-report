/**
 * @jest-environment node
 */
import {
  sanitizePlainText,
  sanitizeRssHtml,
  sanitizeStoryHtml,
  serializeJsonLd,
} from '@/utils/sanitize';

describe('HTML & JSON-LD sanitization utilities', () => {
  describe('sanitizeStoryHtml', () => {
    it('strips <script> tags and their bodies', () => {
      const input = '<p>Hello</p><script>alert("xss")</script><p>World</p>';
      const out = sanitizeStoryHtml(input);
      expect(out).not.toContain('<script');
      expect(out).not.toContain('alert("xss")');
      expect(out).toBe('<p>Hello</p><p>World</p>');
    });

    it('strips inline event handlers (onerror, onclick, onload, onmouseover)', () => {
      const input =
        '<img src="https://images.unsplash.com/photo-1" alt="Beach" onerror="alert(1)" onload="evil()" />' +
        '<a href="https://example.com" onclick="steal()" onmouseover="bad()">Visit</a>';
      const out = sanitizeStoryHtml(input);
      expect(out).not.toContain('onerror');
      expect(out).not.toContain('onload');
      expect(out).not.toContain('onclick');
      expect(out).not.toContain('onmouseover');
      expect(out).not.toContain('alert(1)');
      expect(out).toContain('src="https://images.unsplash.com/photo-1"');
      expect(out).toContain('alt="Beach"');
      expect(out).toContain('href="https://example.com"');
    });

    it('blocks javascript:, vbscript:, data:, and entity-obfuscated URLs', () => {
      const payloads = [
        '<a href="javascript:alert(1)">click</a>',
        '<a href="JaVaScRiPt:alert(1)">click</a>',
        '<a href="  javascript:alert(1)">click</a>',
        '<a href="&#x6a;avascript:alert(1)">click</a>',
        '<a href="vbscript:msgbox(1)">click</a>',
        '<a href="data:text/html,<script>alert(1)</script>">click</a>',
        '<img src="javascript:alert(1)" alt="x" />',
        '<img src="data:image/svg+xml,<svg onload=alert(1)>" alt="x" />',
      ];
      for (const payload of payloads) {
        const out = sanitizeStoryHtml(payload);
        expect(out.toLowerCase()).not.toContain('javascript:');
        expect(out.toLowerCase()).not.toContain('vbscript:');
        expect(out.toLowerCase()).not.toContain('data:');
        expect(out).not.toContain('href=');
        expect(out).not.toContain('src=');
      }
    });

    it('strips <iframe>, <object>, <embed>, <svg>, <style>, and <form> elements', () => {
      const input =
        '<p>Intro</p>' +
        '<iframe src="https://evil.example/frame">fallback</iframe>' +
        '<object data="https://evil.example/x.swf">obj</object>' +
        '<embed src="https://evil.example/x.swf" />' +
        '<svg><script>alert(1)</script></svg>' +
        '<style>body{display:none}</style>' +
        '<form action="https://evil.example"><input name="pw" /></form>';
      const out = sanitizeStoryHtml(input);
      expect(out).toBe('<p>Intro</p>');
    });

    it('preserves valid travel-article HTML (headings, paragraphs, lists, links, images, tables, blockquotes)', () => {
      const article = [
        '<h2>Top Arctic Sleeper Trains</h2>',
        '<p>Discover <strong>overnight rail</strong> across <em>Scandinavia</em>.</p>',
        '<ul><li>Stockholm to Narvik</li><li>Oslo to Bergen</li></ul>',
        '<blockquote><p>Book cabins early for winter northern lights departures.</p></blockquote>',
        '<figure><img src="https://images.unsplash.com/photo-train" alt="Arctic train" loading="lazy" /><figcaption>Night express</figcaption></figure>',
        '<p>More info at <a href="https://www.globaltravelreport.com/stories/arctic" target="_blank" rel="noopener noreferrer">Global Travel Report</a> or <a href="/destinations/europe">Europe Guide</a>.</p>',
        '<table><thead><tr><th>Route</th><th>Duration</th></tr></thead><tbody><tr><td>Stockholm-Narvik</td><td>18h</td></tr></tbody></table>',
      ].join('');

      const out = sanitizeStoryHtml(article);
      expect(out).toContain('<h2>Top Arctic Sleeper Trains</h2>');
      expect(out).toContain('<strong>overnight rail</strong>');
      expect(out).toContain('<em>Scandinavia</em>');
      expect(out).toContain('<ul><li>Stockholm to Narvik</li><li>Oslo to Bergen</li></ul>');
      expect(out).toContain('<blockquote><p>Book cabins early for winter northern lights departures.</p></blockquote>');
      expect(out).toContain('src="https://images.unsplash.com/photo-train"');
      expect(out).toContain('href="https://www.globaltravelreport.com/stories/arctic"');
      expect(out).toContain('href="/destinations/europe"');
      expect(out).toContain('<table><thead><tr><th>Route</th><th>Duration</th></tr></thead><tbody><tr><td>Stockholm-Narvik</td><td>18h</td></tr></tbody></table>');
    });
  });

  describe('sanitizeRssHtml', () => {
    it('keeps allowed RSS tags and strips disallowed tags like <table>, <script>, <iframe>', () => {
      const input =
        '<h2>Cruise News</h2><p>Set sail with <a href="https://example.com" onclick="bad()">lines</a>.</p>' +
        '<script>evil()</script><iframe src="https://evil.test"></iframe>' +
        '<table><tr><td>Cell</td></tr></table>';
      const out = sanitizeRssHtml(input);
      expect(out).toContain('<h2>Cruise News</h2>');
      expect(out).toContain('<a href="https://example.com">lines</a>');
      expect(out).not.toContain('onclick');
      expect(out).not.toContain('<script');
      expect(out).not.toContain('<iframe');
      expect(out).not.toContain('<table');
    });
  });

  describe('sanitizePlainText', () => {
    it('strips all HTML tags and script payloads from submission fields', () => {
      expect(sanitizePlainText('<script>alert(1)</script>Jane <b>Doe</b>')).toBe('Jane Doe');
      expect(sanitizePlainText('<img src=x onerror=alert(1)>Tokyo')).toBe('Tokyo');
      expect(sanitizePlainText('  jane@example.com  ').trim()).toBe('jane@example.com');
    });
  });

  describe('serializeJsonLd', () => {
    it('produces valid JSON while escaping </script> breakout and HTML characters', () => {
      const payload = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: 'Safe </script><script>alert(1)</script> & Guide',
        description: 'A < B && C > D',
      };
      const serialized = serializeJsonLd(payload);
      expect(serialized).not.toContain('</script>');
      expect(serialized).not.toContain('<');
      expect(serialized).not.toContain('>');
      expect(serialized).not.toContain('&');
      expect(serialized).toContain('\\u003c/script\\u003e');
      // Must still parse back to the exact original object
      expect(JSON.parse(serialized)).toEqual(payload);
    });
  });
});

describe('QA hardening: backslash URL prefixes and target=_blank rel', () => {
  it('rejects href/src values with slash-backslash, backslash-slash and double-backslash prefixes (browsers normalize backslash to slash)', () => {
    const payloads = [
      '<a href="/\\evil.example/path">x</a>',
      '<a href="\\/evil.example/path">x</a>',
      '<a href="\\\\evil.example/path">x</a>',
      '<a href="//evil.example/path">x</a>',
      '<a href="/\\/\\evil.example">x</a>',
      '<a href="  /\\evil.example">x</a>',
      '<a href="/&#92;evil.example">x</a>',
      '<img src="/\\evil.example/pixel.png" alt="x" />',
    ];
    for (const payload of payloads) {
      const story = sanitizeStoryHtml(payload);
      expect(story).not.toContain('href=');
      expect(story).not.toContain('src=');
      const rss = sanitizeRssHtml(payload);
      expect(rss).not.toContain('href=');
      expect(rss).not.toContain('src=');
    }
  });

  it('still allows ordinary relative paths, anchors, and absolute http(s) links', () => {
    expect(sanitizeStoryHtml('<a href="/destinations/europe">x</a>')).toContain('href="/destinations/europe"');
    expect(sanitizeStoryHtml('<a href="/stories/a\\b">x</a>')).toContain('href="/stories/a\\b"');
    expect(sanitizeStoryHtml('<a href="#top">x</a>')).toContain('href="#top"');
    expect(sanitizeStoryHtml('<a href="https://example.com/a">x</a>')).toContain('href="https://example.com/a"');
  });

  it('adds rel="noopener noreferrer" to <a target="_blank"> without rel', () => {
    const out = sanitizeStoryHtml('<a href="https://example.com" target="_blank">x</a>');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('forces noopener and noreferrer when rel is missing one or both, keeping other tokens', () => {
    const opener = sanitizeStoryHtml('<a href="https://example.com" target="_blank" rel="opener">x</a>');
    expect(opener).toMatch(/rel="[^"]*\bnoopener\b/);
    expect(opener).toMatch(/rel="[^"]*\bnoreferrer\b/);

    expect(opener).not.toMatch(/rel="[^"]*\bopener\b/);

    const nofollow = sanitizeStoryHtml('<a href="https://example.com" target="_BLANK" rel="nofollow">x</a>');
    expect(nofollow).toContain('rel="nofollow noopener noreferrer"');

    const onlyNoopener = sanitizeStoryHtml('<a href="https://example.com" target="_blank" rel="noopener">x</a>');
    expect(onlyNoopener).toContain('rel="noopener noreferrer"');
  });

  it('does not duplicate noopener/noreferrer when already present', () => {
    const out = sanitizeStoryHtml(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a>'
    );
    expect(out.match(/noopener/g)).toHaveLength(1);
    expect(out.match(/noreferrer/g)).toHaveLength(1);
  });

  it('leaves links without target="_blank" unchanged', () => {
    expect(sanitizeStoryHtml('<a href="/stories/a">x</a>')).toBe('<a href="/stories/a">x</a>');
    expect(sanitizeStoryHtml('<a href="/stories/a" target="_self">x</a>')).not.toContain('rel=');
  });

  it('does not allow target in RSS output (RSS allowlist has no target attribute)', () => {
    const out = sanitizeRssHtml('<a href="https://example.com" target="_blank">x</a>');
    expect(out).not.toContain('target=');
  });
});
