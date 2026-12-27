---
name: blipit-video-review
description: Understand baseball footage and BlipIt Legends recordings. Use for timecoded play breakdowns, player movement, ball and glove contact, camera cuts, or before and after comparisons of the same play.
---

# Review a baseball clip

Start with what the viewer needs to decide. Can a fan see that the catcher secured the ball before the tag? Does a fielder have a foot under them when the throw starts? Identify the clip, play and camera. For game footage, keep the revision, seed, play number and playback speed when available.

## Watch the play

1. Watch once at 1× with the lead-in and recovery. Follow the ball first, then the person. Record the first moment that looks wrong or makes the result hard to read. If you can only inspect stills, say so and leave normal-speed feel and audio unjudged.
2. Examine the short interval around that moment at 0.25× or step the original frames. Mark the last clear frame before and the first clear frame after. Use the original clip clock even at slow speed. Describe an interval when contact falls between frames, behind a player or across a cut.
3. For a before and after pair, match the seed, actor, camera and speed. Align each clip to the same event, such as first visible glove contact. Report **each clip's own timestamps** and flag any change in the underlying play. Compare what improved, what persisted and what appeared for the first time. Replay the result at 1×.
4. For real baseball references, use [realism research](../blipit-realism-research/SKILL.md) to find authorized footage of a comparable action and angle. Time any audible impact and commentary separately from the picture. Record the source link and timestamp, distinguish broadcast replays from live speed and keep the footage out of the repository. Report inaccessible sources or missing angles. A title, transcript or recap alone cannot establish movement.

Use a player or video viewer available in the current environment. For private clips, keep processing local unless the owner authorized sharing. If the only input is an inaccessible link, ask for a playable excerpt and the relevant time range.

## Inspect local frames

With Node.js, FFmpeg and ffprobe on PATH, use [scripts/frames.mjs](scripts/frames.mjs) from this skill. It runs locally on MP4, MOV and WebM files. Use a fresh output directory under an existing scratch folder outside the checkout. Quote paths containing spaces. The examples assume the repository root and a sibling `review` folder containing the clips.

```sh
node .agents/skills/blipit-video-review/scripts/frames.mjs ../review/after.mp4 --from 0 --to 2.6 --fps 4 --out ../review/overview
node .agents/skills/blipit-video-review/scripts/frames.mjs ../review/before.mp4 --from 0.88 --to 1.22 --fps 30 --out ../review/contact-before
node .agents/skills/blipit-video-review/scripts/frames.mjs ../review/after.mp4 --from 0.88 --to 1.22 --fps 30 --out ../review/contact-after
```

Open the resulting JPEGs in order beside `frames.json`. The start is inclusive and the end exclusive. The helper limits a run to 30 seconds, 1–60 requested samples per second and 48 images. Keep the product of duration and sample rate within 48. Increase the sample rate for close contact and narrow the window. The helper keeps the first decoded frame in each occupied time slot and scales large images down. Check the original for tiny details or sound.

Each image entry records the source presentation timestamp `pts` and clip-relative `seconds`. Multiply `pts` by the `timeBase` fraction and subtract `origin` in seconds. For example, a cut starting at 0.905 s can first show a frame at 0.933 s. Use the recorded time. A gap can mean missing frames or variable cadence. Do not infer timing from filenames or average frame rate.

To test the helper, run `node --test .agents/skills/blipit-video-review/scripts/frames.test.mjs`. It creates a temporary synthetic clip with gaps and a nonzero starting clock.

If decoding fails, check the tools, input format, interval and output path. Use a shorter window or the local player if available. State which evidence was actually visible. Keep requested evidence private and remove temporary frames after review.

## Example fielding pass

| Clip interval              | Look for                                                                                                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.00–0.90 s, approach      | Track the final steps against a fixed patch of grass. Check when the hips lower, the eyes follow the hop and the glove opens.                                                          |
| 0.90–1.20 s, glove contact | Step through the last visible ball, the pocket meeting it and the first secure gather. Check that the throwing hand meets the glove before taking the ball.                            |
| 1.20–2.60 s, recovery      | Follow the supporting foot or knee, hip turn, shoulder and elbow, release and follow-through. Check the player regains balance without sliding a planted foot or losing every support. |

Give the most visible finding first. Include source and time range, the visible evidence, the consequence for the viewer and a specific shot or change to verify next. Separate observation from suspected cause. Camera movement can mimic foot drift. A single angle rarely proves a disputed tag or an exact physical separation. Use the recorded game events to check the ruling when available.
