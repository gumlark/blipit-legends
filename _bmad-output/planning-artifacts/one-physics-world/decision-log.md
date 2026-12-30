---
title: "One physics world: decision log"
created: 2026-12-29
updated: 2026-12-29
status: in progress on the branch `next`
---

# Decision log: one physics world

## Decided on December 29, 2026

- **New plays:** all three (a ball off a base, a comebacker off the pitcher, a throw that hits a runner), together with bat on ball first. Walls follow, then mitts and the rest.
- **Leagues in progress get the new physics,** as with every engine update so far.
- **Rapier decides everything it can,** with walls, poles and other fixed things as hard bodies and grass tried as a soft one. Players move as Rapier characters if a trial supports it.
- **Our own small build of Rapier** with the switch that lets a ball spin fast. It is pinned to the commit of release 0.21.0, made by a script that anybody can repeat, and dropped once the JavaScript package has the switch.
- **Things are defined once and used many times,** so that another ball needs no new code. The general parts stay free of baseball, to be shared later.
- **Players as jointed bodies are to be tried,** first with one swing. Clothing on their shapes belongs to that. Dirt reacts to what hits it.
- **Before the ball swaps to Rapier, the owner sees both side by side.**
- **One stadium world for everything, hair, flags and nets included** (evening). Hair and flags never push the ball or players, and a skipped game without them ends the same. A trial compares this with a separate picture world. Without a clear no from the trial, one world stays. Story 18.52.
- **Worn clothes can decide a play,** such as a pitch or a tag that touches the jersey, so they belong to what decides.
- **What changes in the park lasts for the whole game** and is saved with it: divots, scuffed dirt, wetness, a base out of place. Whether the world itself lives all game or is made new for each play with those changes put in is still open. Story 18.53.
- **One weather acts on the whole world:** the same wind, rain, snow, sleet and hail on ball, hair, clothes, flags, net, dust and ground. Stories 18.54 to 18.56.
- **The hand makes the pitch:** grip, arm angle, wrist and fingers give the ball its speed and spin, and the measured averages are the check. How closely the fingers are simulated is open. Story 18.57.
- **One hand for everything:** a palm, a thumb and four jointed fingers for pitches, throws, the bat and the glove. Ratings decide how well it works. Story 18.58.
- **The pitcher throws for real:** his whole body has masses and torques, recordings are only the aim, speed and spin come out at release, and no luck is added. Story 18.57.
- **The form makes the pitch,** and forms may differ much more, all realistic. Story 18.59.
- **Gloves are broken in:** pliable leather that closes around the ball, with every player's hand inside. Story 18.61.
- **Fielders throw for real too:** with the pitcher's body, hand and release, and every kind of catch is decided by the glove. Stories 18.62 and 18.46.
- **Caps, helmets and masks are bodies too, once they leave a head:** caps soft, helmets and masks hard. Stories 18.63 and 21.27.
- **Sight by Rapier's rays:** who can see the ball, and how the sun gets in the way, is decided in the engine. Story 18.64. Cameras and shade use rays for the picture only. Story 13.56.
- **Glasses are hard bodies, headbands and bandanas soft ones,** once they come loose. Story 18.65.
- **Soft parts of a player's body move with it,** for the eye only. Story 18.66.
- **The net becomes a soft body in Rapier,** after the simple shape. Story 18.60. The steel foul poles belong to 18.45.

## Decided later on December 29, 2026

- **Rapier moves the ball.** The trial (step 4) proved candidate A. The swap is on `next` and reaches players only after the owner has played it.
- **One stadium world for everything,** hair, flags, nets and clothing included (story 18.52). A player is in the same world as their hair. This overrules the two worlds in [the discussion below](#one-world-or-two). The arguments against them still name what can go wrong, so they became conditions (the third came out of the review of this plan):
  1. Hair, flags and nets feel everything else and never push it.
  2. A skipped game, or a slow phone, that leaves them out ends the same to the last bit.
  3. When Rapier crashes in a strand of hair, a net or a flag, the game goes on and ends the same. The world is set up again from the engine's own numbers, without the soft parts.
- **The world stays all game.** What changes in the ground, such as a divot or loose dirt, is still there an inning later (18.53). To be tried: one world kept for nine innings, against one set up again at each play from a saved list of what changed. Both have to give the same game after a save, after skipping ahead and on two devices. If the kept one can't, the owner decides with the numbers.
- **Clothing decides too.** A pitch that brushes the jersey hits the batter, and a tag on the shirt counts. A watched game and a skipped one have to make the same call. So the outline of the clothing that decides is a simple shape on the body, and the cloth that is drawn hangs on it.
- **One source of weather for the whole world.** The same wind, rain, snow, sleet, hail or tornado acts on ball, cloth, hair, flags, players and ground. Wind can differ by place and moment, and a surface can be wet, snowy or icy. Nothing of this is built yet. Air and surfaces are asked for by place, so that there is room for it (18.54, then snow and sleet in 18.55, hail and tornadoes in 18.56).
- **The hand makes the pitch.** Grip, arm angle and speed at release give a pitch its spin (18.57). One hand with a palm and fingers serves pitches, throws, the grip on the bat and the glove (18.58). Ratings go on deciding how well a player does it. Today's measured averages for speed and spin stay as the check.
- **A ball that hits a player pushes him** as hard as it really was, and the animation takes over from there. Nobody is seriously hurt.
- **The parts go into `next` one by one,** each reviewed, none waiting for another: ball, bases, masks, park, bat, gloves, players, pitching. Flags, nets and clothes come with them. `next` goes to players only on the owner's word.
- **Nothing about a stadium is fixed in the code.** Fences, walls, foul ground, dugouts, seats and nets belong to a park's description, because parks will differ.
- **Every part works in batting practice as well.**
- **What you see is the real thing.** A drawing that only follows a simpler shape is not enough, because no other force can act on it. A glove, for example, should close and give because of how it is made in Rapier. What is still only drawn, and when that changes, is [listed in the architecture](architecture.md#what-you-see-is-the-real-thing).
- **Rapier's ray casts for what they are made for:** what a fielder or an umpire can see, whether something blocks a camera, whether a spot is in the shade. They don't draw light. See [the architecture](architecture.md#lines-of-sight).
- **Rapier's fixes go upstream.** The switch for fast spin is offered as [dimforge/rapier 1123](https://github.com/dimforge/rapier/pull/1123). Our build also carries [1071](https://github.com/dimforge/rapier/pull/1071), with credit, because without it a rolling ball sank into the ground.

## The discussion: for and against

> **Update, later the same day.** The owner wants Rapier to decide everything it can, with as few formulas of our own as possible. A new measurement then showed that the cost named below came from very small steps, not from Rapier as such, and that far fewer steps can do. So a stepped world that moves the ball is now the direction to prove or disprove, and the outcome of the first question below no longer stands. The arguments are kept as they were made. See the [plan](brief.md#what-rapier-could-take-over-and-what-stays-ours).

Six review roles from the repository's BMAD and GDS skills answered the same questions separately, without seeing each other's answers: a system architect, a game architect, a simulation engine developer, an app developer, a game designer and a tester. The first three then attacked a draft in a second round. These roles are AI reviewers. Their numbers for phones are estimates, and their limits are proposals.

### Should Rapier move the ball, or only find what it touches?

**For letting Rapier's solver move it**

- One system for everything, and one place to look when a bounce is wrong.
- It would also handle a ball between two bodies, such as a glove and a runner, without extra code.
- With enough steps the flight matches ours: within 0.6 m at first landing from 400 steps a second on, in six test hits. At 800 the ball then stops 2 to 5 m from where ours does.

**Against**

- Rapier has no air, no turf loss and no rolling resistance. We would feed all three in, so our formulas would stay anyway.
- Below 400 steps a second fast spin gets lost, and flies land up to 12 m off.
- At 800 steps a second one play costs 57 to 90 ms for the ball alone, against 0.6 to 3.4 ms today. That is up to 4 to 6 seconds a game, and a game takes about half a second now.
- Fielders and runners look ahead along a finished path. In a stepped world the path doesn't exist yet, so it would be worked out twice or guessed.
- In the earlier contact study the solver deflected balls that had cleared the glove, and more often with finer steps.
- A Rapier upgrade could change baseball results.

**Outcome at the time:** all three in the second round chose a world that is asked, not stepped. Now open again, see the update at the top.

**A correction that mattered.** The first bounce test had the spin of fly balls reversed and left out the turf loss, so Rapier looked much worse than it is. After the second round, a last check took out a wall and some dirt that only our side had, which brought the two closer still. The simulation developer suspected it from the numbers. With the test fixed, one argument fell away ("the solver never settles"). Cost and the look-ahead decided the matter.

### One world or two?

> **Update, the same evening.** The owner decided for one world. A person and their hair shouldn't live in two. The arguments against it below became the conditions that the one world has to meet. See the list at the top.

**For one world with hard and soft bodies together:** no copying of positions, and a soft net could stop a ball by itself.

**Against:** extra bodies can change solver results and step cost, so hair could change an out. Skipped games would have to work out hair to get the same score. A weak phone couldn't show less without playing a different game.

**Outcome at the time, overruled [the same day](#decided-later-on-december-29-2026):** keep the picture apart from the world that decides, with shared shape definitions. (Later, one world for each head was considered for hair and dropped: it cost 33 to 43% more, and hair could never touch another player.) The game architect had the draft changed: the picture's world gets only what soft things can touch, not a copy of the park.

### Hair

**For keeping today's solver:** it already handles shirt, skull and settling, and it is cheap. The game architect argued for this in the first round.

**For Rapier:** hair should follow the same gravity, movement and wind as everything else. Weakening the springs of today's solver made hair fold up in a run, because its links have no limit on how far they bend.

**Soft ropes or jointed links?** Links cost about half as much with 4 strands of 5 points a head, and springs on the joints can hold a hairstyle.

**Outcome:** jointed links, with full detail for two or three heads near the camera and one chain for the others. The shirt is the hardest part and hasn't been tried.

### What goes into the worker?

**Everything, watched games too?** It would free the page. But Rapier is only about 4% of the engine's time, a play is small, and a swing needs its answer at once. Messages would add delay, a second copy of the state and a harder way to save and resume.

**Only skipped games:** they are the ones that freeze the page, need no picture and no answer from a player, and the caller already takes only the result.

**One worker or several?** Two workers finished 12 games 24% sooner, three hardly more than two. Each needs its own memory, and the results of a day are recorded in order.

**Outcome:** one worker, for skipped games. More only after measuring phones.

### Worker first, or the same game on every device first?

**The tester wanted the device check first,** so that every later step could be compared across browsers.

**The architects and the app developer wanted the worker first,** because the page and the worker run the same code in the same browser, so the worker adds no difference between devices.

**Outcome:** worker first. Its hidden test page compares page and worker from the start. Across browsers it only reports until step 3, and blocks a release from then on.

### Should a season under way finish on its old physics?

**For** (game designer, tester): the numbers of a league shouldn't shift in the middle, and a way back is simpler.

**Against** (system architect, simulation developer): old engines and old Rapier builds would have to be shipped and tested for as long as anybody has a season open. If our formulas stay, the shift should be small.

**Outcome:** go on under the new version, as today, provided that 10,000 paired games show no unexpected shift. Decided that way on December 29, 2026.

### What is worth it for a player?

The game designer's order: a page that doesn't freeze, a ball off the wall or a base, slides and plays at the plate, a net that gives, hair and cloth. The same role warned that a swapped solver by itself is invisible, and that a bad hop needs a visible cause, a fielder who reacts and a line from the announcers, or it looks like a bug.

**Not doing:** fully simulated bodies that decide plays, full hair for everybody, simulated uniforms.
