import { convert } from 'pinyin-pro';
import words from '../content/native-word-audio.json' with { type: 'json' };
import syllableIds from '../content/native-syllable-audio.json' with { type: 'json' };

const collection = 'https://cdn.jsdelivr.net/gh/hugolpz/audio-cmn@f759a0f18f27690742957619e1248ed91e9b3f2c/64k/';
const syllables = new Set(syllableIds);

export function getNativePronunciationUrl(text, pinyin) {
  if (typeof pinyin !== 'string' || !pinyin.trim() || pinyin.length > 80) return null;
  const isCharacter = /^\p{Unified_Ideograph}$/u.test(text);
  if (!isCharacter && !Object.hasOwn(words, text)) return null;

  const reading = pinyin.trim().toLowerCase().normalize('NFC').replaceAll('u:', 'v')
    .split(/\s+/).map(syllable => /[0-5]$/.test(syllable) ? syllable : convert(syllable, { format: 'symbolToNum' }))
    .join(' ').replaceAll('ü', 'v').replace(/0\b/g, '5');

  if (isCharacter) {
    return syllables.has(reading) ? `${collection}syllabs/cmn-${reading}.mp3` : null;
  }
  if (words[text] !== reading) return null;
  return `${collection}hsk/cmn-${encodeURIComponent(text)}.mp3`;
}
