// Generate only missing clips through the site's existing Azure Speech endpoint.
// Cloud: NODE_USE_ENV_PROXY=1 node scripts/generate-tone-audio.mjs
import { readFile, mkdir, mkdtemp, stat, copyFile, rename, rm } from 'node:fs/promises';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const data = JSON.parse(await readFile(path.join(root, 'content/tone-practice.json'), 'utf8'));
const clips = data.flatMap(s => s.tones);
const directory = await mkdtemp(path.join(tmpdir(), 'hanzidict-tone-audio-'));
const pending = [];
for (const clip of clips) {
  const target = path.join(root, 'public', clip.audio);
  try { if ((await stat(target)).size > 500) continue; } catch {}
  pending.push(clip);
}
let position = 0, complete = 0;
try {
  async function worker() {
    while (position < pending.length) {
      const clip = pending[position++];
      const id = path.basename(clip.audio, '.mp3');
      const original = path.join(directory, id + '-source.mp3');
      const output = path.join(directory, id + '.mp3');
      let bytes;
      for (let attempt = 0; attempt < 3; attempt++) {
        const response = await fetch('https://hanzidict.app/api/tts?text=' + encodeURIComponent(clip.hanzi), { signal: AbortSignal.timeout(25000) });
        if (response.ok && response.headers.get('content-type')?.includes('audio/')) { bytes = Buffer.from(await response.arrayBuffer()); break; }
        const retryAfter = response.headers.get('retry-after');
        await response.body?.cancel();
        if (![429, 500, 502, 503, 504].includes(response.status)) throw Error('Synthesis failed for ' + id + ': HTTP ' + response.status);
        const requestedDelay = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter || '') - Date.now();
        await new Promise(resolve => setTimeout(resolve, Math.max((attempt + 1) * 1000, requestedDelay || 0)));
      }
      if (!bytes || bytes.length < 500) throw Error('No audio returned for ' + id);
      await writeFile(original, bytes);
      await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', original, '-af',
        'silenceremove=start_periods=1:start_duration=0.01:start_threshold=-55dB:start_silence=0.08,areverse,silenceremove=start_periods=1:start_duration=0.01:start_threshold=-55dB:start_silence=0.08,areverse',
        '-ar', '16000', '-ac', '1', '-b:a', '128k', '-map_metadata', '-1', output]);
      const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', output]);
      const duration = Number(JSON.parse(stdout).format.duration);
      if (!(duration > 0.15 && duration < 3)) throw Error('Unexpected audio duration for ' + id);
      const target = path.join(root, 'public', clip.audio);
      await mkdir(path.dirname(target), { recursive: true });
      // /tmp and the checkout can be on different filesystems. Stage inside
      // the destination directory so the final rename remains atomic.
      const partial = target + '.part';
      try { await copyFile(output, partial); await rename(partial, target); }
      finally { await rm(partial, { force: true }); }
      complete++;
      if (complete % 16 === 0 || complete === pending.length) console.log('Generated ' + complete + '/' + pending.length + ' missing clips.');
    }
  }
  const results = await Promise.allSettled([worker(), worker()]);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
} finally { await rm(directory, { recursive: true, force: true }); }
