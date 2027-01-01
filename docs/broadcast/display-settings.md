# Broadcast display settings

Prioritize reading the call and following the ball. Keep one settings sheet
with the same order on phones and desktop: sound, speed and announcers first, then
rows to **Captions and voices**, **All volumes**, **Picture quality** and **Motion**.
Cameras have a button of their own. How it is built:
[the package README](../../packages/broadcast/README.md#settings-and-the-camera-menu).
[#637](https://github.com/gumlark/blipit-legends/pull/637) covers captions and motion.
[#638](https://github.com/gumlark/blipit-legends/pull/638) owns the picture controls and
their tests. The proposed wording and checks below use its limits at `fb1c034c0`.
Real-device performance and game timing still need verification.

## Player controls

- **P0 · Captions and voices** — Keep Captions on by default. Add Caption size (Standard by default,
  Larger). Preview “Two outs. Runner on second.” Use the next larger existing text style
  for speaker and call wherever shown, including the Radio transcript.
- **P0 · Motion** — Add Motion (Same as my device by default, Reduce). Explain “Steadier
  cameras and fewer animated effects.” Never override a device request for less motion.
  Keep the selected camera, ball flight, cuts, replay choices and timing.
- **P1 · Picture quality** — Keep Graphics quality and 3D resolution together, in that order.
  Hide Picture without a ready 3D scene. Keep the choices when switching to Radio.
  Radio needs no 3D download.

Use labeled native selects. Wrap labels above controls on narrow screens. Keep 44 px
targets (`theme.sizes.btnLg`), visible focus (`focusRing`) and vertical scrolling within
the available `dvh`. Apply changes immediately. A manager decision takes priority and
returns focus afterward.

## Picture on a phone or desktop

Give each control a short explanation immediately below it. Link it with
`aria-describedby` and keep the current selection visible when the picture changes.

**Graphics quality** · Automatic (Medium) ▾

> Automatic picks what runs smoothly on this device and adjusts as you play. Low suits
> older phones. Ultra draws the fullest crowd.

Offer Automatic (default, showing the active preset), Low, Medium, High and Ultra.
iPhones and iPads don't get Ultra: it takes more memory than their browsers give a page, which
then ends without a word and loads again. Android phones and tablets do, marked "(heavy)" and with
a word about battery and memory; Automatic never picks it. A page that ends that way under its
picture comes back with a lighter picture. The second time in a row, or when there is none, games
open without 3D for a day unless the player chooses TV (`hooks/pageDeaths.ts`). Ultra on a phone
is given up even when it had lasted for a while. Batting practice asks the same guard before it
starts. On a phone, a picture that gets no further for a minute after its downloads is given up,
with lighter settings ready. While it downloads it gets five minutes without progress, and the
settings stay.
When Automatic has room to adapt, add “Automatic can lower sharpness if play stutters.”
For a manual preset, hold resolution steady for the current window and display.

**3D resolution** · 100% of preset ▾

> Lower runs smoother, higher looks sharper. Text stays sharp.

Offer 50%, 75%, 100% (default) and Up to 125%. Keep “of preset” visible beside the
choices or in the hint. Recommend 75% first if play stutters. At 75% each dimension is
three quarters as large, so the game draws about 56% as many pixels. For a soft picture,
try 100% first, then Up to 125% if the device has room. Keep text and controls at UI resolution.

### Show what is actually drawn

Use one short readout under the resolution hint. Add a reason only when useful.
These are example states, one visible at a time.

- **At the requested size** — “Drawing 900 × 1800 pixels.”
- **Automatic reduced the picture** — “Drawing 765 × 1530 pixels. Automatic reduced
  sharpness to keep play smooth. Current limit 900 × 1800.”
- **The boost hit a limit** — “Drawing 3840 × 2160 pixels. The 4K pixel budget limits
  the boost.” Use “Your device limits the picture size” or “At the 3× pixel density
  limit” when that is the actual constraint.
- **Both conditions apply** — Show the actual size, the reduced state and the capped
  maximum together. For example, “Drawing 3264 × 1836 pixels. Automatic reduced
  sharpness. The 4K pixel budget limits the boost to 3840 × 2160.”

Keep the requested percentage selected. Remove the reduction message on recovery.
Omit promises of further reductions at the floor. If the drawing buffer is unavailable,
hide stale numbers until a valid draw. Keep the readout available to screen readers
on demand, outside live regions, without a new tab stop.

## Feasibility and safeguards

Paths start at `packages/broadcast/src/` unless marked **3D** (`packages/scene3d/src/renderer/`).

**Preferences.** Validate each new value in `components/settings.ts` and patch only that
field in local `broadcastSettings`. Default missing or invalid fields.
Use `components/SettingsPanel`, `QualityField` and `props.ts`.
Leave the engine, saves, stats, mixer and replay data alone.

**Comfort.** In `components/BroadcastOverlay` and `RadioScreen`, enlarge the words inside
the available space. Recheck overflow even when only text size changes.
[#629](https://github.com/gumlark/blipit-legends/pull/629) at `ad209e0db` adds
`CaptionLane` and `useReadingArea.ts` for the Radio field. Preserve keyboard scrolling only
on overflow, the held matchup through the third out and an unobstructed manager decision.
Keep lane height independent of font choice so the field and touch targets stay put.

Combine the device query in `components/BroadcastStage` with Reduce. Reuse card, wipe and
Radio behavior plus `BroadcastScene.setReducedMotion` for the rig, seat, eyes, crowd and
camera streaks. This still allows tracking and focus blur. Gate camera changes on audio parity.

**Resolution.** `hooks/pictureLevel.ts` starts Automatic at Low on a coarse pointer
below six logical cores, Medium at six or more. Other devices start at Medium below eight,
High otherwise. Then it goes by what the device showed, from the next time the picture is
built (opening 3D, or coming back to TV from Radio), never under a picture that is on:

- Browsers on iPhones and iPads report 4 cores for anything below 8, so every iPhone starts
  at Low. After a full minute there at 50 fps or more, at full resolution, it gets Medium,
  and keeps it only at 45 fps or more. A phone saving its battery is held at 30, so it goes
  back to Low.
- Elsewhere a minute below 27 fps, after `FrameGovernor` has done what it can, bars that
  level. So do lost graphics in front of the viewer and a page that died, on phones and
  tablets only. A level is barred for 30 days, or for a week if it only lost its smoothness.
- Frames for the pop-out window, or drawn late from a timer, are not judged.
- What was learned is in `localStorage`, under `broadcastPictureLevel`.

Only Automatic adapts. Changing quality rebuilds the scene. Changes to
scale, zoom, display or orientation must update the limits and redraw in place, even
when paused.

In `renderer/scene/BroadcastScene.ts`, distinguish four sizes for the same 3D viewport.
Use the scene’s numbers so the UI and renderer agree.

1. **Native** is the viewport in CSS pixels multiplied by the current device pixel ratio
   (DPR). A 400 × 800 viewport at DPR 3 has 1200 × 2400 native pixels.
2. **Preset start** caps DPR at 1.5, 2.25 or 2.5 for Low, Medium or High. Ultra clamps
   DPR to 1.5–3. Respect the GPU’s viewport, texture and renderbuffer limits. That phone
   at Medium starts at 900 × 1800. A 1280 × 720 desktop at DPR 1 starts at 1920 × 1080
   on Ultra. Both examples are 100%.
3. **Ceiling** scales each starting dimension once. At 75% the phone’s ceiling is
   675 × 1350. A boost may exceed the preset start, up to the device limit, 3× density
   and a budget of 8,294,400 pixels (3840 × 2160). This budget limits the boost only.
   Preserve an already larger 100% baseline. At DPR 2, 1920 × 1080 on High already uses that
   budget at 100%, so Up to 125% adds no pixels.
4. **Drawing now** comes from WebGL `drawingBufferWidth` and `drawingBufferHeight` after
   a draw. Pair these with the applied ceiling, active preset, limiting reason and
   governor state for that same draw. Identify an Automatic reduction from the adaptive
   ratio below its ceiling. Rounding, a manual scale below 100% and device limits alone
   must never trigger it. Refresh `components/QualityField` on the next one-second poll
   even when only the reason or ceiling changes.

**Adaptation.** In **3D**, `scene/FrameGovernor.ts` uses 45-sample medians. Below 27 fps
it cuts each dimension by 15%. Less than 6% improvement in frame time undoes the cut
and stops further cuts. Six windows above 50 fps recover a step. Low’s floor starts at
1.2, Medium and High at 1.5, each limited by DPR. Scale that floor down at 50% or 75%,
leave it unchanged for a boost and never exceed the ceiling. At DPR 1 with 100%,
Automatic has no room to reduce. Keep the existing graphics failure fallback.

## Future option outside #637 and #638

**Live TV frame limit** (Default, 30 fps, 60 fps) belongs under More picture settings
only after timing checks pass. Explain “Limits live TV drawing. Game speed stays the same.”
`hooks/frameBudget.ts` targets 30 for manual Low. Automatic Low has no such cap.
Default preserves current behavior. A 60 limit cannot raise manual Low above 30.
Keep the disclosure closed by default. Enter or Space toggles it. Escape collapses it
and restores focus to its button. Reset picture adjustments restores only scale and limit.
Show the effective limit. Bypass the new limit for replays, clips, floating video,
free camera, seats and eyes. Draw changes and resizes promptly.

In `hooks/useBroadcastScene.ts`, gate submissions after existing readiness and preparation
checks. Preserve director ticks and elapsed time. Reset deadlines on stalls and visibility
changes. `BroadcastStage` updates the spatial audio listener and replay slider in `onFrame`.
Preserve their cadence and listener pose across visual changes. Advance the camera once per tick.
Count actual draws only. For capped Automatic, measure visible draw intervals with jitter
tolerance. Exclude pauses, loading and transitions. Skipped ticks cannot count as fast
frames. Use sustained delivery near the cap for recovery at 30, where 50 is unreachable.

## Keep effects in the presets

- **Lighting and shadows** — Low disables shadow maps. **3D** `ballpark/lighting.ts` also
  changes night fill. Preserve time of day and contact cues at the glove, feet and bag.
- **Crowd** — **3D** `ballpark/crowd/index.ts` ties detail to quality and supports reduced
  motion. Consider a separate detail limit only after full-park measurements show a gain.
  Attendance and crowd audio must stay identical.
- **Blur, glow and antialiasing** — Low requests context antialiasing. **3D**
  `finish/PictureFinish.ts` requests four samples for higher tiers only with float color
  support. Avoid promising it on fallback paths. Keep debug switches out of settings.

[#630](https://github.com/gumlark/blipit-legends/pull/630) (`3c01235b3`) isolates backend
comparison. [#633](https://github.com/gumlark/blipit-legends/pull/633) (`af13ace74`) shares
lighting and contact work and adds a moving camera. Its `scripts/broadcast/webgpu/README.md`
excludes crowd, picture finish, strike zone and live feed. Neither establishes a full-game
performance win or warrants a backend selector.

## Acceptance checks

1. **Paused and live.** In `e2e/tests/broadcast-resolution.spec.ts`, change 100% → 75% →
   125% → 100% on a paused picture, then repeat during play. Compare the readout with
   the actual WebGL buffer after each draw. Keep the same canvas and camera. Pausing
   holds the same play and time. Changing scale must never blank the field or advance it.
2. **DPR and limits.** In `hooks/useBroadcastScene.test.ts` and `regressions/picture.integration.test.ts`,
   cover rotation, zoom and moving between DPR 1 and 2 without a CSS resize. Recompute
   from the original preset. Exercise each cap, an already larger baseline and a lost
   context. Keep the user’s percentage across reload, quality changes and Radio.
3. **Live status.** Drive **3D** `scene/FrameGovernor.test.ts` through slow frames, recovery
   and an ineffective cut. Check actual size and reason together in `QualityField`, including
   a capped boost, equal floor and ceiling, and a reason change at identical dimensions.
   A manual preset must never report an Automatic reduction.
4. **Access.** At 320 px, sideways and desktop 200% zoom, reach both selects by touch
   and Tab. Arrow keys change the focused select without game shortcuts. Keep focus through
   updates. Escape dismisses an open picker first. Closing settings returns focus to the
   opener. Check long calls, expanded scores, a manager decision and no repeated announcements.
   In `components/settings.test.ts` and `components/BroadcastOverlay/BroadcastOverlay.test.tsx`,
   cover old preferences, invalid values, reset and keyboard focus. Verify caption contrast
   and screen reader access at Fast.
5. **Timing and comfort.** Compare the same seeded ticks with and without scale changes.
   Require matching director time, play order, audio cues, listener poses, replay seeks,
   statistics and result. Repeat at Default, 30 and 60 before adding the frame limit.
   Check seed 37, pitch 254 muted on Low at 30 fps in portrait and landscape. Follow the
   throw, glove, foot and runner before the call. Compare day, sunset and night, then
   repeat with a full stadium, sound, overlays and replay.
   Measure frame times and memory on real phones and desktops before claiming a speed gain.
