import { getNativePronunciationUrl } from '../../../lib/nativePronunciation.js';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const text = (searchParams.get('text') || '').trim();
  if (!text) return Response.json({ error: 'Missing text' }, { status: 400 });

  const recordingUrl = getNativePronunciationUrl(text, searchParams.get('pinyin'));
  if (!recordingUrl) return Response.json({ error: 'No human recording for this reading' }, { status: 404 });
  if (recordingUrl.startsWith('/')) return Response.redirect(new URL(recordingUrl, request.url), 307);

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
    // The client can retry if the recording host is temporarily unavailable.
  }
  return Response.json({ error: 'Recording unavailable' }, { status: 502 });
}
