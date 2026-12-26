// Tests for srs.js, quiz.js and storage.js (parseImported). Run: node tests/run.js
// Uses a small fake word list, so it does not depend on web/data/words.json.

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as srs from '../web/js/srs.js';
import * as quiz from '../web/js/quiz.js';
import * as answers from '../web/js/answers.js';
import { pickVoice } from '../web/js/speech.js';
import * as storage from '../web/js/storage.js';

let failed = 0;
let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`✓ ${name}`);
  } catch (error) {
    failed++;
    console.log(`✗ ${name}\n    ${error.message}`);
  }
}

// ---------- fixture: 12 fake words in the words.json shape ----------

function makeWord(order, id, pos, meaning, answers, verb) {
  return {
    id,
    order,
    word: id,
    pos,
    meaning,
    sentences: answers.map((a, i) => ({ en: `Sentence ${i} with ___ here.`, answer: a, tr: `Cümle ${i}` })),
    usage: [{ pattern: id, en: `I use ${id}.`, tr: 'Kullanırım.' }],
    verb,
    family: [{ word: '—', tr: 'not' }],
  };
}

const WORDS = [
  makeWord(1, 'bring', 'fiil', 'getirmek', ['bring', 'brings', 'brought'], { v1: 'bring', v2: 'brought', v3: 'brought', meaning: 'getirmek', related: false }),
  makeWord(2, 'direction', 'isim', 'yön', ['direction', 'directions', 'direction'], { v1: 'direct', v2: 'directed', v3: 'directed', meaning: 'yönlendirmek', related: true }),
  makeWord(3, 'get', 'fiil', 'almak', ['get', 'gets', 'got'], { v1: 'get', v2: 'got', v3: 'got/gotten', meaning: 'almak', related: false }),
  makeWord(4, 'table', 'isim', 'masa', ['table', 'tables', 'table']),
  makeWord(5, 'happy', 'sıfat', 'mutlu', ['happy', 'Happy', 'happy']),
  makeWord(6, 'slowly', 'zarf', 'yavaşça', ['slowly', 'slowly', 'slowly']),
  makeWord(7, 'run', 'fiil', 'koşmak', ['run', 'runs', 'ran'], { v1: 'run', v2: 'ran', v3: 'run', meaning: 'koşmak', related: false }),
  makeWord(8, 'book', 'isim', 'kitap', ['book', 'books', 'book']),
  makeWord(9, 'inside a place', 'kalıp', 'bir yerin içinde', ['inside a place', 'inside a place', 'inside a place']),
  makeWord(10, 'big', 'sıfat', 'büyük', ['big', 'bigger', 'biggest']),
  makeWord(11, 'door', 'isim', 'kapı', ['door', 'doors', 'door']),
  makeWord(12, 'quickly', 'zarf', 'çabucak', ['quickly', 'quickly', 'quickly']),
];

// ---------- srs: dates ----------

test('todayStr gives YYYY-MM-DD in local time', () => {
  assert.equal(srs.todayStr(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
  assert.match(srs.todayStr(), /^\d{4}-\d{2}-\d{2}$/);
});

test('addDays crosses month end, year end and leap day', () => {
  assert.equal(srs.addDays('2026-01-31', 1), '2026-02-01');
  assert.equal(srs.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(srs.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(srs.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(srs.addDays('2026-05-10', 0), '2026-05-10');
  assert.equal(srs.addDays('2026-05-10', 30), '2026-06-09');
});

test('addDays is safe around daylight saving dates', () => {
  assert.equal(srs.addDays('2026-03-29', 1), '2026-03-30');
  assert.equal(srs.addDays('2026-10-25', 1), '2026-10-26');
  assert.equal(srs.addDays('2026-03-08', 1), '2026-03-09');
  assert.equal(srs.addDays('2026-11-01', 1), '2026-11-02');
});

// ---------- srs: review ----------

test('review: new word answered correctly -> box 1, due tomorrow', () => {
  const card = srs.review(undefined, srs.RIGHT, '2026-05-10');
  assert.deepEqual(card, { box: 1, due: '2026-05-11', right: 1, wrong: 0, unknown: 0 });
});

test('review: box climbs through the intervals', () => {
  let card = undefined;
  const dueDays = [];
  for (let i = 0; i < 5; i++) {
    card = srs.review(card, srs.RIGHT, '2026-05-10');
    dueDays.push(card.due);
  }
  assert.deepEqual(dueDays, ['2026-05-11', '2026-05-13', '2026-05-17', '2026-05-24', '2026-06-09']);
  assert.equal(card.box, 5);
});

test('review: box 5 stays 5 and waits 30 days', () => {
  const card = srs.review({ box: 5, due: '2026-05-10', right: 9, wrong: 1 }, srs.RIGHT, '2026-05-10');
  assert.equal(card.box, 5);
  assert.equal(card.due, '2026-06-09');
  assert.equal(card.right, 10);
});

test('review: wrong answer -> box 0, due today', () => {
  const card = srs.review({ box: 4, due: '2026-05-10', right: 3, wrong: 0 }, srs.WRONG, '2026-05-12');
  assert.deepEqual(card, { box: 0, due: '2026-05-12', right: 3, wrong: 1, unknown: 0 });
});

test('review: new word answered wrong starts at box 0', () => {
  assert.deepEqual(srs.review(undefined, srs.WRONG, '2026-05-10'), { box: 0, due: '2026-05-10', right: 0, wrong: 1, unknown: 0 });
});

test('review does not change its input', () => {
  const card = { box: 2, due: '2026-05-10', right: 1, wrong: 1 };
  const copy = { ...card };
  srs.review(card, srs.RIGHT, '2026-05-10');
  srs.review(card, srs.WRONG, '2026-05-10');
  assert.deepEqual(card, copy);
});

// ---------- srs: small helpers ----------

test('isDue and isLearned', () => {
  assert.equal(srs.isDue(undefined, '2026-05-10'), false);
  assert.equal(srs.isDue({ box: 1, due: '2026-05-10' }, '2026-05-10'), true);
  assert.equal(srs.isDue({ box: 1, due: '2026-05-09' }, '2026-05-10'), true);
  assert.equal(srs.isDue({ box: 1, due: '2026-05-11' }, '2026-05-10'), false);
  assert.equal(srs.isLearned(undefined), false);
  assert.equal(srs.isLearned({ box: 2 }), false);
  assert.equal(srs.isLearned({ box: 3 }), true);
});

test('newWordsLeft and countNewWord reset on a new day', () => {
  let stats = { newDay: '2026-05-10', newCount: 28 };
  assert.equal(srs.newWordsLeft(stats, '2026-05-10', 30), 2);
  assert.equal(srs.newWordsLeft({ newDay: '2026-05-10', newCount: 40 }, '2026-05-10', 30), 0);
  assert.equal(srs.newWordsLeft(stats, '2026-05-11', 30), 30);
  stats = srs.countNewWord(stats, '2026-05-10');
  assert.equal(stats.newCount, 29);
  const next = srs.countNewWord(stats, '2026-05-11');
  assert.deepEqual([next.newDay, next.newCount], ['2026-05-11', 1]);
  assert.equal(stats.newCount, 29); // input not changed
});

test('updateStreak: same day, next day, gap', () => {
  const base = { xp: 5, streak: 3, lastDay: '2026-05-10' };
  assert.deepEqual(srs.updateStreak(base, '2026-05-10'), base);
  assert.deepEqual(srs.updateStreak(base, '2026-05-11'), { xp: 5, streak: 4, lastDay: '2026-05-11' });
  assert.deepEqual(srs.updateStreak(base, '2026-05-13'), { xp: 5, streak: 1, lastDay: '2026-05-13' });
  assert.equal(srs.updateStreak({ streak: 0, lastDay: '' }, '2026-05-10').streak, 1);
  assert.equal(srs.updateStreak({ streak: 2, lastDay: '2026-12-31' }, '2027-01-01').streak, 3);
});

test('currentStreak is 0 after a missed day', () => {
  const stats = { streak: 4, lastDay: '2026-05-10' };
  assert.equal(srs.currentStreak(stats, '2026-05-10'), 4);
  assert.equal(srs.currentStreak(stats, '2026-05-11'), 4);
  assert.equal(srs.currentStreak(stats, '2026-05-12'), 0);
  assert.equal(srs.currentStreak({ streak: 0, lastDay: '' }, '2026-05-12'), 0);
});

test('xpForAnswer: 10, +5 from combo 3, 0 when wrong', () => {
  assert.equal(srs.xpForAnswer(srs.RIGHT, 1), 10);
  assert.equal(srs.xpForAnswer(srs.RIGHT, 2), 10);
  assert.equal(srs.xpForAnswer(srs.RIGHT, 3), 15);
  assert.equal(srs.xpForAnswer(srs.RIGHT, 7), 15);
  assert.equal(srs.xpForAnswer(srs.WRONG, 5), 0);
});

// ---------- srs: pickLessonWords ----------

test('pickLessonWords: due words come first, oldest due first', () => {
  const progress = {
    book: { box: 1, due: '2026-05-08' },
    table: { box: 1, due: '2026-05-09' },
    run: { box: 1, due: '2026-05-20' }, // not due yet
  };
  const result = srs.pickLessonWords(WORDS, progress, '2026-05-10', 2);
  const ids = result.words.map((w) => w.id);
  assert.deepEqual(ids, ['book', 'table', 'bring', 'direction']);
  assert.equal(result.practice, false);
});

test('pickLessonWords: new words follow `order` and respect newLeft', () => {
  const result = srs.pickLessonWords(WORDS, {}, '2026-05-10', 3);
  assert.deepEqual(result.words.map((w) => w.id), ['bring', 'direction', 'get']);
});

test('pickLessonWords: respects size', () => {
  const result = srs.pickLessonWords(WORDS, {}, '2026-05-10', 30, 4);
  assert.equal(result.words.length, 4);
  const progress = {};
  WORDS.forEach((w) => (progress[w.id] = { box: 0, due: '2026-05-01' }));
  assert.equal(srs.pickLessonWords(WORDS, progress, '2026-05-10', 30, 5).words.length, 5);
});

test('pickLessonWords: practice fallback when nothing is due and no new words', () => {
  const progress = {};
  WORDS.forEach((w) => (progress[w.id] = { box: 2, due: '2026-06-01' }));
  const result = srs.pickLessonWords(WORDS, progress, '2026-05-10', 30);
  assert.equal(result.practice, true);
  assert.equal(result.words.length, srs.LESSON_SIZE);
  assert.equal(new Set(result.words.map((w) => w.id)).size, srs.LESSON_SIZE);
});

test('pickLessonWords: newLeft 0 and nothing due -> practice', () => {
  assert.equal(srs.pickLessonWords(WORDS, {}, '2026-05-10', 0).practice, true);
});

// ---------- quiz: answer checking ----------

test('normalize: trim, lowercase, collapse spaces, curly apostrophe', () => {
  assert.equal(answers.normalize('  Hello   World '), 'hello world');
  assert.equal(answers.normalize('Don’t'), "don't");
});

test('isCorrectAnswer ignores case and surrounding spaces', () => {
  assert.equal(answers.isCorrectAnswer('  BRING ', 'bring'), true);
  assert.equal(answers.isCorrectAnswer('Autonomous', 'autonomous'), true);
  assert.equal(answers.isCorrectAnswer('brings', 'bring'), false);
  assert.equal(answers.isCorrectAnswer('', 'bring'), false);
});

test('British spellings are accepted', () => {
  assert.equal(answers.isCorrectAnswer('organise', 'organize'), true);
  assert.equal(answers.isCorrectAnswer('organised', 'organized'), true);
  assert.equal(answers.isCorrectAnswer('organisation', 'organization'), true);
  assert.equal(answers.isCorrectAnswer('analyse', 'analyze'), true);
  assert.equal(answers.isCorrectAnswer('colour', 'color'), true);
  assert.equal(answers.isCorrectAnswer('behaviour', 'behavior'), true);
  assert.equal(answers.isCorrectAnswer('centre', 'center'), true);
  assert.equal(answers.isCorrectAnswer('fibre', 'fiber'), true);
  assert.equal(answers.isCorrectAnswer('travelled', 'traveled'), true);
  assert.equal(answers.isCorrectAnswer('travelling', 'traveling'), true);
  assert.equal(answers.isCorrectAnswer('licence', 'license'), true);
  assert.equal(answers.isCorrectAnswer('defence', 'defense'), true);
  assert.equal(answers.isCorrectAnswer('grey', 'gray'), true);
});

test('wrong words and near-miss spellings are rejected', () => {
  assert.equal(answers.isCorrectAnswer('four', 'for'), false);
  assert.equal(answers.isCorrectAnswer('door', 'dour'), false);
  assert.equal(answers.isCorrectAnswer('betre', 'better'), false);
  assert.equal(answers.isCorrectAnswer('smilling', 'smiling'), false);
  assert.equal(answers.isCorrectAnswer('sence', 'sense'), false);
  assert.equal(answers.isCorrectAnswer('apple', 'orange'), false);
  assert.equal(answers.isCorrectAnswer('colour', 'colon'), false);
});

test('multi-word answers: extra spaces and British words inside', () => {
  assert.equal(answers.isCorrectAnswer('inside   a place', 'inside a place'), true);
  assert.equal(answers.isCorrectAnswer('  Inside a  Place ', 'inside a place'), true);
  assert.equal(answers.isCorrectAnswer('inside a place', 'inside a places'), false);
  assert.equal(answers.isCorrectAnswer('the colour grey', 'the color gray'), true);
  assert.equal(answers.isCorrectAnswer('the colour gray', 'the color gray'), true);
});

test('"/" alternatives are accepted', () => {
  assert.equal(answers.isCorrectAnswer('got', 'got/gotten'), true);
  assert.equal(answers.isCorrectAnswer('Gotten', 'got/gotten'), true);
  assert.equal(answers.isCorrectAnswer('getten', 'got/gotten'), false);
  assert.equal(answers.isCorrectAnswer('centre', 'center / middle'), true);
});

test('isChoiceCorrect compares normalized text', () => {
  const q = { answer: 'Autonomous' };
  assert.equal(quiz.isChoiceCorrect(q, 'autonomous'), true);
  assert.equal(quiz.isChoiceCorrect(q, 'automatic'), false);
});

// ---------- quiz: eligibleTypes ----------

function sorted(list) {
  return [...list].sort().join('');
}

test('eligibleTypes per box, with and without tts / verb', () => {
  const verb = WORDS[0];
  const noun = WORDS[3];
  assert.equal(sorted(quiz.eligibleTypes(noun, 0, { tts: true })), 'ACD');
  assert.equal(sorted(quiz.eligibleTypes(noun, 1, { tts: true })), 'ACD');
  assert.equal(sorted(quiz.eligibleTypes(noun, 2, { tts: false })), 'ABD');
  assert.equal(sorted(quiz.eligibleTypes(noun, 2, { tts: true })), 'ABDE');
  assert.equal(sorted(quiz.eligibleTypes(noun, 3, { tts: false })), 'B');
  assert.equal(sorted(quiz.eligibleTypes(noun, 3, { tts: true })), 'BE');
  assert.equal(sorted(quiz.eligibleTypes(verb, 3, { tts: true })), 'BEF');
  assert.equal(sorted(quiz.eligibleTypes(verb, 3, { tts: false })), 'BF');
  assert.equal(sorted(quiz.eligibleTypes(verb, 2, { tts: true })), 'ABDE');
  assert.equal(sorted(quiz.eligibleTypes(verb, 5, { tts: false })), 'BF');
});

// ---------- quiz: buildQuestion ----------

function checkOptions(q, answerText) {
  assert.equal(q.options.length, 4);
  const texts = q.options.map((o) => answers.normalize(o.text));
  assert.equal(new Set(texts).size, 4, 'option texts must be unique');
  assert.ok(texts.includes(answers.normalize(answerText)), 'options must contain the answer');
  for (const o of q.options) assert.ok(o.gloss, 'every option needs a gloss');
}

test('buildQuestion A: fill the blank with 4 options', () => {
  const word = WORDS[4]; // answer "Happy" at index 1
  const q = quiz.buildQuestion('A', word, 1, WORDS);
  assert.equal(q.type, 'A');
  assert.equal(q.tag, 'Boşluğu doldur');
  assert.equal(q.input, 'choice');
  assert.equal(q.prompt, word.sentences[1].en);
  assert.equal(q.answer, 'Happy');
  assert.equal(q.sentenceIndex, 1);
  checkOptions(q, 'happy');
  assert.ok(q.options.every((o) => o.text === o.text.toLowerCase()));
  assert.equal(q.options.find((o) => o.text === 'happy').gloss, 'mutlu');
});

test('buildQuestion A: distractors prefer the same part of speech', () => {
  const q = quiz.buildQuestion('A', WORDS[0], 0, WORDS); // verbs: bring, get, run
  const texts = q.options.map((o) => o.text);
  assert.ok(texts.includes('bring'));
  assert.ok(texts.some((t) => ['get', 'gets', 'got', 'run', 'runs', 'ran'].includes(t)));
});

test('buildQuestion B: typed answer with a hint', () => {
  const q = quiz.buildQuestion('B', WORDS[0], 0, WORDS);
  assert.equal(q.type, 'B');
  assert.equal(q.input, 'text');
  assert.equal(q.options, null);
  assert.equal(q.answer, 'bring');
  assert.equal(q.hint, 'b _ _ _ _ (5 harf)');
  const phrase = quiz.buildQuestion('B', WORDS[8], 0, WORDS);
  assert.equal(phrase.hint, 'i _ _ _ _ _   a   p _ _ _ _ (6 + 1 + 5 harf)');
});

test('buildQuestion C: English word to Turkish meaning', () => {
  const q = quiz.buildQuestion('C', WORDS[0], 2, WORDS);
  assert.equal(q.prompt, 'bring');
  assert.equal(q.answer, 'getirmek');
  assert.equal(q.input, 'choice');
  assert.equal(q.sentenceIndex, 2);
  checkOptions(q, 'getirmek');
  assert.equal(q.options.find((o) => o.text === 'getirmek').gloss, 'bring');
});

test('buildQuestion D: Turkish meaning to English word', () => {
  const q = quiz.buildQuestion('D', WORDS[3], 0, WORDS);
  assert.equal(q.prompt, 'masa');
  assert.equal(q.answer, 'table');
  checkOptions(q, 'table');
  assert.equal(q.options.find((o) => o.text === 'table').gloss, 'masa');
});

test('buildQuestion E: listen and type, speak has the blank filled', () => {
  const q = quiz.buildQuestion('E', WORDS[0], 2, WORDS);
  assert.equal(q.input, 'text');
  assert.equal(q.answer, 'brought');
  assert.equal(q.speak, 'Sentence 2 with brought here.');
  assert.equal(q.prompt, 'Sentence 2 with ___ here.');
});

test('buildQuestion F: verb form prompt (own verb and related verb)', () => {
  for (let i = 0; i < 20; i++) {
    const own = quiz.buildQuestion('F', WORDS[6], 0, WORDS); // run / ran / run
    assert.match(own.prompt, /^run → [23]\. hali\?$/);
    assert.equal(own.answer, own.prompt.includes('2.') ? 'ran' : 'run');
    assert.equal(own.input, 'text');
  }
  const related = quiz.buildQuestion('F', WORDS[1], 0, WORDS);
  assert.match(related.prompt, /^İlgili fiil: direct \(yönlendirmek\) → [23]\. hali\?$/);
  assert.equal(related.answer, 'directed');
  const alt = quiz.buildQuestion('F', WORDS[2], 0, WORDS);
  if (alt.prompt.includes('3.')) assert.equal(answers.isCorrectAnswer('gotten', alt.answer), true);
});

test('buildQuestion D: no distractor with the same meaning as the answer', () => {
  const twin = makeWord(13, 'desk', 'isim', 'masa', ['desk', 'desk', 'desk']);
  const words = [...WORDS, twin];
  for (let i = 0; i < 50; i++) {
    const q = quiz.buildQuestion('D', WORDS[3], 0, words);
    assert.ok(!q.options.some((o) => o.text === 'desk'), '"desk" is also a right answer for "masa"');
  }
});

test('buildQuestion A: no distractor with the same meaning as the answer', () => {
  const twin = makeWord(13, 'desk', 'isim', 'masa', ['desk', 'desk', 'desk']);
  const words = [...WORDS, twin];
  for (let i = 0; i < 50; i++) {
    const q = quiz.buildQuestion('A', WORDS[3], 0, words);
    assert.ok(!q.options.some((o) => o.text === 'desk'), '"desk" means the same as "table"');
  }
});

test('isMatchPair: words with the same meaning can swap places', () => {
  const pairs = [
    { id: 'nearly', en: 'nearly', tr: 'neredeyse' },
    { id: 'almost', en: 'almost', tr: 'neredeyse' },
    { id: 'door', en: 'door', tr: 'kapı' },
  ];
  assert.equal(quiz.isMatchPair(pairs, 'nearly', 'nearly'), true);
  assert.equal(quiz.isMatchPair(pairs, 'nearly', 'almost'), true);
  assert.equal(quiz.isMatchPair(pairs, 'nearly', 'door'), false);
});

test('buildMatchQuestion G: 5 pairs', () => {
  const q = quiz.buildMatchQuestion(WORDS.slice(0, 5));
  assert.equal(q.type, 'G');
  assert.equal(q.input, 'match');
  assert.equal(q.word, null);
  assert.equal(q.pairs.length, 5);
  assert.deepEqual(q.pairs[0], { id: 'bring', en: 'bring', tr: 'getirmek' });
});

test('buildQuestion works when fewer than 4 words exist', () => {
  const small = WORDS.slice(0, 3);
  const q = quiz.buildQuestion('C', small[0], 0, small);
  assert.equal(q.options.length, 3);
});

test('shuffle returns a new array with the same items', () => {
  const input = [1, 2, 3, 4, 5];
  const output = quiz.shuffle(input);
  assert.deepEqual(input, [1, 2, 3, 4, 5]);
  assert.deepEqual([...output].sort(), input);
});

// ---------- quiz: lesson invariants ----------

function randomBoxes(words) {
  const boxes = {};
  for (const w of words) boxes[w.id] = Math.floor(Math.random() * 6);
  return boxes;
}

function playLesson(words, tts, correctChance) {
  const boxes = randomBoxes(words);
  const lesson = quiz.createLesson(words, false);
  const ctx = { tts, getBox: (id) => boxes[id] };
  const asked = [];
  let guard = 0;
  let question;
  while ((question = quiz.nextQuestion(lesson, WORDS, ctx)) !== null) {
    assert.ok(++guard < 60, 'lesson never ends');
    asked.push(question);
    const correct = Math.random() < correctChance;
    quiz.recordAnswer(lesson, question, correct ? srs.RIGHT : quiz.shuffle([srs.WRONG, srs.UNKNOWN])[0]);
    if (!correct && question.word) boxes[question.word.id] = 0;
  }
  return { lesson, asked };
}

function checkLesson({ lesson, asked }, wordCount) {
  const seen = {};
  asked.forEach((q, index) => {
    if (q.type === 'G') {
      assert.equal(index, 5, 'G must be the 6th question');
      assert.ok(wordCount >= 6, 'G only with 6+ words');
      return;
    }
    const entry = (seen[q.word.id] ||= { types: [], sentences: [] });
    assert.ok(!entry.types.includes(q.type), `type ${q.type} repeated for ${q.word.id}`);
    assert.ok(!entry.sentences.includes(q.sentenceIndex), `sentence repeated for ${q.word.id}`);
    entry.types.push(q.type);
    entry.sentences.push(q.sentenceIndex);
    assert.ok(q.sentence === q.word.sentences[q.sentenceIndex]);
  });
  for (const id of Object.keys(seen)) assert.ok(seen[id].types.length <= 3, 'at most 2 retries');
  assert.ok(asked.filter((q) => q.type === 'G').length <= 1);
  if (wordCount >= 6) assert.equal(asked.filter((q) => q.type === 'G').length, 1);
  assert.equal(asked.length > 0, true);
  assert.equal(quiz.lessonProgress(lesson), 1);
  assert.equal(quiz.nextQuestion(lesson, WORDS, { tts: true, getBox: () => 0 }), null);
}

test('lesson invariants hold over 300 random lessons', () => {
  for (let i = 0; i < 300; i++) {
    const count = [2, 5, 6, 9, 10, 12][i % 6];
    const words = quiz.shuffle(WORDS).slice(0, count);
    const result = playLesson(words, i % 2 === 0, [0, 0.3, 0.7, 1][i % 4]);
    checkLesson(result, count);
  }
});

test('createLesson keeps 9 words when there are 6+ (slot 6 is the match)', () => {
  assert.equal(quiz.createLesson(WORDS, false).queue.length, 9);
  assert.equal(quiz.createLesson(WORDS.slice(0, 6), false).queue.length, 6);
  assert.equal(quiz.createLesson(WORDS.slice(0, 5), false).queue.length, 5);
  assert.equal(quiz.createLesson(WORDS.slice(0, 5), false).hasMatch, false);
});

test('the match round uses the 5 words asked first', () => {
  const lesson = quiz.createLesson(WORDS.slice(0, 8), false);
  const ctx = { tts: false, getBox: () => 0 };
  const firstFive = [];
  for (let i = 0; i < 5; i++) {
    const q = quiz.nextQuestion(lesson, WORDS, ctx);
    firstFive.push(q.word.id);
    quiz.recordAnswer(lesson, q, srs.RIGHT);
  }
  const g = quiz.nextQuestion(lesson, WORDS, ctx);
  assert.equal(g.type, 'G');
  assert.deepEqual(g.pairs.map((p) => p.id), firstFive);
});

test('wrong answer re-queues the word at the end, but only twice', () => {
  const lesson = quiz.createLesson(WORDS.slice(0, 3), false);
  const ctx = { tts: true, getBox: () => 0 };
  const q1 = quiz.nextQuestion(lesson, WORDS, ctx);
  assert.deepEqual(quiz.recordAnswer(lesson, q1, srs.WRONG), { requeued: true });
  assert.equal(lesson.queue[lesson.queue.length - 1].word.id, q1.word.id);
  assert.equal(lesson.combo, 0);
  quiz.recordAnswer(lesson, quiz.nextQuestion(lesson, WORDS, ctx), srs.RIGHT);
  assert.equal(lesson.combo, 1);
  quiz.recordAnswer(lesson, quiz.nextQuestion(lesson, WORDS, ctx), srs.RIGHT);
  assert.equal(lesson.combo, 2);
  const retry1 = quiz.nextQuestion(lesson, WORDS, ctx);
  assert.equal(retry1.word.id, q1.word.id);
  assert.notEqual(retry1.type, q1.type);
  assert.notEqual(retry1.sentenceIndex, q1.sentenceIndex);
  assert.equal(quiz.recordAnswer(lesson, retry1, srs.WRONG).requeued, true);
  const retry2 = quiz.nextQuestion(lesson, WORDS, ctx);
  assert.equal(quiz.recordAnswer(lesson, retry2, false).requeued, false);
  assert.equal(quiz.nextQuestion(lesson, WORDS, ctx), null);
  assert.deepEqual(lesson.firstTry, { right: 2, wrong: 1, unknown: 0 });
});

test('lessonProgress grows from 0 to 1', () => {
  const lesson = quiz.createLesson(WORDS.slice(0, 6), false);
  const ctx = { tts: true, getBox: () => 0 };
  assert.equal(quiz.lessonProgress(lesson), 0);
  let last = 0;
  let q;
  while ((q = quiz.nextQuestion(lesson, WORDS, ctx))) {
    quiz.recordAnswer(lesson, q, srs.RIGHT);
    const p = quiz.lessonProgress(lesson);
    assert.ok(p >= last);
    last = p;
  }
  assert.equal(last, 1);
});

// ---------- storage: parseImported ----------

test('parseImported merges defaults over a valid file', () => {
  const text = JSON.stringify({ progress: { bring: { box: 2, due: '2026-05-10', right: 2, wrong: 0 } }, stats: { xp: 120 } });
  const state = storage.parseImported(text);
  assert.equal(state.progress.bring.box, 2);
  assert.equal(state.stats.xp, 120);
  assert.equal(state.stats.streak, 0);
  assert.deepEqual(state.settings, { dailyLimit: 30, sound: true, theme: 'auto' });
});

test('parseImported fixes bad settings and does not touch DEFAULT_STATE', () => {
  const state = storage.parseImported(JSON.stringify({ progress: {}, settings: { dailyLimit: 5000, theme: 'pink', sound: false } }));
  assert.deepEqual(state.settings, { dailyLimit: 100, sound: false, theme: 'auto' });
  state.progress.x = 1;
  assert.deepEqual(storage.DEFAULT_STATE.progress, {});
});

test('parseImported throws on invalid input', () => {
  assert.throws(() => storage.parseImported('not json'), /Geçersiz dosya/);
  assert.throws(() => storage.parseImported('{"stats":{}}'), /Geçersiz dosya/);
  assert.throws(() => storage.parseImported('{"progress":[]}'), /Geçersiz dosya/);
  assert.throws(() => storage.parseImported('[1,2]'), /Geçersiz dosya/);
  assert.throws(() => storage.parseImported('null'), /Geçersiz dosya/);
});

test('loadState/saveState do not crash without localStorage (Node)', () => {
  assert.deepEqual(storage.loadState(), storage.DEFAULT_STATE);
  assert.equal(storage.saveState(storage.DEFAULT_STATE), false);
});

test('a lesson remembers each missed word once, and correct words never', () => {
  const lesson = quiz.createLesson(WORDS.slice(0, 2), false);
  const ctx = { tts: false, getBox: () => 0 };
  const missedWord = WORDS[0];
  let question = quiz.nextQuestion(lesson, WORDS, ctx);
  while (question) {
    quiz.recordAnswer(lesson, question, question.word === missedWord ? srs.WRONG : srs.RIGHT);
    question = quiz.nextQuestion(lesson, WORDS, ctx);
  }
  assert.deepEqual(lesson.missed.map((m) => [m.word.id, m.outcome]), [[missedWord.id, srs.WRONG]]);
});

test('hardWords: missed and not learned yet, most missed first', () => {
  const [a, b, c, d] = WORDS;
  const card = (box, wrong) => ({ box, due: '2026-05-10', right: 1, wrong });
  const progress = { [a.id]: card(1, 1), [b.id]: card(0, 4), [c.id]: card(3, 5), [d.id]: card(1, 0) };
  assert.deepEqual(srs.hardWords(WORDS, progress).map((w) => w.id), [b.id, a.id]);
});

test('newWordsToday is 0 on a new day', () => {
  assert.equal(srs.newWordsToday({ newDay: '2026-05-10', newCount: 7 }, '2026-05-10'), 7);
  assert.equal(srs.newWordsToday({ newDay: '2026-05-10', newCount: 7 }, '2026-05-11'), 0);
});

// ---------- "Bilmiyorum" is not a wrong answer ----------

test('review: unknown goes back to box 0 but is counted apart from wrong', () => {
  assert.deepEqual(srs.review(undefined, srs.UNKNOWN, '2026-05-10'), { box: 0, due: '2026-05-10', right: 0, wrong: 0, unknown: 1 });
  const old = { box: 3, due: '2026-05-10', right: 4, wrong: 1 }; // saved before "unknown" existed
  assert.deepEqual(srs.review(old, srs.UNKNOWN, '2026-05-10'), { box: 0, due: '2026-05-10', right: 4, wrong: 1, unknown: 1 });
});

test('unknown keeps the combo, gives no XP and brings the word back', () => {
  const lesson = quiz.createLesson(WORDS.slice(0, 3), false);
  const ctx = { tts: false, getBox: () => 0 };
  quiz.recordAnswer(lesson, quiz.nextQuestion(lesson, WORDS, ctx), srs.RIGHT);
  const second = quiz.nextQuestion(lesson, WORDS, ctx);
  assert.deepEqual(quiz.recordAnswer(lesson, second, srs.UNKNOWN), { requeued: true });
  assert.equal(lesson.combo, 1);
  assert.equal(srs.xpForAnswer(srs.UNKNOWN, 5), 0);
  assert.deepEqual(lesson.firstTry, { right: 1, wrong: 0, unknown: 1 });
  assert.deepEqual(lesson.missed, [{ word: second.word, outcome: srs.UNKNOWN }]);
});

test('triedAccuracy leaves unknown answers out', () => {
  assert.equal(quiz.triedAccuracy({ right: 3, wrong: 1, unknown: 6 }), 75);
  assert.equal(quiz.triedAccuracy({ right: 0, wrong: 0, unknown: 9 }), null);
});

test('isHard: one unknown is normal, two are not', () => {
  assert.equal(srs.isHard({ box: 0, wrong: 0, unknown: 1 }), false);
  assert.equal(srs.isHard({ box: 0, wrong: 0, unknown: 2 }), true);
  assert.equal(srs.isHard({ box: 1, wrong: 1 }), true);
  assert.equal(srs.isHard({ box: 3, wrong: 9, unknown: 9 }), false);
});

test('answerTotals adds up all cards, old ones too', () => {
  assert.deepEqual(srs.answerTotals({ a: { right: 2, wrong: 1 }, b: { right: 1, wrong: 0, unknown: 3 } }), { right: 3, wrong: 1, unknown: 3 });
});

// ---------- typing on a phone ----------

test('normalize forgives Turkish letters and a full stop from the keyboard', () => {
  assert.equal(answers.isCorrectAnswer('İnsıde.', 'inside'), true);
  assert.equal(answers.isCorrectAnswer(' It’s ', "it's"), true);
  assert.equal(answers.isCorrectAnswer('.', 'inside'), false);
});

test('isCloseMiss: one slip in a longer word', () => {
  for (const typed of ['recieve', 'receve', 'receivee', 'receibe']) assert.equal(answers.isCloseMiss(typed, 'receive'), true, typed);
  for (const typed of ['receive', 'relieved', 'xyz', '']) assert.equal(answers.isCloseMiss(typed, 'receive'), false, typed);
  assert.equal(answers.isCloseMiss('cut', 'cat'), false);
});

test('searchKey ignores Turkish letters and case', () => {
  assert.equal(answers.searchKey('IŞIK'), answers.searchKey('ışık'));
  assert.equal(answers.searchKey('INSIDE'), 'inside');
  assert.equal(answers.searchKey('Çözüm'), 'cozum');
});

// ---------- one right option, listening, voices ----------

test('an option never shares a meaning with the right answer', () => {
  const list = [
    makeWord(1, 'thus', 'zarf', 'bu yüzden, böylece', ['thus', 'thus', 'thus'], null),
    makeWord(2, 'therefore', 'zarf', 'bu nedenle; bu yüzden (resmî)', ['therefore', 'therefore', 'therefore'], null),
    ...WORDS,
  ];
  for (let i = 0; i < 100; i++) {
    for (const type of ['A', 'C', 'D']) {
      const q = quiz.buildQuestion(type, list[0], 0, list);
      assert.equal(q.options.length, 4);
      assert.ok(!q.options.some((o) => o.text === 'therefore' || o.gloss === 'therefore'), type);
    }
  }
});

test('replaceListening asks the same sentence and stops listening questions', () => {
  const lesson = quiz.createLesson(WORDS.slice(0, 5), false);
  const listening = { ...quiz.buildQuestion('E', WORDS[0], 1, WORDS) };
  const typed = quiz.replaceListening(lesson, listening);
  assert.deepEqual([typed.type, typed.sentenceIndex, typed.answer], ['B', 1, listening.answer]);
  for (let q = quiz.nextQuestion(lesson, WORDS, { tts: true, getBox: () => 5 }); q; q = quiz.nextQuestion(lesson, WORDS, { tts: true, getBox: () => 5 })) {
    assert.notEqual(q.type, 'E');
    quiz.recordAnswer(lesson, q, srs.RIGHT);
  }
});

test('pickVoice skips joke voices', () => {
  const v = (name, lang, isDefault = false) => ({ name, lang, default: isDefault });
  assert.equal(pickVoice([v('Albert', 'en-US'), v('Samantha', 'en-US'), v('Yelda', 'tr-TR', true)]).name, 'Samantha');
  assert.equal(pickVoice([v('Albert', 'en-US'), v('Yelda', 'tr-TR', true)]), null);
  assert.equal(pickVoice([]), null);
});

// ---------- saved data ----------

test('damaged cards and numbers are repaired on import', () => {
  const state = storage.parseImported(JSON.stringify({
    progress: { a: null, b: { box: 99, due: 'soon', right: '3', wrong: -1 }, c: { box: 2, due: '2026-05-10', right: 1, wrong: 0 } },
    stats: { xp: '120', streak: 2.7, lastDay: 5 },
  }));
  assert.deepEqual(Object.keys(state.progress), ['b', 'c']);
  assert.deepEqual(state.progress.b, { box: 5, due: '', right: 0, wrong: 0, unknown: 0 });
  assert.equal(srs.isDue(state.progress.b, '2026-05-10'), true);
  assert.deepEqual(state.stats, { xp: 0, streak: 2, lastDay: '', newDay: '', newCount: 0 });
});

test('unreadable saved data is kept aside, not lost', () => {
  const box = { 'word-sprint-v1': '{"progress":{"a"' };
  globalThis.localStorage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; } };
  assert.deepEqual(storage.loadState(), storage.DEFAULT_STATE);
  assert.equal(box['word-sprint-broken'], '{"progress":{"a"');
  delete globalThis.localStorage;
});

// ---------- offline list ----------

test('sw.js lists every script and font, and nothing that is missing', () => {
  const web = new URL('../web/', import.meta.url);
  const listed = [...readFileSync(new URL('sw.js', web), 'utf8').matchAll(/'([\w./-]+\.\w+)'/g)].map((m) => m[1]);
  for (const file of listed) assert.ok(existsSync(new URL(file, web)), `${file} does not exist`);
  const needed = [...readdirSync(new URL('js/', web)).map((f) => 'js/' + f), ...readdirSync(new URL('fonts/', web)).filter((f) => f.endsWith('.woff2')).map((f) => 'fonts/' + f)];
  for (const file of needed) assert.ok(listed.includes(file), `${file} is not in sw.js`);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
