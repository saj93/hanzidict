# Tone practice audio

These 160 MP3 clips cover 40 syllables in each of the four tones. The original
32 clips were synthesized on 2026-11-18; 128 more were added on 2026-12-01 using HanziDict's existing
Azure Speech endpoint (zh-CN-XiaoxiaoNeural). They are synthetic speech, not
recordings of a human speaker or audio copied from ArchChinese.

The source characters, citation-tone labels, pinyin and glosses are listed in
`content/tone-practice.json`. Character readings are checked against pinyin-pro
by `scripts/tone-practice.test.mjs`. This checks the labels, not an independent
human assessment of the acoustic recordings.

Files are served locally so playback does not need a live TTS request or secret.
The drill uses one syllable at a time and teaches dictionary tones, not
contextual third-tone or yi/bu sandhi. Neutral tone is not included.
The `-v2` clips remove leading/trailing synthesis silence using a -55 dB
threshold, retaining 80 ms of padding on each side of speech. They play at their
original speed and pitch. Versioned filenames avoid stale cached originals.
The current and upcoming clips are preloaded and reused for repeated playback.

Selection uses every syllable once per 40-question round. Each round balances
the four tones (10 of each), and all 160 clips are used in each four-round cycle.
The previous 20 syllables remain ineligible at round boundaries. Identical clips
are at least 121 questions apart, including between cycles.
Playing again or comparing tones does not advance this question sequence.

To generate missing clips, run `NODE_USE_ENV_PROXY=1 node scripts/generate-tone-audio.mjs`
with ffmpeg/ffprobe installed and access to the site's existing TTS endpoint.
The generator keeps existing files and uses two concurrent requests.
