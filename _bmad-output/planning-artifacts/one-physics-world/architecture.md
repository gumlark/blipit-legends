---
title: "One physics world: architecture"
created: 2026-12-29
updated: 2026-12-29
status: in progress on the branch `next`
---

# Architecture: one physics world, and skipped games in the background

What is built, step by step. Why, and what a player gets, is in the [brief](brief.md); limits and checks are in the [test plan](test-plan.md); reasons and arguments are in the [decision log](decision-log.md).

"Proposed" marks limits that nobody has tested. "[untested]" marks technical assumptions.

## What is in the world

| Thing                                                                                              | Kind                                                    | Notes                                                                                                                                              |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ground, walls, bases, foul poles, rails, dugout roofs, seats, scoreboard, batter's eye, cage frame | Hard, fixed                                             | Each with its own bounciness and friction. Padded walls are hard too, with a duller bounce. A ball off the foul pole stays a home run by the rules |
| Ball                                                                                               | Hard, moved by Rapier                                   | If step 4 proves it                                                                                                                                |
| Players, umpires, coaches: where they can go                                                       | Rapier's character controller on a kinematic body       | To be tried. It stops at and slides along obstacles, but moves no arms or legs                                                                     |
| Gloves, hands, legs, bat                                                                           | Hard shapes that follow the animation, kinematic        | Catches, tags and hits                                                                                                                             |
| Grass, dirt, warning track                                                                         | Hard, or a small soft patch that travels under the ball | Step 4 compares both. The whole outfield as a soft body is not planned                                                                             |
| Hair                                                                                               | Jointed links, never pushes                             | Feels shoulders and walls. Left out of skipped games                                                                                               |
| Nets, flags, cloth                                                                                 | Soft, never pushes                                      | Awake only when hit or near. A simple shape decides, such as the outline of a jersey or the plane of a net                                         |

**One definition for each kind of thing (a requirement).** Ball, bat, base, wall, grass and dirt are each defined once, with their physical values. Any number of them can be made from that definition, in one world or in several.

- A ball's definition holds its size, weight, bounce, friction, whether it is hard or soft, and how the air pushes it. A wet ball is the same definition with other numbers.
- A surface's definition holds the share of bounce and grip that it leaves to a ball. The two are multiplied, so neither has to know the other. Rapier's default is the average, so the one function that makes colliders asks for `Multiply`, for bounce and for friction, and a test fails for a collider made without it. One number can't show a bounce that weakens with speed; the trial finds out how much that matters.
- **The test:** a kickball or a bowling ball in place of the baseball takes only another definition and a 3D model, and no change to the code for bat, walls or ground. The trial in step 4 tries both. A derby with odd things to hit is a story for later, not part of this plan.
- World, definitions, air, jointed bodies, cloth, dirt and our build of Rapier go into a package that knows nothing about baseball. The rules of the game build on top of it. Once all of this is done, that package can move to the studio's shared ones. Nothing moves now.

### What you see is the real thing

The principle: whatever is drawn is itself in the Rapier world, so that every force there can act on it. A drawing that follows a simpler shape is a step on the way, and each one is listed here until it is gone.

| Drawn today                                                       | What Rapier has instead                                            | How it becomes real                                                                                                                                                                                         | Order                       |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Glove, a model shut by a recording                                | A palm on a spring and walls around it, only while a ball is in it | Leather panels with joints or as a soft body, on the shared hand, tried first on one catch. The ball, the ground and other players then bend it                                                             | 1, trial begins             |
| Net, still. Only the cage in batting practice moves, by a formula | A thin, slightly bouncy sheet                                      | A soft body, heavy enough to hang, that a ball pushes in and slides down. The trial begins once the hard park is in                                                                                         | 2                           |
| Arms, legs and trunk, recordings                                  | Capsules in one place each                                         | The capsules follow each moment of the movement first. The pitcher's body then moves by the force in its joints, and throws by the fielders after it. Jointed bodies for everybody stay a research question | 3, with pitching            |
| Caps, helmets and masks                                           | Hard shapes that stay on the head                                  | Their own bodies, held by a joint or by friction, so that they can fall off and be put back on                                                                                                              | 4, after the catcher's gear |
| Jerseys and trousers                                              | Nothing                                                            | Cloth that hangs on the body's shapes. First the outline that decides a hit batter and a tag                                                                                                                | 5                           |
| Flags, moved by a formula                                         | Nothing                                                            | Cloth in the same wind as the ball                                                                                                                                                                          | 6                           |
| Dust and marks in the dirt                                        | Hard ground                                                        | The ground keeps its marks and divots (18.53). Single grains stay drawn: thousands of bodies for something that moves no ball                                                                               | 7                           |
| Fans                                                              | The seats                                                          | Not planned, beyond the few near a ball (13.54). Thousands of moving bodies would cost a phone its frame rate                                                                                               | Open                        |

Hair is real already, as jointed links, but in a world of its own until the one stadium world.

**Where this meets the rule that a game ends the same everywhere.** Skipped games and slow phones may leave out what only shows. So a real part that decides nothing (hair, flags) feels the others and never pushes them. One that decides something (the glove, the outline of clothing) runs in every game, with the same steps. For the glove and the net this means: if the real one is too slow for a skipped game, a simple one decides there, and both have to give the same result over many plays before the real one goes in. If they can't, the owner decides with the numbers.

### Lines of sight

Rapier can send a line through the world and say what it meets first. It knows shapes, not colors or shine, so it is of no use for drawing light. Three uses, after the parts that are on their way now:

1. **What somebody can see, in the engine.** Is another player, a wall or the sun between a fielder and the ball? The same for the catcher, and for the umpire at a tag. Only the sun counts today (`vision.ts`). Everything is asked in a fixed order at set moments, with no dice, and it gets an engine number of its own. First count how often somebody's view is blocked, then decide what it does to the play.
2. **Cameras, on screen only.** Does a player, a pole or the net block the view? Then another camera takes over, or this one moves.
3. **Shade, on screen only.** Is a spot in the shadow of the stands? It can say where a player or the ball should have no shadow of its own.

2 and 3 never change a result.

**Casts.** Rapier's ray and shape casts replace our own hit tests one by one: ball against bat, glove, wall and tag, feet on the ground, and a clear line for a throw. Rapier already sweeps a fast ball against fixed things by itself, and against moving ones with continuous collision detection switched on. A cast moves in a straight line, so a turning bat has to be cut into short pieces of its swing, as today.

**Jointed players, a research question after step 4.** Bodies made of joints with limits and motors, with today's animations as the target that the motors follow. The first try is one batter's swing next to today's. To find out: does it look at least as natural, what does it cost with everybody on the field, does it stay stable at 50 steps a second, does a skipped game need it at all, and is it equal on every device. The JavaScript package has motors on the joints, but no inverse kinematics for them, which Rust has. An earlier measurement: 13 jointed bodies cost about 280 to 300 ms for 6 seconds at 100 steps a second, far too much for a skipped game.

**Clothing on real shapes** belongs to the same question. A jersey and trousers would rest on simple bone and muscle shapes made from each player's own size, instead of on guessed distances. Simple shapes, not every muscle, on one player first, because of phones.

**Dirt that reacts.** Where and how hard a slide, a dive or a hop meets the dirt drives the dust and the marks, starting from the dust that slides already raise. No grains are simulated, and it is picture only.

**Characters, to be worked out in step 7:** who decides a deliberate collision, a slide into a base and a climb at the wall, what it costs with everybody on the field in a skipped game, and whether it can replace the current rule that keeps players from passing through each other.

**Not used: react-three-rapier.** Version 2.2.0 pins Rapier 0.19.2, which has no soft bodies, needs React Three Fiber, and ties the physics to the scene. Skipped games have no scene.

## Decisions

1. **Deciding world: A won.** The ball moved by Rapier is on `next` (18.41). How it steps is in the [measurements](measurements.md#rapiers-ball-in-the-game). One set of shapes per game.
   - **A, the direction to prove:** the ball is a body in a small Rapier world that is stepped, with air as a force. The engine runs it ahead to get the finished path that fielders read (`path.lands`, `ballAt(future tick)`), and again after a new touch.
   - **B, the way back:** the engine only asks the world for contacts (casts), and `spinningPath.ts`, `environment.ts`, `ball.ts`, `throwFlight.ts` and `impact.ts` give the response.
   - **The fielders' forecast moves with the ball.** `forecastBall` in `track.ts` has a roll of its own (4.2 for a hit, 5 for a throw) and takes the wind through `environmentImpact`. Under A it has to follow Rapier's ball, or fielders misjudge it.
2. The engine never holds a Rapier object. It gets a wider synchronous `BatPhysics` port. `openWorld()` per game with a dispose, never in the cache of `engineAdapter/physics.ts`, since a watched and a skipped game can interleave. Shapes added in a fixed order, ties broken by our own shape id. The world is rebuilt from engine state, never saved. No Rapier snapshots in saves.
3. Under B the ground's hop crossing stays ours, since it is exact. Under A it goes.
4. **One stadium world** (decided after this plan was written, see the [decision log](decision-log.md#decided-later-on-december-29-2026)). The trial comes once the ball and the park are in. Rapier's solver gives another result when bodies are added, even far away, so "never pushes" has to be shown, not assumed. Three ways to try, in this order:
   - Hair, flags and nets in the same world, in groups whose contacts and solver groups work one way only.
   - The same, but made after everything that decides and stepped in the same call, with a test that the bytes of ball and bodies are the same with and without them.
   - If neither gives the same bytes: numbers to the owner before anything is split.

   What follows was planned for a picture world of its own. Today's hair still works that way. **Before:** a world on the page, for hair, nets, flags and cloth, with only what they touch, not a copy of the park. A head that starts anew settles in a throwaway world first and is copied over, so nobody else's hair moves. Shape definitions are shared. It reads poses, gravity and wind, uses no game dice, resets on jumps, and never writes back. Both worlds share one WASM instance: test that a crash in hair can't break contacts; if it can, isolate it.

5. **Worker:** whole skipped games, one worker, reused for a batch, closed when idle. The page keeps claims, order and saving. Watched games and swings stay on the page.
6. **One deterministic build everywhere:** page, worker and `@gumlark/blipit-physics`. Until the ball needs the switch for fast spin, that is `@dimforge/rapier3d-deterministic-compat`, pinned. It was not slower. Then our own build takes its place everywhere, made with the same settings from the same commit. It keeps the Apache 2.0 license and says which files we changed. The switch is on for the ball only: Rapier's source warns that a quarter turn a step breaks its sweep for fast things, and that matters for everything that isn't round. Never two builds at once: `@gumlark/blipit-physics/index.js` imports the normal one itself and uses `Math.sin/cos`; needs `loadPhysics(rapier)` in a blipit-core release, or a Yarn resolution [untested].
7. Any changed result raises `ENGINE_VERSION`. A Rapier upgrade is an engine change. Running games and leagues go on under the new version (`continuedBy`), as today, if 10,000 paired games show no unpredicted shift over 3 standard errors. If candidate A wins, results will shift more, so the 10,000 games are run again before leagues in progress move over.

## Steps

**1. Hair.** Splits story 13.51, so that hair no longer waits for 18.37. Jointed links on ball joints with bend springs and drag relative to the air; 2 or 3 heads near the camera get their 5 chains, others one chain, same bones and strands, detail changes only at a cut and starts from the other's pose. Fixed step 1/60 s, at most four catch-up steps.

- Rapier's JavaScript offers springs (motors) on ball joints but no public angle limits, and 0.21.0 hands them back without those methods: `Object.setPrototypeOf(joint, RAPIER.SphericalImpulseJoint.prototype)` worked in the measurement. Limits work through the inner joint set, `joint.rawSet.jointSetLimits`: a link limited to 0.3 radians stopped there.

**2. Worker (18.38).** Two pull requests. a) Cut imports, no change in behavior: `session.ts` pulls in RxDB through `carryOverSaves` and `keeper`; `context/engine.ts` pulls in React; split `setUpGame` from the old loop. b) Worker, fallback and build together.

- In: `{v, jobId, setup, decisionValues}`. `managerDecisionValues.ts` reads localStorage, which a worker lacks, so the values must be sent. Out: `ready {engineVersion}`, `progress`, `done {jobId, game}`, `cannotPlay`, `failed`. Setup is about 25 KB; the size of the result isn't measured.
- The seam is `playToTheEnd` in `runHeadlessGame.ts`. A crash, a missing file, silence or another version: end the worker, play that game on the page from its seed, stay there for the batch.
- Files named `*.worker-*.js` are left out of the offline download (`vite.config.ts`), so don't use that name. The build must emit Rapier once for page and worker (`worker.format: "es"`, shared file) [prove first].

Two changes that are already under way fit here: smarter baserunning (engine revision 14) and the removal of the old engine.

**3. Same game everywhere (26.1, wider).** Deterministic build and the engine's own math in `bodyRig.ts`, `tagArm.ts` and blipit-physics.

**4. Trial (18.36, reshaped). Done, A won.** Flight, hops and roll, 1,000 launches from real games. Three versions: candidate A; Rapier's contact with our response (B); today's code. A runs with our two ground formulas, with each one alone and with neither, using friction, bounciness and damping per surface instead.

- Speed: fixed steps at 100, 200, 400 and 800 Hz, and large steps in the air with finer ones near a touch. Continuous collision detection on. Count pitches and throws too.
- Find a way to roll that the spin limit doesn't spoil, with our own small build that has the switch, and try running ahead for the fielders.
- Grass three ways: today's two formulas, bounciness, friction and damping per surface, and a small soft patch under the ball. Compare speed, equal results on every device, and distance from real balls.

**The swap, only if A wins.** A release of its own after step 4: Rapier moves the ball in the game, and the forecast of the fielders with it. First the owner sees both side by side, and 10,000 paired games show how results shift. The way back is a new release with the old path, which stays in the code for one release.

**5. Bat on ball and the new plays (18.37, split).** Bat on ball moves into the shared world first, then a ball off a base, a comebacker off the pitcher and a throw that hits a runner, one per release. They need the shapes of bases and bodies. Each new play has its own rate, ruling and scoring, a visible cause and a line from the booth. Collisions between players come later.

**6. Walls and fences.** Corners and padding.

**7. Mitts, tags, slides, other bodies,** one family per release. Players as Rapier characters are tried and measured here, on their own.

For steps 5 to 7, the old check stays behind the port for one release.

**8. Nets, flags, cloth (rest of 13.51).** Soft bodies, awake only when hit or near. 20 x 20 net 1.2 ms on the cloud computer.
