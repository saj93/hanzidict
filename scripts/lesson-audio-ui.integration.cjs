// Local production server only. Exercises real decoding/playback with a bundled recording.
const { chromium } = require('playwright-core');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const origin = process.env.LESSON_TEST_ORIGIN || 'http://127.0.0.1:3507';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname));
const wave = readFileSync('public/audio/words/cmn-ni3-hao3.wav');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'], headless: true });
  try {
    for (const mobile of [false, true]) {
      const context = await browser.newContext({ viewport: { width: mobile ? 390 : 1280, height: 900 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
      let requests = 0, failNext = null;
      const errors = [];
      await context.addInitScript(() => {
        window.audioStarts = 0;
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) { window.audioStarts++; return start.apply(this, args); };
      });
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.protocol === 'blob:') return route.continue();
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/api/tts') {
          requests++;
          assert.equal(url.searchParams.get('fallback'), 'lesson');
          if (failNext) {
            const failure = failNext;
            failNext = null;
            if (failure === 'json') return route.fulfill({ json: { error: 'Invalid audio body' } });
            if (failure === 'corrupt') return route.fulfill({ body: 'not audio', contentType: 'audio/mpeg' });
            return route.fulfill({ status: 503, json: { error: 'Test outage' } });
          }
          await new Promise(resolve => setTimeout(resolve, 150));
          return route.fulfill({ body: wave, headers: { 'Content-Type': 'audio/wave', 'X-Pronunciation-Source': 'synthesized' } });
        }
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { isPremium: false, results: [] } });
        return route.continue();
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      for (let unit = 1; unit <= 11; unit++) {
        await page.goto(`${origin}/learn/${unit}`, { waitUntil: 'domcontentloaded' });
        const button = page.locator('.pb-phrase:not(.pb-phrase-blurred) .speak-btn').nth(unit === 1 ? 1 : 0);
        if (unit <= 3 && mobile) {
          failNext = ['outage', 'json', 'corrupt'][unit - 1];
          await button.click();
          await page.getByText('Audio unavailable. Try again.', { exact: true }).waitFor();
          assert.equal(await button.isEnabled(), true);
        }
        const before = requests;
        await button.click();
        await page.waitForFunction(() => window.audioStarts === 1);
        await page.waitForFunction(() => !document.querySelector('.speak-btn.speaking'));
        assert.equal(await page.getByText('Audio unavailable. Try again.', { exact: true }).count(), 0);
        assert.equal(await button.getAttribute('aria-label'), 'Hear synthesized pronunciation');
        await button.click();
        await page.waitForFunction(() => window.audioStarts === 2);
        assert.equal(requests, before + 1, 'Second playback must reuse audio');
        if (unit === 1) {
          await page.getByRole('button', { name: /Vocabulary/ }).click();
          await page.locator('.verb-audio .speak-btn').first().click();
          await page.waitForFunction(() => window.audioStarts === 3);
        }
      }
      // Leaving a lesson during the request must cancel it without starting stale audio.
      await page.goto(`${origin}/learn/1`, { waitUntil: 'domcontentloaded' });
      await page.locator('.pb-phrase:not(.pb-phrase-blurred) .speak-btn').nth(2).click();
      await page.getByRole('button', { name: /Vocabulary/ }).click();
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => window.audioStarts), 0);
      assert.deepEqual(errors, []);
      console.log(`PASS ${mobile ? 'mobile' : 'desktop'}: all 11 units decode/play audio, vocabulary plays, replay uses cache, navigation cancels playback${mobile ? ', outages/invalid responses/corrupt audio recover on retry' : ''}.`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
