// Home screen: numbers, word list and settings.
import { todayStr, isDue, isLearned, isHard, hardWords, newWordsLeft, newWordsToday, currentStreak, answerTotals } from './srs.js';
import { exportState, importFile } from './storage.js';
import { session, save } from './session.js';
import { searchKey } from './answers.js';
import { $, esc } from './dom.js';

const LIST_PAGE = 50; // how many words the list shows at a time

const EMPTY_LIST = {
  all: 'Bu aramaya uyan kelime yok.',
  new: 'Yeni kelime kalmadı, hepsini gördün.',
  learning: 'Şu an öğrendiğin kelime yok. Bir ders başlat.',
  learned: 'Henüz yok. Bir kelime 3 çubuğa ulaşınca burada görünür.',
  hard: 'Zorlandığın kelime yok.',
};

let filterMode = 'all'; // all | new | learning | learned | hard
let searchText = '';
let listLimit = LIST_PAGE;
let beforeImport = null; // state to go back to with "Geri al"

// ---------- numbers ----------

// How many words are due today and how many new words can still be started.
export function pendingCount() {
  const { words, state } = session;
  const today = todayStr();
  const due = words.filter((w) => isDue(state.progress[w.id], today)).length;
  const unseen = words.filter((w) => !state.progress[w.id]).length;
  return due + Math.min(newWordsLeft(state.stats, today, state.settings.dailyLimit), unseen);
}

export function renderHome() {
  renderStats();
  renderWordList();
  renderSettings();
}

function renderStats() {
  const { words, state } = session;
  const pending = pendingCount();
  $('#sStreak').textContent = currentStreak(state.stats, todayStr());
  $('#sXp').textContent = state.stats.xp;
  $('#sDue').textContent = pending;
  $('#sLearn').textContent = words.filter((w) => isLearned(state.progress[w.id])).length + '/' + words.length;
  $('#start').disabled = false;
  $('#start').textContent = pending > 0 ? 'Derse başla' : 'Serbest tekrar yap';
  $('#note').textContent = todayNote(pending);
  const hardCount = hardWords(words, state.progress).length;
  $('#startHard').hidden = hardCount === 0;
  $('#startHard').textContent = `Zor kelimeleri çalış (${hardCount})`;
  renderTotals();
}

function todayNote(pending) {
  const { stats, settings } = session.state;
  const fresh = `Bugün ${newWordsToday(stats, todayStr())}/${settings.dailyLimit} yeni kelime.`;
  return pending > 0 ? fresh : fresh + ' Bekleyen kelime yok, istersen serbest tekrar yapabilirsin.';
}

function renderTotals() {
  const { right, wrong, unknown } = answerTotals(session.state.progress);
  $('#totals').hidden = right + wrong + unknown === 0;
  $('#totals').textContent = `Şimdiye kadar ${right} doğru, ${wrong} yanlış, ${unknown} bilmiyorum.`;
}

// ---------- word list ----------

function matchesFilter(word) {
  const card = session.state.progress[word.id];
  if (filterMode === 'new') return !card;
  if (filterMode === 'learning') return !!card && !isLearned(card);
  if (filterMode === 'learned') return isLearned(card);
  if (filterMode === 'hard') return isHard(card);
  return true;
}

function matchesSearch(word, key) {
  return searchKey(word.word).includes(key) || searchKey(word.meaning).includes(key);
}

function wordChip(word) {
  const box = session.state.progress[word.id]?.box || 0;
  const bars = [1, 2, 3, 4, 5].map((i) => `<i class="${i <= box ? 'on' : ''}"></i>`).join('');
  return `<li class="chip"><b lang="en">${esc(word.word)}</b><small>${esc(word.pos)} · ${esc(word.meaning)}</small><div class="lv" role="img" aria-label="Seviye ${box}/5">${bars}</div></li>`;
}

function renderWordList() {
  const key = searchKey(searchText);
  const shown = session.words.filter((w) => matchesFilter(w) && matchesSearch(w, key));
  $('#wordCount').textContent = shown.length > 0 ? shown.length + ' kelime' : EMPTY_LIST[key ? 'all' : filterMode];
  $('#words').innerHTML = shown.slice(0, listLimit).map(wordChip).join('');
  const hiddenCount = shown.length - listLimit;
  $('#moreWords').hidden = hiddenCount <= 0;
  $('#moreWords').textContent = `Daha fazla göster (${hiddenCount} kelime daha)`;
  for (const button of document.querySelectorAll('#filters .pill')) {
    button.setAttribute('aria-pressed', button.dataset.filter === filterMode);
  }
}

// A new search or filter starts the list from the top again.
function changeList(change) {
  change();
  listLimit = LIST_PAGE;
  renderWordList();
}

// ---------- settings ----------

function renderSettings() {
  const { dailyLimit, sound, theme } = session.state.settings;
  $('#limit').value = dailyLimit;
  $('#sound').checked = sound;
  $('#theme').value = theme;
}

export function applyTheme() {
  const { theme } = session.state.settings;
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

function onLimitChange() {
  const typed = $('#limit').value;
  const limit = typed === '' ? 30 : Math.round(Number(typed));
  session.state.settings.dailyLimit = Math.min(100, Math.max(5, limit));
  save();
  renderHome();
}

function useState(state, message, undoState) {
  session.state = state;
  beforeImport = undoState;
  save();
  applyTheme();
  renderHome();
  $('#settingsMsg').textContent = message;
  $('#undoImport').hidden = !undoState;
}

async function onImportFile() {
  const file = $('#importFile').files[0];
  if (!file) return;
  try {
    useState(await importFile(file), 'İlerleme yüklendi.', session.state);
  } catch (error) {
    $('#settingsMsg').textContent = 'Bu dosya bir Kelime Koşusu ilerleme dosyası değil. İlerlemen değişmedi.';
  }
  $('#importFile').value = '';
}

export function bindHome() {
  $('#search').addEventListener('input', () => changeList(() => (searchText = $('#search').value)));
  $('#filters').addEventListener('click', (event) => {
    const button = event.target.closest('.pill');
    if (button) changeList(() => (filterMode = button.dataset.filter));
  });
  $('#moreWords').addEventListener('click', () => {
    listLimit += LIST_PAGE;
    renderWordList();
  });
  $('#limit').addEventListener('change', onLimitChange);
  $('#sound').addEventListener('change', () => {
    session.state.settings.sound = $('#sound').checked;
    save();
  });
  $('#theme').addEventListener('change', () => {
    session.state.settings.theme = $('#theme').value;
    applyTheme();
    save();
  });
  $('#export').addEventListener('click', () => exportState(session.state));
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', onImportFile);
  $('#undoImport').addEventListener('click', () => useState(beforeImport, 'Önceki ilerlemen geri geldi.', null));
}
