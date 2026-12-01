import { NextResponse } from 'next/server';
import { getNativePronunciationUrl } from '../../../lib/nativePronunciation.js';

function escapeXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const text = (searchParams.get('text') || '').trim();
  if (!text) return NextResponse.json({ error: 'Missing text' }, { status: 400 });

  const recordingUrl = getNativePronunciationUrl(text, searchParams.get('pinyin'));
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
      // Keep pronunciation available if the recording host is temporarily down.
    }
  }

  const key = process.env.AZURE_TTS_KEY;
  if (!key) return NextResponse.json({ error: 'TTS not configured' }, { status: 503 });

  const ssml = `<speak version='1.0' xml:lang='zh-CN'><voice xml:lang='zh-CN' name='zh-CN-YunxiNeural'><prosody rate='-7%'>${escapeXml(text)}</prosody></voice></speak>`;

  const response = await fetch(
    'https://eastus.tts.speech.microsoft.com/cognitiveservices/v1',
    {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-16khz-128kbitrate-mono-mp3',
      },
      body: ssml,
    }
  );

  if (!response.ok) {
    return NextResponse.json({ error: 'TTS request failed', status: response.status }, { status: 502 });
  }

  const audioBuffer = await response.arrayBuffer();
  return new Response(audioBuffer, {
    headers: {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': recordingUrl ? 'no-store' : 'public, max-age=86400',
      'X-Pronunciation-Source': 'synthesized',
    },
  });
}
