import syllables from '../content/tone-practice.json' with { type: 'json' };

export const TONES = [
  { number: 1, label: 'High', description: 'High and level', path: 'M8 12H56' },
  { number: 2, label: 'Rising', description: 'Rising', path: 'M8 24L56 6' },
  { number: 3, label: 'Dipping', description: 'Low, then rising in isolation', path: 'M8 8L30 26L56 6' },
  { number: 4, label: 'Falling', description: 'Falling', path: 'M8 6L56 26' },
];

export const TONE_CLIP_COUNT = syllables.reduce((count, s) => count + s.tones.length, 0);

export function createToneDeck(random = Math.random) {
  function shuffle(values) {
    const result = values.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  const bases = shuffle(syllables);
  const toneOrder = shuffle([1, 2, 3, 4]);
  const offsets = new Map(bases.map((base, index) => [base.syllable, index % 4]));
  const cooldown = Math.floor(bases.length / 2);
  let remaining = bases.slice(), recent = [], round = 0;

  return {
    next() {
      if (!remaining.length) { remaining = bases.slice(); round++; }
      // One occurrence of every syllable per round. Keep recently used bases
      // out at round boundaries too, even when the tone would be different.
      const candidates = remaining.filter(base => !recent.includes(base.syllable));
      const base = candidates[Math.floor(random() * candidates.length)];
      const tone = toneOrder[(offsets.get(base.syllable) + round) % 4];
      remaining = remaining.filter(candidate => candidate !== base);
      recent = [...recent, base.syllable].slice(-cooldown);
      // Rotating the four tones gives balanced rounds and uses all 160 clips
      // in each four-round cycle. It also avoids short clip repeats between cycles.
      return { ...base.tones.find(clip => clip.tone === tone), syllable: base.syllable };
    },
  };
}

export function getToneVariants(syllable) {
  return syllables.find(s => s.syllable === syllable)?.tones || [];
}

export function toneAccuracy(correct, wrong) {
  return correct + wrong === 0 ? null : Math.round(correct / (correct + wrong) * 100);
}

export async function playToneSequence(audio, clips, { rate = 1, signal } = {}) {
  for (const clip of clips) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    await new Promise((resolve, reject) => {
      const cleanup = () => {
        audio.removeEventListener('ended', done);
        audio.removeEventListener('error', failed);
        signal?.removeEventListener('abort', cancelled);
      };
      const done = () => { cleanup(); resolve(); };
      const failed = () => { cleanup(); reject(new Error('Audio could not be played. Please try again.')); };
      const cancelled = () => { cleanup(); audio.pause(); reject(new DOMException('Cancelled', 'AbortError')); };
      audio.addEventListener('ended', done, { once: true });
      audio.addEventListener('error', failed, { once: true });
      signal?.addEventListener('abort', cancelled, { once: true });
      // Reusing a preloaded source avoids restarting its network request/decoder.
      if ((audio.getAttribute?.('src') ?? audio.src) !== clip.audio) audio.src = clip.audio;
      else audio.currentTime = 0;
      audio.playbackRate = rate;
      audio.preservesPitch = true;
      Promise.resolve(audio.play()).catch(failed);
    });
  }
}
