import { getNativePronunciationUrl, getRecordedSyllableUrls } from '../../../lib/nativePronunciation.js';
import { getMandarinSpeech } from '../../../lib/mandarinSpeech.js';
import { getLessonReading } from '../../../lib/lessonAudio.js';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const text = (searchParams.get('text') || '').trim();
  if (!text) return Response.json({ error: 'Missing text' }, { status: 400 });

  const pinyin = searchParams.get('pinyin')?.trim();
  const lesson = searchParams.get('fallback') === 'lesson';
  const lessonReading = lesson ? getLessonReading(text, pinyin) : null;
  if (lesson && !lessonReading) {
    return Response.json({ error: 'Unknown lesson reading' }, { status: 404 });
  }
  const recordingUrl = getNativePronunciationUrl(text, pinyin);
  if (recordingUrl?.startsWith('/')) return Response.redirect(new URL(recordingUrl, request.url), 307);

  if (recordingUrl) {
    try {
      const recording = await fetch(recordingUrl, { signal: AbortSignal.timeout(3500) });
      if (recording.ok && recording.headers.get('content-type')?.startsWith('audio/mpeg')) {
        return new Response(await recording.arrayBuffer(), {
          headers: {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'public, max-age=86400',
            'X-Pronunciation-Source': 'recorded',
          },
        });
      }
      await recording.body?.cancel();
    } catch {
      // The word page can still try a fallback while the host is unavailable.
    }
  }

  if (!lesson && searchParams.get('fallback') !== 'word') {
    return recordingUrl
      ? Response.json({ error: 'Recording unavailable' }, { status: 502 })
      : Response.json({ error: 'No human recording for this reading' }, { status: 404 });
  }
  if (text.length > 160 || (pinyin?.length ?? 0) > 200) {
    return Response.json({ error: 'Invalid dictionary reading' }, { status: 400 });
  }
  // Whole sentences need natural connected speech, rather than joined syllables.
  const clips = lesson ? null : getRecordedSyllableUrls(text, pinyin);
  if (clips) {
    return Response.json({ clips }, { headers: {
      'Cache-Control': recordingUrl ? 'no-store' : 'public, max-age=86400',
      'X-Pronunciation-Source': 'syllables',
    } });
  }

  const key = process.env.AZURE_TTS_KEY;
  if (key) {
    try {
      let entry = lessonReading;
      if (!entry) {
        const { getEntryPronunciation } = await import('../../../lib/db.js');
        entry = await getEntryPronunciation(text, pinyin);
      }
      if (!entry) return Response.json({ error: 'Unknown dictionary reading' }, { status: 404 });
      const audio = await getMandarinSpeech(text, entry.pinyin, key);
      if (audio) {
        return new Response(audio, { headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': recordingUrl ? 'no-store' : 'public, max-age=3600',
          'Vercel-CDN-Cache-Control': recordingUrl ? 'no-store' : 'public, max-age=604800',
          'X-Pronunciation-Source': 'synthesized',
        } });
      }
    } catch {
      // Leave transient service errors retryable.
    }
  }
  return Response.json({ error: 'Pronunciation temporarily unavailable' }, { status: 503 });
}
