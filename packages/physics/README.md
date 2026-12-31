# `@blipit/physics`

Lets a ball fly, bounce and roll in a [Rapier](https://rapier.rs) world. It knows nothing about baseball: whoever uses it says what the ball, the ground and the walls are made of.

- `flyBall(R, ball, thrown, place, see, movers)` lets one ball go and calls `see` after every step with where the ball is, how fast it moves and spins, and what it touched. It ends when the ball lies still, or when `see` returns `true`.
- `meet(R, a, b, seconds)` asks whether two things on their way will touch, when and where. Nothing bounces.
- `strike(R, ball, struck, body)` tells how a ball leaves something loose that it has just met, such as a bat. Both have to be placed at the touch, as found by a sweep. Fast things that are only stepped into each other miss, or fly off the wrong way.
- `flyInto(R, ball, struck, pouch, after)` tells where a ball is a moment after it has touched something soft and open, such as a glove. Whoever asked says what counts as inside. `way` tells how ball and pouch moved until then.
- `jostle(R, people, seconds)` tells where people who run into each other are a moment later, and how fast. Each is a hard core with a soft layer that pushes back like a spring, seen from above, and nobody turns or tips over. `by` identifies a direct partner inside this group. Rank contacts by the sum of estimated spring impulse and measured normal impulse at the cores. Keep the first pair on a tie. A player with no contact has `by: null` and keeps the engine’s path.
- `attachLayer(R, world, core, layer)` covers a dynamic link with a deformable patch. The base pose is in the body's frame, with its positive z axis pointing toward the skin. The layer takes its mass from the core collider. Supply collision groups so that the patch can touch the field and other players without colliding with its own core. The first four particles stay attached to the link. The next four and the soft frame follow the solve. Read them from the returned Rapier soft body. The caller owns the world and frees it after collecting the samples.
- `wall(name, line)` makes a wall from a line on the ground.

## How things are defined

Everything is plain numbers, so it can be written, tested and compared with the picture without Rapier. Metres, kilograms, seconds and radians, right-handed, y up.

| Definition | What it is                                                                                                                                                                                                           |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Ball`     | Size, mass, `bounce`, `grip`, and `pull`: what gravity and the air do to it. A kickball or a bowling ball is another definition, not other code.                                                                     |
| `Surface`  | `bounce` and `grip`, each multiplied by the ball's own, a `pace` for ground that yields, and for padding `leaves`, the most of its speed that the ball keeps. One definition for each material, shared by all of it. |
| `Shape`    | `box`, `ball`, `capsule` or `hull`. All solid: a fast ball could end up behind a sheet of triangles.                                                                                                                 |
| `Part`     | A shape with its surface, placed in its thing. A thing can have parts of different materials.                                                                                                                        |
| `Thing`    | Parts that never move, such as a wall, a pole or a base. With `until`, a thing is gone after so many seconds.                                                                                                        |
| `Mover`    | Parts that follow `poseAt(seconds)` whatever strikes them, such as an arm. The ball gets their speed as well.                                                                                                        |
| `Loose`    | Parts with a mass, an inertia, a speed and a spin of their own, such as a bat in a blow. A part with more bounce is a livelier spot.                                                                                 |
| `Pouch`    | Walls, and a bottom that gives, held by something that is pushed back and turned by the ball, such as a glove on a hand.                                                                                             |
| `Place`    | The ground, how fast a ball slows down on it, and all things.                                                                                                                                                        |

Each thing has an `id` of its own and a `kind`. A touch gives back both, and whoever asked decides what it means: this package never says foul, out or home run.

The engine's ballpark and baseball are in [`packages/engine/src/physics/ballpark.ts`](../engine/src/physics/ballpark.ts). The rules, such as fair or foul, are beside it in [`movedPath.ts`](../engine/src/physics/movedPath.ts).

## What Rapier does, and what is added

Rapier moves the ball, lets it hit the ground and the walls, and works out the bounce, the friction and the change of spin. These things are added, because Rapier has no setting for them:

- **The air.** `pull` is applied as a force before each step.
- **Ground that yields.** Grass and dirt take more forward speed from a hop than bounce and friction can. A surface has a `pace` for this.
- **Friction in a blow.** Rapier limits it by the push that stops the ball, before the bounce is added. In a real blow the bounce rubs too, so the grip is multiplied by one plus the bounce while the ball strikes.
- **Rolling.** A ball that grips slows down by `roll`.
- **Springing back sideways.** A ball that grips in a `strike` gets the share `sideways` of the sideways push back, as spin and speed. In Rapier it would only roll off.
- **Leather that gives.** Rapier's soft contacts only push apart slowly; the ball still stops at once and bounces out. The bottom of a pouch is therefore a light body of its own on a spring with a brake.

Ground that isn't flat goes into `hills`, each with a function for its height. Rapier gets it as a net of triangles, 5 cm wide, with `FIX_INTERNAL_EDGES`: without that flag, or when a hill is put together from several solid shapes, a fast ground ball trips on an edge inside and jumps meters high.

## Rules that keep it the same everywhere

- **A new world for every ball.** The same throw gives the same path, on every device and in any order.
- **50 steps a second in the air and when it rolls, 200 near anything it can hit, 1,600 right before something that moves, 50,000 within a `strike`, one every 4 mm of the ball's way in `flyInto`, but at least 1,000 a second, 1,000 in `jostle`.** These numbers are part of the result. Other numbers let a ground ball stop somewhere else, so changing them needs a new engine version.
- **Things in a fixed order, and poses without the browser's own sine.** A bat that swings at the ball is too fast for `flyBall`: find the touch with a sweep, then ask `strike`.
- **The bounce and grip of two things are multiplied.** Each number is then right for the ball it was measured with, and another ball only changes its own.
- **Rapier is handed in, already loaded.** There is one copy, [our own build](../../vendor/rapier/README.md), and this package imports only its types.

ESLint checks that the package imports nothing else and uses no page, clock, random number or `Math` function that differs between browsers.

## Checks

`yarn workspace @blipit/physics test` and `yarn workspace @blipit/physics typecheck`.
