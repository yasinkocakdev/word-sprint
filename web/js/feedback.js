// The panel under an answered question: what the answer was, what it means and how it is used.
import { RIGHT, WRONG, UNKNOWN } from './srs.js';
import { isChoiceCorrect } from './quiz.js';
import { isCloseMiss } from './answers.js';
import { $, esc } from './dom.js';

const PRAISES = ['Harika!', 'Doğru!', 'Süper!'];

// Shows the panel for a normal question.
// answer = { outcome, input, requeued, isNew, canListen }
export function showAnswerFeedback(question, answer) {
  openPanel(answer.outcome, verdict(question, answer), answerLine(question, answer));
  $('#fWordSecs').hidden = false;
  $('#fPairsBox').hidden = true;
  if (question.input === 'choice') markOptions(question, answer);
  fillBlank(question, answer.outcome);
  fillSentence(question, answer.canListen);
  fillMeaning(question.word);
  fillUsage(question.word);
  fillForms(question.word);
}

// Shows the panel for the match round.
export function showMatchFeedback(question, mistakes) {
  openPanel(mistakes === 0 ? RIGHT : WRONG, mistakes === 0 ? 'Hepsi doğru!' : 'Tamamladın', mistakes === 0 ? '' : `${mistakes} yanlış eşleşme oldu. Çiftlere bir daha bak.`);
  $('#fWordSecs').hidden = true;
  $('#fPairsBox').hidden = false;
  $('#fPairs').innerHTML = question.pairs.map((p) => `<li><b lang="en">${esc(p.en)}</b>: ${esc(p.tr)}</li>`).join('');
}

function openPanel(outcome, title, line) {
  $('#fb').hidden = false;
  $('#fb').className = outcome;
  $('#next').className = 'btn ' + outcome;
  $('#fVerdict').textContent = title;
  $('#fAnswer').innerHTML = line;
  $('#announce').textContent = title + ' ' + $('#fAnswer').textContent; // for screen readers
}

function verdict(question, { outcome, input, isNew }) {
  if (outcome === RIGHT) return PRAISES[Math.floor(Math.random() * PRAISES.length)];
  if (outcome === UNKNOWN) return isNew ? 'Yeni kelime, bilmemen normal' : 'Sorun değil, birlikte bakalım';
  return question.input === 'text' && isCloseMiss(input, question.answer) ? 'Çok yakındı!' : 'Bu sefer olmadı';
}

function answerLine(question, { outcome, input, requeued }) {
  const answer = `<b>${esc(question.answer)}</b>`;
  const again = requeued ? ' Ders bitmeden bir kez daha soracağım.' : '';
  if (outcome === WRONG) return `Senin cevabın: <s>${esc(input.trim())}</s> · Doğrusu: ${answer}.${again}`;
  return `Cevap: ${answer}.${again}`;
}

// Lock the options, show every meaning, color the right one and a wrong pick.
function markOptions(question, { outcome, input }) {
  document.querySelectorAll('#opts .opt').forEach((button, i) => {
    const { text } = question.options[i];
    button.disabled = true;
    button.classList.remove('sel');
    button.querySelector('.otr').hidden = false;
    if (isChoiceCorrect(question, text)) button.classList.add('right');
    else if (outcome === WRONG && text === input) button.classList.add('wrong');
  });
}

function fillBlank(question, outcome) {
  const blank = $('#blank');
  if (!blank) return;
  blank.textContent = question.sentence.answer;
  blank.className = 'blank ' + outcome;
}

function fillSentence({ sentence }, canListen) {
  const [before, after] = sentence.en.split('___');
  $('#fEn').innerHTML = esc(before) + '<mark>' + esc(sentence.answer) + '</mark>' + esc(after);
  $('#fTr').textContent = sentence.tr;
  $('#say').hidden = !canListen;
}

function fillMeaning(word) {
  $('#fMean').innerHTML = `<b lang="en">${esc(word.word)}</b> · ${esc(word.pos)} · ${esc(word.meaning)}`;
}

function fillUsage(word) {
  $('#fUse').innerHTML = word.usage
    .map((u) => `<li><span lang="en"><b>${esc(u.pattern)}</b>: ${esc(u.en)}</span><span class="otr">(${esc(u.tr)})</span></li>`)
    .join('');
}

function fillForms({ verb, family }) {
  $('#fForms').hidden = !verb;
  $('#fChain').hidden = !verb;
  if (verb) {
    $('#fFormsT').textContent = `${verb.related ? 'İlgili fiil' : '1-2-3 halleri'}: ${verb.v1} (${verb.meaning})`;
    const forms = [verb.v1, verb.v2, verb.v3];
    $('#fForms').innerHTML = forms.map((form, i) => `<div><small>${i + 1}. hal</small><b lang="en">${esc(form)}</b></div>`).join('');
    $('#fChain').textContent = forms.join(' → ');
  } else {
    $('#fFormsT').textContent = 'Kelime ailesi (fiil hali yok)';
  }
  $('#fFam').textContent = family.map((f) => (f.word === '—' ? f.tr : f.word + ': ' + f.tr)).join(' · ');
}
