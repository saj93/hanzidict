import situations from '../content/phrasebook/situations.json' with { type: 'json' };
import vocabulary from '../content/phrasebook/theme-vocab.json' with { type: 'json' };
import verbs from '../content/verbs.json' with { type: 'json' };

export const LESSON_READINGS = [
  ...situations.flatMap(situation => situation.sections.flatMap(section => section.phrases)),
  ...situations.flatMap(situation => (situation.vocabCards ?? []).flatMap(group => group.items)),
  ...Object.values(vocabulary).flatMap(groups => groups.flatMap(group => group.items)),
  ...verbs.map(verb => ({ hanzi: verb.simplified, pinyin: verb.pinyin })),
];

const key = (text, pinyin) => JSON.stringify([text.trim().normalize('NFC'), pinyin.trim().normalize('NFC')]);
const readings = new Map(LESSON_READINGS.map(reading => [key(reading.hanzi, reading.pinyin), reading]));

// Only authored curriculum content may use the lesson synthesis fallback.
// This also avoids a dictionary/database lookup for complete sentences.
export function getLessonReading(text, pinyin) {
  if (typeof text !== 'string' || typeof pinyin !== 'string') return null;
  return readings.get(key(text, pinyin)) ?? null;
}
