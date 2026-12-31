# Recorded announcers

The existing Walt Brannigan and Jim Calder recordings in `public/broadcast/booth/` use the same [GPL-3.0-only license](../../../../LICENSE) as Baseball Legends. This applies to the audio. The table below lists the separate licenses of the tools.

The TV and Radio announcers in `public/broadcast/booth/` are performances made ahead of time by a voice model. Nothing here runs in the game or in a build; the MP3 files are committed.

| Part                                 | What it is                                                                                                                                                | License                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `walt-tv.flac`                       | Walt, calm, invented from a written description with Qwen3-TTS 1.7B VoiceDesign, reading lines written for this project                                   | Apache-2.0 (model)             |
| `jim.flac`                           | Jim, one warm remark and two excited ones, invented from a written description with Maya1 (sound decoded by SNAC), reading lines written for this project | Apache-2.0 (Maya1), MIT (SNAC) |
| `walt-tv-big.flac`                   | Walt when something happens, from his own liveliest calls below                                                                                           | MIT (model)                    |
| VibeVoice-1.5B, Transformers version | Performs our script in those two voices                                                                                                                   | MIT                            |
| Parakeet, through sherpa-onnx        | Speech recognition, used only to find and check lines                                                                                                     | CC BY 4.0                      |
| CAM++, from Chatterbox's weights     | Tells speakers apart, used only to leave out cuts that drift from the announcer's voice                                                                   | MIT, Apache-2.0                |

No recording, name or catchphrase of a real announcer was used. Microsoft describes VibeVoice as meant for research and asks that listeners are told a voice is artificial; the project's owner chose to use it, and the credits page says that the announcers' voices are made by AI.

## Making recordings

1. `python perform.py takes.json model_dir` performs each take. Python needs `torch` and `transformers` 5.27 or later.
2. `python cut.py takes.json clips_dir models_dir --report report.json` cuts the takes into lines and checks them. It needs `librosa`, `praat-parselmouth`, `sherpa-onnx`, `soundfile` and `ffmpeg`, and the recognizer's files in `models_dir/pk`.
3. `python voice.py clips_dir s3gen.safetensors report.json` marks the cuts that sound least like their announcer. It needs `torch`, `safetensors` and `ffmpeg`, and the `s3gen.safetensors` file of `ResembleAI/chatterbox`. It runs on the processor, with one thread.
4. Perform the lines the report marks as bad again, with other seeds, until few are left.
5. Review and import the approved recordings as described below.

`yarn booth:unrecorded` lists every written line that nobody has recorded, and the moments and conversations without a recording to choose from. The number is also in the summary of the broadcast tests, whenever a pull request runs them. A line with a name or a count in it passes when one such name is recorded.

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
restart. Keep the sheet and group size unchanged. Use `--sponsor-passes 2` with `plan.py` in a
separate directory to read the alternate spots and credits from the writer with Node 24. The
actors record their parts separately. Check each complete exchange in Walt, Jim, Walt order.

For Jim's pregame, midgame and postgame additions, plan the missing performances first.
These commands only write sheets. They do not load a voice model or import audio.

```sh
python "$rec/plan.py" "$scratch/jim" --seed 3629700 --jim-analysis
python "$rec/plan.py" "$scratch/catalog" --seed 3629200 --remaining-takes
```

With no recordings installed, the Jim analysis sheet has two passes of four scenes. Scene one
pairs the mitt, pitching change and one-run final comments for a short trial. Completed
performances drop out of subsequent plans. Keep the batch size at one so each scene
uses its own seed. Listen before proceeding. For an interrupted render reuse the same sheet.
After a partial import, reconcile pending cuts and choose a fresh directory and seeds. The
catalog includes all installed lines, so finish Jim first and regenerate the catalog before
rendering, or remove any overlapping work. Never run overlapping sheets blindly. Only the
game's own fictional voices should be used. Run speech recognition separately from rendering.

The catalog planner reads the batting practice script with Node 24. It plans up to three
readings for batting practice and the starter download, and two for all
other lines, including player names and occasional conversations. Keep any existing approved
third readings. A missing first reading comes before its alternates. Review the alternate
download budget before importing the next batch.

The catalog sheet starts from normalized words. Review punctuation, names, pitch, pace, endings
and calls with a deadline against the original. Listen to ambiguous transcripts. Leave out any
missed or uncertain line. A good cut alone does not select it. Make a JSON review list, one array
per line, in playback order. Each array contains the speaker, the exact words, the original
12-character stem, then one or two approved new stems. Use `"rare"` instead of an original stem
for a new occasional line such as a sponsor read or an exchange heard once. Use `"new"` only for
a new starter line. The first stem of a new line becomes the original.

```sh
python "$rec/voice.py" "$scratch/clips" "$weights" "$scratch/report.json"
python "$rec/import_reviewed.py" "$scratch/review.json" "$scratch/clips" "$scratch/report.json"
```

The importer also writes `starter.json`, the small list of the common lines that belongs to the
starter download. `manifest.json` stays complete, because older versions of the game delete every
recording it does not name. After joining two branches with new recordings, run
`python "$rec/starter.py"` and commit both lists.

Check the dry run, then repeat with `--apply`. More than one report can follow the clips directory.
The importer checks the allowlist against the reports, excludes guards, verifies file hashes,
preserves originals and enforces the download limits. Run `python "$rec/test_recorded.py"` and the
broadcast package's recorded booth tests. The older `publish.py` rebuilds the entire folder and
must stay out of an additive pass.

## Single-scene recording on Windows

Start with Jim and review Radio first. Keep the original Walt recordings. Use the existing local
Transformers version of VibeVoice 1.5B (three BF16 safetensors shards, 1,204 tensors), its processor,
PyTorch with CUDA, safetensors with `pread` support, the cutting tools above and an NVIDIA GPU.
The reference run used Transformers 5.27.1 and an RTX 3060 with 12 GiB. Do not run recognition,
other models or a browser test at the same time. This is an offline production tool.

From the repository root in PowerShell, point `$model` at the local checkpoint, `$models` at
the directory containing `pk` and `$scratch` at a fresh absolute folder outside the repository
on the scratch drive. Use the existing recording environment. The first two commands below
test the tools without loading a model.

```powershell
$rec = "scripts/broadcast/voices/recorded"
python -B "$rec/test_recorded.py"
python -B "$rec/test_compact.py"
python -B "$rec/plan.py" "$scratch" --seed 3629400 --jim-only
$sheet = "$scratch/takes.json"
$scenes = Get-Content -Raw -LiteralPath $sheet | ConvertFrom-Json
$number = 2
$scenes[$number - 1] | ConvertTo-Json -Depth 6
```

Check the words and pending private reviews before recording. The example selects scene **2**
on the original 3629400 sheet, five pregame comments starting with the lineup joke.
Seeds 3629080 and 3629081 were already tried in the earlier walkthrough. Treat 3629400 as
the start of an existing production queue. Check the latest PR pickup note and local reports
before resuming. Use a new seed range for retakes. Scene numbers can change after imports.
Jim-only mode fills new lines first, then other Jim lines. It excludes Walt and counts each installed
new line once even though it also appears in the manifest. Do not combine it with a separate
catalog run. Only installed approvals count, so reconcile pending cuts before regenerating.

```powershell
python -B "$rec/render_one.py" "$sheet" "$model" --scene $number
if ($LASTEXITCODE -ne 0) { throw "Inspect the scene log before continuing" }
$one = [IO.Path]::ChangeExtension($scenes[$number - 1].out, ".json")
$env:EAR_THREADS = "1"
$env:OMP_NUM_THREADS = "1"
$env:MKL_NUM_THREADS = "1"
$env:TEMP = $env:TMP = $scratch
$env:NUMBA_CACHE_DIR = "$scratch/numba"
python -B "$rec/cut.py" "$one" "$scratch/clips" "$models" --report "$scratch/report.json"
```

`render_one.py` reserves the shared Windows worker for one scene, sets offline cache paths in
the child and captures both output streams beside the WAV. It refuses to overwrite a previous
scene. On interruption, preserve the log and use a fresh directory after investigating the
cause. Never loop on a memory stop. The CUDA worker in `compact.py` reads one tensor at a
time and shares the final FP32 embedding with the output head. Only language blocks use BF16.
The reference encoder runs once. Its GPU allocation is released before the language model loads, while the
acoustic decoder and semantic encoder stay on the GPU. Each scene needs a fresh worker.

The monitor logs MiB. Launch requires 9,000 free RAM, 11,700 free Windows commit and 9,770 free
GPU memory. Torch can reserve at most 9,290 MiB and leaves a margin for the driver. The parent
stops the child below 2,650 RAM or commit, below 770 GPU, or after two seconds below 3,150 RAM
or 2,900 commit. Additional checks run before weight allocation and at each logged stage.
The run is limited to eight minutes and a small diagnostic log. Sampling cannot guarantee a
peak limit. Keep other heavy work paused and inspect the log before continuing.

Listen to each cut alone and in context. Confirm the exact wording and speaker, trailing
consonants, pace and fit before using the additive importer above. Keep guards and uncertain
readings out. Commit each approved MP3 with its matching entries in both lists in one checkpoint.

## What works

- The feeling comes from the voice clip and the words before it, more than from the "!". Use the calm clips for routine plays and talk, the `-big` clips for hits, homers and close plays, and write each take as one scene that builds.
- Write a take as one stretch of real play-by-play, about 12 sentences, with the big call at the end. After a shout he stays high.
- One speaker turn for everything somebody says in a row. A turn per sentence brings in room noise.
- Cut only between sentences. A cut inside one damages the words next to it, so names are recorded as whole sentences.
- Jim's lines are performed about eight in a row, the loudest last, with guidance 1.3. His one clip holds both a warm and an excited voice, so it suits every mood. Maya1 itself acts well, but sounds like a slightly different man in each line, so it only made the clip.
- One clean start per line. "Oh! Oh my goodness" after a gasp sounds like a stutter.
- Sentences are performed with " ... " between them (`perform.py` adds it). Without it he sometimes runs two together, and the cut lands inside the last word ("Price is aboa-"). `cut.py` refuses a clip that is still loud where it ends.
- A name on its own sinks to a growl after a full stop. Perform it with "!" ("Rivera!") and cut it as "Rivera.".
