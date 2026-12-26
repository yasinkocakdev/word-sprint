// The lesson: asks the questions, takes the answers, saves the result and shows the summary.
import { todayStr, review, hardWords, newWordsLeft, countNewWord, updateStreak, currentStreak, xpForAnswer, pickLessonWords, LESSON_SIZE, RIGHT, WRONG, UNKNOWN } from './srs.js';
import { createLesson, nextQuestion, recordAnswer, replaceListening, lessonProgress, triedAccuracy, isChoiceCorrect, isMatchPair, shuffle } from './quiz.js';
import { isCorrectAnswer } from './answers.js';
import { askToKeepData } from './storage.js';
import { session, save } from './session.js';
import { speak, stopSpeaking, speechSupported } from './speech.js';
import { showAnswerFeedback, showMatchFeedback } from './feedback.js';
import { pendingCount } from './home.js';
import { $, esc, showScreen } from './dom.js';

const HINTS = {
  A: 'Doğru kelimeyi seç.',
  C: 'Bu kelimenin Türkçesi hangisi?',
  D: 'Bu anlama gelen İngilizce kelime hangisi?',
  E: 'Cümleyi dinle, boşluktaki kelimeyi yaz.',
  F: 'Fiilin istenen halini yaz.',
  G: 'Önce bir İngilizce kelimeye, sonra Türkçesine dokun.',
};

let lesson = null; // current lesson object from quiz.js
let question = null; // current question object from quiz.js
let phase = 'asking'; // asking -> answered (feedback is open) -> asking the next one
let selected = null; // index of the picked option (choice questions)
let match = null; // progress of the match round: { picked, matched, mistakes }
let lessonXp = 0;

function canListen() {
  return speechSupported() && session.state.settings.sound;
}

function cardOf(word) {
  return session.state.progress[word.id];
}

// ---------- start ----------

export function startLesson() {
  const { words, state } = session;
  const today = todayStr();
  const pick = pickLessonWords(words, state.progress, today, newWordsLeft(state.stats, today, state.settings.dailyLimit));
  openLesson(pick.words, pick.practice);
}

// Extra round with the words missed most. It is practice: boxes and dates stay as they are.
export function startHardLesson() {
  openLesson(hardWords(session.words, session.state.progress).slice(0, LESSON_SIZE), true);
}

function openLesson(words, practice) {
  lesson = createLesson(words, practice);
  lessonXp = 0;
  showScreen('lesson');
  showNextQuestion();
}

function showNextQuestion() {
  const next = nextQuestion(lesson, session.words, { tts: canListen(), getBox: (id) => session.state.progress[id]?.box || 0 });
  if (next) showQuestion(next);
  else finishLesson();
}

// ---------- asking ----------

function showQuestion(next) {
  question = next;
  phase = 'asking';
  selected = null;
  $('#fb').hidden = true;
  $('#nextBar').hidden = true;
  $('#announce').textContent = '';
  $('#qTag').textContent = question.tag;
  $('#qNew').hidden = !question.word || !!cardOf(question.word);
  $('#qHint').textContent = question.type === 'B' ? 'İpucu: ' + question.hint : HINTS[question.type];
  $('#opts').hidden = question.input !== 'choice';
  $('#typeform').hidden = question.input !== 'text';
  $('#match').hidden = question.input !== 'match';
  $('#qBtns').hidden = question.input === 'match';
  $('#check').disabled = true;
  renderPrompt();
  if (question.input === 'choice') renderOptions();
  else if (question.input === 'text') renderTextInput();
  else renderMatch();
  updateTopBar();
  window.scrollTo(0, 0);
  if (question.input !== 'text') $('#q').focus({ preventScroll: true });
}

function updateTopBar() {
  const percent = Math.round(lessonProgress(lesson) * 100);
  $('#prog').style.width = percent + '%';
  $('#bar').setAttribute('aria-valuenow', percent);
  $('#combo').textContent = lesson.combo >= 3 ? lesson.combo + ' seri' : '';
}

function renderPrompt() {
  const el = $('#qSent');
  const { type, prompt } = question;
  el.className = 'sent';
  if (type === 'C' || type === 'D') el.classList.add('word');
  if (type === 'G') el.className = 'sr'; // the match round needs no sentence, only a title for screen readers
  el.lang = ['D', 'F', 'G'].includes(type) ? 'tr' : 'en';
  const [before, after] = prompt.split('___');
  if (after === undefined) el.textContent = prompt;
  else el.innerHTML = esc(before) + '<span class="blank" id="blank">?</span>' + esc(after);
}

function renderOptions() {
  const lang = question.type === 'C' ? 'tr' : 'en';
  $('#opts').innerHTML = question.options
    .map((o, i) => `<button class="opt" data-i="${i}" aria-pressed="false"><small>${i + 1}</small><span><span lang="${lang}">${esc(o.text)}</span><em class="otr" hidden>${esc(o.gloss)}</em></span></button>`)
    .join('');
}

function renderTextInput() {
  const input = $('#typed');
  input.value = '';
  input.disabled = false;
  $('#listenRow').hidden = question.type !== 'E';
  setTimeout(() => input.focus({ preventScroll: true }), 30);
  if (question.type === 'E') speak(question.speak);
}

function renderMatch() {
  match = { picked: null, matched: 0, mistakes: 0 };
  const button = (side, pair, text) => `<button class="opt" data-side="${side}" data-id="${esc(pair.id)}" lang="${side}"><span>${esc(text)}</span></button>`;
  $('#matchLeft').innerHTML = question.pairs.map((p) => button('en', p, p.en)).join('');
  $('#matchRight').innerHTML = shuffle(question.pairs).map((p) => button('tr', p, p.tr)).join('');
}

function selectOption(index) {
  if (phase !== 'asking' || question.input !== 'choice') return;
  selected = index;
  document.querySelectorAll('#opts .opt').forEach((button, i) => {
    button.classList.toggle('sel', i === index);
    button.setAttribute('aria-pressed', i === index);
    if (i === index) button.focus(); // so Enter never re-selects an option focused earlier
  });
  $('#check').disabled = false;
}

// No sound right now (bus, silent phone): ask the same word in writing. It is not an answer.
function skipListening() {
  if (phase !== 'asking' || question.type !== 'E') return;
  stopSpeaking();
  showQuestion(replaceListening(lesson, question));
}

// ---------- answering ----------

// "Kontrol et": check whatever the learner picked or typed.
function checkCurrent() {
  if (phase !== 'asking') return;
  if (question.input === 'choice' && selected !== null) {
    const { text } = question.options[selected];
    answer(isChoiceCorrect(question, text) ? RIGHT : WRONG, text);
  } else if (question.input === 'text' && $('#typed').value.trim() !== '') {
    const typed = $('#typed').value;
    answer(isCorrectAnswer(typed, question.answer) ? RIGHT : WRONG, typed);
  }
}

// "Bilmiyorum"
function giveUp() {
  if (phase === 'asking' && question.input !== 'match') answer(UNKNOWN, '');
}

function answer(outcome, input) {
  const isNew = !cardOf(question.word);
  const requeued = saveAnswer(outcome);
  if (question.input === 'text') $('#typed').disabled = true;
  showAnswerFeedback(question, { outcome, input, requeued, isNew, canListen: canListen() });
  openNextBar();
}

// Updates the word's box, the lesson and the XP, then saves. Returns true if the word will come back.
function saveAnswer(outcome) {
  const { state } = session;
  const { word } = question;
  phase = 'answered';
  if (word && !lesson.practice) {
    if (!cardOf(word)) state.stats = countNewWord(state.stats, todayStr());
    state.progress[word.id] = review(cardOf(word), outcome, todayStr());
  }
  const { requeued } = recordAnswer(lesson, question, outcome);
  const xp = xpForAnswer(outcome, lesson.combo);
  state.stats.xp += xp;
  lessonXp += xp;
  save();
  return requeued;
}

function openNextBar() {
  $('#qBtns').hidden = true;
  $('#nextBar').hidden = false;
  updateTopBar();
  // Focus without the browser's own scroll, which would jump past the explanation on a phone.
  setTimeout(() => {
    $('#next').focus({ preventScroll: true });
    const hiddenBelow = $('#fb').getBoundingClientRect().bottom > $('#nextBar').getBoundingClientRect().top;
    if (hiddenBelow) $('#fb').scrollIntoView({ block: 'start' });
  }, 30);
}

function goOn() {
  if (phase === 'answered') showNextQuestion();
}

function speakSentence() {
  const { sentence } = question;
  if (sentence) speak(sentence.en.replace('___', sentence.answer));
}

// ---------- match round ----------

function onMatchClick(event) {
  const button = event.target.closest('.opt');
  if (!button || button.disabled || phase !== 'asking') return;
  const first = match.picked;
  if (!first || first.dataset.side === button.dataset.side) {
    if (first) first.classList.remove('sel');
    match.picked = button;
    button.classList.add('sel');
    return;
  }
  match.picked = null;
  first.classList.remove('sel');
  const [en, tr] = first.dataset.side === 'en' ? [first, button] : [button, first];
  if (isMatchPair(question.pairs, en.dataset.id, tr.dataset.id)) markMatched([en, tr]);
  else flashWrong([en, tr]);
}

function markMatched(buttons) {
  for (const button of buttons) {
    button.classList.remove('wrong');
    button.classList.add('right');
    button.disabled = true;
  }
  match.matched += 1;
  if (match.matched < question.pairs.length) return;
  saveAnswer(match.mistakes === 0 ? RIGHT : WRONG);
  showMatchFeedback(question, match.mistakes);
  openNextBar();
}

function flashWrong(buttons) {
  match.mistakes += 1;
  for (const button of buttons) {
    button.classList.add('wrong');
    setTimeout(() => button.classList.remove('wrong'), 500);
  }
}

// ---------- summary ----------

function finishLesson() {
  const { state } = session;
  question = null;
  state.stats = updateStreak(state.stats, todayStr());
  save();
  askToKeepData();
  const { right, wrong, unknown } = lesson.firstTry;
  $('#dXp').textContent = lessonXp;
  $('#dRight').textContent = right;
  $('#dWrong').textContent = wrong;
  $('#dUnknown').textContent = unknown;
  $('#dTitle').textContent = summaryTitle(right / lesson.total);
  $('#dSummary').textContent = summaryLine();
  $('#dNote').textContent = summaryNote();
  renderMissed();
  showScreen('done');
}

function summaryTitle(share) {
  if (share >= 0.9) return 'Mükemmel ders!';
  return share >= 0.6 ? 'Güzel gidiyor!' : 'İyi çalıştın!';
}

function summaryLine() {
  const accuracy = triedAccuracy(lesson.firstTry);
  const streak = `Günlük serin ${currentStreak(session.state.stats, todayStr())}.`;
  return accuracy === null ? streak : `Cevap verdiklerinde başarın %${accuracy}. ${streak}`;
}

function summaryNote() {
  if (lesson.practice) return 'Serbest tekrar: seviyeler değişmedi, sadece XP kazandın.';
  return pendingCount() > 0 ? 'Bugün daha bekleyen kelime var.' : 'Bugünlük tamam! Yarın tekrarların hazır olacak.';
}

// Words to look at again, with the reason.
function renderMissed() {
  $('#missedBox').hidden = lesson.missed.length === 0;
  $('#missed').innerHTML = lesson.missed
    .map(({ word, outcome }) => `<li><b lang="en">${esc(word.word)}</b>: ${esc(word.meaning)} <small class="why ${outcome}">${outcome === UNKNOWN ? 'yeni öğrendin' : 'karıştırdın'}</small></li>`)
    .join('');
  $('#copyMsg').textContent = '';
}

async function copyMissed() {
  try {
    await navigator.clipboard.writeText(lesson.missed.map(({ word }) => `${word.word}: ${word.meaning}`).join('\n'));
    $('#copyMsg').textContent = 'Kopyalandı.';
  } catch (error) {
    $('#copyMsg').textContent = 'Kopyalanamadı. Listeyi seçip elle kopyalayabilirsin.';
  }
}

// ---------- events ----------

function onKeyDown(event) {
  if ($('#lesson').hidden || event.isComposing) return;
  if (event.key === 'Enter') {
    // A focused button keeps its own Enter (quit, listen, match tiles, options not picked yet).
    const button = event.target.closest('button');
    if (button && !button.disabled && !button.closest('[hidden]') && !button.matches('#opts .opt.sel')) return;
    event.preventDefault(); // stops a focused button from also firing its click
    if (phase === 'answered') goOn();
    else checkCurrent();
  } else if (event.target.tagName !== 'INPUT' && /^[1-4]$/.test(event.key)) {
    selectOption(Number(event.key) - 1);
  }
}

// After a mouse click on a listen button, Enter should go on with the lesson, not replay the sound.
// Keyboard "clicks" have detail 0 and keep their focus.
function onListen(selector, play, focusAfter) {
  $(selector).addEventListener('click', (event) => {
    play();
    if (event.detail > 0) $(focusAfter).focus({ preventScroll: true });
  });
}

export function bindLesson() {
  $('#opts').addEventListener('click', (event) => {
    const button = event.target.closest('.opt');
    if (button) selectOption(Number(button.dataset.i));
  });
  $('#match').addEventListener('click', onMatchClick);
  $('#typed').addEventListener('input', () => {
    $('#check').disabled = $('#typed').value.trim() === '';
  });
  $('#typeform').addEventListener('submit', (event) => event.preventDefault());
  $('#check').addEventListener('click', checkCurrent);
  $('#skip').addEventListener('click', giveUp);
  $('#next').addEventListener('click', goOn);
  $('#cantListen').addEventListener('click', skipListening);
  $('#copyMissed').addEventListener('click', copyMissed);
  onListen('#say', speakSentence, '#next');
  onListen('#listen', () => speak(question.speak), '#typed');
  onListen('#slow', () => speak(question.speak, 0.7), '#typed');
  document.addEventListener('keydown', onKeyDown);
}
