'use client';
import { useState } from 'react';
import { getPronunciationAudio } from '../../lib/pronunciationAudio';

const audioCache = new Map();

async function getPlayback(source) {
  if (source.type === 'recording') return source;
  if (audioCache.has(source.url)) return audioCache.get(source.url);
  const response = await fetch(source.url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Recording unavailable');
  const method = response.headers.get('X-Pronunciation-Source');
  const playback = method === 'syllables' ? await response.json() : {
    url: URL.createObjectURL(await response.blob()),
    label: method === 'synthesized' ? 'Hear synthesized pronunciation' : source.label,
  };
  audioCache.set(source.url, playback);
  return playback;
}

function spokenRange(buffer) {
  const samples = buffer.getChannelData(0);
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  const threshold = peak * 0.035;
  const pad = Math.round(buffer.sampleRate * 0.025);
  const start = Math.max(0, samples.findIndex(sample => Math.abs(sample) >= threshold) - pad);
  const end = Math.min(samples.length, samples.findLastIndex(sample => Math.abs(sample) >= threshold) + pad + 1);
  return [start / buffer.sampleRate, (end - start) / buffer.sampleRate];
}

async function playSyllables(context, clips, onEnded) {
  await context.resume();
  const downloads = new Map([...new Set(clips)].map(url => [url, (async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('Syllable recording unavailable');
    return context.decodeAudioData(await response.arrayBuffer());
  })()]));
  const buffers = await Promise.all(clips.map(url => downloads.get(url)));
  let time = context.currentTime + 0.02;
  for (const [index, buffer] of buffers.entries()) {
    const [offset, duration] = spokenRange(buffer);
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(context.destination);
    if (index === buffers.length - 1) node.onended = onEnded;
    node.start(time, offset, duration);
    time += duration + 0.09;
  }
}

const SpeakerIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
    <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/>
  </svg>
);

const SpinnerIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" className="spin-icon">
    <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.3)" strokeWidth="2.5"/>
    <path d="M12 3a9 9 0 0 1 9 9" stroke="white" strokeWidth="2.5" strokeLinecap="round"/>
  </svg>
);

export default function AudioButton({ text, pinyin, wordPage = false }) {
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [unavailableUrl, setUnavailableUrl] = useState(null);
  const [lastPlayback, setLastPlayback] = useState(null);
  const source = getPronunciationAudio(text, pinyin, wordPage);
  const unavailable = !!source && unavailableUrl === source.url;
  const resultLabel = lastPlayback?.url === source?.url ? lastPlayback?.label : null;
  const label = unavailable ? 'No human recording available' : resultLabel ?? source?.label ?? 'Hear pronunciation';

  async function play() {
    if (loading || playing || unavailable || !source) return;
    setLoading(true);
    let context;
    const finish = () => {
      if (context && context.state !== 'closed') void context.close().catch(() => {});
      setLoading(false);
      setPlaying(false);
    };
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (wordPage && source.type === 'service' && AudioContext) {
        context = new AudioContext();
        void context.resume().catch(() => {});
      }
      const playback = await getPlayback(source);
      if (!playback) {
        if (wordPage) throw new Error('Pronunciation unavailable');
        setUnavailableUrl(source.url);
        finish();
        return;
      }
      if (playback.clips) {
        if (!context) throw new Error('Recorded syllables require Web Audio');
        await playSyllables(context, playback.clips, finish);
        setLastPlayback({ url: source.url, label: 'Hear recorded syllables' });
        setLoading(false);
        setPlaying(true);
        return;
      }
      if (context) {
        void context.close().catch(() => {});
        context = undefined;
      }
      const audio = new Audio(playback.url);
      audio.onended = finish;
      audio.onerror = finish;
      setLastPlayback({ url: source.url, label: playback.label });
      setLoading(false);
      setPlaying(true);
      await audio.play();
    } catch {
      setLastPlayback({ url: source.url, label: 'Pronunciation unavailable. Try again' });
      finish();
    }
  }

  return (
    <button
      className={`speak-btn${loading ? ' loading' : playing ? ' speaking' : ''}`}
      onClick={play}
      disabled={loading || unavailable}
      title={label}
      aria-label={label}
    >
      {unavailable ? '—' : loading ? <SpinnerIcon /> : <SpeakerIcon />}
    </button>
  );
}
