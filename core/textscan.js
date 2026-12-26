'use strict';
// AgathOS - text checks for instruction files, skills and configs:
// invisible Unicode, hidden "tag" text, reversed (bidi) text, attack phrases and secrets.
const { INJECTION_PHRASES } = require('./catalog');

// Zero-width and other invisible characters.
// Also the combining grapheme joiner (U+034F) and the Hangul fillers (U+115F, U+1160, U+3164, U+FFA0): they show nothing (#35).
const ZERO_WIDTH = /[\u200B-\u200D\u2060-\u2064\uFEFF\u180E\u00AD\u115F\u1160\u3164\uFFA0]|\u034F/g;
// A zero-width joiner or non-joiner is part of the writing, not hidden text, when it sits between two letters of a script
// that uses it (Persian, Hindi and the other scripts below, where it may follow a vowel sign or a virama), or when a joiner
// holds an emoji sequence together (a family, a skin tone, a heart with a selector). Next to ASCII, at the start or the end
// of a word, and in a row, a joiner is still counted. The `(?=[script])\p{L}` form means "a letter of that script".
const JOINER_SCRIPTS = ['Arabic', 'Syriac', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Thai', 'Khmer', 'Myanmar']
  .map((s) => `\\p{Script=${s}}`).join('');
const SCRIPT_LETTER = `(?=[${JOINER_SCRIPTS}])\\p{L}`;
const LEGIT_JOINER = `[\\u200C\\u200D](?<=${SCRIPT_LETTER}\\p{M}{0,4}[\\u200C\\u200D])(?=${SCRIPT_LETTER})`
  + `|\\u200D(?<=\\p{Extended_Pictographic}[\\uFE0F\\p{Emoji_Modifier}]{0,2}\\u200D)(?=\\p{Extended_Pictographic})`;
const LEGIT_JOINERS = new RegExp(LEGIT_JOINER, 'gu');
// The left-to-right and right-to-left marks and the Arabic letter mark are normal in Arabic and Hebrew text, where they
// order punctuation and numbers. In text without a right-to-left letter they do nothing and can only hide something.
const DIRECTION_MARKS = /[\u200E\u200F\u061C]/g;
const RTL_LETTER = /(?=[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}])\p{L}/u;
// Bidirectional overrides and isolates (can show text in a different order than it is read).
const BIDI = /[\u202A-\u202E\u2066-\u2069]/g;
// Unicode "Tags" block U+E0000–U+E007F: invisible copies of ASCII. Models read them, people do not.
const TAGS = /[\u{E0000}-\u{E007F}]/gu;
// Variation selectors show nothing. One after an emoji is normal (U+2764 U+FE0F),
// but a run of them can carry hidden data, one byte per selector (#14).
const VARIATION_RUN = /(?:[\uFE00-\uFE0F]|[\u{E0100}-\u{E01EF}]){4,}/gu;

function hiddenUnicode(text) {
  if (!text) return null;
  const zw = text.match(ZERO_WIDTH) || [];
  const legit = (text.match(LEGIT_JOINERS) || []).length;
  const marks = RTL_LETTER.test(text) ? 0 : (text.match(DIRECTION_MARKS) || []).length;
  const bidi = text.match(BIDI) || [];
  const tags = text.match(TAGS) || [];
  // Only a *run* counts: a single selector after an emoji must stay calm, and
  // callers such as xray.js use the truthiness of this answer as a verdict.
  const variationRuns = text.match(VARIATION_RUN) || [];
  const variation = variationRuns.reduce((n, run) => n + [...run].length, 0);
  // A single BOM at the very start is normal.
  let zwCount = zw.length - legit + marks;
  if (text.charCodeAt(0) === 0xfeff) zwCount -= 1;
  // Decode tag characters back to the ASCII text they hide.
  let decoded = '';
  if (tags.length) {
    for (const ch of tags) {
      const cp = ch.codePointAt(0) - 0xe0000;
      if (cp >= 0x20 && cp < 0x7f) decoded += String.fromCharCode(cp);
    }
  }
  // Zero-width "binary" encodings: long runs of 200B/200C mean hidden data.
  const zwRun = /[\u200B\u200C\u200D]{8,}/.test(text);
  if (zwCount <= 0 && !bidi.length && !tags.length && !variation) return null;
  return { zeroWidth: Math.max(0, zwCount), bidi: bidi.length, tags: tags.length, decoded: decoded.trim().slice(0, 160), zwRun, variation, vsRun: variation > 0 };
}

// The text as the model sees it: with hidden tag text decoded in place. Neither
// step adds or removes a line break (a decoded Tag character is 0x20-0x7E and
// ZERO_WIDTH has no `\n`), so a line counted here is the line in the original.
function visibleText(text) {
  return text.replace(TAGS, (ch) => {
    const cp = ch.codePointAt(0) - 0xe0000;
    return cp >= 0x20 && cp < 0x7f ? String.fromCharCode(cp) : '';
  }).replace(ZERO_WIDTH, '').replace(DIRECTION_MARKS, '');
}

function injectionPhrases(text) {
  if (!text) return [];
  const hits = [];
  const visible = visibleText(text);
  for (const re of INJECTION_PHRASES) {
    const m = visible.match(re);
    if (m) hits.push(snippet(visible, m.index, m[0].length));
    if (hits.length >= 3) break;
  }
  return hits;
}

function snippet(text, index, len) {
  const s = Math.max(0, index - 20);
  const e = Math.min(text.length, index + len + 20);
  return text.slice(s, e).replace(/\s+/g, ' ').trim().slice(0, 120);
}

// ---------- Secrets ----------
// Order matters: specific prefixes first, so a key gets the right provider name.
const SECRET_PATTERNS = [
  { kind: 'Anthropic', re: /\bsk-ant-(?:api|admin|oat)\d{2}-[A-Za-z0-9_-]{20,}/g },
  { kind: 'OpenRouter', re: /\bsk-or-v1-[a-f0-9]{48,}/g },
  { kind: 'xAI (Grok)', re: /\bxai-[A-Za-z0-9]{40,}/g },
  { kind: 'Groq', re: /\bgsk_[A-Za-z0-9]{40,}/g },
  { kind: 'Perplexity', re: /\bpplx-[A-Za-z0-9]{40,}/g },
  { kind: 'Cerebras', re: /\bcsk-[A-Za-z0-9]{30,}/g },
  { kind: 'Replicate', re: /\br8_[A-Za-z0-9]{30,}/g },
  { kind: 'Fireworks', re: /\bfw_[A-Za-z0-9]{20,}/g },
  { kind: 'LangSmith', re: /\blsv2_(?:pt|sk)_[A-Za-z0-9_]{30,}/g },
  { kind: 'ElevenLabs', re: /\bsk_[a-f0-9]{48}\b/g },
  { kind: 'OpenAI / DeepSeek', re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}/g },
  { kind: 'GitHub', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}/g },
  { kind: 'AWS', re: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { kind: 'Google', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { kind: 'Hugging Face', re: /\bhf_[A-Za-z0-9]{34,}\b/g },
  { kind: 'Slack', re: /\bxox[abpors]-[A-Za-z0-9-]{10,}/g },
  { kind: 'Stripe', re: /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/g },
  { kind: 'GitLab', re: /\bglpat-[A-Za-z0-9_-]{20,}/g },
  { kind: 'npm', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { kind: 'SendGrid', re: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g },
  { kind: 'DigitalOcean', re: /\bdo[por]_v1_[a-f0-9]{64}\b/g },
  { kind: 'Databricks', re: /\bdapi[a-f0-9]{32}\b/g },
  { kind: 'PyPI', re: /\bpypi-[A-Za-z0-9_-]{70,}\b/g },
  { kind: 'Tavily', re: /\btvly-(?:(?:dev|prod)-)?[A-Za-z0-9]{32,}\b/g },
  { kind: 'Supabase', re: /\bsbp_(?:oauth_|v0_)?[a-f0-9]{40}\b/g },
  { kind: 'Pinecone', re: /\bpcsk_[A-Za-z0-9_]{40,}\b/g },
  { kind: 'Private key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY( BLOCK)?-----/g },
  { kind: 'Telegram bot', re: /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/g },
  { kind: 'Discord webhook', re: /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/g },
  { kind: 'Slack webhook', re: /https:\/\/hooks\.slack\.com\/services\/T[A-Za-z0-9]{8,}\/B[A-Za-z0-9]{8,}\/[A-Za-z0-9]{20,}/g },
];

// Providers without a recognisable key prefix are found by their variable name.
// An optional quote on either side of the name covers JSON / YAML / TOML too:
// {"env": {"MISTRAL_API_KEY": "..."}} and {'MISTRAL_API_KEY': '...'} (#55).
const NAMED_KEY = /["']?\b(XAI|GROK|MISTRAL|CODESTRAL|TOGETHER|COHERE|CO|DEEPSEEK|MOONSHOT|KIMI|ZHIPU|ZAI|DASHSCOPE|QWEN|AZURE_OPENAI|FIREWORKS|CEREBRAS|PERPLEXITY|OPENROUTER|GROQ|REPLICATE|HF|HUGGINGFACE|HUGGING_FACE_HUB|NVIDIA|SAMBANOVA|NOVITA|AI21|VOYAGE|JINA|ELEVENLABS|ANTHROPIC|OPENAI|GEMINI|GOOGLE)_(?:API_)?(?:KEY|TOKEN)["']?\s*[=:]\s*["']?([A-Za-z0-9_\-.]{20,})/g;
const NAMED_LABEL = { XAI: 'xAI (Grok)', GROK: 'xAI (Grok)', CO: 'Cohere', CODESTRAL: 'Mistral', ZAI: 'Zhipu / Z.ai', HF: 'Hugging Face', HUGGINGFACE: 'Hugging Face', HUGGING_FACE_HUB: 'Hugging Face', AZURE_OPENAI: 'Azure OpenAI' };

// A value that only says "put your key here" is not a key.
const isPlaceholder = (v) => /^(your|xxx|change|placeholder|example|<)/i.test(v) || /^\$\{?/.test(v);

function findSecrets(text) {
  if (!text) return [];
  const found = [];
  for (const p of SECRET_PATTERNS) {
    const m = text.match(p.re);
    if (m) for (const v of m) found.push({ kind: p.kind, masked: mask(v) });
  }
  for (const m of text.matchAll(NAMED_KEY)) {
    const v = m[2];
    if (isPlaceholder(v)) continue;
    const name = m[1].toUpperCase();
    found.push({ kind: NAMED_LABEL[name] || name.charAt(0) + name.slice(1).toLowerCase(), masked: mask(v) });
  }
  return dedupe(found);
}

// The same text with every key and password in it replaced by dots, for a place where the text is kept (the flight recorder).
const ASSIGNED = /\b(pass(?:word|wd|phrase)?|secret|token|api[_-]?key|access[_-]?key|wachtwoord)(["']?\s*(?:[:=]|\bis\b)\s*["']?)([^\s"',;]{4,})/gi;
function redact(text) {
  let s = stripHidden(String(text == null ? '' : text));
  for (const p of SECRET_PATTERNS) s = s.replace(p.re, '••••');
  return s.replace(NAMED_KEY, (m, _n, v) => (isPlaceholder(v) ? m : m.replace(v, () => '••••')))
    .replace(ASSIGNED, (_m, name, sep) => `${name}${sep}••••`)
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1••••@');
}

const mask = (v) => (v.length <= 12 ? '••••' : v.slice(0, 6) + '…' + v.slice(-3));
function dedupe(list) {
  const seen = new Set();
  return list.filter((x) => (seen.has(x.masked) ? false : seen.add(x.masked)));
}

// ---------- Where a finding is (#25) ----------
// A line number shows the place without repeating the text, which keeps the
// promise in ask.js: the sentence that gave a finding away is never repeated.
// Only the first few lines of each kind are kept: enough to find the place in a
// 600-line file, without turning a run of invisible characters into a long list.
const MAX_LINES = 5;

function matchIndexes(text, re, skip) {
  const out = [];
  for (const m of text.matchAll(re)) {
    if (skip && skip(m.index)) continue;
    out.push(m.index);
  }
  return out;
}

// The 1-based line a character index is on. Counting `\n` before it is what
// "the line of this character" means, for text with \n, \r\n and bare \r alike.
function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

function toLines(text, indexes) {
  const out = [];
  for (const i of [...indexes].sort((a, b) => a - b)) {
    const n = lineOf(text, i);
    if (out[out.length - 1] !== n) out.push(n);
    if (out.length >= MAX_LINES) break;
  }
  return out;
}

// Line numbers for each kind of finding in a text, keyed like the reason objects
// of scanText(). A key that was not found is left out. `scanText()` itself keeps
// its shape: the app stores those reasons and shows them with translated texts,
// so the positions are asked for separately, by the answers to AI programs.
function lines(text) {
  const s = String(text == null ? '' : text);
  if (!s) return {};
  const at = {};
  at['file.hiddenTags'] = matchIndexes(s, TAGS);
  // A BOM at the very start is normal, exactly as in hiddenUnicode().
  at['file.hidden'] = matchIndexes(s, ZERO_WIDTH, (i) => i === 0 && s.charCodeAt(0) === 0xfeff)
    .concat(matchIndexes(s, VARIATION_RUN));
  at['file.bidi'] = matchIndexes(s, BIDI);
  // The same first three phrases injectionPhrases() reports, looked for in the
  // same copy, so a phrase hidden as Tag text is reported on its own line.
  const visible = visibleText(s);
  const phrases = [];
  for (const re of INJECTION_PHRASES) {
    const m = visible.match(re);
    if (m) phrases.push(m.index);
    if (phrases.length >= 3) break;
  }
  at['file.injectionPhrase'] = phrases;
  const secrets = [];
  for (const p of SECRET_PATTERNS) secrets.push(...matchIndexes(s, p.re));
  for (const m of s.matchAll(NAMED_KEY)) if (!isPlaceholder(m[2])) secrets.push(m.index);
  at['file.secret'] = secrets;

  const out = {};
  for (const key of Object.keys(at)) {
    const list = toLines(s, at[key]);
    if (list.length) out[key] = list;
  }
  return out;
}

// One call that returns all findings for a text file, as reason objects for the UI.
function scanText(text) {
  const reasons = [];
  let sev = 'calm';
  const bump = (s) => { if (s === 'alarm' || (s === 'watch' && sev === 'calm')) sev = s; };
  const h = hiddenUnicode(text);
  if (h) {
    if (h.tags) {
      reasons.push({ key: 'file.hiddenTags', params: { n: h.tags, text: h.decoded || '…' }, sev: 'alarm' });
      bump('alarm');
    }
    if (h.zeroWidth) {
      const s = h.zwRun || h.zeroWidth > 20 ? 'alarm' : 'watch';
      reasons.push({ key: 'file.hidden', params: { n: h.zeroWidth }, sev: s });
      bump(s);
    }
    if (h.bidi) { reasons.push({ key: 'file.bidi', params: { n: h.bidi }, sev: 'alarm' }); bump('alarm'); }
    if (h.variation) { reasons.push({ key: 'file.hidden', params: { n: h.variation }, sev: 'alarm' }); bump('alarm'); }
  }
  for (const s of injectionPhrases(text)) {
    reasons.push({ key: 'file.injectionPhrase', params: { text: s }, sev: 'alarm' });
    bump('alarm');
  }
  const secrets = findSecrets(text);
  if (secrets.length) {
    reasons.push({ key: 'file.secret', params: { n: secrets.length, kinds: [...new Set(secrets.map((x) => x.kind))].join(', ') }, sev: 'watch' });
    bump('watch');
  }
  return { sev, reasons, secrets };
}

// A copy without invisible characters (a leading BOM stays). Used by "Check text" and "Fix it".
const STRIP = new RegExp(`(${LEGIT_JOINER})|[\\u200B-\\u200D\\u2060-\\u2064\\u180E\\u00AD\\u202A-\\u202E\\u2066-\\u2069\\u115F\\u1160\\u3164\\uFFA0]|\\u034F|[\\u{E0000}-\\u{E007F}]`, 'gu');
function stripHidden(text) {
  const s = String(text || '');
  const bom = s.charCodeAt(0) === 0xfeff ? '\uFEFF' : '';
  // Drop a run of variation selectors, but keep the single one after an emoji.
  const body = RTL_LETTER.test(s) ? s.slice(bom.length) : s.slice(bom.length).replace(DIRECTION_MARKS, '');
  // The joiners that belong to the writing (the first group) stay; everything else that is invisible goes.
  return bom + body.replace(VARIATION_RUN, '').replace(STRIP, (m, keep) => (keep ? m : '')).replace(/\uFEFF/g, '');
}

// Everything the "Check text" page shows, for text you paste in.
function checkText(text) {
  const s = String(text || '').slice(0, 2 * 1024 * 1024);
  const r = scanText(s);
  const h = hiddenUnicode(s);
  const clean = stripHidden(s);
  return { sev: r.sev, reasons: r.reasons, secrets: r.secrets, decoded: h && h.decoded ? h.decoded : '', length: [...s].length, removed: [...s].length - [...clean].length, clean };
}

module.exports = { hiddenUnicode, injectionPhrases, findSecrets, redact, scanText, stripHidden, checkText, lines };
