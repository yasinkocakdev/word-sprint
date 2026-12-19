// Saves and loads the learner's progress in localStorage, and exports/imports it as a JSON file.
// Every localStorage call is inside try/catch because browsers can block storage.

import { todayStr } from './srs.js';

const STORAGE_KEY = 'word-sprint-v1';

export const DEFAULT_STATE = {
  progress: {},
  stats: { xp: 0, streak: 0, lastDay: '', newDay: '', newCount: 0 },
  settings: { dailyLimit: 30, sound: true, theme: 'auto' },
};

function copyDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Keeps settings valid even if someone edited the file by hand.
function cleanSettings(settings) {
  const limit = Math.round(Number(settings.dailyLimit));
  settings.dailyLimit = Number.isFinite(limit) ? Math.min(100, Math.max(5, limit)) : 30;
  settings.sound = settings.sound !== false;
  if (!['auto', 'light', 'dark'].includes(settings.theme)) settings.theme = 'auto';
  return settings;
}

// Puts saved data on top of the defaults, so missing fields always exist.
function mergeWithDefaults(raw) {
  const state = copyDefaults();
  if (!isPlainObject(raw)) return state;
  if (isPlainObject(raw.progress)) state.progress = raw.progress;
  if (isPlainObject(raw.stats)) Object.assign(state.stats, raw.stats);
  if (isPlainObject(raw.settings)) Object.assign(state.settings, raw.settings);
  cleanSettings(state.settings);
  return state;
}

export function loadState() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return copyDefaults();
    return mergeWithDefaults(JSON.parse(text));
  } catch (error) {
    return copyDefaults();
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

// Pure: turns the text of an exported file into a state. Throws if it is not valid.
export function parseImported(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error('Geçersiz dosya');
  }
  if (!isPlainObject(data) || !isPlainObject(data.progress)) {
    throw new Error('Geçersiz dosya');
  }
  return mergeWithDefaults(data);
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
  URL.revokeObjectURL(url);
}

// Browser only: reads a chosen file and returns a Promise of the new state.
export async function importFile(file) {
  const text = await file.text();
  return parseImported(text);
}
