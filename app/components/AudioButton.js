'use client';
import { useEffect, useRef, useState } from 'react';
import { getPronunciationAudio } from '../../lib/pronunciationAudio';

const audioCache = new Map();

async function getPlayback(source, signal) {
  if (source.type === 'recording') return source;
  if (audioCache.has(source.url)) return audioCache.get(source.url);
  const response = await fetch(source.url, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Recording unavailable');
  const method = response.headers.get('X-Pronunciation-Source');
  if (method !== 'syllables' && !response.headers.get('Content-Type')?.startsWith('audio/')) {
    throw new Error('Invalid audio response');
  }
  const blob = method === 'syllables' ? null : await response.blob();
  if (blob?.size === 0) throw new Error('Empty audio response');
  const playback = method === 'syllables' ? await response.json() : {
    url: URL.createObjectURL(blob),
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

export default function AudioButton({ text, pinyin, wordPage = false, lesson = false }) {
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [unavailableUrl, setUnavailableUrl] = useState(null);
  const [lastPlayback, setLastPlayback] = useState(null);
  const [errorUrl, setErrorUrl] = useState(null);
  const active = useRef(null);
  const source = getPronunciationAudio(text, pinyin, wordPage, lesson);
  const sourceUrl = source?.url;
  useEffect(() => {
    setLoading(false);
    setPlaying(false);
    return () => {
      const current = active.current;
      active.current = null;
      current?.controller.abort();
      current?.audio?.pause();
      if (current?.context && current.context.state !== 'closed') void current.context.close().catch(() => {});
    };
  }, [sourceUrl]);
  const unavailable = !!source && unavailableUrl === source.url;
  const resultLabel = lastPlayback?.url === source?.url ? lastPlayback?.label : null;
  const failed = errorUrl === sourceUrl;
  const label = failed ? 'Pronunciation unavailable. Try again' : unavailable ? 'No human recording available' : resultLabel ?? source?.label ?? 'Hear pronunciation';

  async function play() {
    if (active.current || loading || playing || unavailable || !source) return;
    setLoading(true);
    setErrorUrl(null);
    const current = { controller: new AbortController(), audio: null, context: null };
    active.current = current;
    const signal = AbortSignal.any([current.controller.signal, AbortSignal.timeout(15000)]);
    let context;
    const finish = () => {
      if (active.current !== current) return;
      active.current = null;
      if (context && context.state !== 'closed') void context.close().catch(() => {});
      setLoading(false);
      setPlaying(false);
    };
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if ((lesson || (wordPage && source.type === 'service')) && AudioContext) {
        context = new AudioContext();
        current.context = context;
        // Unlock audio during the tap, before any network request (iOS/Safari).
        void context.resume().catch(() => {});
      }
      const playback = await getPlayback(source, signal);
      if (active.current !== current) return;
      if (!playback) {
        if (wordPage || lesson) throw new Error('Pronunciation unavailable');
        setUnavailableUrl(source.url);
        finish();
        return;
      }
      if (lesson && context) {
        const response = await fetch(playback.url, { signal });
        if (!response.ok) throw new Error('Recording unavailable');
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        if (active.current !== current) return;
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.connect(context.destination);
        node.onended = finish;
        setLastPlayback({ url: source.url, label: playback.label });
        setLoading(false);
        setPlaying(true);
        node.start();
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
      current.audio = audio;
      audio.onended = finish;
      audio.onerror = () => { setErrorUrl(source.url); finish(); };
      setLastPlayback({ url: source.url, label: playback.label });
      setLoading(false);
      setPlaying(true);
      await audio.play();
    } catch {
      if (active.current !== current) return;
      // Bad/expired responses must not poison subsequent manual retries.
      audioCache.delete(source.url);
      setErrorUrl(source.url);
      setLastPlayback({ url: source.url, label: 'Pronunciation unavailable. Try again' });
      finish();
    }
  }

  return (
    <>
    <button
      type="button"
      className={`speak-btn${loading ? ' loading' : playing ? ' speaking' : ''}`}
      onClick={play}
      disabled={loading || unavailable}
      title={label}
      aria-label={label}
    >
      {unavailable ? '—' : loading ? <SpinnerIcon /> : <SpeakerIcon />}
    </button>
      {failed && <span role="status" style={{ fontSize: 12, color: 'var(--fg3)' }}>Audio unavailable. Try again.</span>}
    </>
  );
}
