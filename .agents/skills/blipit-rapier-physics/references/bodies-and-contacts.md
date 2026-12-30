# Bodies and contacts

Documented facts are from the [rigid body](https://rapier.rs/docs/user_guides/javascript/rigid_bodies) and [collider](https://rapier.rs/docs/user_guides/javascript/colliders) guides unless a line says otherwise. Units are metres, kilograms, seconds and radians.

## Kinds of body

| Kind                      | Moves by                                                         | Use it for                               |
| ------------------------- | ---------------------------------------------------------------- | ---------------------------------------- |
| `dynamic`                 | Forces, gravity, contacts                                        | The ball, loose gear                     |
| `fixed`                   | Nothing                                                          | Ground, walls, poles, rails, seats       |
| `kinematicPositionBased`  | `setNextKinematicTranslation` and `...Rotation` before each step | Gloves, hands, legs, bat: animated parts |
| `kinematicVelocityBased`  | The velocity you set                                             | Something that moves steadily            |
| Soft frame, new in 0.21.0 | Its soft body                                                    | Made by Rapier, see soft bodies          |

- Rapier works out the speed of a position-based kinematic body from its next position. That speed is what a bat passes on to a ball. `setTranslation` teleports, and passes on nothing.
- Kinematic bodies push others and are never pushed. They go through walls. Keep them out with a character controller or your own check.
- Two bodies that aren't dynamic don't notice each other, not even as sensors. For a glove touching a runner, set `setActiveCollisionTypes` on one of the colliders, or use a cast.
- A body without a collider or a set mass has no mass, so forces and gravity don't move it. A set speed does.
- Bodies fall asleep. Changing one through its own methods with `wakeUp = true` wakes it.

## Forces

- `addForce` and `addTorque` stay until `resetForces` and `resetTorques`. For air that changes at every step: reset, add, step. Measured: one call moved a body for as long as the test ran.
- `applyImpulse` works once.
- Damping slows a body in proportion to its speed. Air drag grows with the square of speed, and lift comes from spin. Rapier has neither, and no wind. All three are one force that we work out.
- The JavaScript package has no setter for gyroscopic forces.

## Spin limit

Measured with 0.21.0, normal and deterministic build, a ball spinning at 260 radians a second. Its spin after one step:

| Steps a second        | 50  | 60  | 100 | 200 | 400 |
| --------------------- | --- | --- | --- | --- | --- |
| Radians a second left | 39  | 47  | 79  | 157 | 260 |

The limit is `MAX_ROTATION`, π/4 per step, in Rapier's [solver](https://github.com/dimforge/rapier/tree/master/src/dynamics/solver). The Rust engine lifts it for one body with `set_allow_fast_rotation`. The JavaScript package 0.21.0 doesn't pass that on.

A body moved by a set velocity is cut in the same way. Rapier's source gives the reason: from a quarter turn a step, its sweep for fast things breaks. A ball looks the same however it turns, so only a ball should get the switch.

What it means for a ball:

- The lost spin is gone for good, and with it the carry of a fly ball. At 100 steps a second flies landed up to 12 m short or long.
- Keeping the spin yourself in the air and setting it again works while nothing touches the ball.
- A rolling ball at 38 m/s turns at 1,000 radians a second. On the ground the limit brakes it. A hard grounder stopped 20 m early.
- With the switch, in a trial build of our own, 50 steps a second were enough: landings within 0.3 m of our formulas, 3 to 7 ms a hit.

## Contacts

- Friction and bounce belong to the collider. Two values are combined, by default to their average. The other rules are smallest, product and largest. When two colliders ask for different rules, the first of these wins: largest, product, smallest, average. Set the rule along with the number, or the ball's value changes the wall's.
- One friction number serves both sticking and sliding.
- **Friction in a blow comes out too weak.** Rapier limits it by the push that stops the ball and leaves out the push of the bounce, so a hop kept too much speed. We multiply the grip by one plus the bounce of both (`gripInBlow` in `packages/physics`), for blows only.
- **A rolling ball sank into the ground** in the published 0.21.0. [Rapier 1071](https://github.com/dimforge/rapier/pull/1071) cures it and is in our build.
- **A thing struck low down isn't the ground.** Both turn a falling ball back up. A ball that hopped can't be higher than its new speed takes it in one step. With a wider margin, half of the touches on an 8 cm base were taken for the ground.
- There is no rolling resistance. In our test, balls were still rolling after 20 seconds.
- Rapier keeps shapes slightly apart or overlapping: the solver allows a small error, set by `lengthUnit` and `numSolverIterations`. Don't use "distance is zero" as a test of touch.
- `numSolverIterations` is 4. With 1, a grounder stopped 12 m early.
- Collision groups are 16 bits of membership and 16 of filter, in one number: `(membership << 16) | filter`. Both sides have to agree. Name them in one shared file. The solver groups work the same way, for the push only.
- A flat ground should be a half space or a box. Triangles have inner edges that a rolling ball can catch on; `FIX_INTERNAL_EDGES` helps.

## Fast things

- Every fast dynamic body is swept against fixed colliders by itself. `setCcdEnabled(true)` on the ball's description, or `enableCcd(true)` on the finished body, adds the bodies that move. See [continuous collision detection](https://rapier.rs/docs/user_guides/javascript/rigid_body_ccd).
- Measured, a ball at 45 m/s, 50 steps a second, against a plate 4 cm thick: fixed plate, always stopped. Moving kinds of plate, passed through without the setting and stopped with it.
- Measured, a ball at 40 m/s against a capsule turning like a bat at 40 radians a second, with the setting on, from 40 starting moments. The ball should meet the bat every time:

| Steps a second | 50  | 100 | 200 | 400 | 800 |
| -------------- | --- | --- | --- | --- | --- |
| Met, of 40     | 24  | 26  | 27  | 30  | 40  |

At 50 steps the bat itself is just over the spin limit.

So don't leave bat on ball to one long step. Cut the swing into short pieces, as the game does today, or step finely around the moment of contact.

- A triangle mesh or height field has no inside. A ball that got through stays through. Prefer solid shapes for walls.

## Events and hooks

- Events come through an `EventQueue`, and only for colliders with `setActiveEvents`. Drain it after every step, or make it with `autoDrain`.
- Contact force events need a threshold. They say how hard, not where. For where, read `world.contactPair`.
- Hooks can drop a pair of colliders, or count it as a sensor. Changing a contact, as Rust can, isn't supported in JavaScript yet.
- Don't change the world inside a callback. Note what happened and act after the step.
