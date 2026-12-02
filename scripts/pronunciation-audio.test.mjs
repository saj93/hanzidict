import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EXTRA_NATIVE_READINGS, getPronunciationAudio } from '../lib/pronunciationAudio.js';
import { getNativePronunciationUrl, pickDailyEntry } from '../lib/nativePronunciation.js';
import { getMandarinSpeech } from '../lib/mandarinSpeech.js';
import { GET as getPronunciation } from '../app/api/tts/route.js';

test('a known single-character reading uses its native tone recording', () => {
  assert.deepEqual(getPronunciationAudio('马', 'ma3'), {
    type: 'recording', url: '/audio/tones/native/cmn-ma3.mp3',
  });
  assert.equal(getPronunciationAudio('馬', 'ma\u030c').url, '/audio/tones/native/cmn-ma3.mp3');
});

test('native recording depends on the selected reading of a polyphonic character', () => {
  assert.equal(getPronunciationAudio('地', 'de5').type, 'service');
  assert.equal(getPronunciationAudio('地', 'di4').type, 'service');
  assert.equal(getPronunciationAudio('薄', 'bao2').url, '/audio/tones/native/cmn-bao2.mp3');
  assert.equal(getPronunciationAudio('薄', 'bo2').url, '/api/tts?v=10&text=%E8%96%84&pinyin=bo2');
  assert.match(getNativePronunciationUrl('薄', 'bo2'), /syllabs\/cmn-bo2\.mp3$/);
  assert.equal(getNativePronunciationUrl('地', 'de5'), null);
});

test('isolated readings outside Tone Practice use a matching human syllable recording', () => {
  assert.equal(getPronunciationAudio('黑', 'hei1').url, '/api/tts?v=10&text=%E9%BB%91&pinyin=hei1');
  assert.match(getNativePronunciationUrl('黑', 'hei1'), /syllabs\/cmn-hei1\.mp3$/);
  assert.equal(getNativePronunciationUrl('黑', 'hēi'), getNativePronunciationUrl('黑', 'hei1'));
  assert.match(getNativePronunciationUrl('女', 'nu:3'), /syllabs\/cmn-nv3\.mp3$/);
  assert.equal(getNativePronunciationUrl('黑', 'hei1 an4'), null);
  assert.equal(getNativePronunciationUrl('黑', null), null);
});

test('multi-character words pass the displayed reading to the contextual audio service', () => {
  const phrase = '你好';
  assert.deepEqual(getPronunciationAudio(phrase, 'ni3 hao3'), {
    type: 'service', url: '/api/tts?v=10&text=' + encodeURIComponent(phrase) + '&pinyin=ni3+hao3',
  });
  assert.equal(getPronunciationAudio('马').type, 'service');
  assert.equal(getPronunciationAudio('  '), null);
});

test('daily rotation prefers matching recordings and deduplicates entries', () => {
  const unrecorded = { simplified: '马马虎虎', pinyin: 'ma3 ma5 hu1 hu1' };
  const wrongReading = { simplified: '黑暗', pinyin: 'hei3 an4' };
  const recorded = { simplified: '黑暗', pinyin: 'hei1 an4' };
  const another = { simplified: '谢谢', pinyin: 'xie4 xie5' };
  const idiom = { simplified: '不知不觉', pinyin: 'bu4 zhi1 bu4 jue2' };
  const pool = [unrecorded, wrongReading, recorded, another, recorded, idiom];
  assert.equal(pickDailyEntry(pool, 2), idiom);
  assert.equal(pickDailyEntry(pool, 3), recorded);
  assert.equal(pickDailyEntry([unrecorded], 31), unrecorded);
  assert.equal(pickDailyEntry([], 31), null);
});

test('pronunciation endpoint serves recordings and never falls back to another service', async t => {
  const request = (text, pinyin) => new Request('https://hanzidict.test/api/tts?' + new URLSearchParams({ text, pinyin }));
  const audio = new Uint8Array([0xff, 0xfb, 0x14]);
  const fetchRecording = t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(new URL(url).hostname, 'cdn.jsdelivr.net');
    return new Response(audio, { headers: { 'Content-Type': 'audio/mpeg' } });
  });

  const missing = await getPronunciation(request('马马虎虎', 'ma3 ma5 hu1 hu1'));
  assert.equal(missing.status, 404);
  assert.equal(fetchRecording.mock.callCount(), 0);

  const recorded = await getPronunciation(request('黑暗', 'hei1 an4'));
  assert.equal(recorded.headers.get('X-Pronunciation-Source'), 'recorded');
  assert.deepEqual(new Uint8Array(await recorded.arrayBuffer()), audio);

  fetchRecording.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  assert.equal((await getPronunciation(request('黑暗', 'hei1 an4'))).status, 502);
  assert.equal(fetchRecording.mock.callCount(), 2);

  const greeting = await getPronunciation(request('你好！', 'nǐhǎo!'));
  assert.equal(greeting.status, 307);
  assert.equal(greeting.headers.get('Location'), 'https://hanzidict.test/audio/words/cmn-ni3-hao3.wav');
  assert.equal(readFileSync(new URL('../public/audio/words/cmn-ni3-hao3.wav', import.meta.url)).toString('ascii', 0, 4), 'RIFF');
  assert.equal(fetchRecording.mock.callCount(), 2);
});

test('native word recordings require a matching reading and reject ambiguous or missing entries', () => {
  assert.match(getNativePronunciationUrl('黑暗', 'hei1 an4'), /hsk\/cmn-%E9%BB%91%E6%9A%97\.mp3$/);
  assert.equal(getNativePronunciationUrl('黑暗', 'hēi àn'), getNativePronunciationUrl('黑暗', 'hei1 an4'));
  assert.equal(getNativePronunciationUrl('黑暗', 'hēi’àn'), getNativePronunciationUrl('黑暗', 'hei1an4'));
  assert.equal(getNativePronunciationUrl('谢谢', 'xiè xie'), getNativePronunciationUrl('谢谢', 'xie4 xie5'));
  assert.equal(getNativePronunciationUrl('谢谢', 'xièxie'), getNativePronunciationUrl('谢谢', 'xie4xie0'));
  assert.ok(getNativePronunciationUrl('谢谢', 'xiè xie'));
  assert.equal(getNativePronunciationUrl('黑暗', 'hěiàn'), null);
  assert.equal(getNativePronunciationUrl('黑暗', 'hei3 an4'), null);
  assert.equal(getNativePronunciationUrl('黑暗', null), null);
  assert.equal(getNativePronunciationUrl('你好', 'ni3 hao3'), '/audio/words/cmn-ni3-hao3.wav');
  assert.equal(getNativePronunciationUrl('重重', 'chong2 chong2'), null);
});

test('the restored idiom uses its bundled whole-word MP3 in both scripts', async () => {
  const path = '/audio/words/cmn-bu4-zhi1-bu4-jue2.mp3';
  assert.equal(getNativePronunciationUrl('不知不觉', 'bu4 zhi1 bu4 jue2'), path);
  assert.equal(getNativePronunciationUrl('不知不覺', 'bùzhī-bùjué'), path);
  assert.equal(getNativePronunciationUrl('不知不觉', 'bu4 zhi1 bu4 jiao4'), null);
  const url = 'https://hanzidict.test/api/tts?' + new URLSearchParams({ text: '不知不觉', pinyin: 'bu4 zhi1 bu4 jue2' });
  const response = await getPronunciation(new Request(url));
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('Location'), 'https://hanzidict.test' + path);
  assert.equal(readFileSync(new URL('../public' + path, import.meta.url)).length, 11105);
});

test('supplemental corpus fills gaps only for matching readings', () => {
  assert.match(getNativePronunciationUrl('停车场', 'tíngchēchǎng'), /\/SSB0273\/SSB02730118\.mp3$/);
  assert.equal(getNativePronunciationUrl('停车场', 'ting2 che1 chang2'), null);
});

test('the cloudy entry labels its joined human syllables', () => {
  const path = '/audio/words/cmn-duo1-yun2-syllables.wav';
  assert.equal(getNativePronunciationUrl('多云', 'duo1 yun2'), path);
  assert.equal(getNativePronunciationUrl('多雲', 'duōyún'), path);
  assert.equal(getNativePronunciationUrl('多云', 'duo4 yun2'), null);
  assert.equal(getPronunciationAudio('多云', 'duo1 yun2').label, 'Hear recorded syllables');
  assert.equal(readFileSync(new URL('../public' + path, import.meta.url)).toString('ascii', 0, 4), 'RIFF');
});

test('word pages use all recorded syllables when a whole-word recording is missing', async t => {
  const source = getPronunciationAudio('好学', 'hao4 xue2', true);
  const url = new URL(source.url, 'https://hanzidict.test');
  assert.equal(url.searchParams.get('fallback'), 'word');
  const upstream = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected upstream fetch'); });
  const response = await getPronunciation(new Request(url));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Pronunciation-Source'), 'syllables');
  assert.deepEqual((await response.json()).clips.map(clip => new URL(clip).pathname.split('/').at(-1)), [
    'cmn-hao4.mp3', 'cmn-%E5%AD%A6.mp3',
  ]);
  assert.equal(upstream.mock.callCount(), 0);
});

test('the clearer xué recording is shared by isolated characters and word fallbacks', async () => {
  const source = getPronunciationAudio('退学', 'tui4 xue2', true);
  const response = await getPronunciation(new Request('https://hanzidict.test' + source.url));
  assert.equal(response.headers.get('X-Pronunciation-Source'), 'syllables');
  const [tui, xue] = (await response.json()).clips;
  assert.match(tui, /\/syllabs\/cmn-tui4\.mp3$/);
  assert.match(xue, /\/hsk\/cmn-%E5%AD%A6\.mp3$/);
  assert.equal(xue, getNativePronunciationUrl('学', 'xue2'));
  assert.equal(xue, getNativePronunciationUrl('學', 'xué'));
  assert.match(getNativePronunciationUrl('自学', 'zi4 xue2'), /\/hsk\/cmn-%E8%87%AA%E5%AD%A6\.mp3$/);
  assert.match(getNativePronunciationUrl('留学', 'liu2 xue2'), /\/hsk\/cmn-%E7%95%99%E5%AD%A6\.mp3$/);
});

test('synthesized fallback sends the selected Mandarin tones to the fixed fallback voice', async t => {
  const audio = new Uint8Array([0xff, 0xfb, 0x14]);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).hostname, 'eastus.tts.speech.microsoft.com');
    assert.match(options.body, /name="zh-CN-XiaochenNeural"/);
    assert.match(options.body, /<phoneme alphabet="sapi" ph="ma 3 ma 5 hu 1 hu 1">马马虎虎<\/phoneme>/);
    return new Response(audio, { headers: { 'Content-Type': 'audio/mpeg' } });
  });
  assert.deepEqual(new Uint8Array(await getMandarinSpeech('马马虎虎', 'ma3 ma5 hu1 hu1', 'test-key')), audio);
});

test('the tone guide’s additional native examples exist and use different recordings', () => {
  const bytes = EXTRA_NATIVE_READINGS.map(({ audio }) => readFileSync(new URL('../public' + audio, import.meta.url)));
  assert.ok(bytes.every(clip => clip.length > 500));
  assert.notDeepEqual(bytes[0], bytes[1]);
  assert.equal(getPronunciationAudio('买', 'mǎi').url, EXTRA_NATIVE_READINGS[0].audio);
  assert.equal(getPronunciationAudio('卖', 'mài').url, EXTRA_NATIVE_READINGS[1].audio);
});
