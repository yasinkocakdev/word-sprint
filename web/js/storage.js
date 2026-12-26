// Saves and loads the learner's progress in localStorage, and exports/imports it as a JSON file.
// Every localStorage call is inside try/catch because browsers can block storage.

import { todayStr } from './srs.js';

const STORAGE_KEY = 'word-sprint-v1';
const BROKEN_KEY = 'word-sprint-broken'; // unreadable data is kept here instead of being overwritten
const MAX_BOX = 5;

export const DEFAULT_STATE = {
  progress: {},
  stats: { xp: 0, streak: 0, lastDay: '', newDay: '', newCount: 0 },
  settings: { dailyLimit: 30, sound: true, theme: 'auto' },
};

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// ---------- cleaning: saved data can be old, damaged or edited by hand ----------

function count(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function day(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
}

// A card without a valid date gets '', which sorts before every date: the word is simply due now.
function cleanCard(card) {
  return {
    box: Math.min(count(card.box), MAX_BOX),
    due: day(card.due),
    right: count(card.right),
    wrong: count(card.wrong),
    unknown: count(card.unknown),
  };
}

function cleanProgress(progress) {
  const cards = Object.entries(isPlainObject(progress) ? progress : {});
  return Object.fromEntries(cards.filter(([, card]) => isPlainObject(card)).map(([id, card]) => [id, cleanCard(card)]));
}

function cleanStats(stats) {
  const s = isPlainObject(stats) ? stats : {};
  return { xp: count(s.xp), streak: count(s.streak), lastDay: day(s.lastDay), newDay: day(s.newDay), newCount: count(s.newCount) };
}

function cleanSettings(settings) {
  const s = { ...DEFAULT_STATE.settings, ...(isPlainObject(settings) ? settings : {}) };
  const limit = Math.round(Number(s.dailyLimit));
  return {
    dailyLimit: Number.isFinite(limit) ? Math.min(100, Math.max(5, limit)) : DEFAULT_STATE.settings.dailyLimit,
    sound: s.sound !== false,
    theme: ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto',
  };
}

function cleanState(raw) {
  const data = isPlainObject(raw) ? raw : {};
  return { progress: cleanProgress(data.progress), stats: cleanStats(data.stats), settings: cleanSettings(data.settings) };
}

// ---------- localStorage ----------

export function loadState() {
  let text = null;
  try {
    text = localStorage.getItem(STORAGE_KEY);
    return cleanState(text ? JSON.parse(text) : null);
  } catch (error) {
    keepBroken(text);
    return cleanState(null);
  }
}

function keepBroken(text) {
  try {
    if (text) localStorage.setItem(BROKEN_KEY, text);
  } catch (error) {
    // Storage is blocked or full: nothing more we can do.
  }
}

// Returns true if saved, false if the browser refused.
export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    return false;
  }
}

// Calls back with the new state when another tab of the app saves.
export function onOtherTabSave(callback) {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY && event.newValue) callback(loadState());
  });
}

// Asks the browser not to delete the progress when it needs space. It may say no.
export function askToKeepData() {
  navigator.storage?.persist?.().catch(() => {});
}

// ---------- JSON file ----------

// Pure: turns the text of an exported file into a state. Throws if it is not valid.
export function parseImported(text) {
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (error) {
    // Handled below, together with valid JSON that is not a progress file.
  }
  if (!isPlainObject(data) || !isPlainObject(data.progress)) throw new Error('Geçersiz dosya');
  return cleanState(data);
}

// Browser only: downloads the state as a JSON file.
export function exportState(state) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `word-sprint-progress-${todayStr()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000); // some browsers read the file after the click
}

// Browser only: reads a chosen file and returns a Promise of the new state.
export async function importFile(file) {
  return parseImported(await file.text());
}
