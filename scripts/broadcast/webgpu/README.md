# First-base renderer pilot

This is a local developer page. No route, setting, app build input or offline list references it.
The game still uses its existing WebGL renderer and CPU physics. Open the pilot only with a
coordinated graphics slot. Start with 9 GiB available in both physical and commit memory and leave
at least 7 GiB free in each. Use a separate origin from the PWA.

## Run from the repository root

With the repository's usual Node 24 and Yarn dependencies available, use these commands.

```sh
yarn tsc -p scripts/broadcast/webgpu/tsconfig.json
node --test scripts/broadcast/webgpu/camera.test.mjs scripts/broadcast/webgpu/comparison.test.mjs scripts/broadcast/webgpu/clip.test.mjs
yarn vite --config scripts/broadcast/webgpu/vite.config.mjs
```

The pilot's strict no-emit check covers all pilot TypeScript and the four JavaScript modules used
by the browser. The root type check and the photo-booth job skip these files. Run the pilot
commands separately. The Node tests cover synthetic loss sequences, contact tolerances,
shadow clipping and frame accounting.

Open the loopback URL Vite prints. The page plays seed 37 once through pitch 254 using the
live physics adapter. It builds one realistic play script for the covering pitcher at first.
It also finds a recorded ground strike followed by upward movement, preferring that same play.
Check the reported sequence number because the bounce may come from an earlier pitch.
The selector changes the recording time in 20 ms steps. Switching renderers never advances the game.

A fixture that no longer matches [the covering-play regression](../../../packages/broadcast/src/regressions/firstBase.test.ts)
stops the comparison. The incoming throw endpoint must be within 5 cm of the glove. At the force
the ball must remain within 5 cm and a sole must be over the bag within 5 mm of its top. Check one
tick before and two after. The bounce must agree with the recorded ball centre to 1 mm. These
checks locate the animation targets. Inspect the actual skin, leather and cloth for gaps separately.

## Matched scenes and camera movement

Keep the original first-base comparison on 3534e1cbc separate from this expanded pass. For each
pass run all backends on the same revision and fixture. Use seed 37, pitch 254 and realistic
pacing. Time in seconds is `contactOf(script) + (anchorTick + offset) / 50`. The bounce can use
a different recorded pitch. Verify its actual sequence and clock before comparing frames.

| Moment         | Anchor tick      | Checks                                                                                           |
| -------------- | ---------------- | ------------------------------------------------------------------------------------------------ |
| Incoming pitch | −10              | Follow the ball into the plate, pitcher stance on the mound, hand position and bat grip          |
| Bat contact    | 0                | Look for barrel alignment, finger position, spin change, motion blur and the launch origin       |
| Run to first   | Force tick − 50  | Compare the batter and covering pitcher in a wide view, stride, occlusion and helmet reflections |
| Glove          | Recorded catch   | Check the last incoming position and first held frame against the glove                          |
| Cleat          | Recorded force   | Compare both soles at −1, 0 and +2 ticks and check the shadow crossing the bag edge              |
| Bounce         | Recorded landing | Inspect the seam, ground clearance and ball contrast across the shadow edge at −1, 0 and +1      |

Use medium lighting first. Compare day and night, then sunset with the warm directional light
and longer shadows. The sunset probe uses the sunset atmosphere with the same linear gradient
and sun glow formula as day, two captures at midfield and no visible solar disc. Use 1280 × 720,
27° vertical field of view, near 0.05 m and far 200 m. The pure `shotAt` in [camera.mjs](camera.mjs)
is the camera reference for all paths. Use a Y-up camera looking down local −Z.

- **Play** holds a fixed view. Pitch looks from (2.7, 3.2, −27) to (0, 1, −4), bat from
  (4, 1.7, 2.4) to (0, 1, −0.5), and run from (34, 14, 7) to (12, 1, −13).
- **Fixed close-up** holds the zero-offset ball position, the bag top on the force, or the
  runner's zero-offset root at 1.15 m for the run. The subject can move out of frame.
- **Moving camera** orbits and moves in during the same 45-sample sweep. It follows the current
  ball on the pitch and the current runner on the run. The other four shots hold the anchor.
- **Ball detail** follows the current ball from a fixed displacement. Use this to inspect stitches.

**Replay one pass** renders the 45 offsets once, one sample per display frame, then returns to
the selected still on the next animation frame. Incoming pitch ends 53⅓ ms before impact in this
standard pass. **Replay pitch to contact** adds eight samples at the same spacing until index 52
reaches contact. Use Measure for timing. Its 45-sample cycle stays unchanged.

For a fresh comparison, reload the page, select the same scene, lighting, lens and offset, then
select the backend and replay. Repeat that order for each path. Scene IDs are local to a page.
Record the scene frame counter and number of earlier frames (`before`). Each isolated still and
pass starts with the character library's initial medium detail distance. Detail can change during
motion. Compare the visible kit's vertex count, index range and group count, and the ground
index and raised-bag vertex ranges. These describe submitted geometry, not GPU visibility.
The replay report includes the sampled clock, camera, bat, joints and contact ranges at indices
0, 22, 44 and, for the pitch extension, 52. The top-level frame describes the restored still.
Check for jumps on seeks
and during detail changes. Reject unmatched poses, hidden contact points or missing evidence.
Compare the visible mesh vertex and bone counts, world transforms for the hands and feet,
and the actual bat transform. The bat moment also reports the recorded barrel and launch gap
when available. A matching launch origin alone cannot establish contact with the visible bat.

## Controlled comparison

1. Start on Current WebGL 2. Select Try WebGPU, then Three.js forced WebGL 2, then return to
   Current WebGL 2. Record the backend **actually reported**, including errors and any available
   adapter details. The JSON records the last requested path separately from the active backend.
   Compare camera position in metres, XYZW rotation, vertical field of view, clip distances,
   exposure, key light, shadow settings and actor roots before scoring matched images. World
   matrices are column-major and Y is up. The bounce card also reports its world matrix.
   A secure context and successful device initialization are required. Redacted
   adapter data is possible. Keep software and hardware runs separate. A missing WebGL 2 baseline
   ends this comparison. The game remains independent.
2. Compare day and night for Glove, Cleat and Bounce at the same sequence, tick and offset.
   Use the Play lens for timings. Switch to Ball detail for a tracking close-up at the bounce.
   Check that rotation and local shutter vectors match for each still. Compare red stitches,
   leather grain and the highlight along the raised seam on both sides of the shadow.
   A glove can hide the ball at the catch. Keep the recorded position unchanged.
   Both paths use 1280 × 720, the same lens and camera placement per shot, sRGB output and the
   broadcast film curve at exposure 1. Match lighting quality, shadow size and shadow span.
   The shared park lights fit one PCF shadow camera to the field. Low uses 1024, medium and
   high 2048, ultra 4096 pixels per side. Low trades two night banks for extra ambient light.
   This selector only changes lighting. Actors remain at medium quality. Inspect the ground
   patches clipped separately to the top of the bag. The field uses the game contact layer.
   Compare the signed UV disc and quadratic fade over the ground and bag. Each renderer
   owns its geometry, skinning buffers, camera, light probes and shadow targets. A fixed overhead card crosses the key light at the bounce. Check both sides of the
   shadow edge. Inspect shoe and bag overlap, glove and ball separation, double shadows, floating
   feet, fabric detail, helmet highlights and ball contrast on grass and clay.
3. Save frame writes one PNG locally. Keep just matched frames needed for review. The projected
   ball centre and surrounding ring report mean sRGB luma (0–255) and the near-white fraction
   of the inner disc. A hidden ball can measure the glove instead. Review the image before
   interpreting a number. No pixel readback or PNG encoding runs in the timed loop.
4. Measure 180 frames discards 45 warm-up frames and repeats the same 45 sample times four times.
   It measures animation-frame cadence including CPU work, browser scheduling and refresh limits.
   The report describes the displayed still after the run. Its cycleOffsets are the timed
   samples relative to the moment, independent of the selected still offset. Compare the same
   cycle at the same viewport and lighting quality. Record median, p95, FPS and intervals over 50 ms. Repeat three times per backend in alternating
   order. Keep hardware, browser, power mode, viewport and refresh rate fixed. Interrupting the
   tab invalidates the sample. Compare first-use import, compilation, power and memory separately.
   A healthy pilot should sustain 60 FPS on desktop and 30 on real midrange phones within display
   limits. Require an end-to-end benefit on the measured bottleneck before proposing a port.
5. Test unavailable adapters, rejected initialization, device loss during a run, restored WebGL
   contexts and repeated switches. Losing idle WebGL should leave WebGPU usable. Restoring
   WebGL must keep the active view. Lose both, then restore WebGL and check that controls
   recover at the selected tick without publishing a stale timing result. A forced WebGL backend in WebGPURenderer exercises
   a different path from the existing WebGLRenderer. Verify a real loss on hardware separately
   from the synthetic callback tests. On phones use an approved secure development origin.
6. With build clearance, run `yarn vite build --config scripts/broadcast/webgpu/vite.config.mjs`.
   This in-memory harness build reports raw and gzipped chunk bytes. Count the incremental
   dynamic import and its unique dependencies once. Compare an app build against the base
   revision separately for production impact. Verify Classic still precaches just one integrity-
   checked Rapier chunk (5 MiB limit), no optional 3D files, and run the existing offline physics
   and broadcast tests before any integration.

## Native clip capture

The clip is a separate developer entry, independent of the live page and its 720p timing loop.
It produces only the **24-second reduced-scene segment** of the 30-second comparison. The
coordinator supplies frames 0–179 from the full broadcast. The segment's own timestamps start
at zero. The JSONL file uses absolute frame numbers and seconds in the assembled comparison.

| Absolute frames | Moment | Lens           | Light  |
| --------------- | ------ | -------------- | ------ |
| 180–299         | Pitch  | Play           | Day    |
| 300–419         | Bat    | Fixed close-up | Day    |
| 420–539         | Run    | Moving camera  | Sunset |
| 540–659         | Catch  | Play           | Night  |
| 660–779         | Force  | Fixed close-up | Night  |
| 780–899         | Bounce | Ball detail    | Sunset |

Each shot has 120 frames. At index `j`, offset is `(j - 60) / 12` ticks. The anchor is always
frame 60 within the shot. At 30 fps this plays at 1/20 speed. The original bounce sequence
number is retained, even when the landing is from a separate play. The renderer uses the
same 27° lens, medium actors and medium lighting on both paths.

Use only during the coordinated graphics slot. The caller owns the process guard, the pilot
Vite server, a new Playwright page for each path, timeout and cleanup. Require 9 GiB physical
and commit available to start and retain 7 GiB throughout. Close each page even on failure.
With the isolated loopback server already running, call the following once per path, serially.

```js
import { encodeClip } from "./scripts/broadcast/webgpu/encode-clip.mjs";

const { video, report, info } = await encodeClip({ page, origin, mode, output });
```

`origin` is the local HTTP origin on 127.0.0.1, `output` an existing scratch directory,
and `mode` either `gpu` or `forced`. The encoder creates a new directory and refuses to
overwrite an existing run. Check 3840 × 2160 first, then 2560 × 1440, 1920 × 1080 and 1280 × 720.
Hardware limits cap the chosen width. A buffer or allocation failure needs a fresh page with
a lower `ceiling` and a recorded reason. Never rescale. Keep the native dimensions on the
delivered file. A backend change, device error or invalid clock cancels the run.

The audit checks each frame's native texture or WebGL buffer, canvas, Three.js dimensions and
PNG header. Inspect the JSONL header for backend, adapter, resolution and scene omissions.
Redacted adapter details are inconclusive. Review projected ball position separately from
visible contact. A ball inside the camera frustum can still be hidden. Inspect cuts and anchors
visually. The encoder sends one PNG at a time to ffmpeg, with no image files. It sets CRF 15
and checks H.264, BT.709, yuv420p, frame count, duration and frame rate. There is no
audio. Capture speed includes readback and encoding and cannot establish real-time performance.

## Limits and choices

The pilot uses the real skinned pitcher and runner, glove, helmet, field photos, baseball mesh,
and recorded actor poses. Both paths use a single available face with base tint, vertex dyes and
standard materials. The helmet uses its kit roughness of 0.3, cloth 0.9. The ground is a local
grass and clay patch with a regulation bag. Pitch, bat and run add the game mound, rubber,
home plate and bases. BallView supplies the same size, grounding and
emissive intensity used in the broadcast. Both paths use sampleBallTurn from the same script.
The original GLSL stitches are the reference for the two Three.js node backends. The WebGL renderer uses loadFilm, and the node renderers reproduce the same power curve
and highlight knee in TSL. Each backend captures the field and a gradient sky twice for indirect
light, excluding players and the test card. This smaller environment omits stands and sky detail.
The skin and uniform detail shaders, crowd, picture finish, strike zone and live
feed are outside this comparison. The incoming motion and force call belong to the engine. No GPU result feeds a save or a
ruling. This slice cannot establish whole-game speed, production visual parity or phone readiness.

[Three.js r188](https://github.com/mrdoob/three.js/blob/r188/src/renderers/webgpu/WebGPURenderer.js)
can reuse these meshes with either graphics backend. [Porting the remaining shaders](https://threejs.org/manual/pages/webgpurenderer)
requires node materials and TSL for the custom hooks in characterMaterial, ground and crowd,
plus new passes for PictureFinish, ZoneView and LiveFeed. Keep the existing renderer
available until those comparisons pass.

[Kiss3d](https://kiss3d.dimforge.com/) could take over scene traversal, mesh submission, camera
projection, lighting and shadow rendering in Rust. It would require a second renderer implementation,
a Rust/WASM build, mapping the current skinned meshes, material attributes and render targets,
and a bridge for sampled poses, cameras and resource lifetime. Batch poses in typed buffers,
upload geometry once, and measure transfer, initialization and retained memory. Its
[WebGL discussion](https://github.com/dimforge/kiss3d/blob/master/src/window/wgpu_canvas.rs#L480-L488)
covers basic rasterization. The [wgpu WebGL feature](https://github.com/gfx-rs/wgpu/blob/v30.0.0/wgpu/Cargo.toml#L34-L81)
needs explicit verification. WebGL 2 cannot run the compute pipeline used by
[Nexus](https://nexus.dimforge.com/docs/user_guides/rust/simulation_structures/). Keep Rapier
and all baseball rules, motion planning, event timing, replay and saves where they are.
