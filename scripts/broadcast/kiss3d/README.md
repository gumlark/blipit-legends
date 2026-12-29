# Kiss3d TV pilot

## Live TV in development

After building the locked Wasm and generating bindings in `pkg` as below, start the regular
game from the repository root with `VITE_KISS3D_LIVE=1 yarn vite` (PowerShell
`$env:VITE_KISS3D_LIVE="1"; yarn vite`). Choose TV Game → Exhibition → Watch, Lakewood at
Riverside, Day, and type `37` in the seed box. This is the ordinary text seed. The numeric
fixture below uses different teams. No special pitch, replay or game restart is required.

Settings → Picture reports the actual Kiss3d browser backend after a successful rehearsal.
If initialization or a later submission fails the game opens a fresh WebGL2 picture. Hardware acceleration stays unverified unless a
software path is detected. The same-origin child canvas isolates winit from the game's
document. Inspect its iframe's `data-frame` for the sequence, clock, projection, actor and
crowd counts, draw calls, adapter and real buffer size. It is part of the game, with no
standalone URL. Radio and ordinary builds do not request the bindings.

The read-only live observer can deduplicate `data-frame` on `token` (surface lifetime
and serial). The WebGPU row uses `phase="submitted"` after the Kiss3d pass and queue
submission, before the animation-frame wait. It does not establish compositor display.
On fallback, read the replacement TV canvas instead for `phase="draw-return"` and the
WebGL2 adapter. Rows omit rehearsal. `atMs` uses the parent page's time origin plus
its monotonic clock. `time` and `contactSec` are script seconds. No bat contact gives
a null `contactSec`. No history or pixel copy is kept by these observations.

The custom Kiss3d Renderer3d pass consumes the live posed scene, lights, skin matrices, morph
offsets, geometry and camera, including during replay. Warm-up, fallback, park preprocessing and
auxiliary offscreen views still use WebGL2. The surface follows the TV drawing buffer. A
2048-pixel shadow map follows the TV key light and the strike zone reads the existing verdict and
trajectory.

`stream.mjs` packs the scene and gives every draw a mode. These files hold one WGSL port for each
WebGL shader, so a change to one needs the same change in the other:

| Port                              | WebGL source in `packages/scene3d/src/renderer`                                       |
| --------------------------------- | ------------------------------------------------------------------------------------- |
| `src/ground.wgsl`                 | `ballpark/groundShader.ts`                                                            |
| `src/people.wgsl`                 | `ballpark/crowd/shader.ts`, `characters/kitMaterial.ts`, `characters/skinMaterial.ts` |
| `src/park.wgsl`                   | `ballpark/materials.ts`, `seats.ts`, `surroundings.ts` and `scene/baseball.ts`        |
| `film` and `grade` in `live.wgsl` | `finish/filmCurve.ts` and the last pass of `finish/shaders.ts`                        |
| `ambient.mjs`                     | The light of the park's environment picture, as six directions                        |

It still lacks the rest of the finish (soft shade in corners, lens blur, camera streaks, glow and
crisped edges), shine and cloth relief, small crowd props and mouths, and lamp halos. Confirm
fallback, orientation, memory, motion and visual fidelity in a browser before drawing conclusions
about performance.

The pull request's own Vercel preview is the only deployment with this picture. `preview.sh` builds
the Wasm there with pinned, checksummed tools, and `vite.config.ts` turns the picture on. Both look
for `VERCEL_ENV=preview` and the branch `preview/pr-635`, so production, staging and every other
preview leave all of it out. Remove both with the trial.

## Local first-base comparison

Source checkpoint for an isolated developer page. No app route, service worker, preference, save,
physics or workspace dependency changes. The existing engine records numeric seed 37 through pitch
254 once per load. Three supplies the existing CPU asset, pose and camera inputs. Rust imports two
in-memory GLBs, updates the joints and rigid objects, and submits the picture through Kiss3d. There
is no Three renderer on this page. All runtime resources come from loopback.

## Run

Use an isolated checkout with the repository's Node 24 and Yarn dependencies available. The Rust
tools checked here were rustc 1.97.0, wasm32-unknown-unknown and wasm-bindgen CLI 0.2.129.
The manifest pins the matching binding crate. The dependency lock is committed. Compilation and browser output still need verification.
No downloaded crates, generated bindings or binaries are included.

From the repository root, these checks need no network, browser or build.

```sh
node --test --test-isolation=none scripts/broadcast/kiss3d/contract.test.mjs scripts/broadcast/webgpu/comparison.test.mjs
rustfmt --edition 2024 --check scripts/broadcast/kiss3d/src/lib.rs
cargo metadata --manifest-path scripts/broadcast/kiss3d/Cargo.toml --no-deps --offline --format-version 1
```

Coordinate a build slot first. Use an isolated scratch checkout on D, direct CARGO_HOME and
temporary files to private task scratch, and keep the default target directory here. Populate
the Cargo cache once with network approval. Preserve and review the resulting Cargo.lock.

```sh
cd scripts/broadcast/kiss3d
cargo fetch --locked --target wasm32-unknown-unknown
cargo build -j 1 --locked --offline --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir pkg target/wasm32-unknown-unknown/release/first_base.wasm
cd ../../..
yarn vite --config scripts/broadcast/kiss3d/vite.config.mjs
```

Use a graphics slot with at least 9 GiB free in both physical and commit memory at start. Stop
before either falls below 7 GiB. Open [Glove](http://127.0.0.1:5197/?reference=3534e1cbc&moment=catch&light=day&lens=play&offset=0)
or [Bat](http://127.0.0.1:5197/?reference=7e8ce4546&moment=bat&light=sunset&lens=move&offset=0).
Use a different origin for the [Three reference](../webgpu/README.md). Run sequentially. Reuse
the cached inputs and skip fetch when offline. This page has no offline install step in the game.

## Compare

- Use **Original** against 3534e1cbc for play and ball detail at medium, day then night. Compare
  catch 0, force −1/0/+2, bounce −1/0/+1. Recording validation checks the incoming endpoint and
  held gap below 50 mm, sole over the bag within 5 mm of the top and landing within 1 mm. Check
  the actual bounce sequence. An earlier pitch can supply it. These checks cover source targets.
- **Expanded** follows 7e8ce4546. The camera module is pinned from that commit. Pitch, bat and run
  add anchors −10, 0 and force tick − 50. Each tick is 20 ms relative to contact. These moments,
  sunset, moving and fixed close shots select Expanded automatically. Expanded selects the visible
  mesh by apparent distance. Original keeps the reference middle mesh. The local Vite query exposes
  the base revision's existing mound and base factories only to this pilot.
- Save matching PNG and JSON stills. Check sequence, clock, camera, hand and foot matrices, bat,
  vertex counts, and the ball, cleat and glove edges before comparing appearance. All joints are
  sampled after posing and grip changes. The current character's pre-draw hook only tucks a head
  in headless views. These two actors keep their heads. The joint error measures the largest matrix entry difference
  between the posed rig and Kiss3d joint nodes read back after rendering, with a 0.0001 limit.
  Skin count comes from Kiss3d. Neither proves
  final vertex alignment. Verify both visible and shadow silhouettes.
- Replay 45 steps once. Measure separately three times per path in alternating order. Each run
  discards 45 frames, then times 180 animation-frame intervals including the last submission.
  Offsets repeat ((i % 45) − 22) / 3. Kiss3d already waits for an animation frame after drawing,
  so timestamp collection runs alongside it. Times include sampling and bridge costs. Keep the
  tab visible. Loss invalidates the result. Reload shot starts a fresh Wasm instance at the selected
  tick. Test loss, rejection, repeated reload and capture on hardware before trusting results.

## Compatibility and limits

[Dimforge](https://kiss3d.dimforge.com/) lists WebAssembly support. [Kiss3d 0.47.0](https://github.com/dimforge/kiss3d/blob/v0.47.0/Cargo.toml)
uses wgpu 30. [wgpu's browser backend](https://github.com/gfx-rs/wgpu/blob/v30.0.0/wgpu/src/backend/webgpu.rs#L864-L883)
maps a reported fallback adapter to CPU. The page checks the actual adapter, flags known software
paths and otherwise reports acceleration as unverified. Keep redacted and software runs separate.
[WebGL 2 is opt-in](https://github.com/gfx-rs/wgpu/blob/v30.0.0/wgpu/Cargo.toml#L34-L81).
[Dimforge's canvas](https://github.com/dimforge/kiss3d/blob/v0.47.0/src/window/wgpu_canvas.rs)
distinguishes basic rasterization from storage-dependent features. The skinned, shadowed path
requires WebGPU here. There is no automatic WebGL fallback. Compare the existing WebGL 2 page
separately if WebGPU is unavailable.

The reference camera uses Y up, 27° vertical FOV, 0.05–200 m and 1280 × 720. JSON reports the
requested park light inputs. Kiss3d uses its own directional PCF fit at 2048, ambient approximation,
fog and output curve. Reference span, biases and shutter are comparison targets. There is no park
probe, film match, seam shader or motion blur. The turf is lowered 1 mm to separate the clay.
Contact triangles reuse the clipped reference footprints with 16 opacity steps. Kit colors are
grouped by triangle, under-brim shade is quantized and the bat uses a single wood tint. There are
no live feeds, crowd, zone, full uniform shaders or facial animation. No speed, hardware, pixel
parity or phone-readiness claims follow from the source checks.

## Pilot segment of the 30-second comparison

The frame path is unverified. With a graphics slot, first inspect a single PNG using
[2160p](http://127.0.0.1:5197/?height=2160), [1440p](http://127.0.0.1:5197/?height=1440),
[1080p](http://127.0.0.1:5197/?height=1080) or 720p, in that order.
These resize the actual Wasm surface. Capture rejects a dimension mismatch. Timing stays at 720p.
Use the highest size that passes device, memory and visual checks. Do not upscale or substitute
another backend. Check the adapter report before committing to a long run.

On Windows with local Chrome, repository Playwright, FFmpeg with libx264, the Vite server above,
and temporary directories redirected to task scratch, run one export from the repository root.
Choose a fresh output directory on D. The command refuses to reuse it.

```powershell
node scripts/broadcast/kiss3d/export.mjs 1080 D:/AgentScratch/kiss3d-example-1080
```

The driver streams one actual canvas PNG at a time to FFmpeg and writes the frame metadata
to frames.json beside the MP4. It monitors Windows physical and commit headroom and stops on
low memory, browser errors or a 15-minute timeout. Treat a partial file without the completed
manifest as a failed take. Inspect output before keeping it. Remove failed or superseded takes.
The page also exposes `await window.exportKissFrame(i)` for frames 180 through 899, returning an
object with base64 PNG data and per-frame metadata. It requires a visible, uninterrupted page.

[clip.mjs](clip.mjs) supplies only frames 180–899. Keep 0–179 for the separate full broadcast
on fd2c35869. Do not label those six seconds as Kiss3d. The reduced scene uses medium quality
throughout. Each 120-frame shot samples offset (j − 60) / 12 ticks without clamping, or 1/20
speed. The 24-second silent stream is H.264, yuv420p, CRF 15, BT.709, 30 fps CFR.

| Start in final cut | Shot          | Lens        | Light  |
| ------------------ | ------------- | ----------- | ------ |
| 6 s                | Pitch         | Play        | Day    |
| 10 s               | Bat           | Fixed close | Day    |
| 14 s               | Run           | Moving      | Sunset |
| 18 s               | Catch         | Play        | Night  |
| 22 s               | Force         | Fixed close | Night  |
| 26 s               | Bounce insert | Ball detail | Sunset |

Check frames.json for each frame's actual sequence, tick, play clock, output time, adapter,
canvas and Kiss3d buffer dimensions, camera and projected ball coordinates. Verify the bounce's
own sequence. The bounds check tests the centre against the frustum only. Inspect occlusion and
contact visibility in the footage. Reject any missing target, changed backend or unmatched shot.
Clip frame rate says nothing about rendering speed.
