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
const RAW: string[] = [];
const origFetch = globalThis.fetch;
globalThis.fetch = (async (u: any, o: any) => { const res = await origFetch(u, o); if (String(u) === process.env.CLOUDFLARE_AI_WORKER_URL) { const t = await res.clone().text(); RAW.push(t); } return res; }) as any;
function unwrapInfo(raw: string) {
  try { const j = JSON.parse(raw); const c = j?.content; if (typeof c === 'string' && /^\s*\{\s*"(id|object|choices)"/.test(c)) { const inner = JSON.parse(c); const m = inner?.choices?.[0]?.message; return { wrapped: true, inner: m?.content ?? '', reasoningLen: (m?.reasoning || m?.reasoning_content || '').length, finish: inner?.choices?.[0]?.finish_reason, neurons: j?.usage?.neurons, ptok: j?.usage?.prompt_tokens, ctok: j?.usage?.completion_tokens }; } return { wrapped: false, inner: typeof c === 'string' ? c : JSON.stringify(c), neurons: j?.usage?.neurons }; } catch (e) { return { wrapped: 'unparsable', inner: raw }; }
}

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
      const rawBefore = RAW.length;
      try {
        const response = await generateStoryContent(buildRewritePrompt(source, previousError), { temperature: attempt === 0 ? 0.35 : 0.25, maxTokens: 1400 });
        const ms = Date.now() - t0;
        const infos = RAW.slice(rawBefore).map(unwrapInfo);
        const info: any = infos[infos.length - 1] || {};
        let sim: any = null;
        if (info.wrapped === true) {
          try {
            const c2: any = extractJson(String(info.inner || ''));
            const p2 = Array.isArray(c2.paragraphs) ? c2.paragraphs.map(stripHtml).filter(Boolean) : [];
            const ct = buildFallbackTitle(stripHtml(String(c2.title || '')), 110);
            sim = { status: c2.status, reason: c2.reason, title: ct, titleLen: ct.length, dangling: hasTruncatedOrDanglingTitle(ct), excerptLen: String(c2.excerpt || '').length, excerpt: c2.excerpt, paragraphs: p2.length, words: p2.join(' ').split(/\s+/).filter(Boolean).length, category: c2.category, country: c2.country, gate: isThinOrFormulaCopy({ title: ct, excerpt: stripHtml(String(c2.excerpt || '')), content: p2.join('\n\n') }), generic: findGenericAiPhrases([ct, c2.excerpt, p2.join(' ')].join('\n')), body: p2.join('\n\n') };
          } catch (e: any) { sim = { parseError: e.message, innerHead: String(info.inner || '').slice(0, 300) }; }
        }
        let candidate: any;
        try { candidate = extractJson(response.content); } catch (e: any) {
          outcome.attempts.push({ wrapped: info.wrapped, finish: info.finish, neurons: info.neurons, ptok: info.ptok, ctok: info.ctok, innerHead: String(info.inner||'').slice(0,160), attempt: attempt + 1, ms, httpOk: true, json: false, err: e.message, raw: response.content.slice(0, 200), usedModel: response.model, sim });
          previousError = 'Response was not valid JSON. Return only the JSON object.'; continue;
        }
        if (candidate.status !== 'accepted') { outcome.attempts.push({ attempt: attempt + 1, ms, json: true, rejectedByModel: candidate.reason || true, sim, candKeys: Object.keys(candidate).slice(0,6), wrapped: info.wrapped, finish: info.finish, neurons: info.neurons, ptok: info.ptok, ctok: info.ctok, innerHead: String(info.inner||'').slice(0,300) }); previousError = 'You returned rejected. This source is eligible; rewrite it as accepted JSON unless it is unrelated to travel.'; continue; }
        const paras = Array.isArray(candidate.paragraphs) ? candidate.paragraphs.map(stripHtml).filter(Boolean) : [];
        if (!candidate.title || !candidate.excerpt || paras.length < 3) { outcome.attempts.push({ attempt: attempt + 1, ms, json: true, incomplete: true }); previousError = 'Response was missing title, excerpt, or at least 3 paragraphs. Return complete JSON.'; continue; }
        const formulaReason = isThinOrFormulaCopy({ title: String(candidate.title), excerpt: String(candidate.excerpt), content: paras.join('\n') });
        if (formulaReason) { outcome.attempts.push({ attempt: attempt + 1, ms, json: true, formulaReason, title: candidate.title }); previousError = `Copy failed editorial quality check (${formulaReason}).`; continue; }
        const cleanTitle = buildFallbackTitle(stripHtml(candidate.title), 110);
        const outgoing = { title: cleanTitle, excerpt: stripHtml(candidate.excerpt), content: paras.join('\n\n') };
        const voiceFail = isThinOrFormulaCopy(outgoing);
        outcome.attempts.push({ attempt: attempt + 1, ms, httpOk: true, json: true, usedModel: response.model, wrapped: info.wrapped, finish: info.finish, neurons: info.neurons, ptok: info.ptok, ctok: info.ctok, sim });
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
    const full = JSON.stringify(outcome);
    const id = `${model.split('/').pop()}#${pick.indexOf(s)}`;
    for (let k = 0; k < full.length; k += 700) console.log(`CHUNK ${id} ${String(k / 700).padStart(3, '0')} ${full.slice(k, k + 700)}`);
  }
}
