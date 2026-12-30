# Our own small build of Rapier

Rapier limits how far a body may turn in one step to an eighth of a turn. A hit ball spins at up to 300 radians a second, so at 50 steps a second it would lose most of its spin, and its carry with it. Rapier's Rust engine can lift that limit for one body (`allow_fast_rotation`), but the JavaScript package 0.21.0 has no way to ask for it. This folder builds the same version with that method added: `RigidBody.setAllowFastRotation(true)`. We proposed it to Rapier in [pull request 1123](https://github.com/dimforge/rapier/pull/1123).

It also takes in [pull request 1071](https://github.com/dimforge/rapier/pull/1071) by Paul Robello, which Rapier hasn't merged yet. Within a step, Rapier measures the gap under a ball from a point fixed on it. When the ball turns, that point turns away and the ball sinks. Ours sank by up to 19 mm, half its radius, and lost speed for no reason. Rolling at 38 m/s on flat ground without any drag, one second at 200 steps a second:

| Build           | Deepest | Speed after a second |
| --------------- | ------- | -------------------- |
| Without 1071    | 19.1 mm | 34.7 m/s             |
| With 1071, ours | 0.1 mm  | 38.0 m/s             |

The result is the package `vendor/rapier`, [its README](../../../vendor/rapier/README.md), which the game uses for everything.

| File                  | What it is                                                                            |
| --------------------- | ------------------------------------------------------------------------------------- |
| `build.mjs`           | Fetches Rapier at a fixed commit, applies the patch and builds one script             |
| `fast-rotation.patch` | Twelve lines that pass the switch on                                                  |
| `round-ball.patch`    | The source changes of pull request 1071, without its tests                            |
| `Cargo.lock`          | The exact Rust packages, so that a later build behaves the same                       |
| `notices.mjs`         | Lists the Rust packages inside, with the license texts they ask for                   |
| `check.mjs`           | Compares it with the published package, bit for bit, for everything that isn't a ball |

## Build it

Needs Git, Rust (1.97.0 made the current file) through `rustup` with the target `wasm32-unknown-unknown`, and about five minutes the first time.

```bash
node scripts/physics/rapier-build/build.mjs
node scripts/physics/rapier-build/check.mjs
```

It writes `vendor/rapier/rapier.mjs`, 4.4 MB, with Rapier's license beside it. A build in another folder differs in a few bytes, but it behaves the same: `check.mjs` proves that. The names of your own folders are left out of the file.

The commit is the one that `@dimforge/rapier3d-deterministic-compat` 0.21.0 was published from. That package is built to give the same results on every kind of computer, and so is ours.

## License

Rapier is Copyright 2020 Dimforge EURL, under the Apache License 2.0. The built file names the license, the commit and both changes in its first line, and the full license lies beside it. Whoever ships the file has to ship both.

The file also holds other Rust packages. Some may be used under the MIT or Zlib License only, which ask for their notices in every copy. `notices.mjs` collects them into `vendor/rapier/NOTICES` and `public/licenses/rapier.txt` as part of the build.

## When to drop it

As soon as the published package has the switch and doesn't let a ball sink. Then the ball's code only needs the new package and the method's new name.
