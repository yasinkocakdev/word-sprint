// Kelime Koşusu: starts the app and moves between the screens.
// home.js and lesson.js draw the screens; srs.js, quiz.js and answers.js hold the learning rules.
import { session, followOtherTabs } from './session.js';
import { initSpeech, stopSpeaking } from './speech.js';
import { bindHome, renderHome, applyTheme } from './home.js';
import { bindLesson, startLesson, startHardLesson } from './lesson.js';
import { $, showScreen } from './dom.js';

function goHome() {
  stopSpeaking();
  if (session.words.length > 0) renderHome();
  showScreen('home');
}

// A lesson gets its own history entry, so the phone's back button goes home instead of leaving the app.
function openLesson(start) {
  if (!history.state?.lesson) history.pushState({ lesson: true }, '');
  start();
}

function leaveLesson() {
  if (history.state?.lesson) history.back(); // "popstate" then calls goHome
  else goHome();
}

async function loadWords() {
  $('#start').disabled = true;
  $('#start').textContent = 'Yükleniyor…';
  $('#retry').hidden = true;
  $('#note').textContent = '';
  try {
    const response = await fetch('data/words.json');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    session.words = await response.json();
    document.body.classList.remove('loading');
    renderHome();
  } catch (error) {
    $('#start').textContent = 'Kelimeler yüklenemedi';
    $('#note').textContent = 'İnternet bağlantını kontrol edip tekrar dene. İlerlemen güvende.';
    $('#retry').hidden = false;
  }
}

function init() {
  applyTheme();
  initSpeech();
  bindHome();
  bindLesson();
  $('#start').addEventListener('click', () => openLesson(startLesson));
  $('#startHard').addEventListener('click', () => openLesson(startHardLesson));
  $('#again').addEventListener('click', () => openLesson(startLesson));
  $('#home2').addEventListener('click', leaveLesson);
  $('#quit').addEventListener('click', leaveLesson);
  $('#retry').addEventListener('click', loadWords);
  window.addEventListener('popstate', () => {
    // Safari can report the last "back" after a new lesson has already started: stay in that lesson.
    if (!history.state?.lesson) goHome();
  });
  if (history.state) history.replaceState(null, ''); // page reloaded during a lesson
  followOtherTabs(() => {
    applyTheme();
    if (!$('#home').hidden && session.words.length > 0) renderHome();
  });
  loadWords();
  navigator.serviceWorker?.register('sw.js').catch(() => {}); // offline use is a bonus
}

init();
