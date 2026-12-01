import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EXTRA_NATIVE_READINGS, getPronunciationAudio } from '../lib/pronunciationAudio.js';

test('a known single-character reading uses its native tone recording', () => {
  assert.deepEqual(getPronunciationAudio('马', 'ma3'), {
    type: 'recording', url: '/audio/tones/native/cmn-ma3.mp3',
  });
  assert.equal(getPronunciationAudio('馬', 'ma\u030c').url, '/audio/tones/native/cmn-ma3.mp3');
});

test('native recording depends on the selected reading of a polyphonic character', () => {
  assert.equal(getPronunciationAudio('地', 'de5').type, 'synthesis');
  assert.equal(getPronunciationAudio('地', 'di4').type, 'synthesis');
  assert.equal(getPronunciationAudio('薄', 'bao2').url, '/audio/tones/native/cmn-bao2.mp3');
  assert.equal(getPronunciationAudio('薄', 'bo2').type, 'synthesis');
});

test('phrase rhythm and sandhi stay with the contextual voice', () => {
  const phrase = '你好';
  assert.deepEqual(getPronunciationAudio(phrase, 'ni3 hao3'), {
    type: 'synthesis', url: '/api/tts?v=2&text=' + encodeURIComponent(phrase),
  });
  assert.equal(getPronunciationAudio('马').type, 'synthesis');
  assert.equal(getPronunciationAudio('  '), null);
});

test('the tone guide’s additional native examples exist and use different recordings', () => {
  const bytes = EXTRA_NATIVE_READINGS.map(({ audio }) => readFileSync(new URL('../public' + audio, import.meta.url)));
  assert.ok(bytes.every(clip => clip.length > 500));
  assert.notDeepEqual(bytes[0], bytes[1]);
  assert.equal(getPronunciationAudio('买', 'mǎi').url, EXTRA_NATIVE_READINGS[0].audio);
  assert.equal(getPronunciationAudio('卖', 'mài').url, EXTRA_NATIVE_READINGS[1].audio);
});
