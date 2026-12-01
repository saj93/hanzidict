import { convert } from 'pinyin-pro';
import recordings from '../content/native-word-audio.json' with { type: 'json' };

const collection = 'https://cdn.jsdelivr.net/gh/hugolpz/audio-cmn@f759a0f18f27690742957619e1248ed91e9b3f2c/64k/hsk/';

export function getNativeWordAudioUrl(text, pinyin) {
  if (!Object.hasOwn(recordings, text) || typeof pinyin !== 'string' || pinyin.length > 80) return null;

  const reading = pinyin.trim().toLowerCase().normalize('NFC').replaceAll('u:', 'v')
    .split(/\s+/).map(syllable => /[0-5]$/.test(syllable) ? syllable : convert(syllable, { format: 'symbolToNum' }))
    .join(' ').replaceAll('ü', 'v').replace(/0\b/g, '5');

  if (recordings[text] !== reading) return null;
  return `${collection}cmn-${encodeURIComponent(text)}.mp3`;
}
