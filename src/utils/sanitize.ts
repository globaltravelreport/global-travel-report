import { FilterXSS, friendlyAttrValue, escapeAttrValue, type IWhiteList } from 'xss';

const STRIP_TAG_BODIES = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'noscript',
  'template',
  'svg',
  'math',
];

/**
 * Validate a URL for use in href or src attributes.
 * Blocks javascript:, vbscript:, data:, and protocol-relative bypasses,
 * including HTML-entity or control-character obfuscated variants.
 */
function isSafeUrl(rawValue: string, attrName: 'href' | 'src'): boolean {
  const decoded = friendlyAttrValue(rawValue);
  // Strip ASCII control chars and whitespace for scheme inspection
  let normalized = '';
  for (let i = 0; i < decoded.length; i += 1) {
    const code = decoded.charCodeAt(i);
    if (code > 0x20 && code !== 0x7f) {
      normalized += decoded[i];
    }
  }
  if (!normalized) {
    return false;
  }

  // Browsers normalize backslashes to forward slashes in URLs (WHATWG URL parser),
  // so "/\evil.example", "\/evil.example" and "\\evil.example" all become
  // protocol-relative "//evil.example". Reject any value whose first two
  // characters are a slash or backslash pair.
  if (normalized.length >= 2 && (normalized[0] === '/' || normalized[0] === '\\') && (normalized[1] === '/' || normalized[1] === '\\')) {
    return false;
  }

  // Allow relative paths (single leading slash, ./, ../) and hash anchors (href only)
  if (normalized.startsWith('/') && !normalized.startsWith('//')) {
    return true;
  }
  if (normalized.startsWith('./') || normalized.startsWith('../')) {
    return true;
  }
  if (attrName === 'href' && normalized.startsWith('#')) {
    return true;
  }

  const lower = normalized.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return true;
  }
  if (attrName === 'href' && (lower.startsWith('mailto:') || lower.startsWith('tel:'))) {
    return true;
  }

  return false;
}

function handleTagAttr(
  _tag: string,
  name: string,
  value: string,
  isWhiteAttr: boolean
): string | void {
  if (!isWhiteAttr) {
    return '';
  }
  const attrLower = name.toLowerCase();
  if (attrLower === 'href' || attrLower === 'src') {
    if (!isSafeUrl(value, attrLower)) {
      return '';
    }
    return `${attrLower}="${escapeAttrValue(value.trim())}"`;
  }
  return undefined;
}

const STORY_ALLOW_LIST: IWhiteList = {
  h1: ['class', 'id'],
  h2: ['class', 'id'],
  h3: ['class', 'id'],
  h4: ['class', 'id'],
  h5: ['class', 'id'],
  h6: ['class', 'id'],
  p: ['class'],
  br: [],
  hr: ['class'],
  div: ['class'],
  span: ['class'],
  blockquote: ['class', 'cite'],
  pre: ['class'],
  code: ['class'],
  figure: ['class'],
  figcaption: ['class'],
  strong: ['class'],
  b: ['class'],
  em: ['class'],
  i: ['class'],
  u: ['class'],
  s: ['class'],
  del: ['class'],
  ins: ['class'],
  mark: ['class'],
  small: ['class'],
  sub: ['class'],
  sup: ['class'],
  abbr: ['title', 'class'],
  cite: ['class'],
  q: ['cite', 'class'],
  time: ['datetime', 'class'],
  ul: ['class'],
  ol: ['start', 'class'],
  li: ['class'],
  dl: ['class'],
  dt: ['class'],
  dd: ['class'],
  a: ['href', 'title', 'target', 'rel', 'class'],
  img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'class'],
  table: ['class'],
  thead: ['class'],
  tbody: ['class'],
  tfoot: ['class'],
  tr: ['class'],
  th: ['colspan', 'rowspan', 'scope', 'class'],
  td: ['colspan', 'rowspan', 'class'],
  caption: ['class'],
  colgroup: ['class'],
  col: ['span', 'class'],
};

const RSS_ALLOW_LIST: IWhiteList = {
  h1: ['title', 'class'],
  h2: ['title', 'class'],
  h3: ['title', 'class'],
  h4: ['title', 'class'],
  h5: ['title', 'class'],
  h6: ['title', 'class'],
  p: ['title', 'class'],
  br: [],
  ul: ['title', 'class'],
  ol: ['title', 'class'],
  li: ['title', 'class'],
  strong: ['title', 'class'],
  em: ['title', 'class'],
  a: ['href', 'title', 'class'],
  blockquote: ['title', 'class'],
  img: ['src', 'alt', 'title', 'class'],
  figure: ['title', 'class'],
  figcaption: ['title', 'class'],
};

/**
 * Reverse the HTML escaping that xss applies to attribute values so the raw
 * value can be inspected.
 */
function decodeAttrEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Ensure every <a target="_blank"> carries rel="noopener noreferrer" so the
 * opened page cannot reach window.opener (reverse tabnabbing) and no referrer
 * leaks. Other rel tokens (e.g. nofollow, sponsored) are preserved.
 */
function enforceNoopenerOnBlankTargets(html: string): string {
  if (!html || !/<a\b/i.test(html)) {
    return html;
  }
  return html.replace(/<a\b([^>]*)>/gi, (fullTag: string, attrs: string) => {
    const targetMatch = /\starget\s*=\s*"([^"]*)"/i.exec(attrs);
    if (!targetMatch || targetMatch[1].trim().toLowerCase() !== '_blank') {
      return fullTag;
    }
    const relMatch = /\srel\s*=\s*"([^"]*)"/i.exec(attrs);
    // Drop a pre-existing "opener" token, which would re-enable window.opener access.
    const tokens = relMatch
      ? decodeAttrEntities(relMatch[1]).split(/\s+/).filter((t) => Boolean(t) && t.toLowerCase() !== 'opener')
      : [];
    const lower = tokens.map((t) => t.toLowerCase());
    for (const required of ['noopener', 'noreferrer']) {
      if (!lower.includes(required)) {
        tokens.push(required);
        lower.push(required);
      }
    }
    const relAttr = `rel="${escapeAttrValue(tokens.join(' '))}"`;
    let nextAttrs: string;
    if (relMatch) {
      nextAttrs = attrs.replace(relMatch[0], ` ${relAttr}`);
    } else {
      const selfClosing = /\s*\/$/.test(attrs);
      const base = selfClosing ? attrs.replace(/\s*\/$/, '') : attrs;
      nextAttrs = `${base.replace(/\s+$/, '')} ${relAttr}${selfClosing ? ' /' : ''}`;
    }
    return `<a${nextAttrs}>`;
  });
}

const storyHtmlFilter = new FilterXSS({
  allowList: STORY_ALLOW_LIST,
  stripIgnoreTag: true,
  stripIgnoreTagBody: STRIP_TAG_BODIES,
  css: false,
  onTagAttr: handleTagAttr,
});

const rssHtmlFilter = new FilterXSS({
  allowList: RSS_ALLOW_LIST,
  stripIgnoreTag: true,
  stripIgnoreTagBody: STRIP_TAG_BODIES,
  css: false,
  onTagAttr: handleTagAttr,
});

const plainTextFilter = new FilterXSS({
  allowList: {},
  stripIgnoreTag: true,
  stripIgnoreTagBody: STRIP_TAG_BODIES,
  css: false,
});

/**
 * Sanitize editorial story HTML for safe rendering in dangerouslySetInnerHTML.
 */
export function sanitizeStoryHtml(html: string): string {
  if (!html) return '';
  return enforceNoopenerOnBlankTargets(storyHtmlFilter.process(html));
}

/**
 * Sanitize HTML for RSS feed <content:encoded> / descriptions using the strict RSS allowlist.
 */
export function sanitizeRssHtml(html: string): string {
  if (!html) return '';
  return enforceNoopenerOnBlankTargets(rssHtmlFilter.process(html));
}

/**
 * Strip all HTML tags and dangerous tag bodies from plain-text user input.
 */
export function sanitizePlainText(input: string): string {
  if (!input) return '';
  return plainTextFilter.process(input);
}

/**
 * Safely serialize structured data for <script type="application/ld+json">.
 * Escapes characters that could break out of a <script> tag or HTML comment
 * while keeping the output 100% valid JSON.
 */
export function serializeJsonLd(data: unknown): string {
  const json = JSON.stringify(data) ?? 'null';
  return json
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
