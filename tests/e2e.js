// Plays the app in a real browser, the way a learner would.
// Run: npm ci && npm run test:e2e   (needs Google Chrome; set CHROME_PATH if it is somewhere unusual)
// Safari's engine: npx playwright-core install webkit && BROWSER=webkit npm run test:e2e

import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright-core';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const WORDS = JSON.parse(await readFile(WEB + 'data/words.json', 'utf8'));
const CSP = (await readFile(WEB + '_headers', 'utf8')).match(/Content-Security-Policy: (.*)/)[1];
const KEY = 'word-sprint-v1';

const server = http.createServer(async (request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  const file = path === '/' ? 'index.html' : path.slice(1);
  try {
    const body = await readFile(WEB + file);
    response.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] || 'text/plain', 'Content-Security-Policy': CSP, 'Cache-Control': 'no-store' });
    response.end(body);
  } catch (error) {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, resolve));
const URL_ = `http://localhost:${server.address().port}/`;
const inWebkit = process.env.BROWSER === 'webkit';
const chromeOptions = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
const browser = inWebkit ? await webkit.launch() : await chromium.launch(chromeOptions);

let failed = 0;

// Every test gets a fresh browser profile and must finish without console errors.
async function test(name, fn, { saved, fakeSpeech = false, allowErrors = false, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...options });
  if (saved) await context.addInitScript(([key, value]) => localStorage.getItem(key) ?? localStorage.setItem(key, value), [KEY, saved]);
  if (fakeSpeech) await context.addInitScript(replaceSpeech);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.setDefaultTimeout(5000);
  try {
    await page.goto(URL_);
    await fn(page, context);
    if (!allowErrors) assert.deepEqual(errors, []);
    console.log(`✓ ${name}`);
  } catch (error) {
    failed++;
    console.log(`✗ ${name}\n    ${error.message.split('\n').slice(0, 25).join('\n    ')}`);
  }
  await context.close();
}

// ---------- helpers ----------

// Test machines have no sound, so this writes down what would be read aloud.
function replaceSpeech() {
  window.spoken = [];
  const speech = { speak: (u) => window.spoken.push(u.text), cancel() {}, getVoices: () => [], addEventListener() {} };
  Object.defineProperty(window, 'speechSynthesis', { value: speech });
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
}

const text = (page, selector) => page.locator(selector).innerText();
const savedState = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const start = (page) => page.locator('#start:enabled').click();

function state(cards, rest = {}) {
  return JSON.stringify({ progress: cards, stats: {}, settings: {}, ...rest });
}

// Finds the right answer of the question on the screen, from the word list.
async function rightAnswer(page) {
  const shown = await page.evaluate(() => ({
    tag: document.querySelector('#qTag').textContent,
    prompt: document.querySelector('#qSent').textContent,
    options: [...document.querySelectorAll('#opts .opt span span')].map((el) => el.textContent),
  }));
  if (shown.tag === 'Anlamını seç') return WORDS.find((w) => w.word === shown.prompt).meaning;
  if (shown.tag === 'İngilizcesini seç') return WORDS.find((w) => w.meaning === shown.prompt && shown.options.includes(w.word.toLowerCase())).word.toLowerCase();
  if (shown.tag === 'Fiil hali') {
    const word = WORDS.find((w) => w.verb && shown.prompt.startsWith(w.verb.related ? `İlgili fiil: ${w.verb.v1} (${w.verb.meaning})` : `${w.verb.v1} →`));
    return shown.prompt.includes('2. hali') ? word.verb.v2 : word.verb.v3;
  }
  const answer = WORDS.flatMap((w) => w.sentences).find((s) => s.en.replace('___', '?') === shown.prompt).answer;
  return shown.options.length > 0 && (await page.isVisible('#opts')) ? answer.toLowerCase() : answer;
}

async function answerRight(page) {
  const answer = await rightAnswer(page);
  if (await page.isVisible('#opts')) await page.locator('#opts .opt', { has: page.getByText(answer, { exact: true }) }).first().click();
  else await page.fill('#typed', answer);
  await page.click('#check');
}

async function answerWrong(page) {
  if (await page.isVisible('#opts')) {
    const answer = await rightAnswer(page);
    const options = await page.locator('#opts .opt span span').allInnerTexts();
    await page.locator('#opts .opt').nth(options.findIndex((o) => o !== answer)).click();
  } else await page.fill('#typed', 'zzzz');
  await page.click('#check');
}

async function playMatch(page) {
  for (const id of await page.$$eval('#matchLeft .opt', (els) => els.map((el) => el.dataset.id))) {
    await page.click(`#matchLeft [data-id="${id}"]`);
    await page.click(`#matchRight [data-id="${id}"]`);
  }
}

// Plays until the summary. choose(n) says how to answer the n-th word question.
async function playLesson(page, choose) {
  for (let n = 0, guard = 0; !(await page.isVisible('#done')); guard++) {
    assert.ok(guard < 60, 'lesson never ends');
    if (await page.isVisible('#match')) await playMatch(page);
    else await choose(n++);
    await page.click('#next');
  }
}

// ---------- tests ----------

await test('"Bilmiyorum" is kind and is not counted as wrong', async (page) => {
  await start(page);
  assert.equal(await text(page, '#qNew'), 'Yeni kelime');
  await page.click('#skip');
  assert.equal(await page.getAttribute('#fb', 'class'), 'unknown');
  assert.equal(await text(page, '#fVerdict'), 'Yeni kelime, bilmemen normal');
  assert.match(await text(page, '#fAnswer'), /^Cevap: .*Ders bitmeden bir kez daha soracağım/);
  assert.equal(await page.locator('.opt.wrong, .blank.wrong').count(), 0);
  const { progress, stats } = await savedState(page);
  assert.deepEqual(Object.values(progress).map(({ box, right, wrong, unknown }) => [box, right, wrong, unknown]), [[0, 0, 0, 1]]);
  assert.equal(stats.xp, 0);
});

await test('a wrong answer still says what was wrong', async (page) => {
  await start(page);
  await answerWrong(page);
  assert.equal(await page.getAttribute('#fb', 'class'), 'wrong');
  assert.match(await text(page, '#fAnswer'), /Senin cevabın: .*Doğrusu:/);
  assert.equal(Object.values((await savedState(page)).progress)[0].wrong, 1);
});

await test('summary, home totals and word list agree', async (page) => {
  await start(page);
  await playLesson(page, (n) => (n === 0 ? page.click('#skip') : n === 1 ? answerWrong(page) : answerRight(page)));
  assert.deepEqual([await text(page, '#dRight'), await text(page, '#dWrong'), await text(page, '#dUnknown')], ['8', '1', '1']);
  assert.match(await text(page, '#dSummary'), /başarın %89/);
  assert.deepEqual(await page.locator('#missed .why').allInnerTexts(), ['yeni öğrendin', 'karıştırdın']);
  await page.click('#home2');
  assert.equal(await text(page, '#totals'), 'Şimdiye kadar 9 doğru, 1 yanlış, 1 bilmiyorum.');
  assert.equal(await text(page, '#startHard'), 'Zor kelimeleri çalış (1)');
});

await test('a lesson of only "Bilmiyorum" shows no success rate it cannot know', async (page) => {
  await start(page);
  let match = false;
  for (let guard = 0; !(await page.isVisible('#done')); guard++) {
    assert.ok(guard < 60);
    if (await page.isVisible('#match')) match = true;
    if (await page.isVisible('#match')) await playMatch(page);
    else await page.click('#skip');
    await page.click('#next');
  }
  assert.ok(match);
  assert.equal(await text(page, '#dTitle'), 'İyi çalıştın!');
  assert.equal(await text(page, '#dUnknown'), '9');
});

await test('the "Devam" bar never covers the verdict on a phone', async (page) => {
  await start(page);
  await page.click('#skip');
  await page.waitForFunction(() => document.activeElement.id === 'next');
  const [verdict, bar] = [await page.locator('#fVerdict').boundingBox(), await page.locator('#nextBar').boundingBox()];
  assert.ok(verdict.y >= 0 && verdict.y + verdict.height < bar.y, 'verdict is in view');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const panel = await page.locator('#fb').boundingBox();
  assert.ok(panel.y + panel.height <= bar.y, 'the end of the explanation is above the bar');
});

await test('keyboard only: number, Enter, Enter', async (page) => {
  await start(page);
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement.id === 'next');
  await page.keyboard.press('Enter');
  assert.equal(await page.isVisible('#fb'), false);
});

await test('back button leaves the lesson, not the app, and keeps the answers', async (page) => {
  await start(page);
  await page.click('#skip');
  await page.goBack();
  assert.equal(await page.isVisible('#home'), true);
  assert.match(await text(page, '#note'), /Bugün 1\/30/);
  await start(page); // and it works a second time
  await page.goBack();
  assert.equal(await page.isVisible('#home'), true);
  for (let i = 0; i < 20; i++) { // leaving and starting again quickly must work every time
    await start(page);
    await page.click('#quit');
    await page.waitForSelector('#home:not([hidden])');
  }
});

await test('the first tap on "Derse başla" counts right after changing a setting', async (page) => {
  await page.waitForSelector('#start:enabled');
  await page.fill('#limit', '5'); // saved when the field loses focus, which is during the tap below
  await page.click('#start');
  assert.equal(await page.isVisible('#lesson'), true);
  assert.equal((await savedState(page)).settings.dailyLimit, 5);
});

await test('reload in the middle of a lesson loses nothing', async (page) => {
  await start(page);
  await answerRight(page);
  await page.reload();
  await page.waitForSelector('#start:enabled');
  assert.equal(await text(page, '#sXp'), '10');
});

const boxFour = Object.fromEntries(WORDS.filter((w) => !w.verb).slice(0, 3).map((w) => [w.id, { box: 4, due: '2026-01-01', right: 4, wrong: 0 }]));

await test('listening can be swapped for typing without a penalty', async (page) => {
  for (let guard = 0; guard < 30; guard++) {
    await start(page);
    if ((await text(page, '#qTag')) === 'Dinle ve yaz') break;
    await page.click('#quit');
    await page.waitForSelector('#home:not([hidden])');
  }
  const sentence = await text(page, '#qSent');
  assert.equal((await page.evaluate(() => window.spoken)).at(-1), sentence.replace('?', await rightAnswer(page)));
  await page.click('#cantListen');
  assert.equal(await text(page, '#qTag'), 'Kelimeyi yaz');
  assert.equal(await text(page, '#qSent'), sentence);
  assert.equal(Object.values((await savedState(page))?.progress ?? {}).some((c) => c.wrong || c.unknown), false);
}, { saved: state(boxFour), fakeSpeech: true });

await test('one slip in a typed word is called close', async (page) => {
  for (let guard = 0; guard < 30; guard++) {
    await start(page);
    if (await page.isVisible('#typed')) break;
    await page.click('#quit');
    await page.waitForSelector('#home:not([hidden])');
  }
  const answer = await rightAnswer(page);
  await page.fill('#typed', answer.slice(0, -1) + 'q');
  await page.click('#check');
  assert.equal(await text(page, '#fVerdict'), 'Çok yakındı!');
}, { saved: state(boxFour), fakeSpeech: true });

await test('works offline after the first visit', async (page, context) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await start(page);
  await page.click('#skip');
  assert.equal(await page.getAttribute('#fb', 'class'), 'unknown');
}, { allowErrors: true });

await test('a failed download can be tried again', async (page) => {
  await page.route('**/words.json', (route) => route.abort());
  await page.reload();
  await page.click('#retry');
  await page.unroute('**/words.json');
  await page.click('#retry');
  await start(page);
  assert.equal(await page.isVisible('#lesson'), true);
}, { allowErrors: true, serviceWorkers: 'block' });

await test('two open tabs do not overwrite each other', async (page, context) => {
  const other = await context.newPage();
  await other.goto(URL_);
  await other.waitForSelector('#start:enabled');
  await start(page);
  await answerRight(page);
  await other.waitForFunction(() => document.querySelector('#sXp').textContent === '10');
  await other.selectOption('#theme', 'dark');
  assert.equal((await savedState(page)).stats.xp, 10);
});

await test('import can be undone, and a wrong file changes nothing', async (page) => {
  await page.waitForSelector('#start:enabled');
  await page.setInputFiles('#importFile', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(state({}, { stats: { xp: 5 } })) });
  await page.waitForSelector('#undoImport');
  assert.equal(await text(page, '#sXp'), '5');
  await page.click('#undoImport');
  assert.equal(await text(page, '#sXp'), '70');
  await page.setInputFiles('#importFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from('hello') });
  await page.waitForFunction(() => document.querySelector('#settingsMsg').textContent.includes('değişmedi'));
  assert.equal(await text(page, '#sXp'), '70');
}, { saved: state({}, { stats: { xp: 70 } }) });

await test('tells the learner when progress cannot be saved', async (page) => {
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
  await start(page);
  await page.click('#skip');
  assert.equal(await page.isVisible('#saveWarning'), true);
});

for (const width of [320, 390, 768, 1280]) {
  await test(`no sideways scrolling at ${width}px`, async (page) => {
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.waitForSelector('#start:enabled');
    assert.ok((await overflow()) <= 0, 'home');
    await start(page);
    await playLesson(page, async () => {
      await page.click('#skip');
      assert.ok((await overflow()) <= 0, 'feedback');
    });
    assert.ok((await overflow()) <= 0, 'summary');
  }, { viewport: { width, height: 800 } });
}

await browser.close();
server.close();
console.log(failed === 0 ? '\nAll browser tests passed' : `\n${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
