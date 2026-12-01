import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EXTRA_NATIVE_READINGS, getPronunciationAudio } from '../lib/pronunciationAudio.js';
import { getNativePronunciationUrl } from '../lib/nativePronunciation.js';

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
  assert.equal(getPronunciationAudio('薄', 'bo2').url, '/api/tts?v=6&text=%E8%96%84&pinyin=bo2');
  assert.match(getNativePronunciationUrl('薄', 'bo2'), /syllabs\/cmn-bo2\.mp3$/);
  assert.equal(getNativePronunciationUrl('地', 'de5'), null);
});

test('isolated readings outside Tone Practice use a matching human syllable recording', () => {
  assert.equal(getPronunciationAudio('黑', 'hei1').url, '/api/tts?v=6&text=%E9%BB%91&pinyin=hei1');
  assert.match(getNativePronunciationUrl('黑', 'hei1'), /syllabs\/cmn-hei1\.mp3$/);
  assert.equal(getNativePronunciationUrl('黑', 'hēi'), getNativePronunciationUrl('黑', 'hei1'));
  assert.match(getNativePronunciationUrl('女', 'nu:3'), /syllabs\/cmn-nv3\.mp3$/);
  assert.equal(getNativePronunciationUrl('黑', 'hei1 an4'), null);
  assert.equal(getNativePronunciationUrl('黑', null), null);
});

test('multi-character words pass the displayed reading to the contextual audio service', () => {
  const phrase = '你好';
  assert.deepEqual(getPronunciationAudio(phrase, 'ni3 hao3'), {
    type: 'service', url: '/api/tts?v=6&text=' + encodeURIComponent(phrase) + '&pinyin=ni3+hao3',
  });
  assert.equal(getPronunciationAudio('马').type, 'service');
  assert.equal(getPronunciationAudio('  '), null);
});

test('native word recordings require a matching reading and reject ambiguous or missing entries', () => {
  assert.match(getNativePronunciationUrl('黑暗', 'hei1 an4'), /hsk\/cmn-%E9%BB%91%E6%9A%97\.mp3$/);
  assert.equal(getNativePronunciationUrl('黑暗', 'hēi àn'), getNativePronunciationUrl('黑暗', 'hei1 an4'));
  assert.equal(getNativePronunciationUrl('谢谢', 'xiè xie'), getNativePronunciationUrl('谢谢', 'xie4 xie5'));
  assert.ok(getNativePronunciationUrl('谢谢', 'xiè xie'));
  assert.equal(getNativePronunciationUrl('黑暗', 'hei3 an4'), null);
  assert.equal(getNativePronunciationUrl('黑暗', null), null);
  assert.equal(getNativePronunciationUrl('你好', 'ni3 hao3'), null);
  assert.equal(getNativePronunciationUrl('重重', 'chong2 chong2'), null);
});

test('the tone guide’s additional native examples exist and use different recordings', () => {
  const bytes = EXTRA_NATIVE_READINGS.map(({ audio }) => readFileSync(new URL('../public' + audio, import.meta.url)));
  assert.ok(bytes.every(clip => clip.length > 500));
  assert.notDeepEqual(bytes[0], bytes[1]);
  assert.equal(getPronunciationAudio('买', 'mǎi').url, EXTRA_NATIVE_READINGS[0].audio);
  assert.equal(getPronunciationAudio('卖', 'mài').url, EXTRA_NATIVE_READINGS[1].audio);
});
