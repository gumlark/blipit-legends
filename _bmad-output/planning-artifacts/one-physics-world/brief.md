---
title: "One physics world: brief"
created: 2026-12-29
updated: 2026-12-29
status: in progress on the branch `next`
---

# One physics world, and skipped games in the background

**Status, evening of December 29, 2026: being built.** This folder changes no game code. Everything goes to the branch `next` in pull requests of its own, one per step, and from there to master only when the owner says so. Rapier's ball (step 4) won its trial. What was decided since this brief was written is in the [decision log](decision-log.md#decided-later-on-december-29-2026), above all that there is one stadium world and no second one for the picture.

- [Architecture](architecture.md): what is in the world, the technical decisions, and the eight steps in detail
- [Test plan](test-plan.md): the checks and limits of each step
- [Decision log](decision-log.md): what the owner decided, and the arguments for and against
- [Measurements](measurements.md): what was measured, how, and what wasn't
- [The real throw](the-throw.md): pitches and throws by forces, the shared hand, and the trial

The first versions of the stories (13.51, 18.36, 18.37, 18.38 and 26.1) are in the backlog on [PR 611](https://github.com/gumlark/blipit-legends/pull/611). This plan would change them; the stories themselves are updated there, not here. Earlier work: [Rapier contact study](../../../docs/rapier-contact-study.md) and [worker proposal](../../../docs/wasm-threading.md).

## In short

- **One Rapier world decides everything it can,** with as few equations of our own as possible. It finds every touch (walls, bases, bat, gloves, tags, bodies) and also moves the ball. Drag, wind and lift from spin go in as a force. The trial in step 4 showed that it can move the ball.
- **Hair, nets, flags and cloth are in the same world.** They feel everything and push nothing, so leaving them out of a skipped game doesn't change it.
- **Skipped games play in one web worker.** The page keeps the schedule and does all the saving. Watched games and hand-played swings stay on the page.
- **Eight steps in small releases,** each with a way back. Steps 5 and 7 are several releases, and the ball gets one of its own if the trial succeeds.

| Step                                              | What a player notices                                       | Way back                                                       |
| ------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| 1. Hair follows gravity, movement and wind        | Hair hangs and trails, and no longer folds up in a run      | Today's hair stays in for one release                          |
| 2. Skipped games in a worker                      | The page stays smooth while a season plays                  | Play on the page, as today                                     |
| 3. Same game on every device                      | Nothing                                                     | A new release with the old math                                |
| 4. Bounce trial                                   | Nothing                                                     | Nothing is swapped                                             |
| The swap, only if step 4 succeeds                 | Hops and rolls look a little different                      | A new release with today's path                                |
| 5. Bat on ball, then the new plays, one at a time | A ball off a base, off the pitcher, or a throw off a runner | The old check stays for one release; each play can be left out |
| 6. Walls and fences                               | Truer bounces off corners and padding                       | The old check stays for one release                            |
| 7. Mitts, tags, slides, bodies, one at a time     | Picture and call match more closely                         | The old check stays for one release                            |
| 8. Nets, flags, cloth                             | A net that gives                                            | Today's nets and flags                                         |

Steps 1 and 2 touch different files and can be built at the same time.

## What Rapier could take over, and what stays ours

Rapier's `World` holds gravity. Bodies have damping and take forces, and colliders have one number for bounciness and one for friction. We found no wind, no drag that grows with speed and no lift from spin in the types of 0.21.0 or in its changelogs. Those three can be one force on the ball at each step, in the same world. The target is that none of our own touch checks remain. Each one goes once Rapier's version is at least as good. The engine keeps the rules and the players' decisions.

| Our formula today                                 | With Rapier moving the ball                                                       | What removing it does (six test hits)                                             |
| ------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Finding touches with ground, walls, bases, gloves | Goes                                                                              | Not measured for walls, bases and gloves. The ground works                        |
| The ball's path through the air, step by step     | Goes                                                                              | Lands within 0.8 m of ours at 100 steps a second, if we keep the spin (see below) |
| The bounce itself                                 | Goes. Bounciness and friction become settings of the grass, the dirt and the wall | Not measured apart from the next row                                              |
| Speed that turf takes from a hop                  | Open. Rapier has no setting for it                                                | Without it balls stop 6 to 40 m farther                                           |
| Rolling to a stop                                 | Open. Damping while the ball is on the ground could replace it                    | Without it balls roll 17 to 152 m farther, and were still moving after 20 seconds |
| The fielders' own forecast of the ball            | Follows Rapier's ball, or fielders misjudge it                                    | Not measured                                                                      |
| Drag, wind and lift from spin                     | Stays, as one force                                                               | Takes about 1% of the time                                                        |

With both ground formulas gone and a damping of 0.6 instead, grounders stopped where ours do (71 m against 70 m), but choppers, liners and flies went 13 to 39 m too far. So one damping number isn't enough yet. Step 4 tries more settings for each surface.

**Why it looked slow.** The first test took 800 steps a second, 3,400 to 7,750 for one hit, at about 10 to 15 millionths of a second each. That many looked necessary because Rapier limits spin to an eighth of a turn per step. Below about 350 steps a second a ball spinning at 260 radians a second loses spin, and with it its carry. Rapier's Rust source has a switch that lifts the limit, `allow_fast_rotation`, but we found no way to it in the JavaScript package 0.21.0. If we remember the spin ourselves while the ball is in the air, 100 steps a second are enough there. One hit then takes 4 to 15 ms instead of 40 to 74. For about 65 hits that adds roughly 0.3 to 1.0 s to a skipped game that takes 0.4 to 0.6 s today, instead of 3 to 5 s. Pitches and throws come on top.

**What is still in the way**

- **Fast grounders.** A rolling ball spins at up to 1,000 radians a second. At 100 steps a second the limit bites and a hard grounder stops about 20 m short, so the ground needs finer steps, a build with that switch, or another way to roll.
- **A small world.** With 182 body shapes in it, a step costs about eight to ten times as much as with the ground alone. Only what the ball can reach may be in it.
- **Looking ahead.** Fielders need the path before the ball has flown it. The world can run ahead for the ball alone, and again after each new touch. Nobody has tried it.
- **The truth.** Being close to our formulas isn't the same as being close to real balls. Step 4 needs measured hops and rolls.

## Open questions

1. **Can Rapier move the ball too?** That is the direction to prove. Decided after step 4, by speed, by distance from real balls and by side-by-side clips.
2. **Which real phones are the test devices?** No iPhone is available yet. Work starts with Safari's engine (WebKit) on a computer, which isn't the same as a real iPhone, and the question comes back before step 3 ships. Nothing has been measured on a phone yet.
3. **How far does a ball really roll on grass?** Our 4.2 m/s² has no source. Without measured rolls, step 4 can't say which code is closer.
4. **Can a crash in the picture's world break the deciding one?** Both would share one WASM instance. In a first test, using a removed body broke only the world it came from. Other kinds of crash are untested. In one stadium world the soft parts are in the deciding world, so such a crash breaks it. What happens then is in the [decision log](decision-log.md#decided-later-on-december-29-2026).
5. **Can the build ship Rapier once** for the page and the worker? It should, but nobody has tried it.

## Not doing

Fully simulated bodies deciding plays (298 ms a play at 100 Hz). Full hair on everybody. Simulated uniforms. Several workers, until measured on phones. A watched game in the worker, unless phones show the engine causing missed pictures.
