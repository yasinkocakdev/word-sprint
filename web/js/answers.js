// Compares what the learner typed with the right answer. No DOM and no storage here.

// Makes two typings of the same answer equal: case, spaces, curly apostrophes, a full stop added
// by the phone keyboard, and the Turkish ı/İ that a Turkish keyboard writes instead of i.
export function normalize(s) {
  return String(s)
    .replace(/[’‘]/g, "'")
    .replace(/[ıİ]/g, 'i')
    .toLowerCase()
    .replace(/[.!?]+\s*$/, '')
    .trim()
    .replace(/\s+/g, ' ');
}

// For the search box: "IŞIK", "ışık" and "isik" all find the same words.
export function searchKey(s) {
  return String(s)
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// Each rule turns an American word into its British spelling (or returns the same word).
const BRITISH_RULES = [
  // organize -> organise, realization -> realisation (needs 3+ letters before "iz")
  (w) => w.replace(/^(\w{3,})iz(e|ed|es|ing|ation|ations)$/, '$1is$2'),
  // analyze -> analyse
  (w) => w.replace(/yz(e|ed|es|ing)$/, 'ys$1'),
  // color -> colour (only words of 5+ letters, so "for" never becomes "four")
  (w) => (w.length >= 5 ? w.replace(/or(s|ed)?$/, 'our$1') : w),
  // center -> centre, fiber -> fibre (a short list, so "better" stays "better")
  (w) => w.replace(/^(cen|me|thea|li)ter(s|ed)?$/, '$1tre$2').replace(/^(fi)ber(s)?$/, '$1bre$2'),
  // license -> licence, defense -> defence
  (w) => w.replace(/^(licen|defen|offen|preten)se(s|d)?$/, '$1ce$2'),
  // traveled -> travelled (a short list of common verbs that double the l)
  (w) => w.replace(/^(travel|cancel|label|model|level|signal|fuel|counsel)(ed|ing|er|ers)$/, '$1l$2'),
  // gray -> grey
  (w) => w.replace(/^gray/, 'grey'),
];

// All accepted spellings of ONE word (the word itself + British versions).
function wordVariants(word) {
  const variants = new Set([word]);
  for (const rule of BRITISH_RULES) {
    for (const v of [...variants]) variants.add(rule(v));
  }
  return [...variants];
}

// All accepted spellings of a phrase: every word can be American or British.
function phraseVariants(phrase) {
  let results = [''];
  for (const word of phrase.split(' ')) {
    const next = [];
    for (const start of results) {
      for (const v of wordVariants(word)) next.push(start ? `${start} ${v}` : v);
    }
    results = next;
  }
  return results;
}

// Set of normalized spellings accepted for an answer. "a/b" means a or b.
export function acceptedSpellings(answer) {
  const accepted = new Set();
  for (const alternative of String(answer).split('/')) {
    const clean = normalize(alternative);
    if (clean) phraseVariants(clean).forEach((v) => accepted.add(v));
  }
  return accepted;
}

export function isCorrectAnswer(input, answer) {
  return acceptedSpellings(answer).has(normalize(input));
}

// True when one letter is missing, extra or different, or two neighbours are swapped.
function oneSlipApart(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  const swapped = a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  return swapped || a.slice(i + 1) === b.slice(i + 1);
}

// Wrong, but only by one slip. Short words are left out: "cat" and "cut" are different words.
export function isCloseMiss(input, answer) {
  const typed = normalize(input);
  return typed.length >= 4 && [...acceptedSpellings(answer)].some((right) => oneSlipApart(typed, right));
}
