# Tone practice audio

Tone Practice uses 160 clips under `native/` covering 40 syllables in each of
the four tones. The same recordings are available for matching single-character
readings elsewhere in HanziDict. The tone guide also uses `mai3` and `mai4`.
They are isolated Mandarin syllables recorded by Chen Wang (王琛), from
[audio-cmn](https://github.com/hugolpz/audio-cmn/tree/f759a0f18f27690742957619e1248ed91e9b3f2c/64k/syllabs).
Copyright © 2013 Wang Chen, Hugo Lopez, and Nicolas Vion. The recordings are
distributed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
The MP3 contents are unchanged. Each filename matches the upstream filename.

The source characters, citation-tone labels, pinyin and glosses are listed in
`content/tone-practice.json`. Character readings are checked against pinyin-pro
by `scripts/tone-practice.test.mjs`. This checks the labels, not an independent
human assessment of the acoustic recordings.

Files are served locally so playback does not need a live TTS request or secret.
The drill uses one syllable at a time and teaches dictionary tones, not
contextual third-tone or yi/bu sandhi. Neutral tone is not included.
The current and upcoming clips are preloaded and reused for repeated playback.

Selection uses every syllable once per 40-question round. Each round balances
the four tones (10 of each), and all 160 clips are used in each four-round cycle.
The previous 20 syllables remain ineligible at round boundaries. Identical clips
are at least 121 questions apart, including between cycles.
Playing again or comparing tones does not advance this question sequence.

To restore missing native clips, run `NODE_USE_ENV_PROXY=1 node scripts/generate-tone-audio.mjs`.
The script downloads the original MP3s from the pinned audio-cmn revision.
