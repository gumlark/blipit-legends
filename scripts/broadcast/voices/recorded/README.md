# Recorded announcers

The TV announcers in `public/broadcast/booth/` are performances made ahead of time by a voice model. Nothing here runs in the game or in a build; the MP3 files are committed.

| Part                                 | What it is                                                                                                                                                | License                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `walt-tv.flac`                       | Walt, calm, invented from a written description with Qwen3-TTS 1.7B VoiceDesign, reading lines written for this project                                   | Apache-2.0 (model)             |
| `jim.flac`                           | Jim, one warm remark and two excited ones, invented from a written description with Maya1 (sound decoded by SNAC), reading lines written for this project | Apache-2.0 (Maya1), MIT (SNAC) |
| `walt-tv-big.flac`                   | Walt when something happens, from his own liveliest calls below                                                                                           | MIT (model)                    |
| VibeVoice-1.5B, Transformers version | Performs our script in those two voices                                                                                                                   | MIT                            |
| Parakeet, through sherpa-onnx        | Speech recognition, used only to find and check lines                                                                                                     | CC BY 4.0                      |

No recording, name or catchphrase of a real announcer was used. Microsoft describes VibeVoice as meant for research and asks that listeners are told a voice is artificial; the project's owner chose to use it, and the credits page says that the announcers' voices are made by AI.

## Making recordings

1. `python perform.py takes.json model_dir` performs each take. Python needs `torch` and `transformers` 5.27 or later.
2. `python cut.py takes.json clips_dir models_dir --report report.json` cuts the takes into lines and checks them. It needs `librosa`, `praat-parselmouth`, `sherpa-onnx`, `soundfile` and `ffmpeg`, and the recognizer's files in `models_dir/pk`.
3. Perform the lines the report marks as bad again, with other seeds, until few are left.
4. Review and import the approved recordings as described below.

## Adding takes without replacing the pack

From the repository root, set `rec=scripts/broadcast/voices/recorded` and choose a fresh scratch
directory outside the checkout. Use local model files and the two fictional speakers above.
Keep the take sheet, seed, batch size and reports for review. Never commit the raw sessions.

```sh
python "$rec/plan.py" "$scratch" --seed 880030
python "$rec/batch.py" "$scratch/takes.json" "$model" 8
python "$rec/cut.py" "$scratch/takes.json" "$scratch/clips" "$models" --report "$scratch/report.json"
```

The batch renderer needs CUDA. It uses the first seed of each group and skips complete groups on
restart. Keep the sheet and group size unchanged. Use `--sponsor-passes 3` with `plan.py` in a
separate directory to read the alternate spots and credits from the writer with Node 24. The
actors record their parts separately. Check each complete exchange in Walt, Jim, Walt order.

For Jim's pregame, midgame and postgame additions, plan the missing performances first.
These commands only write sheets. They do not load a voice model or import audio.

```sh
python "$rec/plan.py" "$scratch/jim" --seed 3629080 --jim-analysis
python "$rec/plan.py" "$scratch/catalog" --seed 3629200 --remaining-takes
```

The initial Jim sheet has three passes of four scenes. Scene one pairs the mitt, pitching
change and one-run final comments for a short trial. Keep the batch size at one so each scene
uses its own seed. Listen before proceeding. For an interrupted render reuse the same sheet.
After a partial import, reconcile pending cuts and choose a fresh directory and seeds. The
catalog includes all installed lines, so finish Jim first and regenerate the catalog before
rendering, or remove any overlapping work. Never run overlapping sheets blindly. Only the
game's own fictional voices should be used. Run speech recognition separately from rendering.

The catalog sheet starts from normalized words. Review punctuation, names, pitch, pace, endings
and calls with a deadline against the original. Listen to ambiguous transcripts. Leave out any
missed or uncertain line. A good cut alone does not select it. Make a JSON review list, one array
per line, in playback order. Each array contains the speaker, the exact words, the original
12-character stem, then one or two approved new stems. Use `"rare"` instead of an original stem
for a new occasional line such as a sponsor read or an exchange heard once. Use `"new"` only for
a new starter line. The first stem of a new line becomes the original.

```sh
python "$rec/import_reviewed.py" "$scratch/review.json" "$scratch/clips" "$scratch/report.json"
```

Check the dry run, then repeat with `--apply`. More than one report can follow the clips directory.
The importer checks the allowlist against the reports, excludes guards, verifies file hashes,
preserves originals and enforces the download limits. Run `python "$rec/test_recorded.py"` and the
broadcast package's recorded booth tests. The older `publish.py` rebuilds the entire folder and
must stay out of an additive pass.

## What works

- The feeling comes from the voice clip and the words before it, more than from the "!". Use the calm clips for routine plays and talk, the `-big` clips for hits, homers and close plays, and write each take as one scene that builds.
- Write a take as one stretch of real play-by-play, about 12 sentences, with the big call at the end. After a shout he stays high.
- One speaker turn for everything somebody says in a row. A turn per sentence brings in room noise.
- Cut only between sentences. A cut inside one damages the words next to it, so names are recorded as whole sentences.
- Jim's lines are performed about eight in a row, the loudest last, with guidance 1.3. His one clip holds both a warm and an excited voice, so it suits every mood. Maya1 itself acts well, but sounds like a slightly different man in each line, so it only made the clip.
- One clean start per line. "Oh! Oh my goodness" after a gasp sounds like a stutter.
- Sentences are performed with " ... " between them (`perform.py` adds it). Without it he sometimes runs two together, and the cut lands inside the last word ("Price is aboa-"). `cut.py` refuses a clip that is still loud where it ends.
- A name on its own sinks to a growl after a full stop. Perform it with "!" ("Rivera!") and cut it as "Rivera.".
