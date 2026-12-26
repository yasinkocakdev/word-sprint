// Spaced repetition (Leitner boxes), dates, streaks and XP.
// Pure functions only: no DOM, no localStorage. Easy to test in Node.

// Days to wait before a word comes back, for boxes 0..5.
export const INTERVALS = [0, 1, 3, 7, 14, 30];
export const LESSON_SIZE = 10;
const MAX_BOX = 5;

function pad(n) {
  return String(n).padStart(2, '0');
}

// Today as 'YYYY-MM-DD' in LOCAL time (not UTC).
export function todayStr(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// 'YYYY-MM-DD' + n days. We use noon so daylight saving changes can't shift the day.
export function addDays(dayStr, n) {
  const [year, month, day] = dayStr.split('-').map(Number);
  const date = new Date(year, month - 1, day, 12);
  date.setDate(date.getDate() + n);
  return todayStr(date);
}

// Returns a NEW card after an answer. A new word has no card yet (undefined).
export function review(card, correct, today) {
  const old = card || { box: 0, due: today, right: 0, wrong: 0 };
  if (correct) {
    const box = Math.min(old.box + 1, MAX_BOX);
    return { ...old, box, due: addDays(today, INTERVALS[box]), right: old.right + 1 };
  }
  return { ...old, box: 0, due: today, wrong: old.wrong + 1 };
}

export function isDue(card, today) {
  return !!card && card.due <= today;
}

export function isLearned(card) {
  return !!card && card.box >= 3;
}

// Missed at least once and not learned yet.
export function isHard(card) {
  return !!card && card.wrong > 0 && !isLearned(card);
}

// Hard words, most missed first.
export function hardWords(words, progress) {
  return words
    .filter((w) => isHard(progress[w.id]))
    .sort((a, b) => progress[b.id].wrong - progress[a.id].wrong || a.order - b.order);
}

// New words started today.
export function newWordsToday(stats, today) {
  return stats.newDay === today ? stats.newCount : 0;
}

// How many NEW words may still be started today.
export function newWordsLeft(stats, today, dailyLimit) {
  if (stats.newDay === today) return Math.max(0, dailyLimit - stats.newCount);
  return dailyLimit;
}

// Call this when a word is seen for the very first time.
export function countNewWord(stats, today) {
  const count = stats.newDay === today ? stats.newCount : 0;
  return { ...stats, newDay: today, newCount: count + 1 };
}

// Call this when a lesson is finished.
export function updateStreak(stats, today) {
  if (stats.lastDay === today) return { ...stats };
  const streak = stats.lastDay === addDays(today, -1) ? stats.streak + 1 : 1;
  return { ...stats, streak, lastDay: today };
}

// The streak to show on screen. It is lost if you skipped a whole day.
export function currentStreak(stats, today) {
  const alive = stats.lastDay === today || stats.lastDay === addDays(today, -1);
  return alive ? stats.streak : 0;
}

// combo = number of correct answers in a row, including this one.
export function xpForAnswer(correct, combo) {
  if (!correct) return 0;
  return combo >= 3 ? 15 : 10;
}

function shuffled(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Words that are due, oldest first.
function dueWords(words, progress, today) {
  return words
    .filter((w) => isDue(progress[w.id], today))
    .sort((a, b) => progress[a.id].due.localeCompare(progress[b.id].due) || a.order - b.order);
}

// Words never seen, in study order, at most `limit` of them.
function newWords(words, progress, limit) {
  return words.filter((w) => !progress[w.id]).sort((a, b) => a.order - b.order).slice(0, limit);
}

// Chooses the words for one lesson: due words first, then new ones.
export function pickLessonWords(words, progress, today, newLeft, size = LESSON_SIZE) {
  const due = dueWords(words, progress, today).slice(0, size);
  const fresh = newWords(words, progress, Math.min(newLeft, size - due.length));
  const picked = [...due, ...fresh];
  if (picked.length > 0) return { words: picked, practice: false };
  return { words: shuffled(words).slice(0, size), practice: true };
}
