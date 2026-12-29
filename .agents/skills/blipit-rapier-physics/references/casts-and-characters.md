# Casts and characters

Documented facts are from the [scene query](https://rapier.rs/docs/user_guides/javascript/scene_queries) and [character controller](https://rapier.rs/docs/user_guides/javascript/character_controller) guides unless a line says otherwise.

## Casts

| Question                                 | Call                                              |
| ---------------------------------------- | ------------------------------------------------- |
| What does a line hit first?              | `castRay`, `castRayAndGetNormal`                  |
| What does a moving shape hit first?      | `castShape`                                       |
| What does this shape touch right now?    | `intersectionsWithShape`, `intersectionWithShape` |
| What is the nearest point of anything?   | `projectPoint`                                    |
| One collider against one shape, no world | `collider.castShape`, `shape.castShape`           |

```ts
const hit = world.castShape(
  from,
  rotation,
  velocity,
  shape,
  targetDistance,
  maxToi,
  stopAtPenetration,
);
```

- `velocity` times `hit.time_of_impact` is how far the shape got. With the velocity in metres a second, the time is in seconds.
- `witness1` and `normal1` are in world space and belong to what was hit. `witness2` and `normal2` belong to the moving shape, in its own space.
- With `stopAtPenetration` true, a shape that starts inside something reports a hit at time 0. With false, it is ignored if it is moving out.
- **A cast goes in a straight line and doesn't turn.** Cut a swing or a turning glove into short pieces, and check that twice as many pieces give the same answer.
- **Casts see the world as of the last step.** Measured: before the first step a cast found nothing. After `setTranslation` it still found the old place, until a step or `world.propagateModifiedBodyPositionsToColliders()`. After small moves that call wasn't always enough, see the two people below. Only a step is sure.
- A cast finds one hit. To pass through something, such as the runner's own body, give the collider, body, groups or a predicate to leave out.
- A cast against a world of about 240 shapes took about 2 microseconds. Asking is cheap.
- Ties are possible. Break them with our own id, never with the order in which hits arrive.

### In a ball game

| We ask                                          | Cast                                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------ |
| Did the ball pass through something in between? | The ball's shape, from its last place to this one                        |
| Did bat meet ball?                              | The bat's shape in short pieces, against the ball, in the ball's motion  |
| Is a foot on the ground, and how high is it?    | A ray or small ball straight down from the ankle                         |
| Can he see and throw to the base?               | The ball's shape along the throw. A real throw curves, so use its pieces |
| Did glove touch runner?                         | The glove's shape, in the motion relative to the runner                  |

## Character controller

`world.createCharacterController(offset)` moves one shape, slides it along what it meets and says where it ends:

```ts
controller.computeColliderMovement(collider, wanted);
const moved = controller.computedMovement();
body.setNextKinematicTranslation(plus(body.translation(), moved));
```

- It works on a kinematic body. It climbs steps (`enableAutostep`), stops on steep slopes and sticks to the ground (`enableSnapToGround`).
- It adds no gravity. Put the fall into the movement you ask for.
- `offset` is a small gap that it keeps around the shape. Never 0, and don't change it later.
- `computedGrounded()` and `computedCollision(i)` say what it stood on and met.
- It doesn't push dynamic bodies unless `setApplyImpulsesToDynamicBodies(true)`. It doesn't turn the body, and knows nothing of arms or legs. Animation stays ours.
- **It moves one person at a time, against the others' last places.** Measured from 14 starting distances: two people with a radius of 0.3 m ran at each other at 7 m/s, 50 steps a second, and overlapped by up to 12 cm. Moving one, calling `world.propagateModifiedBodyPositionsToColliders()` and then moving the other still let 5 of the 14 overlap, by up to 7 cm. Only a `world.step()` between the two moves kept all apart. For people, plan on a closer limit of our own.
- Measured: 17 people on flat ground, with the step, 0.29 ms a tick on a cloud computer. A game has about 50 ticks for each second that is played, so count them before using it in skipped games.
- It decides where a man can go. Who gives way, a slide into a base, a planned collision and a climb at the wall are decisions of the game.

There are also a [PID controller](https://github.com/dimforge/rapier/blob/master/bindings/typescript/src.ts/control/pid_controller.ts), which drives a dynamic body toward a pose, and a vehicle controller.
