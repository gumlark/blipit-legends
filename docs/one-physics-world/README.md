# One physics world, and skipped games in the background

**Status: a plan. This folder changes no game code.** Trials and code go into pull requests of their own, one per step. They reach master only after PRs [683](https://github.com/gumlark/blipit-legends/pull/683), [684](https://github.com/gumlark/blipit-legends/pull/684) and [677](https://github.com/gumlark/blipit-legends/pull/677) and the follow-ups to batting practice. Results and finer specs follow in later documentation changes. Written on December 29, 2026.

- [Discussion](discussion.md): the arguments for and against, and who changed their mind
- [Measurements](measurements.md): what was measured, how, and what wasn't

The first versions of the stories (13.51, 18.36, 18.37, 18.38 and 26.1) are in the backlog on [PR 611](https://github.com/gumlark/blipit-legends/pull/611). This plan would change them; the stories themselves are updated there, not here. Earlier work: [Rapier contact study](../rapier-contact-study.md) and [worker proposal](../wasm-threading.md).

## In short

- **The direction to prove or disprove: one Rapier world decides everything it can,** with as few equations of our own as possible. It finds every touch (walls, bases, bat, gloves, tags, bodies) and also moves the ball. Drag, wind and lift from spin go in as a force. If the trial in step 4 fails, Rapier still finds every touch and our formulas keep moving the ball.
- **A second, picture-only world** moves hair, nets, flags and cloth together. It never changes a play and doesn't run in skipped games.
- **Skipped games play in one web worker.** The page keeps the schedule and does all the saving. Watched games and hand-played swings stay on the page.
- **Eight small releases,** each with a way back.

| Step                                              | What a player notices                                       | Way back                                                       |
| ------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| 1. Hair follows gravity, movement and wind        | Hair hangs and trails, and no longer folds up in a run      | Today's hair stays in for one release                          |
| 2. Skipped games in a worker                      | The page stays smooth while a season plays                  | Play on the page, as today                                     |
| 3. Same game on every device                      | Nothing                                                     | A new release with the old math                                |
| 4. Bounce trial                                   | Nothing                                                     | Nothing is swapped                                             |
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
| Drag, wind and lift from spin                     | Stays, as one force                                                               | Takes about 1% of the time                                                        |

With both ground formulas gone and a damping of 0.6 instead, grounders stopped where ours do (71 m against 70 m), but choppers, liners and flies went 13 to 39 m too far. So one damping number isn't enough yet. Step 4 tries more settings for each surface.

**Why it looked slow.** The first test took 800 steps a second, 3,400 to 7,750 for one hit, at about 10 to 15 millionths of a second each. That many looked necessary because Rapier limits spin to an eighth of a turn per step. Below about 350 steps a second a ball spinning at 260 radians a second loses spin, and with it its carry. Rapier's Rust source has a switch that lifts the limit, `allow_fast_rotation`, but we found no way to it in the JavaScript package 0.21.0. If we remember the spin ourselves while the ball is in the air, 100 steps a second are enough there. One hit then takes 4 to 15 ms instead of 40 to 78. For about 65 hits that adds roughly 0.4 to 0.7 s to a skipped game that takes 0.4 to 0.6 s today, instead of 4 to 6 s. Pitches and throws come on top.

**What is still in the way**

- **Fast grounders.** A rolling ball spins at up to 1,000 radians a second. At 100 steps a second the limit bites and a hard grounder stops about 20 m short, so the ground needs finer steps, a build with that switch, or another way to roll.
- **A small world.** With 182 body shapes in it, a step costs about five times as much. Only what the ball can reach may be in it.
- **Looking ahead.** Fielders need the path before the ball has flown it. The world can run ahead for the ball alone, and again after each new touch. Nobody has tried it.
- **The truth.** Being close to our formulas isn't the same as being close to real balls. Step 4 needs measured hops and rolls.

## What is in the world

| Thing                                                                                              | Kind                                                    | Notes                                                                                                                                              |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ground, walls, bases, foul poles, rails, dugout roofs, seats, scoreboard, batter's eye, cage frame | Hard, fixed                                             | Each with its own bounciness and friction. Padded walls are hard too, with a duller bounce. A ball off the foul pole stays a home run by the rules |
| Ball                                                                                               | Hard, moved by Rapier                                   | If step 4 proves it                                                                                                                                |
| Players, umpires, coaches: where they can go                                                       | Rapier's character controller on a kinematic body       | To be tried. It stops at and slides along obstacles, but moves no arms or legs                                                                     |
| Gloves, hands, legs, bat                                                                           | Hard shapes that follow the animation, kinematic        | Catches, tags and hits                                                                                                                             |
| Grass, dirt, warning track                                                                         | Hard, or a small soft patch that travels under the ball | Step 4 compares both. The whole outfield as a soft body is not planned                                                                             |
| Hair                                                                                               | Jointed links, picture only                             | In the shared picture world, so it can touch a shoulder or a wall                                                                                  |
| Nets, flags, cloth                                                                                 | Soft, picture only                                      | Awake only when hit or near                                                                                                                        |

**Casts.** Rapier's ray and shape casts replace our own hit tests one by one: ball against bat, glove, wall and tag, feet on the ground, and a clear line for a throw. Rapier already sweeps a fast ball against fixed things by itself, and against moving ones with continuous collision detection switched on. A cast moves in a straight line, so a turning bat has to be cut into short pieces of its swing, as today.

**Characters, to be worked out in step 7:** who decides a deliberate collision, a slide into a base and a climb at the wall, what it costs with everybody on the field in a skipped game, and whether it can replace the current rule that keeps players from passing through each other.

**Not used: react-three-rapier.** Version 2.2.0 pins Rapier 0.19.2, which has no soft bodies, needs React Three Fiber, and ties the physics to the scene. Skipped games have no scene.

## Decided on December 29, 2026

- **New plays:** all three (a ball off a base, a comebacker off the pitcher, a throw that hits a runner), together with bat on ball first. Walls follow, then mitts and the rest.
- **Leagues in progress get the new physics,** as with every engine update so far.
- **Rapier decides everything it can,** with walls, poles and other fixed things as hard bodies and grass tried as a soft one. Players move as Rapier characters if a trial supports it.
- **Before the ball swaps to Rapier, the owner sees both side by side.**

## Open questions

1. **Can Rapier move the ball too?** That is the direction to prove. Decided after step 4, by speed, by distance from real balls and by side-by-side clips.
2. **Which real phones are the test devices?** No iPhone is available yet. Work starts with Safari's engine (WebKit) on a computer, which isn't the same as a real iPhone, and the question comes back before step 3 ships. Nothing has been measured on a phone yet.
3. **How far does a ball really roll on grass?** Our 4.2 m/s² has no source. Without measured rolls, step 4 can't say which code is closer.
4. **Can a crash in the picture's world break the deciding one?** Both would share one WASM instance.
5. **Can the build ship Rapier once** for the page and the worker? It should, but nobody has tried it.

"Proposed" below marks limits that nobody has tested. "[untested]" marks technical assumptions.

## Decisions

1. **Deciding world: two candidates until step 4.** One set of shapes per game either way.
   - **A, the direction to prove:** the ball is a body in a small Rapier world that is stepped, with air as a force. The engine runs it ahead to get the finished path that fielders read (`path.lands`, `ballAt(future tick)`), and again after a new touch.
   - **B, the way back:** the engine only asks the world for contacts (casts), and `spinningPath.ts`, `environment.ts`, `ball.ts`, `throwFlight.ts` and `impact.ts` give the response.
2. The engine never holds a Rapier object. It gets a wider synchronous `BatPhysics` port. `openWorld()` per game with a dispose, never in the cache of `engineAdapter/physics.ts`, since a watched and a skipped game can interleave. Shapes added in a fixed order, ties broken by our own shape id. The world is rebuilt from engine state, never saved. No Rapier snapshots in saves.
3. Under B the ground's hop crossing stays ours, since it is exact. Under A it goes.
4. **Picture world: one, separate from the deciding one**, on the page, for hair, nets, flags and cloth, with only what they touch, not a copy of the park. A head that starts anew settles in a throwaway world first and is copied over, so nobody else's hair moves. Shape definitions are shared. It reads poses, gravity and wind, uses no game dice, resets on jumps, and never writes back. Both worlds share one WASM instance: test that a crash in hair can't break contacts; if it can, isolate it.
5. **Worker:** whole skipped games, one worker, reused for a batch, closed when idle. The page keeps claims, order and saving. Watched games and swings stay on the page.
6. **Deterministic build** `@dimforge/rapier3d-deterministic-compat`, pinned. It was not slower. Never two builds at once: `@gumlark/blipit-physics/index.js` imports the normal one itself and uses `Math.sin/cos`; needs `loadPhysics(rapier)` in a blipit-core release, or a Yarn resolution [untested].
7. Any changed result raises `ENGINE_VERSION`. A Rapier upgrade is an engine change. Running games and leagues go on under the new version (`continuedBy`), as today, if 10,000 paired games show no unpredicted shift over 3 standard errors. If candidate A wins, results will shift more, so the 10,000 games are run again before leagues in progress move over.

## Steps

**1. Hair.** Splits story 13.51, so that hair no longer waits for 18.37. Jointed links on ball joints with bend springs and drag relative to the air; 2 or 3 heads near the camera get their 5 chains, others one chain, same bones and strands, detail changes only at a cut and starts from the other's pose. Fixed step 1/60 s, at most four catch-up steps.

- Rapier's JavaScript offers springs (motors) on ball joints but no angle limits, and 0.21.0 hands them back without those methods: `Object.setPrototypeOf(joint, RAPIER.SphericalImpulseJoint.prototype)` worked in the measurement. If springs don't stop the folding, apply our own bending torque.
- Keep: hair outside head, neck, shirt, collar, also in a crouch; cap holds the top; long beards in front; loose chains don't cross; no stretching; right after a cut, in pause, replays, fast clock, two cameras at one moment, and in the team editor.
- Clips: run and stop, quick turn, headfirst slide, catcher's crouch, bat stance in a helmet, dreadlocks over a collar, wind from two sides, under a dome.
- Stop (proposed): over 3 ms a picture at the 95th percentile on a real phone, any visible fold, over 1 cm inside shirt or skull. Compare with today's solver on one machine, with a shirt. Today's takes 0.14 to 0.27 ms for the usual 2 or 3 heads, measured on another machine.

**2. Worker (18.38).** Two pull requests. a) Cut imports, no change in behavior: `session.ts` pulls in RxDB through `carryOverSaves` and `keeper`; `context/engine.ts` pulls in React; split `setUpGame` from the old loop. b) Worker, fallback and build together.

- In: `{v, jobId, setup, decisionValues}`. `managerDecisionValues.ts` reads localStorage, which a worker lacks, so the values must be sent. Out: `ready {engineVersion}`, `progress`, `done {jobId, game}`, `cannotPlay`, `failed`. Setup is about 25 KB; the size of the result isn't measured.
- The seam is `playToTheEnd` in `runHeadlessGame.ts`. A crash, a missing file, silence or another version: end the worker, play that game on the page from its seed, stay there for the batch.
- Files named `*.worker-*.js` are left out of the offline download (`vite.config.ts`), so don't use that name. The build must emit Rapier once for page and worker (`worker.format: "es"`, shared file) [prove first].
- Hidden test page with a hash of every event: page = worker is required now; across browsers it only reports until step 3.

Two changes that are already under way fit here: smarter baserunning (engine revision 14) and the removal of the old engine.

**3. Same game everywhere (26.1, wider).** Deterministic build and the engine's own math in `bodyRig.ts`, `tagArm.ts` and blipit-physics. Hash file in the repository, changed only together with `ENGINE_VERSION`; Chromium, Firefox, WebKit, then one real Android and one real iPhone (open question 2). From here a difference blocks.

**4. Trial (18.36, reshaped).** Flight, hops and roll, 1,000 launches from real games. Three versions: candidate A; Rapier's contact with our response (B); today's code. A runs with our two ground formulas, with each one alone and with neither, using friction, bounciness and damping per surface instead.

- Speed: fixed steps at 100, 200, 400 and 800 Hz, and large steps in the air with finer ones near a touch. Continuous collision detection on. Count pitches and throws too.
- Find a way to roll that the spin limit doesn't spoil, with a build that has the switch among the candidates, and try running ahead for the fielders.
- Grass three ways: today's two formulas, bounciness, friction and damping per surface, and a small soft patch under the ball. Compare speed, equal results on every device, and distance from real balls.
- Speed limit (proposed): a skipped game takes at most twice as long as today.
- Pass marks (proposed): halving the step moves landing under 0.1 m, stop under 1 m. Judge hops against Pennbounce at 25 and 35 degrees (our loss was fitted to it, so that isn't independent) and Cross/Dominijanni for dirt. Our 4.2 m/s² of roll has no source; find or film measured rolls, or report "unknown".
- 1,500 paired games per arm. Unlabeled clips next to a table. Clips judge looks, not truth.

**5. Bat on ball and the new plays (18.37, split).** Bat on ball moves into the shared world first, then a ball off a base, a comebacker off the pitcher and a throw that hits a runner, one per release. They need the shapes of bases and bodies. Each new play has its own rate, ruling and scoring, a visible cause and a line from the booth. Collisions between players come later.

**6. Walls and fences.** Corners and padding.

**7. Mitts, tags, slides, other bodies,** one family per release. Players as Rapier characters are tried and measured here, on their own.

For steps 5 to 7: the old check stays behind the port for one release. Test: in 3 whole games the drawn ball is at every recorded contact within 2 cm (proposed).

**8. Nets, flags, cloth (rest of 13.51).** Soft bodies, awake only when hit or near. 20 x 20 net 1.2 ms on the cloud computer. The event hash must be equal with soft bodies on and off.

## Not doing

Fully simulated bodies deciding plays (298 ms a play at 100 Hz). Full hair on everybody. Simulated uniforms. Several workers, until measured on phones. A watched game in the worker, unless phones show the engine causing missed pictures.

## Baseball numbers

Standard error per team per game, 1,500 / 10,000 games (estimated from binomial and per-game spread, not measured): runs .058 / .022, home runs .020 / .008, doubles .023 / .009, triples .007 / .003. The majors check lets runs move by 0.25 unseen, so compare old and new too. No workflow runs `ENGINE_GAMES=1500`; make it a release step.
