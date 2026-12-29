# First-base comparison in Kiss3d

Source checkpoint for an isolated developer page. No app route, service worker, preference, save,
physics or workspace dependency changes. The existing engine records numeric seed 37 through pitch
254 once per load. Three supplies the existing CPU asset, pose and camera inputs. Rust imports two
in-memory GLBs, updates the joints and rigid objects, and submits the picture through Kiss3d. There
is no Three renderer on this page. All runtime resources come from loopback.

## Run

Use an isolated checkout with the repository's Node 24 and Yarn dependencies available. The Rust
tools checked here were rustc 1.97.0, wasm32-unknown-unknown and wasm-bindgen CLI 0.2.129.
The manifest pins the matching binding crate. Dependency resolution, compilation and browser output
still need verification. No downloaded crates, lockfile, generated bindings or binaries are included.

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
cargo fetch --target wasm32-unknown-unknown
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
