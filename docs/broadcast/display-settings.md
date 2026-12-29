# Broadcast display settings

Design draft at `fd2c35869`. Prioritize reading the call and following the ball. Keep one
Broadcast settings sheet with the same order on phones and desktop.

## Player controls

- **P0 · Commentary** — Keep Captions on by default. Add Caption size (Standard by default,
  Larger). Preview “Two outs. Runner on second.” Use the next larger existing text style
  for speaker and call wherever shown, including the Radio transcript.
- **P0 · Broadcast** — Add Motion (Follow device by default, Reduce). Explain “Steadier
  cameras and fewer animated effects.” Never override a device request for less motion.
  Keep the selected camera, ball flight, cuts, replay choices and timing.
- **P1 · Picture** — Keep Graphics quality (Automatic by default with active level, Low,
  Medium, High, Ultra). Drop “full resolution” from Ultra. Add the native 3D render scale
  select from `feature/render-scale` below quality. Offer **100% of preset** by default,
  75% of preset, 50% of preset and 125% of preset only within safe limits.
- **P1 · More picture settings** — Group Live TV frame limit (**Default**, 30 fps,
  60 fps) and Reset picture adjustments in a closed disclosure. Reset only scale and limit.
  Hide Picture without a ready 3D scene. Retain choices. Radio needs no 3D download.

Use labeled native controls, full-width rows on phones and 44 px targets (`theme.sizes.btnLg`).
Keep the sheet vertically scrollable within available `dvh`. Tab follows reading order with
`focusRing`. Enter or Space toggles the disclosure (`aria-expanded`, `aria-controls`).
Escape dismisses an open picker first, then collapses More and focuses its button, then closes
settings and restores the opener. Changes apply immediately without stealing focus. A manager
decision takes priority and returns focus afterward. Keep drawing dimensions out of live regions.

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

**Resolution.** `hooks/useBroadcastScene.ts` starts Automatic at Low on a coarse pointer
below six logical cores, Medium at six or more. Other devices start at Medium below eight,
High otherwise. Only Automatic adapts. Manual presets rebuild the scene on change.

In `renderer/scene/BroadcastScene.ts`, starting pixels per CSS pixel are device pixel ratio
(DPR) capped at 1.5, 2.25 or 2.5 for Low, Medium or High. Ultra clamps DPR to 1.5–3.
Native matches device pixels. Scale each dimension once from the preset's starting size.
Keep text and controls at UI resolution. Enforce tier and buffer limits. Show any clamp
beside the canvas dimensions already polled by `QualityField`. On scale, zoom, display or
orientation changes, recompute limits and invalidate in place, even paused.

- Phone, 400 × 800 CSS pixels, DPR 3, Automatic Medium starts at 900 × 1800.
  At 75% of preset show “Drawing 675 × 1350. Automatic can lower this if play stutters.”
  At 50% of preset the ceiling is 450 × 900.
- Desktop, 1280 × 720, DPR 1, High starts at 1280 × 720. At 125% of preset it draws
  1600 × 900. Ultra already starts at 1920 × 1080.

**Adaptation.** In **3D**, `scene/FrameGovernor.ts` uses 45-sample medians.
Below 27 fps it cuts each dimension by 15%. Less than 6% improvement in frame time
undoes the cut and stops further cuts.
Six windows above 50 fps recover a step. Keep recovery within the selected ceiling.
Use the smaller of that ceiling and today's floor (Low 1.2, Medium and High 1.5, each
limited by DPR). At DPR 1 Automatic has no room to fall today. Allow a lower ratio there
only by explicit choice. If floor equals ceiling, omit the stutter hint. Keep manual
presets fixed. On graphics failure offer the existing fallback and retain preferences.

**Frame limit.** Explain “Limits live TV drawing. Game speed stays the same.”
`hooks/frameBudget.ts` targets 30 for manual Low. Automatic Low has no such cap.
Default preserves current behavior. A 60 limit cannot raise manual Low above 30.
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

## Before shipping

1. Extend `components/settings.test.ts` and `components/BroadcastOverlay/BroadcastOverlay.test.tsx`
   for old preferences, reset, keyboard and focus. Check 320 px portrait, landscape
   and desktop at 200% zoom with long calls, expanded scores and a manager prompt.
   Check contrast, caption access and screen reader announcements at Fast. No moving targets or repeated size announcements.
2. Extend `hooks/useBroadcastScene.test.ts`, `regressions/picture.test.ts` and **3D**
   `scene/FrameGovernor.test.ts`. Compare identical seeded ticks at Default, 30 and 60.
   Require matching plays, stats, cue times, listener poses, replay seeks and results.
   Withhold any control that changes these. Cover paused changes, stalls, recovery and loss.
3. Watch seed 37, pitch 254 muted on Low at 30 fps in both orientations. Follow throw,
   glove, foot and runner before the call. Compare day, sunset and night, then repeat with
   full stadium, overlays, replay and sound. Check real phone and desktop frame times and
   memory before enabling higher scale. These checks remain pending.
