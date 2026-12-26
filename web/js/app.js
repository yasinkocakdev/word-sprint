// Kelime Koşusu: screens (home, lesson, feedback, done) and the lesson flow.
// Question logic lives in quiz.js, box/date math in srs.js, saving in storage.js.
import { todayStr, review, isDue, isLearned, isHard, hardWords, newWordsLeft, newWordsToday, countNewWord, updateStreak, currentStreak, xpForAnswer, pickLessonWords, LESSON_SIZE } from './srs.js';
import { createLesson, nextQuestion, recordAnswer, lessonProgress, isChoiceCorrect, isCorrectAnswer, isMatchPair, shuffle } from './quiz.js';
import { loadState, saveState, exportState, importFile } from './storage.js';

const $ = (selector) => document.querySelector(selector);

// Escape text before putting it into innerHTML.
function esc(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (c) => map[c]);
}

// ---------- App state ----------
let words = [];
let state = loadState();
let lesson = null;       // current lesson object from quiz.js
let question = null;     // current question object
let answered = false;    // true after the learner checked the answer
let awaitingNext = false; // true while the feedback panel waits for "Devam"
let selected = null;     // index of the picked option (choice questions)
let matchState = null;   // progress of the current match question
let lessonXp = 0;        // XP earned in this lesson
let lessonWordCount = 0; // number of words in this lesson
let filterMode = 'all';  // word list filter: all | new | learning | learned | hard
let searchText = '';
const LIST_PAGE = 50;    // how many words the home list shows at a time
let listLimit = LIST_PAGE; // grows by LIST_PAGE with "Daha fazla göster"

// ---------- Speech ----------
let voice = null;

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices();
  voice = voices.find((v) => v.lang === 'en-US') || voices.find((v) => v.lang.startsWith('en')) || null;
}

function ttsAvailable() {
  return 'speechSynthesis' in window && state.settings.sound;
}

function speak(text, rate = 0.95) {
  if (!ttsAvailable() || !text) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = rate;
  if (voice) utterance.voice = voice;
  speechSynthesis.speak(utterance);
}

// ---------- Screens ----------
function showScreen(name) {
  for (const id of ['home', 'lesson', 'done']) $('#' + id).hidden = id !== name;
  window.scrollTo(0, 0);
}

function goHome() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  renderHome();
  showScreen('home');
}

function applyTheme() {
  const theme = state.settings.theme;
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

// ---------- Home ----------
// How many words are due today and how many new words can still be started.
function pendingCounts() {
  const today = todayStr();
  const due = words.filter((w) => isDue(state.progress[w.id], today)).length;
  const unseen = words.filter((w) => !state.progress[w.id]).length;
  const fresh = Math.min(newWordsLeft(state.stats, today, state.settings.dailyLimit), unseen);
  return { due, fresh, total: due + fresh };
}

function renderHome() {
  renderStats();
  renderWordList();
  renderSettings();
}

function renderStats() {
  const { total } = pendingCounts();
  const learned = words.filter((w) => isLearned(state.progress[w.id])).length;
  $('#sStreak').textContent = currentStreak(state.stats, todayStr());
  $('#sXp').textContent = state.stats.xp;
  $('#sDue').textContent = total;
  $('#sLearn').textContent = learned + '/' + words.length;
  const start = $('#start');
  start.disabled = words.length === 0;
  start.textContent = words.length === 0 ? 'Yükleniyor…' : total > 0 ? 'Derse başla' : 'Serbest tekrar yap';
  if (words.length > 0) {
    const fresh = `Bugün ${newWordsToday(state.stats, todayStr())}/${state.settings.dailyLimit} yeni kelime.`;
    $('#note').textContent = total > 0 ? fresh : fresh + ' Bekleyen kelime yok, istersen serbest tekrar yapabilirsin.';
  }
  const hardCount = hardWords(words, state.progress).length;
  $('#startHard').hidden = hardCount === 0;
  $('#startHard').textContent = `Zor kelimeleri çalış (${hardCount})`;
}

// Status of a word for the list filter: new (no card), learning (box 0-2), learned (box 3+).
function wordStatus(word) {
  const card = state.progress[word.id];
  if (!card) return 'new';
  return isLearned(card) ? 'learned' : 'learning';
}

function matchesSearch(word, text) {
  if (!text) return true;
  return word.word.toLowerCase().includes(text) || word.meaning.toLocaleLowerCase('tr').includes(text);
}

function matchesFilter(word) {
  if (filterMode === 'all') return true;
  if (filterMode === 'hard') return isHard(state.progress[word.id]);
  return wordStatus(word) === filterMode;
}

function wordChip(word) {
  const box = state.progress[word.id] ? state.progress[word.id].box : 0;
  const bars = [1, 2, 3, 4, 5].map((i) => `<i class="${i <= box ? 'on' : ''}"></i>`).join('');
  return `<div class="chip"><b>${esc(word.word)}</b><small>${esc(word.pos)} · ${esc(word.meaning)}</small><div class="lv">${bars}</div></div>`;
}

function renderWordList() {
  const text = searchText.trim().toLocaleLowerCase('tr');
  const shown = words.filter((w) => matchesFilter(w) && matchesSearch(w, text));
  $('#wordCount').textContent = shown.length + ' kelime';
  $('#words').innerHTML = shown.slice(0, listLimit).map(wordChip).join('');
  renderMoreButton(shown.length - listLimit);
  for (const button of document.querySelectorAll('#filters .pill')) {
    button.classList.toggle('on', button.dataset.filter === filterMode);
  }
}

// "Daha fazla göster" button under the list; hidden when every word is already shown.
function renderMoreButton(hiddenCount) {
  const button = $('#moreWords');
  button.hidden = hiddenCount <= 0;
  button.textContent = `Daha fazla göster (${hiddenCount} kelime daha)`;
}

function showMoreWords() {
  listLimit += LIST_PAGE;
  renderWordList();
}

// A new search or filter starts the list from the top again.
function resetListLimit() {
  listLimit = LIST_PAGE;
}

function renderSettings() {
  $('#limit').value = state.settings.dailyLimit;
  $('#sound').checked = state.settings.sound;
  $('#theme').value = state.settings.theme;
}

// ---------- Settings handlers ----------
function onLimitChange() {
  let limit = Math.round(Number($('#limit').value));
  if (Number.isNaN(limit)) limit = 30;
  state.settings.dailyLimit = Math.min(100, Math.max(5, limit));
  saveState(state);
  renderHome();
}

function onSoundChange() {
  state.settings.sound = $('#sound').checked;
  saveState(state);
}

function onThemeChange() {
  state.settings.theme = $('#theme').value;
  applyTheme();
  saveState(state);
}

async function onImportFile() {
  const file = $('#importFile').files[0];
  if (!file) return;
  try {
    state = await importFile(file);
    saveState(state);
    applyTheme();
    renderHome();
    $('#settingsMsg').textContent = 'İlerleme yüklendi.';
  } catch (error) {
    $('#settingsMsg').textContent = 'Dosya okunamadı.';
  }
  $('#importFile').value = '';
}

// ---------- Lesson ----------
function startLesson() {
  const today = todayStr();
  const left = newWordsLeft(state.stats, today, state.settings.dailyLimit);
  const pick = pickLessonWords(words, state.progress, today, left);
  openLesson(pick.words, pick.practice);
}

// Extra round with the words missed most. It is practice: boxes and dates stay as they are.
function startHardLesson() {
  openLesson(hardWords(words, state.progress).slice(0, LESSON_SIZE), true);
}

function openLesson(lessonWords, practice) {
  lesson = createLesson(lessonWords, practice);
  lessonXp = 0;
  lessonWordCount = lesson.queue.length; // createLesson may keep 9 words when there is a match round
  showScreen('lesson');
  showNextQuestion();
}

function showNextQuestion() {
  const ctx = { tts: ttsAvailable(), getBox: (id) => (state.progress[id] ? state.progress[id].box : 0) };
  const next = nextQuestion(lesson, words, ctx);
  if (next) showQuestion(next);
  else finishLesson();
}

function updateTopBar() {
  $('#prog').style.width = lessonProgress(lesson) * 100 + '%';
  $('#combo').textContent = lesson.combo >= 3 ? lesson.combo + ' seri' : '';
}

// Text under the question prompt, by question type.
function hintFor(q) {
  if (q.type === 'B') return 'İpucu: ' + q.hint;
  const hints = {
    A: 'Doğru kelimeyi seç.',
    C: 'Bu kelimenin Türkçesi hangisi?',
    D: 'Bu anlama gelen İngilizce kelime hangisi?',
    E: 'Cümleyi dinle, boşluktaki kelimeyi yaz.',
    F: 'Fiilin istenen halini yaz.',
    G: 'Önce bir İngilizce kelimeye, sonra Türkçesine dokun.'
  };
  return hints[q.type] || '';
}

function renderPrompt(q) {
  const el = $('#qSent');
  el.className = 'sent';
  el.hidden = false;
  if (q.type === 'A' || q.type === 'B' || q.type === 'E') {
    const [before, after] = q.prompt.split('___');
    el.innerHTML = esc(before) + '<span class="blank" id="blank">?</span>' + esc(after || '');
  } else if (q.type === 'G') {
    el.hidden = true;
  } else {
    el.textContent = q.prompt;
    if (q.type === 'C' || q.type === 'D') el.classList.add('word');
  }
}

function showQuestion(q) {
  question = q;
  answered = false;
  awaitingNext = false;
  selected = null;
  matchState = null;
  $('#q').hidden = false;
  $('#fb').hidden = true;
  $('#qTag').textContent = q.tag;
  $('#qHint').textContent = hintFor(q);
  renderPrompt(q);
  $('#opts').hidden = q.input !== 'choice';
  $('#typeform').hidden = q.input !== 'text';
  $('#match').hidden = q.input !== 'match';
  $('#qBtns').hidden = q.input === 'match';
  $('#check').disabled = true;
  if (q.input === 'choice') renderOptions(q);
  else if (q.input === 'text') renderTextInput(q);
  else renderMatch(q);
  updateTopBar();
  window.scrollTo(0, 0);
}

function renderOptions(q) {
  $('#opts').innerHTML = q.options
    .map((o, i) => `<button class="opt" data-i="${i}"><small>${i + 1}</small><span>${esc(o.text)}<em class="otr" hidden>${esc(o.gloss)}</em></span></button>`)
    .join('');
}

function renderTextInput(q) {
  const input = $('#typed');
  input.value = '';
  input.disabled = false;
  $('#listenRow').hidden = q.type !== 'E';
  setTimeout(() => input.focus(), 30);
  if (q.type === 'E') speak(q.speak);
}

function renderMatch(q) {
  matchState = { picked: null, matched: 0, mistakes: 0 };
  const button = (side, pair, text) =>
    `<button class="opt" data-side="${side}" data-id="${esc(pair.id)}"><span>${esc(text)}</span></button>`;
  $('#matchLeft').innerHTML = q.pairs.map((p) => button('en', p, p.en)).join('');
  $('#matchRight').innerHTML = shuffle(q.pairs).map((p) => button('tr', p, p.tr)).join('');
}

// ---------- Input handling ----------
function selectOption(index) {
  if (answered || !question || question.input !== 'choice') return;
  selected = index;
  const options = document.querySelectorAll('#opts .opt');
  options.forEach((b, i) => b.classList.toggle('sel', i === index));
  // Focus follows the pick, so Enter never re-selects an option that was focused earlier.
  if (options[index]) options[index].focus();
  $('#check').disabled = false;
}

function updateCheckButton() {
  $('#check').disabled = $('#typed').value.trim() === '';
}

// "Kontrol et": check whatever the learner picked or typed.
function checkCurrent() {
  if (answered || !question) return;
  if (question.input === 'choice' && selected !== null) checkAnswer(question.options[selected].text);
  else if (question.input === 'text' && $('#typed').value.trim() !== '') checkAnswer($('#typed').value);
}

// "Bilmiyorum": counts as a wrong answer.
function giveUp() {
  if (answered || !question || question.input === 'match') return;
  checkAnswer('');
}

function isAnswerCorrect(input) {
  if (input.trim() === '') return false;
  if (question.input === 'choice') return isChoiceCorrect(question, input);
  return isCorrectAnswer(input, question.answer);
}

function checkAnswer(input) {
  if (answered) return;
  answered = true;
  const correct = isAnswerCorrect(input);
  const requeued = applyAnswer(correct);
  showFeedback(correct, input, requeued);
}

// Update boxes, lesson counters, XP and save. Returns true if the word will come back.
function applyAnswer(correct) {
  const today = todayStr();
  const id = question.word ? question.word.id : null;
  if (id && !lesson.practice) {
    const card = state.progress[id];
    if (!card) state.stats = countNewWord(state.stats, today);
    state.progress[id] = review(card, correct, today);
  }
  const result = recordAnswer(lesson, question, correct);
  const xp = xpForAnswer(correct, lesson.combo);
  state.stats.xp += xp;
  lessonXp += xp;
  saveState(state);
  return Boolean(result && result.requeued);
}

// ---------- Match question ----------
function findMatchButton(side, id) {
  return [...document.querySelectorAll('#match .opt')].find((b) => b.dataset.side === side && b.dataset.id === id);
}

function onMatchClick(event) {
  const button = event.target.closest('#match .opt');
  if (!button || button.disabled || answered || !matchState) return;
  const pick = { side: button.dataset.side, id: button.dataset.id, button };
  const first = matchState.picked;
  if (!first || first.side === pick.side) {
    if (first) first.button.classList.remove('sel');
    matchState.picked = pick;
    button.classList.add('sel');
    return;
  }
  matchState.picked = null;
  const [en, tr] = first.side === 'en' ? [first, pick] : [pick, first];
  if (isMatchPair(question.pairs, en.id, tr.id)) markMatched(first.button, button);
  else flashWrong(first.button, button);
}

function markMatched(a, b) {
  for (const button of [a, b]) {
    button.classList.remove('sel');
    button.classList.add('ok');
    button.disabled = true;
  }
  matchState.matched += 1;
  if (matchState.matched === question.pairs.length) finishMatch();
}

function flashWrong(a, b) {
  matchState.mistakes += 1;
  for (const button of [a, b]) {
    button.classList.remove('sel');
    button.classList.add('bad');
  }
  setTimeout(() => {
    a.classList.remove('bad');
    b.classList.remove('bad');
  }, 500);
}

function finishMatch() {
  answered = true;
  const correct = matchState.mistakes === 0;
  applyAnswer(correct);
  showMatchFeedback(correct, matchState.mistakes);
}

// ---------- Feedback ----------
function randomPraise() {
  const praises = ['Harika!', 'Doğru!', 'Süper!'];
  return praises[Math.floor(Math.random() * praises.length)];
}

function openFeedback(correct) {
  awaitingNext = true;
  $('#qBtns').hidden = true;
  const fb = $('#fb');
  fb.hidden = false;
  fb.className = correct ? 'ok' : 'bad';
  $('#next').className = 'btn ' + (correct ? 'ok' : 'bad');
  updateTopBar();
  // Focus without the browser's own scroll, which would jump past the explanation on a phone.
  setTimeout(() => {
    $('#next').focus({ preventScroll: true });
    revealFeedback();
  }, 30);
}

// On a small screen, bring the verdict into view; on a big one there is nothing to scroll.
function revealFeedback() {
  const fb = $('#fb');
  if (fb.getBoundingClientRect().bottom > window.innerHeight) fb.scrollIntoView({ block: 'start' });
}

function showFeedback(correct, input, requeued) {
  const q = question;
  openFeedback(correct);
  $('#fWordSecs').hidden = false;
  $('#fPairsBox').hidden = true;
  $('#fVerdict').textContent = correct ? randomPraise() : 'Olmadı';
  $('#fAnswer').innerHTML = answerLine(q, correct, input, requeued);
  if (q.input === 'choice') markOptions(input);
  else $('#typed').disabled = true;
  fillBlank(q, correct);
  fillSentence(q);
  fillMeaning(q.word);
  fillUsage(q.word);
  fillForms(q.word);
}

function answerLine(q, correct, input, requeued) {
  if (correct) return 'Cevap: <b>' + esc(q.answer) + '</b>';
  const yours = input.trim() ? 'Senin cevabın: <s>' + esc(input.trim()) + '</s> · ' : '';
  const again = requeued ? ' Bu kelime ders bitmeden tekrar gelecek.' : '';
  return yours + 'Doğrusu: <b>' + esc(q.answer) + '</b>.' + again;
}

// After answering: lock the options, show every gloss, color the right and the chosen one.
function markOptions(input) {
  document.querySelectorAll('#opts .opt').forEach((button, i) => {
    const option = question.options[i];
    button.disabled = true;
    button.classList.remove('sel');
    button.querySelector('.otr').hidden = false;
    if (isChoiceCorrect(question, option.text)) button.classList.add('ok');
    else if (option.text === input) button.classList.add('bad');
  });
}

function fillBlank(q, correct) {
  const blank = $('#blank');
  if (!blank || !['A', 'B', 'E'].includes(q.type)) return;
  blank.textContent = q.sentence.answer;
  blank.className = 'blank ' + (correct ? 'ok' : 'bad');
}

function fillSentence(q) {
  const [before, after] = q.sentence.en.split('___');
  $('#fEn').innerHTML = esc(before) + '<mark>' + esc(q.sentence.answer) + '</mark>' + esc(after || '');
  $('#fTr').textContent = q.sentence.tr;
  $('#say').hidden = !ttsAvailable();
}

function fillMeaning(word) {
  $('#fMean').innerHTML = '<b>' + esc(word.word) + '</b> (' + esc(word.pos) + '): ' + esc(word.meaning);
}

function fillUsage(word) {
  $('#fUse').innerHTML = word.usage
    .map((u) => `<li><b>${esc(u.pattern)}</b>: ${esc(u.en)}<span class="otr">(${esc(u.tr)})</span></li>`)
    .join('');
}

function fillForms(word) {
  const verb = word.verb;
  if (verb) {
    const label = verb.related ? 'İlgili fiil: ' : '1-2-3 halleri: ';
    $('#fFormsT').textContent = label + verb.v1 + ' (' + verb.meaning + ')';
    const parts = [['1. hal', verb.v1], ['2. hal', verb.v2], ['3. hal', verb.v3]];
    $('#fForms').innerHTML = parts.map(([name, form]) => `<div><small>${name}</small><b>${esc(form)}</b></div>`).join('');
    $('#fChain').textContent = verb.v1 + ' → ' + verb.v2 + ' → ' + verb.v3;
  } else {
    $('#fFormsT').textContent = 'Kelime ailesi (fiil hali yok)';
    $('#fForms').innerHTML = '';
    $('#fChain').textContent = '';
  }
  $('#fForms').hidden = !verb;
  $('#fChain').hidden = !verb;
  $('#fFam').textContent = word.family.map((f) => (f.word === '—' ? f.tr : f.word + ': ' + f.tr)).join(' · ');
}

function showMatchFeedback(correct, mistakes) {
  openFeedback(correct);
  $('#fWordSecs').hidden = true;
  $('#fPairsBox').hidden = false;
  $('#fVerdict').textContent = correct ? 'Hepsi doğru!' : mistakes + ' hata ile tamamlandı';
  $('#fAnswer').textContent = '';
  $('#fPairs').innerHTML = question.pairs.map((p) => `<li><b>${esc(p.en)}</b>: ${esc(p.tr)}</li>`).join('');
}

function onNext() {
  if (!awaitingNext) return;
  awaitingNext = false;
  showNextQuestion();
}

function speakSentence() {
  if (!question || !question.sentence) return;
  speak(question.sentence.en.replace('___', question.sentence.answer));
}

// ---------- Done ----------
// Accuracy = questions answered right on the first try / total questions of the lesson.
function accuracyPercent() {
  if (!lesson.total) return 0;
  return Math.min(100, Math.round((lesson.correctFirstTry / lesson.total) * 100));
}

function finishLesson() {
  state.stats = updateStreak(state.stats, todayStr());
  saveState(state);
  const accuracy = accuracyPercent();
  $('#dXp').textContent = lessonXp;
  $('#dAcc').textContent = accuracy + '%';
  $('#dCnt').textContent = lessonWordCount;
  $('#dStreak').textContent = currentStreak(state.stats, todayStr());
  $('#dTitle').textContent = accuracy >= 90 ? 'Mükemmel ders!' : accuracy >= 60 ? 'Güzel gidiyor!' : 'Tekrar zamanı, devam!';
  $('#dNote').textContent = doneNote();
  renderMissed();
  showScreen('done');
}

// Words missed in this lesson, so the learner knows what to look at again.
function renderMissed() {
  $('#missedBox').hidden = lesson.missed.length === 0;
  $('#missed').innerHTML = lesson.missed.map((w) => `<li><b>${esc(w.word)}</b>: ${esc(w.meaning)}</li>`).join('');
  $('#copyMsg').textContent = '';
}

async function copyMissed() {
  const text = lesson.missed.map((w) => `${w.word}: ${w.meaning}`).join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('#copyMsg').textContent = 'Kopyalandı.';
  } catch (error) {
    $('#copyMsg').textContent = 'Kopyalanamadı. Listeyi seçip elle kopyalayabilirsin.';
  }
}

function doneNote() {
  if (lesson.practice) return 'Serbest tekrar: seviyeler değişmedi, sadece XP kazandın.';
  return pendingCounts().total > 0 ? 'Bugün daha bekleyen kelime var.' : 'Bugünlük tamam! Yarın tekrarların hazır olacak.';
}

// ---------- Keyboard ----------
function onKeyDown(event) {
  if ($('#lesson').hidden) return;
  if (event.key === 'Enter') {
    // A focused button keeps its own Enter (quit, listen, match tiles, options not picked yet).
    const button = event.target.closest('button');
    if (button && !button.disabled && !button.closest('[hidden]') && !button.matches('#opts .opt.sel')) return;
    event.preventDefault(); // stops a focused button from also firing its click
    if (awaitingNext) onNext();
    else checkCurrent();
    return;
  }
  const typing = event.target.tagName === 'INPUT';
  if (!typing && !answered && question && question.input === 'choice' && /^[1-4]$/.test(event.key)) {
    selectOption(Number(event.key) - 1);
  }
}

// After a mouse click on a listen button, Enter should go on with the lesson, not replay the sound.
// Keyboard "clicks" have detail 0 and keep their focus.
function returnFocusAfterMouse(event, selector) {
  if (event.detail > 0) $(selector).focus();
}

// ---------- Setup ----------
function bindEvents() {
  $('#start').addEventListener('click', startLesson);
  $('#startHard').addEventListener('click', startHardLesson);
  $('#again').addEventListener('click', startLesson);
  $('#home2').addEventListener('click', goHome);
  $('#copyMissed').addEventListener('click', copyMissed);
  $('#quit').addEventListener('click', goHome);
  $('#opts').addEventListener('click', (e) => {
    const button = e.target.closest('.opt');
    if (button) selectOption(Number(button.dataset.i));
  });
  $('#match').addEventListener('click', onMatchClick);
  $('#typed').addEventListener('input', updateCheckButton);
  $('#typeform').addEventListener('submit', (e) => e.preventDefault());
  $('#check').addEventListener('click', checkCurrent);
  $('#skip').addEventListener('click', giveUp);
  $('#next').addEventListener('click', onNext);
  $('#say').addEventListener('click', (e) => { speakSentence(); returnFocusAfterMouse(e, '#next'); });
  $('#listen').addEventListener('click', (e) => { speak(question.speak); returnFocusAfterMouse(e, '#typed'); });
  $('#slow').addEventListener('click', (e) => { speak(question.speak, 0.7); returnFocusAfterMouse(e, '#typed'); });
  $('#search').addEventListener('input', (e) => { searchText = e.target.value; resetListLimit(); renderWordList(); });
  $('#filters').addEventListener('click', (e) => {
    const button = e.target.closest('.pill');
    if (!button) return;
    filterMode = button.dataset.filter;
    resetListLimit();
    renderWordList();
  });
  $('#moreWords').addEventListener('click', showMoreWords);
  $('#limit').addEventListener('change', onLimitChange);
  $('#sound').addEventListener('change', onSoundChange);
  $('#theme').addEventListener('change', onThemeChange);
  $('#export').addEventListener('click', () => exportState(state));
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', onImportFile);
  document.addEventListener('keydown', onKeyDown);
}

async function loadWords() {
  try {
    const response = await fetch('data/words.json');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    words = await response.json();
  } catch (error) {
    $('#note').textContent = 'Kelimeler yüklenemedi. Siteyi bir sunucu üzerinden aç (ör. npx serve web).';
  }
}

async function init() {
  applyTheme();
  bindEvents();
  loadVoices();
  if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', loadVoices);
  renderHome();
  await loadWords();
  if (words.length > 0) renderHome();
}

init();
