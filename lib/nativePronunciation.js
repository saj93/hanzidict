import { convert } from 'pinyin-pro';
import words from '../content/native-word-audio.json' with { type: 'json' };
import syllableIds from '../content/native-syllable-audio.json' with { type: 'json' };

const collection = 'https://cdn.jsdelivr.net/gh/hugolpz/audio-cmn@f759a0f18f27690742957619e1248ed91e9b3f2c/64k/';
const syllables = new Set(syllableIds);
const supplementalWords = {
  你好: { reading: 'ni3 hao3', url: '/audio/words/cmn-ni3-hao3.wav' },
};
const incompleteWordClips = new Set(['不知不觉']);

function matchesWordReading(pinyin, reading, expected) {
  if (reading === expected) return true;
  const compact = pinyin.replace(/\s/g, '').replaceAll('0', '5');
  if (compact === expected.replaceAll(' ', '')) return true;
  const marked = expected.split(' ').map(syllable => (
    convert(syllable.replace(/5$/, ''), { format: 'numToSymbol' })
  )).join('').replaceAll('ü', 'v');
  return compact === marked;
}

export function getNativePronunciationUrl(text, pinyin) {
  if (typeof text !== 'string') return null;
  if (typeof pinyin !== 'string' || !pinyin.trim() || pinyin.length > 80) return null;
  text = text.replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '');
  const isCharacter = /^\p{Unified_Ideograph}$/u.test(text);
  const supplemental = Object.hasOwn(supplementalWords, text) ? supplementalWords[text] : null;
  const expected = supplemental?.reading
    ?? (Object.hasOwn(words, text) && !incompleteWordClips.has(text) ? words[text] : null);
  if (!isCharacter && !expected) return null;

  const normalized = pinyin.toLowerCase().normalize('NFC').replaceAll('u:', 'v')
    .replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '').replace(/[\s'’·-]+/g, ' ');
  const reading = normalized
    .split(' ').map(syllable => /[0-5]$/.test(syllable) ? syllable : convert(syllable, { format: 'symbolToNum' }))
    .join(' ').replaceAll('ü', 'v').replace(/0\b/g, '5');

  if (isCharacter) {
    return syllables.has(reading) ? `${collection}syllabs/cmn-${reading}.mp3` : null;
  }
  if (!matchesWordReading(normalized.replaceAll('ü', 'v'), reading, expected)) return null;
  if (supplemental) return supplemental.url;
  return `${collection}hsk/cmn-${encodeURIComponent(text)}.mp3`;
}

export function pickDailyEntry(entries, dayOfYear) {
  const firstByWord = new Map();
  const recordedByWord = new Map();
  for (const entry of entries) {
    if (!firstByWord.has(entry.simplified)) firstByWord.set(entry.simplified, entry);
    if (!recordedByWord.has(entry.simplified) && getNativePronunciationUrl(entry.simplified, entry.pinyin)) {
      recordedByWord.set(entry.simplified, entry);
    }
  }
  const pool = [...(recordedByWord.size ? recordedByWord : firstByWord).values()];
  return pool.length ? pool[dayOfYear % pool.length] : null;
}
