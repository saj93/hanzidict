// Run against a local production server, never the public site.
// RELATED_TEST_ORIGIN=http://127.0.0.1:3506 node scripts/related-recovery-ui.integration.cjs
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const origin = process.env.RELATED_TEST_ORIGIN || 'http://127.0.0.1:3506';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname));
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  try {
    for (const failures of [1, 2]) {
      const ctx = await browser.newContext({ viewport: { width: failures === 1 ? 1280 : 390, height: 900 }, serviceWorkers: 'block' });
      const calls = { word: 0, related: 0, examples: 0, characters: 0 }, errors = [];
      if (failures === 2) await ctx.addInitScript(() => localStorage.setItem('hanzidict-dark', 'true'));
      await ctx.route('**/*', async r => {
        const u = new URL(r.request().url());
        if (u.origin !== origin) return r.abort();
        if (u.pathname === '/api/search') {
          calls.word++;
          return r.fulfill({ json: { results: [{ id: 1, simplified: '你好', traditional: '你好', pinyin: 'ni3 hao3', definitions: 'hello', hsk_level: 1 }], total: 1 } });
        }
        if (u.pathname === '/api/related') {
          calls.related++;
          if (calls.related <= failures) return r.fulfill({ status: 503, json: { error: 'Fixture outage' } });
          await new Promise(resolve => setTimeout(resolve, 200));
          return r.fulfill({ json: { results: [{ simplified: '你们', traditional: '你們', pinyin: 'ni3 men5', definitions: 'you (plural)', hsk_level: 1 }] } });
        }
        if (u.pathname === '/api/example') calls.examples++;
        if (u.pathname === '/api/word-characters') calls.characters++;
        if (u.pathname.startsWith('/api/')) return r.fulfill({ json: { results: [], isPremium: false } });
        return r.continue();
      });
      const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
      await p.goto(origin + '/word/' + encodeURIComponent('你好'), { waitUntil: 'domcontentloaded' });
      const card = p.locator('.side-card').filter({ hasText: 'Related words' });
      await p.locator('.hanzi-glyph').first().waitFor();
      if (failures === 2) {
        const retry = card.getByRole('button', { name: 'Retry related words', exact: true });
        await retry.waitFor(); assert.equal(calls.related, 2);
        assert.ok(await p.locator('.hanzi-glyph').first().isVisible());
        const before = { ...calls };
        await retry.click(); await card.getByText('Loading…', { exact: true }).waitFor();
        assert.equal(calls.word, before.word); assert.equal(calls.examples, before.examples); assert.equal(calls.characters, before.characters);
      }
      await card.locator('.related-row').waitFor();
      assert.equal(calls.related, failures + 1); assert.equal(calls.word, 1);
      assert.equal(await card.getByRole('button', { name: 'Retry related words', exact: true }).count(), 0);
      assert.ok(!(await card.innerText()).includes('No related words found'));
      await p.reload({ waitUntil: 'domcontentloaded' }); await p.locator('.related-row').waitFor();
      assert.equal(calls.related, failures + 1); assert.equal(calls.word, 1);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      console.log(failures === 1 ? 'PASS transient 503 recovers automatically and is cached.' : 'PASS repeated failures stop; manual retry reloads only related words and preserves the main entry.');
      await ctx.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
