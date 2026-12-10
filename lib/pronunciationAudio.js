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

export function getPronunciationAudio(text, pinyin, wordPage = false, lesson = false) {
  const phrase = text?.trim();
  if (!phrase) return null;

  // Only use a standalone syllable clip for a matching single character.
  if (/^\p{Unified_Ideograph}$/u.test(phrase) && typeof pinyin === 'string') {
    const recording = recordings.get(pinyin.trim().toLowerCase().normalize('NFC'));
    if (recording) return { url: recording, type: 'recording' };
  }

  const query = new URLSearchParams({ v: lesson ? '12' : wordPage ? '11' : '10', text: phrase });
  if (typeof pinyin === 'string' && pinyin.trim()) {
    query.set('pinyin', pinyin.trim());
  }
  if (lesson || wordPage) query.set('fallback', lesson ? 'lesson' : 'word');
  const source = { url: '/api/tts?' + query, type: 'service' };
  if (phrase === '多云' || phrase === '多雲') source.label = 'Hear recorded syllables';
  return source;
}
