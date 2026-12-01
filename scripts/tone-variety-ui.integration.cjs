// Run against a local production server: TONE_TEST_ORIGIN=http://127.0.0.1:3505 node scripts/tone-variety-ui.integration.cjs
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const data = require('../content/tone-practice.json');
const origin = process.env.TONE_TEST_ORIGIN || 'http://127.0.0.1:3505';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname), 'Use a local server.');
const clipMap = new Map(data.flatMap(s => s.tones.map(c => [c.audio, { ...c, syllable: s.syllable }])));
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  try {
    async function setup(width) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      await context.addInitScript(() => {
        window.toneClipsPlayed = [];
        const nativePlay = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          window.toneClipsPlayed.push(new URL(this.src, location.href).pathname);
          return nativePlay.call(this);
        };
      });
      const errors = [], tts = [];
      await context.route('**/*', r => {
        const u = new URL(r.request().url());
        if (u.origin !== origin) return r.abort();
        if (u.pathname === '/api/tts') tts.push(u.pathname);
        if (u.pathname.startsWith('/api/')) return r.fulfill({ json: { isPremium: false, results: [] } });
        return r.continue();
      });
      const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
      await page.goto(origin + '/learn/tones', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Play audio', exact: true }).waitFor();
      return { context, page, errors, tts };
    }
    const t = await setup(1280), p = t.page;
    const ready = () => p.locator('.tone-answers button:enabled').first().waitFor();
    const current = async () => clipMap.get(await p.evaluate(() => window.toneClipsPlayed.at(-1)));
    const play = p.getByRole('button', { name: 'Play audio', exact: true });
    await play.click(); await ready(); const first = await current();
    await play.click(); await ready(); assert.deepEqual(await current(), first, 'Play must keep the same question');
    const questions = [];
    for (let i = 0; i < 45; i++) {
      await ready(); const q = await current(); assert.ok(q, 'Unknown clip');
      assert.ok(!questions.slice(-20).some(previous => previous.syllable === q.syllable));
      questions.push(q);
      await p.getByRole('button', { name: new RegExp('^Tone ' + q.tone + ':') }).click();
      await ready();
    }
    assert.equal(new Set(questions.slice(0, 40).map(q => q.syllable)).size, 40);
    assert.equal(new Set(questions.map(q => q.audio)).size, 45);
    assert.deepEqual([1, 2, 3, 4].map(tone => questions.slice(0, 40).filter(q => q.tone === tone).length), [10, 10, 10, 10]);
    assert.match(await p.locator('.tone-stats').innerText(), /Correct:\s*45/);
    assert.match(await p.locator('.tone-stats').innerText(), /Accuracy:\s*100%/);
    const beforeCompare = await current();
    await p.getByRole('button', { name: 'Compare tones', exact: true }).click();
    assert.equal(await p.locator('.tone-compare button').count(), 4);
    await p.locator('.tone-compare button').first().click(); await ready();
    await play.click(); await ready(); assert.deepEqual(await current(), beforeCompare, 'Comparing must not change the question');
    await p.getByRole('button', { name: 'Start over', exact: true }).click();
    await play.click(); await ready();
    const resetQuestion = await current();
    assert.ok(![...questions, beforeCompare].slice(-20).some(q => q.syllable === resetQuestion.syllable));
    assert.match(await p.locator('.tone-stats').innerText(), /Correct:\s*0/);
    assert.equal(await p.locator('.tone-feedback').count(), 0);
    assert.equal(await p.getByRole('button', { name: /Slower|Next syllable/ }).count(), 0);
    assert.ok((await p.locator('.tone-footnote').innerText()).includes('160 sounds'));
    assert.deepEqual(t.errors, []); assert.deepEqual(t.tts, []);
    console.log('PASS 45-question real-audio session: 40 distinct syllables, balanced tones, no recent repeats, replay, compare and reset.');
    await t.context.close();
    const m = await setup(390); await m.page.locator('.theme-btn').click();
    await m.page.getByRole('button', { name: 'Play audio', exact: true }).click();
    await m.page.locator('.tone-answers button:enabled').first().waitFor();
    assert.equal(await m.page.locator('.tone-answers button').count(), 4);
    assert.ok(await m.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(m.errors, []); assert.deepEqual(m.tts, []);
    console.log('PASS mobile dark theme: audio plays, compact single-syllable controls, no live TTS calls.');
    await m.context.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
