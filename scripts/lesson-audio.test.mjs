import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LESSON_READINGS, getLessonReading } from '../lib/lessonAudio.js';
import { getPronunciationAudio } from '../lib/pronunciationAudio.js';
import { GET } from '../app/api/tts/route.js';

const request = (text, pinyin) => new Request('https://hanzidict.test/api/tts?' + new URLSearchParams({ text, pinyin, fallback: 'lesson' }));

test('every unit phrase, vocabulary item and verb has a lesson playback route', () => {
  assert.ok(LESSON_READINGS.length > 300);
  for (const { hanzi, pinyin } of LESSON_READINGS) {
    assert.ok(getLessonReading(hanzi, pinyin), hanzi);
    const source = getPronunciationAudio(hanzi, pinyin, false, true);
    assert.ok(source);
    if (source.type === 'service') {
      assert.equal(new URL(source.url, 'https://test').searchParams.get('fallback'), 'lesson');
    }
  }
  assert.equal(getLessonReading('早上好！', 'wrong reading'), null);
  assert.equal(getLessonReading('arbitrary expensive request', 'hello'), null);
  assert.equal(getLessonReading('你好', undefined), null);
});

test('all authored lesson readings produce audio without a database lookup', async t => {
  const previous = process.env.AZURE_TTS_KEY;
  process.env.AZURE_TTS_KEY = 'fixture-key';
  const audio = new Uint8Array([0xff, 0xfb, 1, 2]);
  const voices = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (new URL(url).hostname === 'eastus.tts.speech.microsoft.com') {
      voices.push(options.body);
      assert.match(options.body, /zh-CN-XiaochenNeural/);
    } else assert.ok(['cdn.jsdelivr.net', 'raw.githubusercontent.com'].includes(new URL(url).hostname));
    return new Response(audio, { headers: { 'Content-Type': 'audio/mpeg' } });
  });
  try {
    for (const { hanzi, pinyin } of LESSON_READINGS) {
      const response = await GET(request(hanzi, pinyin));
      assert.ok([200, 307].includes(response.status), hanzi);
      if (response.status === 200) {
        assert.equal(response.headers.get('Content-Type'), 'audio/mpeg', hanzi);
        assert.deepEqual(new Uint8Array(await response.arrayBuffer()), audio);
        assert.match(response.headers.get('Cache-Control'), /max-age=/);
      }
    }
    assert.ok(voices.length > 200);
    assert.ok(voices.some(ssml => ssml.includes('早上好！')));
    assert.equal((await GET(request('not a lesson', 'test'))).status, 404);
  } finally {
    if (previous === undefined) delete process.env.AZURE_TTS_KEY;
    else process.env.AZURE_TTS_KEY = previous;
  }
});

test('a transient lesson service failure is retryable and never cached as missing', async t => {
  const previous = process.env.AZURE_TTS_KEY;
  process.env.AZURE_TTS_KEY = 'fixture-key';
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => ++attempts === 1
    ? new Response(null, { status: 503 })
    : new Response(new Uint8Array([0xff, 0xfb, 1]), { headers: { 'Content-Type': 'audio/mpeg' } }));
  try {
    const failed = await GET(request('早上好！', 'Zǎoshang hǎo!'));
    assert.equal(failed.status, 503);
    assert.equal(failed.headers.get('Cache-Control'), null);
    const retried = await GET(request('早上好！', 'Zǎoshang hǎo!'));
    assert.equal(retried.status, 200);
    assert.equal(retried.headers.get('X-Pronunciation-Source'), 'synthesized');
  } finally {
    if (previous === undefined) delete process.env.AZURE_TTS_KEY;
    else process.env.AZURE_TTS_KEY = previous;
  }
});
