import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EXTRA_NATIVE_READINGS, getPronunciationAudio } from '../lib/pronunciationAudio.js';
import { getNativeWordAudioUrl } from '../lib/nativeWordAudio.js';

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
  assert.equal(getPronunciationAudio('薄', 'bo2').type, 'service');
});

test('multi-character words pass the displayed reading to the contextual audio service', () => {
  const phrase = '你好';
  assert.deepEqual(getPronunciationAudio(phrase, 'ni3 hao3'), {
    type: 'service', url: '/api/tts?v=5&text=' + encodeURIComponent(phrase) + '&pinyin=ni3+hao3',
  });
  assert.equal(getPronunciationAudio('马').type, 'service');
  assert.equal(getPronunciationAudio('  '), null);
});

test('native word recordings require a matching reading and reject ambiguous or missing entries', () => {
  assert.match(getNativeWordAudioUrl('黑暗', 'hei1 an4'), /cmn-%E9%BB%91%E6%9A%97\.mp3$/);
  assert.equal(getNativeWordAudioUrl('黑暗', 'hēi àn'), getNativeWordAudioUrl('黑暗', 'hei1 an4'));
  assert.equal(getNativeWordAudioUrl('谢谢', 'xiè xie'), getNativeWordAudioUrl('谢谢', 'xie4 xie5'));
  assert.ok(getNativeWordAudioUrl('谢谢', 'xiè xie'));
  assert.equal(getNativeWordAudioUrl('黑暗', 'hei3 an4'), null);
  assert.equal(getNativeWordAudioUrl('黑暗', null), null);
  assert.equal(getNativeWordAudioUrl('你好', 'ni3 hao3'), null);
  assert.equal(getNativeWordAudioUrl('重重', 'chong2 chong2'), null);
});

test('the tone guide’s additional native examples exist and use different recordings', () => {
  const bytes = EXTRA_NATIVE_READINGS.map(({ audio }) => readFileSync(new URL('../public' + audio, import.meta.url)));
  assert.ok(bytes.every(clip => clip.length > 500));
  assert.notDeepEqual(bytes[0], bytes[1]);
  assert.equal(getPronunciationAudio('买', 'mǎi').url, EXTRA_NATIVE_READINGS[0].audio);
  assert.equal(getPronunciationAudio('卖', 'mài').url, EXTRA_NATIVE_READINGS[1].audio);
});
