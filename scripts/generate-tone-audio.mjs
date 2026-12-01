import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTRA_NATIVE_READINGS } from '../lib/pronunciationAudio.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const syllables = JSON.parse(await readFile(path.join(root, 'content/tone-practice.json'), 'utf8'));
const source = 'https://raw.githubusercontent.com/hugolpz/audio-cmn/f759a0f18f27690742957619e1248ed91e9b3f2c/64k/syllabs/';
const folder = path.join(root, 'public/audio/tones/native');
const clips = [
  ...syllables.flatMap(({ syllable, tones }) => tones.map(clip => ({ ...clip, syllable }))),
  ...EXTRA_NATIVE_READINGS,
];

await mkdir(folder, { recursive: true });
for (const { syllable, tone, audio: asset } of clips) {
  const name = `cmn-${syllable}${tone}.mp3`;
  if (asset !== `/audio/tones/native/${name}`) throw new Error(`Unexpected tone path: ${asset}`);
  const target = path.join(folder, name);
  const existing = await stat(target).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing?.size > 500) continue;

  const response = await fetch(source + name, { signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`Downloading ${name} failed: HTTP ${response.status}`);
  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.length <= 500 || (audio.subarray(0, 3).toString() !== 'ID3' && audio[0] !== 0xff)) {
    throw new Error(`Invalid MP3: ${name}`);
  }
  const partial = `${target}.${process.pid}.part`;
  try {
    await writeFile(partial, audio);
    await rename(partial, target);
  } finally {
    await rm(partial, { force: true });
  }
}
