import { convert } from 'pinyin-pro';
import aishellWords from '../content/aishell-word-audio.json' with { type: 'json' };
import words from '../content/native-word-audio.json' with { type: 'json' };
import syllableIds from '../content/native-syllable-audio.json' with { type: 'json' };

const collection = 'https://cdn.jsdelivr.net/gh/hugolpz/audio-cmn@f759a0f18f27690742957619e1248ed91e9b3f2c/64k/';
const aishellCollection = 'https://raw.githubusercontent.com/fbngrm/mandarin-sentence-audio/d5517c95830785e077c2fc10e6587f425066da9a/audio/aishell3/';
const syllables = new Set(syllableIds);
const supplementalWords = {
  你好: { reading: 'ni3 hao3', url: '/audio/words/cmn-ni3-hao3.wav' },
  不知不觉: { reading: 'bu4 zhi1 bu4 jue2', url: '/audio/words/cmn-bu4-zhi1-bu4-jue2.mp3' },
  多云: { reading: 'duo1 yun2', url: '/audio/words/cmn-duo1-yun2-syllables.wav' },
};
const incompleteWordClips = new Set(['不知不觉']);

function getSyllableRecordingUrl(reading) {
  // The headword recording has a clearer second-tone rise than the syllable clip.
  if (reading === 'xue2') return `${collection}hsk/cmn-${encodeURIComponent('学')}.mp3`;
  return `${collection}syllabs/cmn-${reading}.mp3`;
}

function matchesWordReading(pinyin, reading, expected) {
  if (reading === expected) return true;
  const compact = pinyin.replace(/\s/g, '').replaceAll('0', '5');
  if (compact === expected.replaceAll(' ', '')) return true;
  const marked = expected.split(' ').map(syllable => (
    convert(syllable.replace(/5$/, ''), { format: 'numToSymbol' })
  )).join('').replaceAll('ü', 'v');
  return compact === marked;
}

export function getNumberedPinyin(pinyin) {
  if (typeof pinyin !== 'string' || !pinyin.trim() || pinyin.length > 200) return [];
  return pinyin.toLowerCase().normalize('NFC').replaceAll('u:', 'v')
    .replace(/[\s'’·-]+/g, ' ').trim().split(' ')
    .map(syllable => /[0-5]$/.test(syllable) ? syllable : convert(syllable, { format: 'symbolToNum' }))
    .map(syllable => syllable.replaceAll('ü', 'v').replace(/0$/, '5'));
}

export function getRecordedSyllableUrls(text, pinyin) {
  if (!/^\p{Unified_Ideograph}+$/u.test(text)) return null;
  const reading = getNumberedPinyin(pinyin);
  if (reading.length !== [...text].length || !reading.every(syllable => syllables.has(syllable))) return null;
  return reading.map(getSyllableRecordingUrl);
}

export function getNativePronunciationUrl(text, pinyin) {
  if (typeof text !== 'string') return null;
  if (typeof pinyin !== 'string' || !pinyin.trim() || pinyin.length > 80) return null;
  text = text.replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '');
  if (text === '不知不覺') text = '不知不觉';
  if (text === '多雲') text = '多云';
  const isCharacter = /^\p{Unified_Ideograph}$/u.test(text);
  const supplemental = Object.hasOwn(supplementalWords, text) ? supplementalWords[text] : null;
  const expected = supplemental?.reading
    ?? (Object.hasOwn(words, text) && !incompleteWordClips.has(text) ? words[text] : null);
  const alternatives = Object.hasOwn(aishellWords, text) ? aishellWords[text] : [];
  if (!isCharacter && !expected && !alternatives.length) return null;

  const normalized = pinyin.toLowerCase().normalize('NFC').replaceAll('u:', 'v')
    .replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '').replace(/[\s'’·-]+/g, ' ');
  const reading = getNumberedPinyin(normalized).join(' ');

  if (isCharacter && syllables.has(reading)) {
    return getSyllableRecordingUrl(reading);
  }
  const comparable = normalized.replaceAll('ü', 'v');
  if (!isCharacter && expected && matchesWordReading(comparable, reading, expected)) {
    return supplemental?.url ?? `${collection}hsk/cmn-${encodeURIComponent(text)}.mp3`;
  }
  const alternative = alternatives.find(([pinyin]) => matchesWordReading(comparable, reading, pinyin));
  if (!alternative) return null;
  const [, id] = alternative;
  return `${aishellCollection}${id.slice(0, 7)}/${id}.mp3`;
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
