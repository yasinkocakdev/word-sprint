// Reads English text aloud with the browser's own voices (Web Speech API).

// Clear voices, best first. Lists on Apple devices also hold joke voices (Albert, Bells…),
// so "the first en-US voice" is not good enough.
const GOOD_VOICES = [/^Samantha/, /^Google US English/, /^Microsoft (Aria|Jenny|Zira)/, /^(Alex|Daniel|Karen)/];

let voice = null;

export function pickVoice(voices) {
  const english = voices.filter((v) => v.lang.replace('_', '-').startsWith('en'));
  for (const name of GOOD_VOICES) {
    const match = english.find((v) => name.test(v.name));
    if (match) return match;
  }
  return english.find((v) => v.default) || null; // null: the browser picks one for "en-US"
}

export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function initSpeech() {
  if (!speechSupported()) return;
  const load = () => {
    voice = pickVoice(speechSynthesis.getVoices());
  };
  load();
  speechSynthesis.addEventListener?.('voiceschanged', load); // old Safari has no such event
}

export function speak(text, rate = 0.95) {
  if (!speechSupported() || !text) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = rate;
  if (voice) utterance.voice = voice;
  speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if (speechSupported()) speechSynthesis.cancel();
}
