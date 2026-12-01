import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pinyin } from 'pinyin-pro';
import { createToneDeck, TONE_CLIP_COUNT, toneAccuracy, getToneVariants, playToneSequence } from '../lib/tonePractice.js';
import data from '../content/tone-practice.json' with { type: 'json' };

test('The expanded pool has distinct MP3s and correctly labelled single-syllable tones', () => {
  assert.ok(data.length >= 40);
  assert.equal(TONE_CLIP_COUNT, data.length * 4);
  const hashes = new Set(), paths = new Set();
  for (const syllable of data) for (const clip of syllable.tones) {
    assert.equal(pinyin(clip.hanzi, { toneType: 'num' }), syllable.syllable + clip.tone);
    const file = readFileSync(new URL('../public' + clip.audio, import.meta.url));
    assert.ok(file.length > 500);
    assert.ok(file.subarray(0, 3).toString() === 'ID3' || file[0] === 0xff);
    paths.add(clip.audio); hashes.add(createHash('sha256').update(file).digest('hex'));
  }
  assert.equal(paths.size, TONE_CLIP_COUNT);
  assert.equal(hashes.size, TONE_CLIP_COUNT);
});

function seeded(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}

test('Every round uses each syllable once with balanced tones; each cycle uses all clips', () => {
  for (const seed of [1, 42, 1234]) {
    const deck = createToneDeck(seeded(seed));
    for (let cycle = 0; cycle < 4; cycle++) {
      const clips = new Set();
      for (let round = 0; round < 4; round++) {
        const bases = new Set(), counts = [0, 0, 0, 0];
        for (let i = 0; i < data.length; i++) {
          const question = deck.next();
          bases.add(question.syllable); clips.add(question.audio); counts[question.tone - 1]++;
          assert.equal(getToneVariants(question.syllable).length, 4);
        }
        assert.equal(bases.size, data.length);
        assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
      }
      assert.equal(clips.size, TONE_CLIP_COUNT);
    }
  }
});

test('Recent syllables stay out for 20 questions, and identical sounds stay apart across cycles', () => {
  for (const random of [seeded(71), seeded(305), () => 0]) {
    const deck = createToneDeck(random), recent = [], lastAudio = new Map();
    for (let i = 0; i < 3000; i++) {
      const question = deck.next();
      assert.ok(!recent.includes(question.syllable));
      if (lastAudio.has(question.audio)) assert.ok(i - lastAudio.get(question.audio) >= 3 * data.length + 1);
      lastAudio.set(question.audio, i); recent.push(question.syllable);
      if (recent.length > Math.floor(data.length / 2)) recent.shift();
    }
  }
});

test('Independent sessions do not share question-selection state', () => {
  const a = createToneDeck(seeded(123)), b = createToneDeck(seeded(123));
  const expected = Array.from({ length: 60 }, () => a.next());
  assert.deepEqual(Array.from({ length: 60 }, () => b.next()), expected);
});

test('Accuracy uses correct and wrong answers, including an unanswered session', () => {
  assert.equal(toneAccuracy(0, 0), null);
  assert.equal(toneAccuracy(1, 0), 100);
  assert.equal(toneAccuracy(0, 1), 0);
  assert.equal(toneAccuracy(44, 1), 98);
  assert.equal(toneAccuracy(2, 1), 67);
});

class FakeAudio extends EventTarget {
  calls = [];
  sourceChanges = 0;
  set src(value) { this.source = value; this.sourceChanges++; }
  get src() { return this.source; }
  play() { this.calls.push(this.src); queueMicrotask(() => this.dispatchEvent(new Event('ended'))); return Promise.resolve(); }
  pause() {}
}
test('Audio plays with pitch preserved, and cancellation prevents playback', async () => {
  const audio = new FakeAudio();
  await playToneSequence(audio, [{ audio: '/one.mp3' }, { audio: '/two.mp3' }], { rate: 0.75 });
  assert.deepEqual(audio.calls, ['/one.mp3', '/two.mp3']);
  assert.equal(audio.preservesPitch, true);
  assert.equal(audio.playbackRate, 0.75);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(playToneSequence(audio, [{ audio: '/three.mp3' }], { signal: controller.signal }), e => e.name === 'AbortError');
  assert.equal(audio.calls.length, 2);
});

test('Replaying a prepared clip seeks to the start without reloading its source', async () => {
  const audio = new FakeAudio();
  audio.src = '/ready.mp3';
  audio.currentTime = 0.4;
  await playToneSequence(audio, [{ audio: '/ready.mp3' }]);
  assert.equal(audio.sourceChanges, 1);
  assert.equal(audio.currentTime, 0);
  assert.deepEqual(audio.calls, ['/ready.mp3']);
});
