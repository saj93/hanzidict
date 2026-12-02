import { getNumberedPinyin } from './nativePronunciation.js';

const xmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

export async function getMandarinSpeech(text, pinyin, key) {
  const escaped = text.replace(/[&<>"']/g, character => xmlEntities[character]);
  const reading = getNumberedPinyin(pinyin);
  const usePhonemes = /^\p{Unified_Ideograph}+$/u.test(text) && reading.length === [...text].length
    && reading.every(syllable => /^[a-z]+[1-5]$/.test(syllable));
  const phones = reading.map(syllable => `${syllable.slice(0, -1)} ${syllable.at(-1)}`).join(' ');
  const pronunciation = usePhonemes ? `<phoneme alphabet="sapi" ph="${phones}">${escaped}</phoneme>` : escaped;
  const ssml = `<speak version="1.0" xml:lang="zh-CN"><voice name="zh-CN-XiaochenNeural"><prosody rate="-10%">${pronunciation}</prosody></voice></speak>`;
  const response = await fetch('https://eastus.tts.speech.microsoft.com/cognitiveservices/v1', {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-16khz-64kbitrate-mono-mp3',
    },
    body: ssml,
    signal: AbortSignal.timeout(6000),
  });
  if (response.ok && response.headers.get('content-type')?.startsWith('audio/mpeg')) {
    return response.arrayBuffer();
  }
  await response.body?.cancel();
  return null;
}
