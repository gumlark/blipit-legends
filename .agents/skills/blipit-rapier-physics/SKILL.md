---
name: blipit-rapier-physics
description: "How the Rapier physics engine (JavaScript package, version 0.21.0) works, where it surprises, and what we measured with it. Use before writing, planning or reviewing any code that calls Rapier: worlds, bodies, colliders, casts, character controllers, joints, soft bodies, events, snapshots, speed or equal results on every device. For baseball bodies and throws, use blipit-body-physics as well."
---

# Rapier in BlipIt Baseball Legends

Rapier steps rigid and soft bodies, finds contacts and answers questions about shapes. This skill is for **0.21.0**, the version in this repository, which wraps the Rust engine 0.36. The name `@dimforge/rapier3d-compat` stands for our own deterministic build in `vendor/rapier`, which adds `RigidBody.setAllowFastRotation`. Check that folder first. If the version differs, read the [changelog](https://github.com/dimforge/rapier/blob/master/bindings/typescript/CHANGELOG.md) and run the affected facts again.

## Read what you need

| You are about to                                                        | Read                                                           |
| ----------------------------------------------------------------------- | -------------------------------------------------------------- |
| Create or move a body, set bounce and friction, or make something fast  | [Bodies and contacts](references/bodies-and-contacts.md)       |
| Ask "what would this hit?", or make a person walk, run or slide         | [Casts and characters](references/casts-and-characters.md)     |
| Join parts, or build hair, rope, a net, a flag or a soft patch of grass | [Joints and soft bodies](references/joints-and-soft-bodies.md) |
| Save, repeat a game, use a worker, choose a build, or save time         | [Repeatable and fast](references/repeatable-and-fast.md)       |

Each page marks a fact as **documented** (with a link) or **measured** (by us, with the conditions). When you use one that decides something, check it with a ten-line script. Most of the surprises here cost less than a minute to reproduce.

## Rules here

1. **The engine package never imports Rapier.** `packages/engine` has no outside imports. It asks through the `BatPhysics` port, and `src/features/gameplay/engineAdapter/physics.ts` answers. Loading and cleanup stay in the adapter. `packages/scene3d` gets Rapier passed in.
2. **Rapier says what touched, where and how hard. The rules say what it means.** Out, safe, fair and error are never decided in a physics callback.
3. **What is only looked at never changes a play.** Everything belongs in one stadium world. Hair, flags, nets and drawn cloth feel the others, push nothing, and may be left out. The game then has to end the same to the last bit. Until that is built, hair has a world of its own. Clothing decides (hit by pitch, tags) through a simple shape on the body.
4. **Describe a park, don't assume one.** Distances, walls and surfaces come from the park and, later, from its weather. Never write one down as a number in the code that moves the ball.
5. **Same seed, same game.** Fixed step, fixed order of creation, no `Math.random`, and no `Math.sin` or `Math.cos` on anything that goes into a deciding world. Use the engine's own math.
6. **A changed result raises `ENGINE_VERSION`,** and so does a new Rapier version.
7. **Free what you make.** `world.free()`, `eventQueue.free()`. WebAssembly memory isn't collected.

## Seven traps

1. **Spin is cut to an eighth of a turn per step.** At 100 steps a second nothing spins faster than 79 radians a second, and a hit ball has 260. The published JavaScript package has no setting for it. Ours has `setAllowFastRotation`, for round things only. See [bodies](references/bodies-and-contacts.md#spin-limit).
2. **Casts see the last step.** A body moved with `setTranslation` is still at its old place for a cast until the next step. `propagateModifiedBodyPositionsToColliders()` helps, but not always.
3. **`addForce` stays on.** It pushes in every later step until `resetForces`.
4. **A fast ball goes through a moving thing** unless its description says `setCcdEnabled(true)`, or the finished body `enableCcd(true)`. Fixed things are safe without it. A turning bat can still be missed.
5. **There is no air and no rolling resistance.** Only damping, which grows with speed and not with its square.
6. **One use of a removed body breaks its world for good.** Drop your references when you remove something.
7. **A ball joint comes back without its motor methods.** See [joints](references/joints-and-soft-bodies.md#ball-joints).

## Before you hand over

- Name the build, the step rate and the size of the world next to every time you quote. A step with 182 body shapes costs eight to ten times one with only the ground.
- Halve the step and run it again. If the answer moves, the step was too long, or the test is wrong.
- Compare like with like. Our first comparison had a wall on one side only, and blamed Rapier for it.
- Being close to our formulas isn't the same as being close to a real ball. Say which one you checked.
- Run it twice, and once with the bodies of another play still in memory.

Rapier and its documentation are by Dimforge, under the [Apache License 2.0](https://github.com/dimforge/rapier/blob/master/LICENSE). These pages are our own words and link to theirs. Source of the documentation: <https://rapier.rs/docs/user_guides/javascript/getting_started_js> and <https://github.com/dimforge/rapier>.

## Tests in the repository

These experiments are not all tests to keep. Before you add one, read the [test rules](../../../docs/testing.md). A test that needs real Rapier is named `*.integration.test.ts`; everything else mocks it.
