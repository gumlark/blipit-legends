# `@blipit/broadcast`

## Renderer trial

Only a Vercel preview of `preview/pr-633` can request WebGPU in TV Game → Exhibition.
Use the normal game seed and open Settings → Picture after loading to see the active renderer.
Radio, league games, seat and player views retain their existing paths. A rejected adapter,
failed rehearsal or lost device retries WebGL 2 with a fresh canvas. The existing Director,
play scripts, camera choices, replays, sound, controls and game gate stay mounted.

This is a draft. The simplified label stays until the stadium, materials, strike zone and
finishing passes have been compared on hardware. A successful shader submission alone
does not establish visual parity. No renderer choice goes into saves or browser storage.

### Decision for the live game

The comparison needs identical plays and camera cuts across renderers. A second playback
loop or a copy of the pilot stadium would let the two games diverge. Replacing the existing
renderer everywhere would also make failures depend on experimental shaders.

Keep one `BroadcastScene` and one Director. The trial supplies a renderer and factories for
the park materials, skinned actors, balls, strike zone and lens. The supported path keeps
its original factories. Both read the same play scripts and sampled poses. The renderer has
no role in simulation, event generation, saves or replay timing. Only the guarded import
in `useBroadcastScene` should pull in `three/webgpu` at runtime.

`verifyDevice` checks the native backend and canvas, validation result, queue completion and
draw counts after rehearsal. A device fault or failed startup asks the hook to recreate the
picture on WebGL 2. A canvas cannot switch context types. The fallback stays selected for
the lifetime of the hook, even if quality changes. A subsequent WebGL failure goes through
the existing graphics error path.

### Checks before rollout

- Use TV Game → Exhibition, Lakewood at Riverside, text seed `37`, Auto camera, Ultra and
  1× speed. Disable automatic in-play replays. Compare 30 seconds starting ten seconds
  before the Patel double. Match play sequence, script time, lens and drawing buffer.
  Check manual replay separately, including pause, seek and return to live play.
- Keep rehearsal, first live draw and first visible play separate. A submitted rehearsal
  includes temporary actors. A successful draw call cannot prove that the viewer saw it.
  Record actual backend changes, adapter, acceleration and resolution through recovery.
- Test unavailable GPU, rejected adapter, shader validation failure and loss during a play
  and replay. Require a single fallback, continuous script time, the same game events and a
  visible picture with working controls. Include Radio and both in-park views.
- Compare day, sunset and night. Follow a pitch out of shadow, a glove catch, a bat strike,
  a ground bounce and the first-base plant in both close shots and moving wide shots.
  Check the scoreboard, crowd, lettering, exposure, contact shadows and pitch graphics.
- Measure cold and warm startup, frame-time percentiles, resolution changes, transfer size
  and offline reopening on real PCs and phones. Check the release build for unexpected
  WebGPU chunks and precache entries. Keep software and hardware observations separate.

## Package scope

The broadcast layer for BlipIt Legends: timeline scripts, director, announcers, stadium audio, UI overlays, and regression coverage for presenting a simulated game in 3D.

The booth reads the same Ink dialogue on Windows and Unix. The parser accepts CRLF and LF before it strips comments, so a checkout can use either line ending.

App routes and gameplay state still live in `src/`; this package reads authoritative game events and renders/presents them.

If the shared game display cannot load, the game waits and offers a retry. If the browser remembers
the failed download, reconnect and reload the page. A saved legacy speed is carried into broadcast
settings before changes made on the setup screen are saved.

When the field temporarily presents Radio over a saved seat or player view, a Radio booth mute or
unmute is remembered separately from that view's automatic silence. Returning to the saved view
preserves its sound and announcer choices. Older settings need no reset.

Fielders use their recorded throwing hand for their glove and movements, independently of their batting side. Without one, they throw from their batting side; switch hitters default to right.

A batted path measures clearance above the grass. The scene positions the ball by its centre. At a catch, the recorded contact tick fixes when the ball reaches the glove. On stationary stretches at first, the trailing shoe meets the infield edge of the bag for either throwing hand.

## Caption size and motion

In Broadcast settings, Commentary lets you preview Standard or Larger captions. The Radio
field keeps its space for calls. Long calls scroll with touch or the keyboard. Audio-only
Radio also enlarges the transcript, including the last call held between speakers.

Motion under Broadcast follows the device by default. Reduce uses the same presentation
path as the device preference, including steady cameras, fewer transitions and the Radio
field without animated movement. Both choices live in `broadcastSettings` on this device.
They leave the game's speed, replay choices and sound controls alone.

## What is in it

| Folder            | Purpose                                           |
| ----------------- | ------------------------------------------------- |
| `src/timeline`    | Build and sample play scripts from game events    |
| `src/director`    | Clock/queue orchestration and replay decisions    |
| `src/booth`       | Announcer writing, recorded lines, speech engines |
| `src/audio`       | Crowd, effects, organ, mixer                      |
| `src/components`  | Broadcast UI components and settings UI           |
| `src/hooks`       | React hooks binding scene/audio/director          |
| `src/regressions` | End-to-end broadcast behavior regression tests    |

## Rules

- Never decide gameplay outcomes; only present what the engine already decided.
- Keep deterministic behavior across pause/seek/replay.
- Keep imports explicit and bounded; no hidden randomness.

The uniform preview offers a face-zoom toggle when enabled for a single-player editor. Its turn
controls remain available in either view. An optional equipment action appears only when the 3D
preview is ready; changing the held item preserves the chosen zoom. Both controls sit outside the
picture so they do not obscure the face. The drawing and retry control remain the fallback when 3D
cannot load.

## Outs called as they are made

The phone matchup follows the scorebug through a change of sides. While the third out is on
screen, both show the departing players with the last play included in their totals. Pausing or
replaying that play holds both displays together.

The booth has its say at the `result` cue, when the last umpire has made his call. Some plays are
told in parts instead, each as it happens:

- `caught`: a fly ball is caught and a runner is still on his way. The runner follows at `result`.
- `first_out`, then `second_out`: a ground ball with fewer than two outs. Each cue comes as the ball
  reaches the glove, and the rest follows at `result`.

The first out sounds the same whether or not a second follows. `first_out` is cued on both
(`timeline/outCalls.ts`), its words are chosen without looking at the outcome
(`booth/writer/outs.ts`), and the time that the contact call gets leaves these cues out. Keep it that
way, or the call gives the play away. First outs have to be short: the second is about 1.4 seconds
later. When it comes sooner than 1.2 seconds, one call at `second_out` tells of both. At the fastest
speed everything is told at `result`.

A line in `booth/writer/phrases/outs.ts` that has no recording is never picked while the recorded
announcers are on. Once its clip is in the manifest it is used without another change.

Fans can wear replicas of any player's jersey. When the park opens, `Shirts.fanShirts` supplies each roster's surnames and numbers using the same assignments as the players on the field. A road uniform change leaves fan merchandise in the original club colors.

## Slides and possession

When a pitcher takes a toss on the run and forces the batter at first in the same stride, the glove receives the ball at the fielding tick. The pitcher keeps running until the fractional contact tick, then slows beyond the bag. The engine owns both times and the call.

A slide in the engine track specifies the motion and positions of the leading hand or foot. `timeline/baserunning.ts` lines up the animated pose with those points. Recorded steals and returns use the same clock. On a double, keep the hand or shoe at the recorded position through the tag attempt. An overslide can leave a gap before the runner reaches back.

On a tipped fly, the first glove touch lets runners leave. Wait for control before showing an out, even when a teammate makes the catch. If the ball comes free on landing, follow its recorded path to the next pickup. `recordedDoubles.test.ts` and `recordedLanding.test.ts` check the replay in both directions, including the joints that place the glove on screen.

## 3D resolution

In **Broadcast settings → Picture**, **Graphics quality** controls detail such as shadows and spectators. **3D resolution** changes the width and height drawn for that preset. It leaves the score, captions and controls at the same size. Try 75% or 50% to draw fewer pixels. At 100%, the picture starts at the selected preset’s pixel dimensions. Those can differ from the screen’s native resolution. Automatic quality can still reduce resolution if frames slow down.

For the sharpest picture, choose Ultra and Up to 125%. The extra detail stops at three pixels per CSS pixel, the device limit or a 3840 × 2160 pixel budget. An already larger preset keeps its normal size. While open, the panel checks the actual drawing buffer once a second. It reports a reduction by Automatic separately from a device or boost limit, even when the displayed dimensions stay the same. The preference stays on this device and applies between games.

## TV drawing rate

The director keeps its normal clock. With Low selected manually, fixed and directed TV cameras aim for 30 pictures per second. Between pictures, the loop collects elapsed time for camera motion and the stadium clock. The first picture of a play, cast loading, setting changes and resize events can draw earlier. Auto keeps its existing adaptive resolution and live drawing rate.

A paused TV picture can stay on screen once the cast and lens have settled. A new camera, a changed play or time, changes in the park, a restored context, returning to the page or resuming play refresh it. Free camera, seats, player viewpoints, clips and Picture-in-Picture keep their own continuous updates.

`src/hooks/useBroadcastLoop.test.ts` drives ten simulated seconds at 60, 90 and 120 Hz. An uninterrupted manual Low shot submits the opening picture and 300 more at each refresh rate. These tests count render calls. Battery use, heat, frame delivery and ball visibility need checks on physical devices.

## Validation

```bash
cd packages/broadcast
yarn typecheck
yarn test
```
