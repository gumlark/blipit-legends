# Repeatable and fast

## Same result every time

- Rapier's [guide](https://rapier.rs/docs/user_guides/javascript/determinism) calls the JavaScript package the same on every platform. The [package page](https://www.npmjs.com/package/@dimforge/rapier3d-compat) says that the normal build doesn't guarantee it and that `@dimforge/rapier3d-deterministic-compat` does. For anything that decides a play, go by the stricter one.
- The same results need the same version, the same step, and the same things made and removed **in the same order**.
- Numbers that go in have to be the same too. `Math.sin`, `Math.cos` and `Math.pow` differ between browsers. The engine has its own.
- A world with extra bodies isn't the same world. Hair of one head came out slightly different when other heads shared its world.
- Rapier works in 32 bits. What you read back is rounded.

## Saving

- `world.takeSnapshot()` and `World.restoreSnapshot()` go on exactly where they stopped. Measured: the same bytes after 200 more steps. Five balls took 8 KB.
- A snapshot from another Rapier version doesn't load. **Never put one in a saved game.** Save our own numbers and build the world again.
- After a restore, find bodies by their handle. Old references belong to the old world.

## Builds

| Package                         | For                                                                |
| ------------------------------- | ------------------------------------------------------------------ |
| `rapier3d-compat`               | The normal build. The game uses `vendor/rapier` under this name    |
| `rapier3d-deterministic-compat` | The same results everywhere. Not slower in our tests               |
| `rapier3d-simd-compat`          | 10 to 30% faster in our tests. Not every browser has what it needs |

- Call `await RAPIER.init()` once for each page and each worker.
- Ship one build. Two are several megabytes, and their objects can't be mixed. `@gumlark/blipit-physics` imports `@dimforge/rapier3d-compat` by itself, and `resolutions` in the root `package.json` points that name to `vendor/rapier`.
- Each worker has its own WebAssembly memory. Worlds can't be shared between page and worker.

## Crashes

- A wrong use inside WebAssembly shows up as `RuntimeError: unreachable`. Measured, by asking a removed body for its place: from then on every call to **that world** failed. Another world in the same page went on.
- So catch errors around a picture-only world, throw it away and use the simple version. In a deciding world, stop the game and say so.
- A place that isn't a number raises no error. The body has `NaN` for a place, and the others went on in our test. Check numbers before they go in.

## Where the time goes

Measured with Node 24 on a cloud computer with 4 cores. A phone may take 4 to 6 times as long. That is a guess.

| What                                                   | Time          |
| ------------------------------------------------------ | ------------- |
| One step, ball and ground                              | 5 to 7 µs     |
| The same with 60 pieces of wall                        | 12 µs         |
| The same with 182 shapes of players as well            | 52 µs         |
| Reading a ball's place, speed and spin, and setting it | 0.4 µs        |
| Our formula for drag, lift and wind                    | 0.1 µs        |
| One cast against 240 shapes                            | 2 µs          |
| Making and freeing a small world                       | 0.23 ms       |
| 13 jointed bodies, 6 seconds at 100 steps a second     | 280 to 300 ms |

- Steps of the game's ball: 50 a second in the air and rolling, 200 near anything to hit, 1,600 right before something that moves.
- Put a sphere around each fixed thing and pass over those far from the ball. With 250 pieces of wall that took a hit from 39 to 15 ms, with the same path to the last digit. A long thing has a big sphere, so split it.
- Fewer steps save the most. Look for what forces short steps before making a step faster.
- Then a smaller world. Put in only what the ball can reach.
- Shapes that move cost more than fixed ones, because their place has to be sent for each step.
- Reuse vectors and shapes in a loop. Read what you need in one go.

## Drawing between steps

Step at a fixed rate, keep the last two poses, and draw a mix of both by how far the clock is between them. After a cut, draw the new pose at once. Limit how many steps one picture may catch up on.

[react-three-rapier](https://github.com/pmndrs/react-three-rapier) (MIT) does this well and is worth reading. We don't use it: version 2.2.0 pins Rapier 0.19.2, without soft bodies, and ties the world to a React scene, which a skipped game doesn't have.
