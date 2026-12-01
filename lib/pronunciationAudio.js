import practiceSyllables from '../content/tone-practice.json' with { type: 'json' };

export const EXTRA_NATIVE_READINGS = [
  { syllable: 'mai', tone: 3, pinyin: 'mǎi', audio: '/audio/tones/native/cmn-mai3.mp3' },
  { syllable: 'mai', tone: 4, pinyin: 'mài', audio: '/audio/tones/native/cmn-mai4.mp3' },
];

const readings = [
  ...practiceSyllables.flatMap(({ syllable, tones }) => tones.map(clip => ({ ...clip, syllable }))),
  ...EXTRA_NATIVE_READINGS,
];
const recordings = new Map(readings.flatMap(({ syllable, tone, pinyin, audio }) => [
  [`${syllable}${tone}`, audio], [pinyin, audio],
]));

export function getPronunciationAudio(text, pinyin) {
  const phrase = text?.trim();
  if (!phrase) return null;

  // Use citation-tone recordings only when a single character has a known
  // reading. Words and phrases need synthesis for contextual pronunciation.
  if (/^\p{Unified_Ideograph}$/u.test(phrase) && typeof pinyin === 'string') {
    const recording = recordings.get(pinyin.trim().toLowerCase().normalize('NFC'));
    if (recording) return { url: recording, type: 'recording' };
  }

  return { url: '/api/tts?v=2&text=' + encodeURIComponent(phrase), type: 'synthesis' };
}
