# `@blipit/physics`

Lets a ball fly, bounce and roll in a [Rapier](https://rapier.rs) world. It knows nothing about baseball: whoever uses it says what the ball, the ground and the walls are made of.

- `flyBall(R, ball, thrown, place, see)` lets one ball go and calls `see` after every step with where the ball is, how fast it moves and spins, and what it touched. It ends when the ball lies still, or when `see` returns `true`.
- A `Ball` has a size, a mass, a `bounce` and a `grip`, and a `pull`: what gravity and the air do to it. A kickball or a bowling ball is another definition, not other code.
- A `Place` has surfaces, walls, and how fast a rolling ball slows down.

The engine's ballpark and baseball are in [`packages/engine/src/physics/ballpark.ts`](../engine/src/physics/ballpark.ts). The rules, such as fair or foul, are beside it in [`movedPath.ts`](../engine/src/physics/movedPath.ts).

## What Rapier does, and what is added

Rapier moves the ball, lets it hit the ground and the walls, and works out the bounce, the friction and the change of spin. Four things are added, because Rapier has no setting for them:

- **The air.** `pull` is applied as a force before each step.
- **Ground that yields.** Grass and dirt take more forward speed from a hop than bounce and friction can. A surface has a `pace` for this.
- **Friction in a blow.** Rapier limits it by the push that stops the ball, before the bounce is added. In a real blow the bounce rubs too, so the grip is multiplied by one plus the bounce while the ball strikes.
- **Rolling.** A ball that grips slows down by `roll`.

## Rules that keep it the same everywhere

- **A new world for every ball.** The same throw gives the same path, on every device and in any order.
- **50 steps a second in the air, 200 near anything it can hit.** These numbers are part of the result. Other numbers let a ground ball stop somewhere else, so changing them needs a new engine version.
- **The bounce and grip of two things are multiplied.** Each number is then right for the ball it was measured with, and another ball only changes its own.
- **Rapier is handed in, already loaded.** There is one copy, [our own build](../../vendor/rapier/README.md), and this package imports only its types.

ESLint checks that the package imports nothing else and uses no page, clock, random number or `Math` function that differs between browsers.

## Checks

`yarn workspace @blipit/physics test` and `yarn workspace @blipit/physics typecheck`.
