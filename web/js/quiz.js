// Question types (A-G), choosing questions for a lesson, and keeping count of its answers.
// No DOM and no storage here: app.js draws the questions this file builds.

import { LESSON_SIZE, RIGHT, WRONG } from './srs.js';
import { normalize } from './answers.js';

const TAGS = {
  A: 'Boşluğu doldur',
  B: 'Kelimeyi yaz',
  C: 'Anlamını seç',
  D: 'İngilizcesini seç',
  E: 'Dinle ve yaz',
  F: 'Fiil hali',
  G: 'Eşleştir',
};
const MATCH_AFTER = 5; // the match round comes after 5 normal questions
const MAX_RETRIES = 2;
const MIN_WORDS_FOR_MATCH = 6;

// ---------- small helpers ----------

// Fisher-Yates shuffle. Returns a NEW array.
export function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickRandom(array) {
  return array[Math.floor(Math.random() * array.length)];
}

// For choice questions: did the learner tap the right option text?
export function isChoiceCorrect(question, optionText) {
  return normalize(optionText) === normalize(question.answer);
}

// ---------- which question types a word can get ----------

// opts = { tts: boolean }. Returns a list like ['A', 'C', 'D'].
export function eligibleTypes(word, box, opts) {
  const types = [];
  if (box <= 2) types.push('A');
  if (box >= 2) types.push('B');
  if (box <= 1) types.push('C');
  if (box <= 2) types.push('D');
  if (box >= 2 && opts.tts) types.push('E');
  if (box >= 3 && word.verb) types.push('F');
  return types;
}

// Every type that makes sense for this word (ignores the box). Used for retries.
function allFittingTypes(word, opts) {
  const types = ['A', 'B', 'C', 'D'];
  if (opts.tts) types.push('E');
  if (word.verb) types.push('F');
  return types;
}

// ---------- building one question ----------

function firstToken(pos) {
  return pos.split(/[ /(]/)[0];
}

// Other words, same part of speech first, then the rest (each group shuffled).
function distractorCandidates(word, allWords) {
  const others = allWords.filter((w) => w.id !== word.id);
  const samePos = others.filter((w) => firstToken(w.pos) === firstToken(word.pos));
  const rest = others.filter((w) => firstToken(w.pos) !== firstToken(word.pos));
  return [...shuffle(samePos), ...shuffle(rest)];
}

// Builds 4 shuffled options. makeOption(word) -> { text, gloss } for any word.
function buildOptions(word, allWords, correct, makeOption) {
  const seen = new Set([normalize(correct.text)]);
  const options = [correct];
  for (const candidate of distractorCandidates(word, allWords)) {
    if (options.length === 4) break;
    const option = makeOption(candidate);
    if (seen.has(normalize(option.text))) continue;
    seen.add(normalize(option.text));
    options.push(option);
  }
  return shuffle(options);
}

function sameMeaning(a, b) {
  return normalize(a) === normalize(b);
}

// "yani, bu yüzden (resmî)" -> ['yani', 'bu yüzden']
function meaningParts(meaning) {
  return meaning.replace(/\([^)]*\)/g, '').split(/[,;/]/).map(normalize).filter(Boolean);
}

// Words that share a meaning (thus / therefore) would both be right, so one can't be a wrong option.
function withoutSynonyms(word, allWords) {
  const mine = new Set(meaningParts(word.meaning));
  return allWords.filter((w) => !meaningParts(w.meaning).some((part) => mine.has(part)));
}

// Number of equal letters at the end of two strings (max 2).
function sharedEnding(a, b) {
  if (a.slice(-2) === b.slice(-2)) return 2;
  if (a.slice(-1) === b.slice(-1)) return 1;
  return 0;
}

// Which of a word's sentence answers looks most like the correct answer?
function answerLikeThis(candidate, correctAnswer) {
  const answers = candidate.sentences.map((s) => s.answer.toLowerCase());
  let best = answers[0];
  let bestScore = sharedEnding(best, correctAnswer);
  for (const a of answers) {
    const score = sharedEnding(a, correctAnswer);
    if (score > bestScore) {
      best = a;
      bestScore = score;
    }
  }
  return best;
}

// 'bring' -> 'b _ _ _ _ (5 harf)'. Multi-word answers get one group per word.
function makeHint(answer) {
  const words = answer.split(/\s+/);
  const groups = words.map((w) => [w[0], ...Array(w.length - 1).fill('_')].join(' '));
  const counts = words.map((w) => w.length).join(' + ');
  return `${groups.join('   ')} (${counts} harf)`;
}

// A question with every field present; each builder only fills what it needs.
function baseQuestion(type, word, sentenceIndex) {
  return {
    type,
    tag: TAGS[type],
    word,
    sentenceIndex,
    sentence: word ? word.sentences[sentenceIndex] : null,
    prompt: '',
    answer: '',
    input: 'text',
    options: null,
    hint: null,
    speak: null,
    pairs: null,
  };
}

function buildTypeA(word, sentenceIndex, allWords) {
  const q = baseQuestion('A', word, sentenceIndex);
  const answer = q.sentence.answer.toLowerCase();
  q.prompt = q.sentence.en;
  q.answer = q.sentence.answer;
  q.input = 'choice';
  const correct = { text: answer, gloss: word.meaning };
  const makeOption = (w) => ({ text: answerLikeThis(w, answer), gloss: w.meaning });
  q.options = buildOptions(word, withoutSynonyms(word, allWords), correct, makeOption);
  return q;
}

function buildTypeB(word, sentenceIndex) {
  const q = baseQuestion('B', word, sentenceIndex);
  q.prompt = q.sentence.en;
  q.answer = q.sentence.answer;
  q.hint = makeHint(q.answer);
  return q;
}

function buildTypeC(word, sentenceIndex, allWords) {
  const q = baseQuestion('C', word, sentenceIndex);
  q.prompt = word.word;
  q.answer = word.meaning;
  q.input = 'choice';
  const correct = { text: word.meaning, gloss: word.word };
  const makeOption = (w) => ({ text: w.meaning, gloss: w.word });
  q.options = buildOptions(word, withoutSynonyms(word, allWords), correct, makeOption);
  return q;
}

function buildTypeD(word, sentenceIndex, allWords) {
  const q = baseQuestion('D', word, sentenceIndex);
  q.prompt = word.meaning;
  q.answer = word.word;
  q.input = 'choice';
  const correct = { text: word.word.toLowerCase(), gloss: word.meaning };
  const makeOption = (w) => ({ text: w.word.toLowerCase(), gloss: w.meaning });
  q.options = buildOptions(word, withoutSynonyms(word, allWords), correct, makeOption);
  return q;
}

function buildTypeE(word, sentenceIndex) {
  const q = baseQuestion('E', word, sentenceIndex);
  q.prompt = q.sentence.en;
  q.answer = q.sentence.answer;
  q.speak = q.sentence.en.replace('___', q.sentence.answer);
  return q;
}

function buildTypeF(word, sentenceIndex) {
  const q = baseQuestion('F', word, sentenceIndex);
  const verb = word.verb;
  const form = pickRandom([2, 3]);
  q.answer = form === 2 ? verb.v2 : verb.v3;
  const start = verb.related ? `İlgili fiil: ${verb.v1} (${verb.meaning})` : verb.v1;
  q.prompt = `${start} → ${form}. hali?`;
  return q;
}

const BUILDERS = { A: buildTypeA, B: buildTypeB, C: buildTypeC, D: buildTypeD, E: buildTypeE, F: buildTypeF };

export function buildQuestion(type, word, sentenceIndex, allWords) {
  return BUILDERS[type](word, sentenceIndex, allWords);
}

// Type G: match 5 English words with their Turkish meanings.
export function buildMatchQuestion(words) {
  const q = baseQuestion('G', null, null);
  q.input = 'match';
  q.prompt = 'Kelimeleri anlamlarıyla eşleştir';
  q.pairs = words.map((w) => ({ id: w.id, en: w.word, tr: w.meaning }));
  return q;
}

// Is the tapped meaning right for the tapped word? Synonyms share one meaning, so either tile counts.
export function isMatchPair(pairs, enId, trId) {
  const meaningOf = (id) => pairs.find((p) => p.id === id).tr;
  return sameMeaning(meaningOf(enId), meaningOf(trId));
}

// ---------- a lesson ----------

// A lesson with 6+ words uses only 9 of them, because slot 6 is the match round.
export function createLesson(words, practice) {
  const hasMatch = words.length >= MIN_WORDS_FOR_MATCH;
  const kept = hasMatch ? words.slice(0, LESSON_SIZE - 1) : words.slice(0, LESSON_SIZE);
  return {
    queue: kept.map((word) => ({ word, retry: 0 })),
    used: {},
    asked: 0,
    slots: LESSON_SIZE,
    total: kept.length + (hasMatch ? 1 : 0),
    firstTry: { right: 0, wrong: 0, unknown: 0 }, // how each question ended the first time it was asked
    answered: 0,
    combo: 0,
    practice: !!practice,
    hasMatch,
    matchDone: false,
    noAudio: false,
    firstFive: [],
    missed: [], // { word, outcome } of each word not answered right the first time
  };
}

function usedFor(lesson, id) {
  if (!lesson.used[id]) lesson.used[id] = { types: [], sentences: [] };
  return lesson.used[id];
}

function without(list, banned) {
  return list.filter((x) => !banned.includes(x));
}

// Best type first; if all are used up, fall back step by step (never crashes).
function chooseType(word, box, ctx, usedTypes) {
  const eligible = eligibleTypes(word, box, ctx);
  const steps = [without(eligible, usedTypes), without(allFittingTypes(word, ctx), usedTypes), eligible];
  const choices = steps.find((list) => list.length > 0);
  return pickRandom(choices);
}

function chooseSentence(word, usedSentences) {
  const indexes = word.sentences.map((_, i) => i);
  const fresh = without(indexes, usedSentences);
  return pickRandom(fresh.length > 0 ? fresh : indexes);
}

function matchIsNext(lesson) {
  return lesson.hasMatch && !lesson.matchDone && lesson.asked === MATCH_AFTER;
}

// Next question, or null when the lesson is over.
// ctx = { tts: boolean, getBox: (id) => number }
export function nextQuestion(lesson, allWords, ctx) {
  if (matchIsNext(lesson)) {
    lesson.asked++;
    return buildMatchQuestion(lesson.firstFive);
  }
  const item = lesson.queue.shift();
  if (!item) return null;
  const word = item.word;
  const used = usedFor(lesson, word.id);
  const type = chooseType(word, ctx.getBox(word.id), { tts: ctx.tts && !lesson.noAudio }, used.types);
  const sentenceIndex = chooseSentence(word, used.sentences);
  used.types.push(type);
  used.sentences.push(sentenceIndex);
  if (lesson.asked < MATCH_AFTER) lesson.firstFive.push(word);
  lesson.asked++;
  return buildQuestion(type, word, sentenceIndex, allWords);
}

// "Şu an dinleyemiyorum": the same sentence as a typing question, and no more listening in this lesson.
export function replaceListening(lesson, question) {
  lesson.noAudio = true;
  usedFor(lesson, question.word.id).types.push('B');
  return buildTypeB(question.word, question.sentenceIndex);
}

// Call after every answer. A wrong or unknown word goes to the end of the queue
// (at most MAX_RETRIES times). Returns { requeued }.
export function recordAnswer(lesson, question, outcome) {
  lesson.answered++;
  // "Bilmiyorum" leaves the combo as it is: saying so should not cost more than a lucky guess.
  if (outcome === RIGHT) lesson.combo++;
  else if (outcome === WRONG) lesson.combo = 0;

  if (question.type === 'G') {
    lesson.matchDone = true;
    lesson.firstTry[outcome]++;
    return { requeued: false };
  }
  const timesAsked = usedFor(lesson, question.word.id).sentences.length;
  if (timesAsked === 1) {
    lesson.firstTry[outcome]++;
    if (outcome !== RIGHT) lesson.missed.push({ word: question.word, outcome });
  }
  if (outcome === RIGHT || timesAsked > MAX_RETRIES) return { requeued: false };
  lesson.queue.push({ word: question.word, retry: timesAsked });
  return { requeued: true };
}

// Share of right answers among the questions the learner tried to answer, 0..100.
// null when every question was "Bilmiyorum": there is nothing to measure.
export function triedAccuracy({ right, wrong }) {
  const tried = right + wrong;
  return tried === 0 ? null : Math.round((right / tried) * 100);
}

// 0..1 for the progress bar.
export function lessonProgress(lesson) {
  const matchPending = lesson.hasMatch && !lesson.matchDone ? 1 : 0;
  const all = lesson.answered + lesson.queue.length + matchPending;
  return all === 0 ? 1 : lesson.answered / all;
}
