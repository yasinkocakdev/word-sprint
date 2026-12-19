// Checks web/data/words.json: schema, one "___" per sentence, full-sentence usage examples.
// Also checks every entry matches the right line of data/kelime-listesi.txt (reversed order).
// Run: node tests/validate-data.js [path-to-words.json]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const wordsPath = process.argv[2] || here('../web/data/words.json');
const listPath = here('../data/kelime-listesi.txt');

const errors = [];
const warnings = [];
const err = (id, msg) => errors.push(`${id}: ${msg}`);
const warn = (id, msg) => warnings.push(`${id}: ${msg}`);

const isText = (s) => typeof s === 'string' && s.trim() !== '';
const slug = (s) => s.toLowerCase().replace(/ /g, '-').replace(/[^a-z0-9-]/g, '');

function loadReversedList() {
  const lines = readFileSync(listPath, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.reverse();
}

function checkBasics(w, i, list, seen) {
  const id = isText(w.id) ? w.id : `item#${i}`;
  for (const f of ['id', 'word', 'pos', 'meaning']) {
    if (!isText(w[f])) err(id, `field "${f}" must be a non-empty string`);
  }
  if (!Number.isInteger(w.order)) err(id, 'order must be an integer');
  if (w.order !== i + 1) err(id, `order is ${w.order}, expected ${i + 1}`);
  if (seen.has(w.id)) err(id, 'duplicate id');
  seen.add(w.id);
  const line = list[i];
  if (line === undefined) err(id, 'no matching line in the word list');
  else if (w.id !== slug(line)) err(id, `id should be "${slug(line)}" (list line "${line}")`);
  return id;
}

function checkSentences(w, id) {
  if (!Array.isArray(w.sentences) || w.sentences.length < 3) {
    err(id, 'sentences must be an array with at least 3 items');
    return;
  }
  const seenEn = new Set();
  w.sentences.forEach((s, n) => {
    const at = `sentences[${n}]`;
    for (const f of ['en', 'answer', 'tr']) {
      if (!isText(s[f])) err(id, `${at}.${f} must be a non-empty string`);
    }
    if (isText(s.en)) {
      const blanks = s.en.split('___').length - 1;
      if (blanks !== 1) err(id, `${at}.en must contain exactly one "___" (found ${blanks})`);
      if (seenEn.has(s.en)) err(id, `${at}.en is a duplicate sentence`);
      seenEn.add(s.en);
    }
  });
}

function checkUsage(w, id) {
  if (!Array.isArray(w.usage) || w.usage.length < 1) {
    err(id, 'usage must be an array with at least 1 item');
    return;
  }
  if (w.usage.length < 2) warn(id, 'fewer than 2 usage items');
  w.usage.forEach((u, n) => {
    const at = `usage[${n}]`;
    for (const f of ['pattern', 'en', 'tr']) {
      if (!isText(u[f])) err(id, `${at}.${f} must be a non-empty string`);
    }
    for (const f of ['en', 'tr']) {
      if (isText(u[f]) && /…|\.\.\./.test(u[f])) err(id, `${at}.${f} must not contain "…" or "..."`);
    }
    if (isText(u.en) && /\b(sth|sb)\b/.test(u.en)) err(id, `${at}.en must not contain sth/sb`);
    if (isText(u.tr) && /\b(sth|sb)\b/.test(u.tr)) err(id, `${at}.tr must not contain sth/sb`);
  });
}

function checkVerb(w, id) {
  const v = w.verb;
  if (v === null) return;
  if (typeof v !== 'object' || v === undefined) {
    err(id, 'verb must be null or an object');
    return;
  }
  for (const f of ['v1', 'v2', 'v3', 'meaning']) {
    if (!isText(v[f])) err(id, `verb.${f} must be a non-empty string`);
  }
  if (typeof v.related !== 'boolean') err(id, 'verb.related must be true or false');
}

function checkFamily(w, id) {
  if (!Array.isArray(w.family) || w.family.length < 1) {
    err(id, 'family must be a non-empty array');
    return;
  }
  w.family.forEach((f, n) => {
    if (!isText(f.word) || !isText(f.tr)) err(id, `family[${n}] needs string word and tr`);
  });
}

function checkCheckFlag(w, id) {
  if ('check' in w && w.check !== true) err(id, '"check" must be true when present');
}

function warnAnswers(w, id) {
  if (!Array.isArray(w.sentences)) return;
  const forms = [w.word];
  if (w.verb) forms.push(w.verb.v1, w.verb.v2, w.verb.v3);
  const prefixes = forms.filter(isText).flatMap((f) => f.toLowerCase().split(/[ /]/)).map((f) => f.slice(0, 3));
  w.sentences.forEach((s, n) => {
    if (!isText(s.answer)) return;
    // Compare word by word, so phrases like "a cash point" are matched too.
    const answerPrefixes = s.answer.toLowerCase().split(/[ /]/).map((f) => f.slice(0, 3));
    if (!answerPrefixes.some((a) => prefixes.includes(a))) warn(id, `sentences[${n}].answer "${s.answer}" does not look like "${w.word}"`);
  });
}

function validateAll(data) {
  if (!Array.isArray(data)) {
    errors.push('top level: words.json must be an array');
    return;
  }
  const list = loadReversedList();
  const seen = new Set();
  data.forEach((w, i) => {
    if (typeof w !== 'object' || w === null) {
      errors.push(`item#${i}: must be an object`);
      return;
    }
    const id = checkBasics(w, i, list, seen);
    checkSentences(w, id);
    checkUsage(w, id);
    checkVerb(w, id);
    checkFamily(w, id);
    checkCheckFlag(w, id);
    warnAnswers(w, id);
  });
}

function main() {
  let data;
  try {
    data = JSON.parse(readFileSync(wordsPath, 'utf8'));
  } catch (e) {
    console.error(`ERROR: cannot read ${wordsPath}: ${e.message}`);
    process.exit(1);
  }
  validateAll(data);
  const checked = Array.isArray(data) ? data.filter((w) => w && w.check === true).map((w) => w.id) : [];
  warnings.forEach((m) => console.log(`warning: ${m}`));
  errors.forEach((m) => console.log(`ERROR: ${m}`));
  if (checked.length) console.log(`check:true ids: ${checked.join(', ')}`);
  if (errors.length) {
    console.log(`FAILED: ${errors.length} error(s), ${warnings.length} warning(s)`);
    process.exit(1);
  }
  console.log(`OK: ${data.length} words valid (${warnings.length} warnings, ${checked.length} marked check)`);
}

main();
