// GM-14 model probe: exercises the real publisher rewrite path against the Cloudflare Worker.
// Never prints secrets. Does NOT touch Supabase or publish anything.
import fs from 'node:fs';
import { generateStoryContent } from '../../src/services/aiService.ts';
import {
  buildFallbackTitle, extractJson, findGenericAiPhrases, isThinOrFormulaCopy, hasTruncatedOrDanglingTitle
} from '../../src/utils/publisherQuality.ts';
import { CATEGORY_KEYWORDS, inferCategory, inferCountry } from '../../src/utils/storyClassification.ts';

const ALLOWED_CATEGORIES = [...new Set([...Object.keys(CATEGORY_KEYWORDS), 'Travel News'])];
const stripHtml = (v = '') => String(v).replace(/<br\s*\/?>/gi, '\n').replace(/<\/?p>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const truncate = (v = '', limit = 7000) => { const c = stripHtml(v); return c.length > limit ? `${c.slice(0, limit)}...` : c; };

// Load secrets from env first, else from the local file (values never printed).
if (!process.env.CLOUDFLARE_AI_WORKER_TOKEN && process.env.GM14_ENV_FILE) {
  for (const l of fs.readFileSync(process.env.GM14_ENV_FILE, 'utf8').split('\n')) {
    const m = l.match(/^([A-Z_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
}
process.env.AI_PROVIDER = 'cloudflare';

const pub = fs.readFileSync(new URL('../../automation/dailyAutoPublisher.mjs', import.meta.url), 'utf8');
const start = pub.indexOf('function buildRewritePrompt(');
const end = pub.indexOf('\nasync function rewriteSource(');
const fnSrc = pub.slice(start, end);
const buildRewritePrompt: any = new Function('ALLOWED_CATEGORIES', 'truncate', `${fnSrc}; return buildRewritePrompt;`)(ALLOWED_CATEGORIES, truncate);

const sources = JSON.parse(fs.readFileSync(new URL('./sources.json', import.meta.url), 'utf8'))
  .filter((s: any) => s.words >= 300);
const pick = (process.env.GM14_SOURCES || '1,2,5').split(',').map(i => sources[Number(i)]);
const models = (process.env.GM14_MODELS || '').split(',').filter(Boolean);

const wc = (s: string) => s.split(/\s+/).filter(Boolean).length;

async function rawCall(model: string | undefined, prompt: string, max_tokens = 60) {
  const body: any = { prompt, temperature: 0.1, max_tokens };
  if (model !== undefined) body.model = model;
  const t0 = Date.now();
  const res = await fetch(process.env.CLOUDFLARE_AI_WORKER_URL!, { method: 'POST', headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_AI_WORKER_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  let j: any = null; try { j = JSON.parse(text); } catch {}
  const content = j ? (j.content ?? j.response ?? j.result?.response ?? '') : text;
  return { status: res.status, ms: Date.now() - t0, keys: j && typeof j === 'object' ? Object.keys(j) : null, returnedModel: j?.model ?? j?.result?.model ?? null, usage: j?.usage ?? j?.result?.usage ?? null, content: typeof content === 'string' ? content : JSON.stringify(content), message: j?.message ?? j?.error ?? null };
}

if (process.env.GM14_PROBE === '1') {
  for (const model of [undefined, '@cf/meta/llama-3.2-3b-instruct', ...models, '@cf/nonexistent/model-xyz']) {
    try {
      const r = await rawCall(model, `Reply with exactly this JSON and nothing else: {"ok":true}`);
      console.log('PROBE', JSON.stringify({ requested: model ?? '(omitted)', status: r.status, ms: r.ms, keys: r.keys, returnedModel: r.returnedModel, usage: r.usage, content: r.content.slice(0, 200), message: typeof r.message === 'string' ? r.message.slice(0, 300) : r.message }));
    } catch (e: any) { console.log('PROBE error', model, String(e?.message || e)); }
  }
}

for (const model of models) {
  process.env.CLOUDFLARE_AI_MODEL = model;
  for (const s of pick) {
    const source = { title: s.title, sourceUrl: s.link, originalPublishedAt: s.date, category: 'Travel News', content: s.content };
    let previousError = '';
    let outcome: any = { model, source: s.title, attempts: [] as any[] };
    for (let attempt = 0; attempt < 3; attempt++) {
      const t0 = Date.now();
      try {
        const response = await generateStoryContent(buildRewritePrompt(source, previousError), { temperature: attempt === 0 ? 0.35 : 0.25, maxTokens: 1400 });
        const ms = Date.now() - t0;
        let candidate: any;
        try { candidate = extractJson(response.content); } catch (e: any) {
          outcome.attempts.push({ attempt: attempt + 1, ms, httpOk: true, json: false, err: e.message, raw: response.content.slice(0, 200), usedModel: response.model });
          previousError = 'Response was not valid JSON. Return only the JSON object.'; continue;
        }
        if (candidate.status !== 'accepted') { outcome.attempts.push({ attempt: attempt + 1, ms, json: true, rejectedByModel: candidate.reason || true }); previousError = 'You returned rejected. This source is eligible; rewrite it as accepted JSON unless it is unrelated to travel.'; continue; }
        const paras = Array.isArray(candidate.paragraphs) ? candidate.paragraphs.map(stripHtml).filter(Boolean) : [];
        if (!candidate.title || !candidate.excerpt || paras.length < 3) { outcome.attempts.push({ attempt: attempt + 1, ms, json: true, incomplete: true }); previousError = 'Response was missing title, excerpt, or at least 3 paragraphs. Return complete JSON.'; continue; }
        const formulaReason = isThinOrFormulaCopy({ title: String(candidate.title), excerpt: String(candidate.excerpt), content: paras.join('\n') });
        if (formulaReason) { outcome.attempts.push({ attempt: attempt + 1, ms, json: true, formulaReason, title: candidate.title }); previousError = `Copy failed editorial quality check (${formulaReason}).`; continue; }
        const cleanTitle = buildFallbackTitle(stripHtml(candidate.title), 110);
        const outgoing = { title: cleanTitle, excerpt: stripHtml(candidate.excerpt), content: paras.join('\n\n') };
        const voiceFail = isThinOrFormulaCopy(outgoing);
        outcome.attempts.push({ attempt: attempt + 1, ms, httpOk: true, json: true, usedModel: response.model, usage: response.usage || null });
        outcome.final = {
          pass: !voiceFail, voiceFail,
          title: cleanTitle, titleLen: cleanTitle.length, dangling: hasTruncatedOrDanglingTitle(cleanTitle),
          excerpt: outgoing.excerpt, excerptLen: outgoing.excerpt.length,
          paragraphs: paras.length, words: wc(outgoing.content),
          category: candidate.category, country: candidate.country,
          genericPhrases: findGenericAiPhrases([cleanTitle, outgoing.excerpt, outgoing.content].join('\n')),
          body: outgoing.content
        };
        break;
      } catch (e: any) {
        outcome.attempts.push({ attempt: attempt + 1, ms: Date.now() - t0, error: String(e?.message || e).slice(0, 300) });
        previousError = String(e?.message || e);
        if (/HTTP 5\d\d|deprecated|Unauthorized|401/.test(previousError)) break;
      }
    }
    console.log('RESULT', JSON.stringify(outcome));
  }
}
