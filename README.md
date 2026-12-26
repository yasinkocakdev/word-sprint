<img src="docs/cover.png" alt="Word Sprint: letter tiles racing on a running track. I don't know is a perfectly good answer" width="100%">

# Word Sprint (Kelime Koşusu)

[![CI](https://github.com/yasinkocakdev/word-sprint/actions/workflows/ci.yml/badge.svg)](https://github.com/yasinkocakdev/word-sprint/actions/workflows/ci.yml)

English vocabulary in short daily lessons, for Turkish speakers. A1 to B2, 634 words, spaced repetition, works offline.

**Try it:** https://word-sprint.yasinkocakdev.workers.dev

![Home screen, the "I do not know" panel and the lesson summary on a phone](docs/screenshot.png)

I wanted to study my own word list in short lessons instead of with flat flashcards. Every word comes with example sentences, and after each answer the app explains what the sentence means, how the word is used and, for verbs, its three forms. Words you keep getting wrong come back; the ones you know wait longer.

## Features

**Question types** (a word is never asked twice in one lesson with the same type or the same sentence):

| Type | What you do | When |
|---|---|---|
| A | Fill the blank, 4 choices | box 0–2 |
| B | Fill the blank by typing (hint: first letter + length) | box 2+ |
| C | English word → Turkish meaning, 4 choices | box 0–1 |
| D | Turkish meaning → English word, 4 choices | box 0–2 |
| E | Listen and type the missing word (Web Speech API) | box 2+ |
| F | Verb forms: "bring → 2nd form?" | box 3+, words with a verb |
| G | Match 5 words with 5 meanings | once per lesson (6+ words) |

- **Spaced repetition:** Leitner boxes 0–5 with intervals of 0 / 1 / 3 / 7 / 14 / 30 days. A correct answer moves the word up one box; a wrong one sends it back to box 0 and it comes back the same day.
- **"I don't know" is not a mistake:** "Bilmiyorum" shows the answer in a calm blue panel, keeps your combo, and is counted apart from wrong answers in the summary, the totals and the hard words. The word still comes back, because it still has to be learned.
- **Missed words come back differently:** a missed word returns at the end of the lesson with a different question type and a different sentence, so you learn the word, not the answer.
- **Feedback after every answer** (the match round just lists its pairs): the translation behind every option, the sentence with its translation (with a "listen" button), meaning, usage examples and the 1st/2nd/3rd verb forms.
- **Hard words:** each lesson ends with the words you missed (one tap copies the list), and the home screen offers an extra round with the words you miss most. That round is practice, so boxes and review dates don't change.
- **Game elements:** XP (+10 per correct answer, +5 bonus on a 3+ combo), combo counter, daily streak, progress bar, lesson summary.
- **Your data stays in your browser** (localStorage). Export / import your progress as a JSON file to move to another device.
- Works without internet after the first visit, and can be added to a phone's home screen.
- No sound right now? "Şu an dinleyemiyorum" turns a listening question into a typing one, without a penalty.
- Light and dark theme, works on a 400px phone screen, keyboard shortcuts (1–4, Enter), respects `prefers-reduced-motion`.
- Typing is forgiving where it should be: British spellings (organise = organize), the Turkish ı/İ and a full stop added by the keyboard are accepted. One wrong letter is still wrong, but the app says it was close.
- Wrong options never share a meaning with the right answer (*thus* is not offered next to *therefore*).

## How to run

```bash
npx serve web
```

Then open the address it prints. Browsers block JavaScript modules and `fetch()` for pages opened straight from disk (`file://`), so double-clicking `web/index.html` leaves the start button stuck on "Yükleniyor…" (loading); use a local server like the one above.

Tests (Node 18+):

```bash
npm test                     # learning rules and web/data/words.json; needs nothing installed
npm ci && npm run test:e2e   # plays the app in Google Chrome: answers, offline, back button, two tabs…
```

## How the code is organised

| File in `web/js/` | Job |
|---|---|
| `app.js` | Starts the app, moves between the screens |
| `home.js`, `lesson.js`, `feedback.js` | The screens |
| `srs.js`, `quiz.js`, `answers.js` | The learning rules, without any page code, so they are easy to test |
| `session.js`, `storage.js` | The learner's progress: in memory, in the browser and as a file |
| `speech.js`, `dom.js` | Small helpers |

`web/sw.js` keeps a copy of the app for offline use. A new file in `web/` that the app needs must be added to its list.

## Built with

- Vanilla JavaScript (ES modules), HTML and CSS — no framework, no build step, no requests to other sites
- Web Speech API for pronunciation
- Cloudflare Workers (static assets) for hosting

Built with the help of Claude Code.

## License

MIT © Yasin Koçak. The Nunito font in `web/fonts/` has its own license (SIL OFL 1.1).
