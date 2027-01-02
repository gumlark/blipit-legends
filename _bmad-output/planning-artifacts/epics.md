# Epics and stories

This is the backlog: every epic, with what each story is and when it is done. Current status lives only in [sprint-status.yaml](../implementation-artifacts/sprint-status.yaml), under the matching key, for example story 12.1 is `12-1-recorded-running`. Small leftovers from reviews are in [deferred-work.md](../implementation-artifacts/deferred-work.md).

- A story moves to `done` when its pull request is merged to `master`, or closed on purpose, which its text then says. Work merged through a batch can leave its own pull request showing as closed.
- A story can take several pull requests. "In parts" says how to cut a big one.
- What the owner asked for, what was decided and why, and what was turned down is in [backlog-decisions.md](backlog-decisions.md). Each change to the backlog adds its reasons there, in the same pull request.
- Bigger work has its own requirements. Stories link to them instead of repeating them. Where there are none, "Done when" is a short summary, and the pull request has the details.
- Paused and later work stays here, and its line in the status file starts with PAUSED or LATER.
- Every unfinished story has a priority in the status file: P1 is now, P2 is next, P3 is later.
- New gameplay goes only into the new engine (epic 18). In today's engine, only crashes, lost data and wrong scores are still fixed. League rules (epic 19) are a module of their own and are built beside both, by the owner's word of 2026-12-22.
- A story number is never used twice. New stories get the next free number in their epic, so numbers don't show the order of work. 23.10 is now part of 19.12.

## Accessibility sprints (epics 1 to 10)

Acceptance criteria: [03-sprint-stories.md](accessibility-ux-sprint/03-sprint-stories.md) for epics 1 to 5, and the `6-1` to `10-1` files in [implementation-artifacts](../implementation-artifacts/) for the rest. Sprint 2 (epics 6 to 9) shipped in [#263](https://github.com/maniator/blipit-legends/pull/263); the focus audit (10.1) is still open.

## Epic 1: Theme audit, style guide and guardrail

### Story 1.1: F1 theme audit

### Story 1.2: F1 style guide rewrite

### Story 1.3: F1 CI guardrail

## Epic 2: Touch targets

### Story 2.1: F3 touch targets

## Epic 3: Contrast, tier 1

### Story 3.1: F6 tier1 contrast

## Epic 4: League entry regression guard

### Story 4.1: F9 league regression guard

## Epic 5: Page language guard

### Story 5.1: F10 lang guard

## Epic 6: Color-only information

### Story 6.1: F5 BSO accessibility

## Epic 7: Sharper logo

### Story 7.1: F2 logo PNG srcset

## Epic 8: Smallest font size

### Story 8.1: F4 font size minimum

## Epic 9: Contrast, tier 2

### Story 9.1: F6 tier2 contrast

## Epic 10: Focus indicators

### Story 10.1: F8 focus ring audit

Check that every control shows a visible focus ring and isn't hidden behind another layer, and record the evidence. Cover the leagues pages, saves, the team editor and the game controls; 3D is story 15.11. The spec is older than most of them. Spec: [10-1-f8-focus-ring-audit.md](../implementation-artifacts/10-1-f8-focus-ring-audit.md).

- **Start with:** Twelve style files that define a control but no `:focus-visible` rule: UpdateBanner, AbandonSeasonButton, SavesModal, SavesPage, TeamTabBar, HitLog, Announcements, InstructionsModal, PlayerCareerPage, ReplayBar, MorePanel and UniformModel (the last three are 3D). Some may get a ring from a shared style.
- **Done when:** A table lists every screen with its result, one browser test tabs through Home, a season page and the game controls, and Escape closes each dialog.

## Epic 11: 3D Broadcast (Beta)

Watch any exhibition or season game in 3D, as an option beside Classic. Requirements and acceptance list: [docs/broadcast/requirements.md](../../docs/broadcast/requirements.md).

### Story 11.1: 3D Broadcast on master

The 3D view, its announcers, stadium sound, Manager Mode controls and offline download, labeled Beta.

- **Done when:** Merged and opt-in.
- **Pull request:** [#273](https://github.com/maniator/blipit-legends/pull/273)

## Epic 12: Players who look and move like ballplayers

From a couch, the 3D players could be real ones.

### Story 12.1: Recorded running

Players run with recorded human movement, without the leg twist on reaching a bag.

- **Done when:** No foot jump at the start of a run and no twisted leg at a bag, at every speed.
- **Pull request:** [#306](https://github.com/maniator/blipit-legends/pull/306)

### Story 12.2: Faces, height and build

Living faces, no twins on a team, height and build that follow position and ratings (never face or skin tone).

- **Done when:** No two players on a team share a face, and the bat no longer passes through the thigh.
- **Pull request:** [#309](https://github.com/maniator/blipit-legends/pull/309)

### Story 12.3: Uniforms, gloves and dirt

Loose uniforms, scanned gloves and cleats, sewn lettering, and dirt from slides and dives.

- **Done when:** Everybody starts clean, and only what happened to a player makes them dirty (`dirt.test.ts`). Hands stay out of the body within the limits of `ownBody.test.ts`. Dirt that survives a reload is story 12.8.
- **Pull request:** [#333](https://github.com/maniator/blipit-legends/pull/333), through [#377](https://github.com/maniator/blipit-legends/pull/377)

### Story 12.4: Ballplayer habits

Gum, seeds, spitting, dugout talk and pitchers who visibly tire.

- **Done when:** Habits show in the dugout and never hide the play. Shots close enough to see gum and seeds are story 13.7.
- **Pull request:** [#326](https://github.com/maniator/blipit-legends/pull/326)

### Story 12.5: Pitching, catching and fielding movement

Natural deliveries, throws, catches and tags for righties and lefties at every position.

- **Done when:** The ball meets the hand, bat and glove (ANIM-6). Fly ball catches, stretches, tags and the crouch are posed by hand, because no free recording was found. What is left of feet sliding is in deferred-work.md.
- **Pull request:** [#332](https://github.com/maniator/blipit-legends/pull/332)

### Story 12.6: Home run, walk-off and win celebrations

Teammates celebrate home runs, slams, walk-offs and wins.

- **Done when:** Each celebration plays through and the next play starts cleanly.
- **Pull request:** [#323](https://github.com/maniator/blipit-legends/pull/323)

### Story 12.7: Restage the turn at home plate after a grand slam

The scoring runners and the batter meet past the plate without bunching up, and the high fives happen in the dugout.

- **Done when:** Nobody turns round at home on a grand slam (`celebration.test.ts`).
- **Pull request:** [#323](https://github.com/maniator/blipit-legends/pull/323)

### Story 12.8: Dirt that lasts

A reopened game loses its dirt. The numbers moved to 19.21 and 12.19.

- **Done when:** A slide's dirt is still there after a reload and after leaving 3D. No database change. Each has a test.

### Story 12.9: Left-handers wear the glove on the right hand

A left-handed reliever comes in as a right-hander (`side: "R"` in `timeline/ceremony.ts`), and `ActorPool` then keeps using that figure, so the glove sits on the throwing hand. In win lines, left-handers also slap hands with the glove. Found by reading the code.

- **Done when:** A test brings in a left-handed reliever and finds the glove on the right hand while running in and while pitching, a player who changes position keeps the correct glove hand, and left-handers shake hands without the glove.
- **Pull request:** [#455](https://github.com/maniator/blipit-legends/pull/455)

### Story 12.10: Measured batting swing

Batters swing within the range of measured adult hitters.

- **Done when:** Merged, with `batting.test.ts` passing. Bunts are not included.
- **Pull request:** [#385](https://github.com/maniator/blipit-legends/pull/385)

### Story 12.11: Nobody walks through anybody

Players keep apart at the dugout door and on a home run trot, and the catcher's sign hand goes over the thigh.

- **Done when:** Merged with their guard tests passing.
- **Pull requests:** [#378](https://github.com/maniator/blipit-legends/pull/378), [#381](https://github.com/maniator/blipit-legends/pull/381), through [#384](https://github.com/maniator/blipit-legends/pull/384); [#392](https://github.com/maniator/blipit-legends/pull/392) for several substitutions in a row at Fast speed

### Story 12.12: Slides, dives and umpire signals

- **Pull requests:** [#369](https://github.com/maniator/blipit-legends/pull/369), [#353](https://github.com/maniator/blipit-legends/pull/353)

### Story 12.13: Hands, hips and grip look right

The owner on 2026-12-22: "The hands holding the bat look unnatural with fingers all over the place", and hands still clip through hips, gloves and bats. Later that day: "Still broken finger look", about a batter's free hand.

- **Done when:** Fingers wrap the handle in every stance, for left and right-handed batters, and the ball sits in the pitcher's fingers. An empty hand hangs relaxed. A test fails when a wrist bends past its limit. Over 20 full games, no hand, glove or bat goes deeper into a body than the limits in `ownBody.test.ts`. The owner has seen a new close-up of the stance they sent.
- **Pull requests:** [#391](https://github.com/maniator/blipit-legends/pull/391), merged: a hand closes only on a ball that is there. [#397](https://github.com/maniator/blipit-legends/pull/397), merged: the wrists and the bat's way round the body. [#388](https://github.com/maniator/blipit-legends/pull/388), merged: the hips. [#446](https://github.com/maniator/blipit-legends/pull/446), merged: the fingers and helmets

### Story 12.14: A catcher's mitt that looks like one

Up close, the mitt looks like a lump, and there is a gap at the shin guard.

- **Depends on:** the fingers of 12.13, because they change the same hands
- **Done when:** A close-up of the catcher receiving a pitch, by day and at night, shows a mitt with a pocket and webbing that the ball lands in. No gap shows at the shin guards in the crouch. The hand stays inside the mitt.
- **Pull request:** [#467](https://github.com/maniator/blipit-legends/pull/467)

### Story 12.15: Feet follow the leg in slides and dives

The owner on 2026-12-22, about the clip of the slides from [#369](https://github.com/maniator/blipit-legends/pull/369): "First and last slide look like their feet broke". In the headfirst slide the feet bent up to 74°, where an ankle stops at around 40°, and in the hook the trailing foot was twisted about 105°.

- **Done when:** Tests over whole games keep every foot in every slide and dive within what an ankle can do. The owner has seen the feet close up.
- **Pull request:** [#406](https://github.com/maniator/blipit-legends/pull/406)

### Story 12.16: Nobody overlaps in ordinary plays

12.11 covered the dugout door and the home run trot. In three measured games, people still walked through or stood inside each other 90 times: in the dugout, during pitching changes, at the bases and at the plate.

- **Done when:** The whole-game test in `timeline/keepApart.test.ts` passes: nobody stays inside anybody else, and there are at most two brief brushes in a game.
- **Pull request:** [#402](https://github.com/maniator/blipit-legends/pull/402)

### Story 12.17: Players built like athletes

The owner on 2026-12-22: "why do all the players have such large chests and wide hips?" The batting stance has its own fix (12.13). This is about every player, in every pose: how much comes from the body, and how much from the loose clothes around it.

- **Depends on:** the hips of 12.13, because both change the same shapes
- **Done when:** Chest, waist, hip and thigh widths are measured against photos of real major leaguers, body and clothes apart. Most players look lean and athletic, and a shortstop, a catcher and a slugger differ clearly. A fresh reviewer has compared standing, walking and batting players with real photos. The owner has seen a line-up before and after.
- **Pull request:** [#434](https://github.com/maniator/blipit-legends/pull/434)

### Story 12.18: The ear guard faces the pitcher

The owner on 2026-12-22: "need to fix left helmet, no? The ear guard on the wrong side". The game picked the side from the hand a player throws with, so everyone who bats left and throws right had it on the wrong ear.

- **Done when:** Tests find the guard on the ear toward the pitcher for batters, players on deck, pinch hitters and switch hitters, and runners keep the helmet they batted in. The team letter isn't mirrored.
- **Pull request:** [#446](https://github.com/maniator/blipit-legends/pull/446)

### Story 12.19: Names on the coaches' shirts

The owner on 2026-12-22: "do the coaches have names? They seem to be the only people without names on shirts."

- **Done when:** Each team's manager and coaches have names and numbers that stay the same from game to game, on their shirts in the club's lettering. No two people on a team, coaches included, wear the same number, checked by a test.
- **Pull request:** [#416](https://github.com/maniator/blipit-legends/pull/416)

### Story 12.20: Dives, catches at the wall and tag-ups

In eight full games, 3D showed every diving catch and diving stop the game made as an ordinary one, and nine easy catches as dives. A catch with the back against the wall doesn't exist, and a runner tagging up is easy to miss.

- **Done when:** Tests over whole games find the same dives, missed dives and leaps in 3D as in the game, and no others. There is a full-stretch dive, a catch against the wall and a jump at the wall. The runner tagging up and the throw are in the picture. The owner has seen a clip of all three.
- **Pull request:** [#447](https://github.com/maniator/blipit-legends/pull/447)

### Story 12.26: Pitchers and fielders move like the professionals

Pitching, throwing and catching throws in 3D were compared frame by frame with openly licensed film of professional pitchers. Nothing from the film is in the game.

- **Done when:** The ball leaves the pitcher's hand near the major league average of 1.8 meters above the field. The first baseman runs to the bag, turns to the throw and stretches only then, the same whether the runner will be safe or out. Fielders and the catcher follow through on a throw. No result changes.
- **Pull request:** [#488](https://github.com/gumlark/blipit-legends/pull/488)

### Story 12.27: Nobody vanishes between innings

The owner saw players vanish, pop up or jump between innings.

- **Done when:** Fielders, hitters and base coaches come and go through the clubhouse doorway in the dugout, one after the other. When a faster game skips ahead, it does so only behind a cut to another picture. `comingAndGoing` tests it.
- **Pull request:** [#490](https://github.com/gumlark/blipit-legends/pull/490)

### Story 12.28: More reactions to a hit by pitch

The owner on 2026-12-22: "Hit by pitch should have more reactions?"

- **Done when:** A hitter who gets hit takes it in one of nine ways, depending on where the ball gets him, how hard, his temper and the moment. The same game always looks the same, and no result changes.
- **Depends on:** 18.6, for the place that the engine recorded
- **Pull request:** [#505](https://github.com/gumlark/blipit-legends/pull/505)

### Story 12.29: The ball flies and is held like a real one

The owner on 2026-12-22 asked for the proper hand grip for every pitch type, and for real gravity and air resistance on pitches, hits, catches and throws from base to base.

- **Done when:** Each of the seven pitches is held as in reference photos. The ball in 3D slows down in the air, falls and bends as a real one does, from the hand to the glove, and never changes where or when the engine says that it arrives. The owner has seen a video.
- **In parts:** 3D first, from the numbers the new engine has now. Speed lost on the way to the plate and on throws comes into the engine's own record after 18.18.

### Story 12.30: Every pitcher has a form of his own

The owner on 2026-12-22 asked for pitchers who don't all throw alike, and said "Yes!" to the plan.

- **Done when:** Pitchers differ in windup, arm slot and follow-through, and each keeps his own form in every game. It is only a look: the engine's pitches don't change. The owner has seen a clip with several forms side by side before the rest is built.

### Story 12.31: Runners stay on their base

Related evidence from [#636 on stadium physics and live player contact](3x-review.md#stadium-physics-and-live-player-contact).

The owner on 2026-12-22 saw a runner stand past second base on a double, while a fielder there had the ball (seed 1enoqpm, bottom of the 7th). Only the 3D picture was wrong.

- **Done when:** Nobody stands off a base while a fielder there has the ball, unless he is getting back or being tagged. A test checks it over whole games, the reported play among them.

### Story 12.21: The league mark on every uniform

The owner asked on 2026-12-22 for the BlipIt mark on every player, the way real players wear a league logo.

- **Done when:** Every player, coach and base runner wears it on the right sleeve, at the back of the cap and at the back of the batting helmet, clear on light and dark team colors, by day and at night. The front of caps and helmets and the left sleeve stay free for the team's own logo (21.10). It is our own drawing, and the extra download is written in the pull request.
- **Pull request:** [#427](https://github.com/maniator/blipit-legends/pull/427)

### Story 12.22: Baseball pants that look sewn

The pants looked crumpled between the legs, and a first try at smoothing them looked molded.

- **Done when:** The legs meet at a seam, folds are soft, and the shoes stay under the hem, standing, pitching, running and in the crouch, by day and at night. `gear.test.ts` measures it.
- **Pull request:** [#482](https://github.com/maniator/blipit-legends/pull/482)

### Story 12.23: A look that is a player's own for good

A look was worked out from who else is on the team, so a roster change could give a player another face, and a new team changed nearly everything. The owner on 2026-12-22: "We need to make them static", and it has to be saved on the device. A screen to create a character is a later story (23.15).

- **Done when:** Each player's face, beard, height, build and kit are saved with the player. They stay the same after a roster change, a new team, other ratings, and an export and import. Players from before keep the look they had, checked on a recorded database. Teammates don't share a face while there are enough faces.
- **Pull request:** [#508](https://github.com/maniator/blipit-legends/pull/508)

### Story 12.24: Catchers who give signs

The owner on 2026-12-22: "the catcher is giving no hand signals".

- **Done when:** The catcher gives finger signs from the crouch that match the pitch that comes. The pitcher nods, or now and then shakes one off. With a runner on second there is a longer sequence. The game is not slowed down, and faster speeds may skip it. The owner has seen a clip.
- **Pull request:** [#516](https://github.com/maniator/blipit-legends/pull/516)

### Story 12.25: A run that looks like a sprint

The owner on 2026-12-22 about the run: "Much better than before, but still doesn't look like running 100%", and "When the batter throws the bat and then runs, somehow his arm gains a second elbow". On 2026-12-23 about the first clip: "We got the running down pat, but now the arms look absolutely terrible. I'm not sure why the elbows are going all the way up to the top of the shoulders."

- **Done when:** Starts are low and quick, arms pump without straightening, elbows stay well below the shoulders, no step jolts or skids, and the forearm is never wrung as the bat drops. Tests over whole games measure each. The owner has seen a clip beside the recorded runner. Left: the surge at the end of a steal, and the turn at first.
- **Pull request:** [#509](https://github.com/maniator/blipit-legends/pull/509)

### Story 12.32: A series win is celebrated like one

Every win gets the same celebration today, also the last game of a playoff series or the final. The owner asked for a real one, from the players and the announcers.

- **Done when:** After the last out of a series, the winners pour out of the dugout and celebrate longer than after an ordinary win, and longest after the final. The announcers say what was won. Nothing starts before the result is shown, and one press skips it. The owner has seen a clip of a series and of a final.
- **Depends on:** 14.28, which tells 3D and the booth that a game is a playoff game

### Story 12.33: Nothing goes through anything else in 3D

The owner asked on 2026-12-29 for a live 3D picture without clipping and other things that shouldn't happen. Single faults are fixed as they are reported, but nothing looks for all of them.

- **Find:** Play whole games in 3D with today's engine and its physics, on many seeds, and list every moment when players, ball, bat, glove, bases or walls go through each other. Each entry has the seed, the event, the time, who or what touches, how deep and how long, and whether a TV camera or a seat sees it.
- **Leave out what is right:** a tag, a slide into the bag, a ball in the glove or a catch against the wall is contact, and so is a celebration.
- **Fix:** The worst kinds first, by how visible and how frequent they are. The reports about how a body or its clothes look stay in Epic 25.
- **Done when:** The list and the count for each kind are written down, before and after. The worst kinds are gone or have a reason. A smaller version of the check runs with the tests, and fails when a kind that was fixed comes back. The owner has seen a clip from a game that wasn't used for the fixes.
- **Order:** After 12.30, which changes the pitchers' bodies.

### Story 12.34: Every bat has its own marks

From playtest notes that the owner passed on, on 2026-12-30: the bats of two batters differ in color, but seem to have the same nicks and wear. The tester couldn't be sure from the broadcast's distance.

In the code every bat wraps the same painted piece of wood around it, and only its color changes. So the grain and any mark in it are the same on all of them.

- **First compare:** Close-ups of several bats, side by side, show what can be seen and from how near.
- **Done when:** Bats of different players differ in grain and wear: ball marks on the barrel, a worn grip, pine tar, some nearly new. A player keeps his bat through a game. It costs no large download, and it holds up in the close-ups of batters on a phone too.
- **When:** After the first release of `next`.
- **Depends on:** Nothing unfinished. **Owner:** Make the 3D picture look real

### Story 12.35: Every batter has a stance and swing of his own

The owner on 2026-12-30: "not all batters stand in the box the same and not all of them hit in the same way". It is for batters what 12.30 is for pitchers.

- **Today:** There are five stances, picked by who the player is, and all of them swing much alike. The first swings by real forces (18.68) are learned from one way of swinging.
- **What differs:** Feet open, square or closed, and how wide. Crouched or upright. Hands high or low, and how the bat is held while he waits. A leg kick, a small stride or hardly any. A finish with both hands or with one. Build and strength shape the swing too, through 18.68.
- **Everybody has one from the start:** A player nobody has edited gets a style that suits him, about as common as in the majors, from a source that is named. It is the same in every game. A player who exists keeps the stance he has now.
- **Only a look:** When the bat meets the ball, how hard, where it goes, and every result stay as the engine says, checked over whole games with the same seed. Feet stay in the batter's box.
- **With the learned swings:** Every stance has to lead into them without a jump, and the bat still meets the ball at every place a pitch can come. A trial says which is better: swings learned for each style, or one set that every stance flows into.
- **Done when:** Next to each other, batters are easy to tell apart by how they wait and swing, for lefties and righties, in games and in batting practice, and no foot, hand or bat jumps. The size of the download and the frame rate are measured. The owner sees several side by side first.
- **Order:** After the learned swings reach every pitch, which comes first.
- **Depends on:** 18.68. **Owner:** Make batters swing with real strength

## Epic 13: A ballpark and picture that pass for television

The park, light, sound and cameras feel like a real broadcast.

### Story 13.1: Big screen, livelier fans and a worn park

A big screen in the park, fans who go for the ball and signs of wear.

- **Done when:** Merged with its game review findings fixed.
- **Pull request:** [#308](https://github.com/maniator/blipit-legends/pull/308)

### Story 13.2: Real clapping and cheers

Recorded claps and cheers in time with the music.

- **Done when:** Merged.
- **Pull request:** [#304](https://github.com/maniator/blipit-legends/pull/304)

### Story 13.3: Television picture

Light, film look and depth like a TV camera.

- **Done when:** Merged, with white uniforms still white.
- **Pull request:** [#324](https://github.com/maniator/blipit-legends/pull/324)

### Story 13.4: TV cameras and automatic replays

Cuts like a TV director and slow-motion replays on their own.

- **Done when:** No shot ends up among the seats, and replays never change the game.
- **Pull request:** [#329](https://github.com/maniator/blipit-legends/pull/329)

### Story 13.5: Brighter night games on Low quality

Night games were too dark on Low, the setting many phones get. An earlier batch had already fixed it. Filmed on `master` on 2026-12-22, faces in the same night play are about 12% darker on Low than on High and easy to see, so this is closed without a pull request of its own.

- **Done when:** Filmed at night on Low, faces can be made out.
- **Left:** a test for the light level, in deferred-work.md.

### Story 13.6: See every slide, and the big screen after home runs

- **Done when:** Merged, the last slide of every batted ball except double plays is in the picture (`telecast.test.ts`), and the new shots have been watched once at normal speed.
- **Pull request:** [#382](https://github.com/maniator/blipit-legends/pull/382)

### Story 13.7: Closer shots of faces, habits and warm-ups

Gum, tired pitchers, talk at the dugout rail and warm-ups are built, but the cameras rarely show them.

- **Depends on:** 13.6
- **Done when:** In three filmed games, each of these can be recognized at least once at Realistic speed on an upright phone. No shot hints at a result, and there are no more cuts per play than before.

### Story 13.8: Relievers in the bullpen

The owner on 2026-12-22, from the seat by the bullpen: "no one is in it? Where did the new pitcher even come from?" Nobody is ever drawn there, and a new pitcher appears on the outfield grass in front of the fence. The mounds are flat brick slabs and the bench is a row of bricks. This is also all that keeps MGR-2 open.

- **Done when:** Relievers sit on the bench in both bullpens, and one gets up to throw when the pitcher tires or a change is coming. The pitcher who comes in is the one who warmed up, or one of the men on the bench after a sudden change, and he comes out through the bullpen gate. Tests cover all of it. Mounds are dirt and the bench is a bench. Warming up never gives away a manager's decision before it is made. The view from a seat stays at 30 frames a second or better on the phone from story 15.7. The owner has a clip from that seat.
- **Pull request:** [#449](https://github.com/maniator/blipit-legends/pull/449)

### Story 13.9: Photo booth for 3D changes

About eight fixed pictures without a game, posted before and after on pull requests that change how 3D looks. The owner said yes on 2026-12-21.

- **Done when:** A pull request that touches `renderer/` gets both sets as a comment. It fails only when something doesn't load or a picture is blank. No reference pictures are stored.
- **Pull request:** [#423](https://github.com/maniator/blipit-legends/pull/423)

### Story 13.10: Second television test

Epics 12 and 13 promise "could be real", and only a comparison with real television checks that. The first one, on 2026-12-21, compared a full inning with open baseball photos and said "not yet", before the new light, bodies, uniforms and cameras.

- **Depends on:** 12.13 and 13.6
- **Order:** Early, because the order of the realism stories (13.28 to 13.49) comes from code and older pictures, and this gives it real evidence.
- **Done when:** The comparison is repeated on `master`, the list of what still gives 3D away is ranked, each item on it is a story, and the owner has watched half an inning on a phone and half an inning on a large screen.

### Story 13.11: The crowd never gives a play away

With two outs and two strikes, the hit cheer can start about 4 seconds before the result, and the "anticipate" sound plays too often. Both are at the end of `directBuildUp` in `packages/broadcast/src/timeline/direction.ts`.

- **Done when:** Over 200 games, no cheer starts before its result is shown, checked by a test. The build-up sound plays only in tense spots.

### Story 13.12: Fans you can sit next to

Fans were made to be seen from far away, and from a stadium seat (14.3) they are right beside you. The owner on 2026-12-22, on an Android phone held upright, from the upper deck and behind home plate:

- Seats cut through legs, and fans sit sunk into their seats and lean back at odd angles
- Cap brims, sunglasses and a shirt come apart in pieces
- Phones lie on a flat, open palm, and hands hover above laps and armrests
- A clap where the hands pass each other and never meet
- Faces look flat, and one head fills most of the view
- "Is that triplets?": the same woman in the same clothes three times. The whole crowd is made from 17 people

- **Depends on:** 13.13 goes first
- **Done when:** From every seat you can pick, on an upright phone, no fan goes through a seat, caps, glasses and clothes are whole, hands close around what they hold, rest on something or meet in a clap, nearby heads look round, nobody's head blocks the field, and no two fans within ten seats of yours are the same person in the same clothes. The extra drawing and download are measured and written in the pull request. The owner has before and after pictures from the same seats.
- **Pull request:** [#459](https://github.com/maniator/blipit-legends/pull/459)

### Story 13.13: The big screen stays smooth from a seat

The owner on 2026-12-22: "watching the big screen from a seat makes everything choppy". About every fifth frame draws the whole park twice, the second time for the live picture on the screen.

- **Done when:** The pull request gives the drawing cost of a frame before and after. The big screen may update less often, but your own view never waits for it. The owner confirms on their phone that it is smooth, because it can't be measured in the cloud.
- **Pull request:** [#407](https://github.com/maniator/blipit-legends/pull/407)

### Story 13.14: See the game through a player's or umpire's eyes

The owner on 2026-12-22: "any way to have per player view and a per umpire view?" A third way to be inside the park, beside the seat: the picture from the head of anybody on the field.

- **Done when:** The viewer picks a position, a base runner, an umpire or one player by name under "Watch from". The view follows the play without giving away what comes next, never shows the inside of a head or cap, and stays steady enough to watch (measured in `renderer/eyes/eyes.test.ts`), with a still picture for people who asked for less motion. The viewer can't turn or zoom it, and is told why and offered a seat (the owner on 2026-12-24: "They don't have four eyes, so they should always be looking where they need to"). A player who is replaced hands over to the new one, and somebody on the bench is seen from the dugout. Every manager decision works. The owner confirms on their phone that it is smooth and comfortable, because neither can be measured in the cloud.
- **Pull request:** [#422](https://github.com/maniator/blipit-legends/pull/422)

### Story 13.15: Railings wherever a fan could fall

The owner on 2026-12-22, with a circle round the bare stepped side of the left-field bleachers: "how are people ok with no railing in places like where I circled?" Only the fronts of the upper deck, bleachers and porch had a rail.

- **Done when:** Every deck has a rail at its front, unless a wall or the net is there, along each open side and beside the dugouts, and the aisles have handrails. A test drops a line over every edge of every section. The favorite seats keep a clear view of the bases, the plate and the outfield, and the front row behind a bullpen still sees its mounds.
- **Pull request:** [#415](https://github.com/maniator/blipit-legends/pull/415)

### Story 13.16: A seat of your own, and binoculars

The owner on 2026-12-22: "am I sitting inside of a person somehow??" and "how am I able to zoom in? Do I have telescopic eyeballs?"

- **Depends on:** 13.13 goes first
- **Done when:** A test over every seat you can pick, not a sample, finds that seat empty, and no body, arm or hair comes through it, also when people stand, clap or walk past. By eye you can only lean in a little. To see closer you raise binoculars, with a round frame and a slight sway, or none with reduced motion. The binoculars are a proposal: the owner sees them before they go in.
- **Pull request:** [#459](https://github.com/maniator/blipit-legends/pull/459)

### Story 13.17: The station logo on replays, like real TV

The owner on 2026-12-22: "the logo etc should show on replays etc like a real TV station would do, no?"

- **Depends on:** 13.6 and the new logo (21.7)
- **Done when:** The logo sweeps across the picture into and out of a replay, with the same wipe the highlights use (20.1). A small, see-through one stays in a corner, clear of the score box at every screen size. Both are on TV only, not from a seat or on radio. Reduced motion gets a plain cut, and the sweep doesn't slow the picture on a computer.
- **Pull request:** [#442](https://github.com/maniator/blipit-legends/pull/442)

### Story 13.18: Full dugouts in replays

The owner: "In the instant replays the dugout is empty!!" The people in the dugouts and bullpens were there only for some of the cameras.

- **Done when:** The dugouts and bullpens have their people in every picture: live, in replays, in highlights and in the introductions.
- **Pull request:** [#501](https://github.com/gumlark/blipit-legends/pull/501)

### Story 13.19: A real baseball

The ball was a plain white sphere that glowed.

- **Done when:** Up close it is leather with one raised seam and red stitches, and you can see it spin. From far away it can still be followed on a phone. Its size and path stay the same, and nothing more is downloaded.
- **Pull request:** [#507](https://github.com/gumlark/blipit-legends/pull/507)

### Story 13.20: Signs around the park

The owner on 2026-12-22 wanted signs in the ballpark.

- **Done when:** Signs for Verticopolis and Gumlark, and "Your ad could be here" with an address, stand on the outfield wall, beside the first-base dugout and behind home plate. The board behind the plate changes every half inning, and a replay keeps the sign that the play had. Nothing extra is downloaded.
- **Pull request:** [#522](https://github.com/gumlark/blipit-legends/pull/522)

### Story 13.21: Ads that move on the big screen

The owner on 2026-12-22 asked for animated ads on the big screen, to go with the spoken commercials.

- **Done when:** Each commercial has a picture of about ten seconds on the big screen, in time with the words. It gives way to replays, the score and the game. The owner has seen one from a stadium seat with sound first.
- **Depends on:** 14.20

### Story 13.22: The team's logo beside the cheer on the ribbon boards

The ribbon boards cheer for the home team by name since 2.0.0. The owner also wanted its logo there. It is only painted on the grass so far.

- **Done when:** The home team's logo stands beside its name in the cheer, readable from the TV cameras and from a seat, by day and at night. A team without a logo keeps the words alone.

### Story 13.23: A full park looks full on every picture quality

Low draws fewer fans, so a sold-out final can look half empty there. The owner asked in December for crowds that fit the game.

- **Done when:** With a full share of fans, the stands look full from the usual TV cameras and from the seats on every picture quality, and a small crowd still looks small. Pictures of a final and of an ordinary day on each quality show it. The frame rate on Low doesn't drop, measured before and after.
- **Owner:** Make the 3D picture look real

### Story 13.24: A grounds crew gets the field ready

Approved by the owner on 2026-12-29, who added that the crew is also needed before the game and asked whether it comes out in the seventh inning too.

- **Done when:** Before the first pitch, a crew drags and waters the infield, chalks the lines and sets the bases. During a game, it drags the infield in the breaks where big-league crews do. Public sources settle which breaks, starting from the third, sixth and seventh innings. The dirt looks raked afterwards, footprints and slide marks where they dragged are gone, and a reopened game shows the same field. Nobody walks through players, umpires or the crew, everybody is off the field before the next pitch, and the break doesn't get longer. Skipping it and Fast speed work. The owner has seen a clip.
- **Not a rule:** The ball bounces as before. Only the picture changes.
- **Later, not in PR 671:** the crew sets the bases before the game, and the third-base line is chalked in view as well as the first-base line.
- **Shares the ground with:** 13.26. **Owner:** Add a grounds crew in 3D.

### Story 13.25: A sunset game turns into a night game

Approved by the owner on 2026-12-29. Today the light stays the same from the first pitch to the last.

- **Done when:** In 3D, a game that starts at sunset gets darker inning by inning, the stadium lights come on, and it ends at night. Sky, shadows, faces and the ball stay easy to see at every step, on every picture quality. The light never jumps during a play. Reopening a game, a replay and extra innings show the light that fits that moment. Day and night games look as before. The frame rate doesn't drop, measured before and after.
- **Owner:** Make the 3D sky match the weather

### Story 13.26: The sky and the ground match the weather

Approved by the owner on 2026-12-29. A game has a temperature, a wind and sometimes a damp field from its first pitch, and they move the ball, but 3D doesn't show them.

- **Done when:** In 3D, a damp field has darker dirt and grass and a cloudier sky, flags and other loose cloth follow the game's own wind in strength and direction, and a hot and a cold day look different. The picture agrees with the weather in the stats and with 14.24. No rain falls. The same game always looks the same. The frame rate doesn't drop, measured before and after.
- **Shares the ground with:** 13.24. **Owner:** Make the 3D sky match the weather, after 13.25.

### Story 13.27: A tight shot of the catcher's signs

Built with the thrown balls of 12.29.

- **Done when:** Now and then, between pitches, the camera in the outfield goes in close on the catcher's signs (12.24), as on television. It is back at its usual picture before the pitch, and never shows a caption or a decision too late.
- **Owner:** Make the 3D picture look real

### Story 13.28: Players, bags and the ball sit on the ground

The owner asked on 2026-12-29 for more realism that doesn't need WebGPU. This, 13.29 and 13.30 are the first three, one at a time.

- **Done when:** A soft, dark contact shadow shows where shoes, knees, bags and a rolling ball touch the ground, on every picture quality, by day, at sunset and at night. It gets weaker as a foot or the ball leaves the ground, and is gone in the air. It never flickers, doubles the real shadow or shows through a player. Before and after pictures show it from the usual cameras and from a seat. The frame rate doesn't drop, measured before and after.
- **Already there:** Medium and up have some contact shade (`finish/shade.ts`). Low has none.
- **Shares the light and shadows with:** 13.25. Starts after its merge, or as the two threads agree. **Owner:** Make the 3D picture look real.

### Story 13.29: Grass and dirt look real up close

- **Done when:** Close to the camera, grass shows blades and dirt shows grain, and both fade into today's picture with distance, without a visible edge. The mowing stripes get lighter and darker with the viewing angle, as real ones do. Low keeps a simpler version that still looks right. The ball stays easy to see. Raked and marked dirt (13.24), a damp field (13.26) and the logo on the grass still show. Nothing shimmers when the camera moves. The frame rate doesn't drop, and the 3D download grows by little, both measured.
- **Not a rule:** The ball bounces as before. Only the picture changes.
- **Shares the ground with:** 13.24 and 13.26. **Owner:** Make the 3D picture look real.

### Story 13.30: Uniforms look like cloth up close

- **Done when:** Near the camera, the fabric shows its weave, and jersey and pants move in soft folds with the body and settle afterwards. Today the folds are fixed (`kitMaterial.ts`). Names, numbers, logos, stripes and dirt stay readable and in place. Clothes don't go through the body, gear or each other (12.33), and the shapes from 25.24, 25.33 and 25.36 stay. Far players cost nothing extra, and Low keeps today's clothes. The frame rate doesn't drop, measured before and after.
- **Shares the clothes with:** Make 3D players move naturally and Let players customize faces and beards. Agree with both first. **Owner:** Make the 3D picture look real.

### Story 13.31: Dust and chalk fly

From the ranked list of five researchers, 2026-12-29. Only the cartoon on the big screen has dust today.

- **Done when:** Slides, dives, a hard bounce on dirt and a foot on a chalk line raise a small puff, which drifts with the game's wind and settles. It matches the place: none on grass, little on a damp field (13.26). It never hides the ball, a tag or the call. A replay shows the same puff. Low draws a simpler one. The frame rate doesn't drop, measured before and after.
- **Order:** After 15.14 and the faces (25.30, 25.34). **Owner:** Make the 3D picture look real.

### Story 13.32: Light that belongs to its place

From the ranked list of five researchers, 2026-12-29. One point gives the light around for the whole park, so a player in the dugout is lit like one in center field.

- **Done when:** The dugouts, the tunnels and the seats under a roof are really in the shade, and uniforms near the ground pick up a little of the grass or dirt color. The light is worked out beforehand, so phones have it too. Walking from shade into sun changes it smoothly. Every time of day has it, also a sunset game (13.25). Faces stay readable. The frame rate and the 3D download are measured before and after.
- **Shares the light with:** 13.25, so after its merge. **Owner:** Make the 3D picture look real.

### Story 13.33: Night games are lit from several towers

From the ranked list of five researchers, 2026-12-29. At night, each player has one soft shadow. Real night games give several, one from each group of lights.

- **Done when:** On High and Ultra, players at night have two or three soft shadows in the right directions. Medium and Low stay as they are. The light level doesn't change, and the shadows never flicker. The frame rate on a computer is measured before and after.
- **Order:** After 13.32. **Owner:** Make the 3D picture look real.

### Story 13.34: A crowd that looks less like rows of dolls

From the ranked list of five researchers, 2026-12-29. Judged from pictures of 2026-12-22, so look at today's stands first.

- **Done when:** Neighbors shade each other a little, more fans turn, lean and talk, and clothes have calmer colors, with the home team's color still easy to see. A full park still looks full (13.23), and the crowd never gives a play away (13.11). The frame rate on Low doesn't drop.
- **Order:** After 13.23. **Owner:** Make the 3D picture look real.

### Story 13.35: Trees that look photographed

From the ranked list of five researchers, 2026-12-29. The trees outside the park look like green lumps.

- **Done when:** Trees beyond the fence look like real ones from the usual cameras, by day, at sunset and at night, and move a little in the wind. The 3D download grows by little, and each picture has its source and license noted.
- **Owner:** Make the 3D picture look real.

### Story 13.36: Crisper shadows in wide shots

From the ranked list of five researchers, 2026-12-29. One shadow picture covers the whole view, so players' shadows get soft and blurry in wide shots.

- **Done when:** In the wide shots, a player's shadow has a clear shape of a player on Medium and up. It doesn't swim when the camera moves. The frame rate is measured before and after, also on a phone.
- **Order:** After 13.28. **Owner:** Make the 3D picture look real.

### Story 13.37: Haze and soft beams at dusk and night

From the ranked list of five researchers, 2026-12-29. Fog and a glow around the lamps exist already.

- **Done when:** At dusk and at night, a light haze and soft beams under the towers show from the wide cameras. It fits the weather of the game. The ball stays easy to see, and faces keep their contrast.
- **Order:** After 13.25. **Owner:** Make the 3D picture look real.

### Story 13.38: Hair that looks like hair and moves

The owner on 2026-12-29 asked for beards and hair that look "less pixels and more hair", and that don't stay in place when the player moves. Also from the ranked list of five researchers of that day. The hair of 21.19 was accepted as the first version.

- **Done when:** Hair and beards are drawn as fine strands with soft edges instead of dots. Long hair, ponytails, dreadlocks and long beards swing when the player runs, turns or stops, and never go through the cap, helmet, face or shirt. Each choice from 21.19 has it, and every saved player keeps his hair. Phones get a lighter version, and far players cost nothing extra. Memory and frame rate are measured against PR 668.
- **Look at first:** How others draw and move hair in a browser, and what Rapier and the other Dimforge libraries offer for the movement, as the owner suggested.
- **Order:** After 21.19, before 21.20. It doesn't wait for WebGPU. 13.49 is the step after it. **Owner:** Let players customize faces and beards.

### Story 13.39: Players sit in the park's light

From the ranked list of five researchers, 2026-12-29. Three.js's new renderer brings live bounced light, steadier edges and natural blur ready-made (13.39 to 13.41). Together they are the trial in 15.13, which shows what it can give.

- **Done when:** Light bounces live between the ground, the stands and moving players, on strong computers only, without visible noise. It is switched off by itself where it costs too much. Matched pictures and frame times show the difference from 13.32.
- **Order:** Second of the trial, after 13.40, which takes away its noise. **Owner:** Build and compare WebGPU renderers.

### Story 13.40: Nets, rails and pinstripes don't flicker

From the ranked list of five researchers, 2026-12-29.

- **Done when:** Thin things stay steady while the camera moves: the net, seats, rails, pinstripes and the foul lines. A camera cut starts clean. There is no ghost behind the ball, a bat or a running player.
- **Order:** First of the trial, once the review fixes in #633 are in. **Owner:** Build and compare WebGPU renderers.

### Story 13.41: Fast bats and arms blur naturally

From the ranked list of five researchers, 2026-12-29. Today only the park streaks when the camera moves fast.

- **Done when:** A swing, a pitcher's arm and a thrown ball blur as on television, in slow motion less. The ball stays easy to follow, contact stays visible, and "Reduce motion" turns it off.
- **Order:** Last of the trial, after 13.40 and 13.39. **Owner:** Build and compare WebGPU renderers.

### Story 13.42: Richer shade under feet, gloves and brims

From the ranked list of five researchers, 2026-12-29. The new renderer's own shade in place of ours (13.28).

- **Done when:** Brims, gloves, collars and shoes have finer shade than after 13.28, without dark edges around players. If matched pictures show no clear difference, it isn't built.
- **Waits for:** 13.28 and a passed trial (15.13).

### Story 13.43: Beams of light through haze and dust

From the ranked list of five researchers, 2026-12-29.

- **Done when:** Light shines through the haze of 13.37 and the dust of 13.31, on High and Ultra. The ball stays easy to see.
- **Waits for:** 13.31, 13.37 and a passed trial (15.13).

### Story 13.44: A sharper picture at the same cost

From the ranked list of five researchers, 2026-12-29.

- **Done when:** The game draws fewer pixels and builds a sharp picture from several frames, on 4K screens, and on phones if they ever get this renderer. Text and the score stay crisp, the ball has no ghost, and frame times get shorter, measured.
- **Waits for:** 13.40, whose data it shares, and a passed trial (15.13).

### Story 13.45: Cloth that is really simulated

From the ranked list of five researchers, 2026-12-29.

- **Done when:** Near the camera, jerseys and pants hang, swing and settle by themselves, without going through the body or gear. Without WebGPU, the folds of 13.30 stay.
- **Waits for:** 13.30 and a passed trial (13.39 to 13.41). Needs WebGPU itself.

### Story 13.46: Blades of grass over the whole field

From the ranked list of five researchers, 2026-12-29.

- **Done when:** The whole field has blades that bend in the wind and under feet, without shimmer from far away. Without WebGPU, the grass of 13.29 stays.
- **Waits for:** 13.29 and a passed trial (13.39 to 13.41). Needs WebGPU itself.

### Story 13.47: Fuller and livelier stands at the same cost

From the ranked list of five researchers, 2026-12-29.

- **Done when:** The graphics card chooses and places the fans, so more of them, with more detail, cost no more time than today. Measure first how much time the processor spends on the crowd. If it is little, this isn't worth building.
- **Waits for:** 13.34 and a passed trial (13.39 to 13.41). Needs WebGPU itself.

### Story 13.48: Brighter lights on HDR screens

From the ranked list of five researchers, 2026-12-29.

- **Done when:** On a screen that can show it, the stadium lights, the sun on a helmet and the big screen are brighter than white, and everything else looks as before. Whether Safari can do it isn't confirmed.
- **Waits for:** a passed trial (13.39 to 13.41). Needs WebGPU itself.

### Story 13.49: Single-strand hair for close-ups

From the owner's question on 2026-12-29 whether perfect hair has to wait for WebGPU. Approved by the owner the same day, for devices that support WebGPU.

- **Done when:** On devices with WebGPU, a player in a close-up has tens of thousands of single hairs, in his beard and eyebrows too. They move on the graphics card, let light through and shade each other. Without WebGPU, and in wide shots, the hair of 13.38 stays, and the change between the two can't be seen. The frame rate holds on the WebGPU devices that are chosen, and memory is measured.
- **Order:** After 13.38 and the trial of 13.39 to 13.41, once the WebGPU picture (PR 633) is chosen and merged. **Owner:** Let players customize faces and beards.

### Story 13.50: The fans and the dugouts dress for the weather

The owner on 2026-12-29, about the weather picture (13.26): "make sure players in dugout and the fans also match the weather -- can be a follow-up in a different change". It gets its own pull request, and 13.26 doesn't wait for it. The clothes below are suggestions, not the owner's words.

- **Cold:** Jackets, hoodies and beanies in the stands and the dugouts, long sleeves under jerseys, and breath you can see in the evening.
- **Hot:** Short sleeves, sunglasses, and fans who fan themselves.
- **Damp:** Ponchos in the stands and a few closed umbrellas. No rain falls and nobody holds up an umbrella; that comes with 18.31 and 18.32.
- **On the field:** Pitchers, batters and fielders stay in legal uniform. Pitchers wear nothing that could distract a batter.
- **Done when:** On a cold, a mild, a hot and a damp day, by day and at night, the clothes in the stands and in both dugouts fit the temperature that the game shows (14.24), with a mix of people and never all alike. The same game always looks the same, also in a replay and after a reload. Coming out of the dugout to bat or to field, a player has his jacket off before he is on the field, and nobody changes clothes in view. Hats, hoods and ponchos don't cut through hair, faces, seats or neighbors, and a player's chosen hair, beard and gear (21.19, 21.20) still show. The names on jerseys and the signs stay readable. No play and no number changes. The frame rate, triangles, downloads and the time to the first picture don't get worse, measured before and after on Low and High.
- **Depends on:** 13.26
- **Agree on files with:** Make the 3D picture look real (the crowd) and Let players customize faces and beards (hair and gear). **Owner:** Make the 3D sky match the weather.

### Story 13.51: Hair that follows movement, gravity and wind

Step 1 of the [one-world plan](one-physics-world/architecture.md#steps), and the follow-up to the hair of 13.38. The owner wants hair to follow the same world as everything else (2026-12-29). Today hair can fold up in a run.

- **Done when:** Hair and long beards hang, trail and settle with movement, gravity and the game's wind. They are links with springs in one picture world for everybody, so hair can touch a shoulder or a wall. Two or three heads near the camera get full detail, the others one chain. Nothing folds, stretches or goes through the head, neck, shirt or cap, also in a slide, in the catcher's crouch, in a helmet, under a dome, right after a cut, in a replay, while paused and in the team editor. No result of a game depends on it. It takes no more than 3 ms a picture on a real phone in 95 of 100 pictures. Today's hair stays for one release as the way back.
- **Later:** This hair moves into the one stadium world with 18.52.
- **Order:** Can be built now, on top of PR 677. It waits for no other step of the plan. 13.49 (single hairs) comes on top of it later. **Owner:** Let players customize faces and beards, with Switch to the new engine for the world and Make the 3D sky match the weather for the wind
- **Live with 4.0.0:** Since 2026-12-30.

### Story 13.52: Flags and loose cloth as soft bodies

Step 8 of the [one-world plan](one-physics-world/architecture.md#steps), in the same picture world as the hair. The net behind home plate was part of this story and moved to 18.45 on 2026-12-29.

- **Done when:** Flags and loose cloth follow the game's wind and don't go through a body or a pole. Each is awake only when it is hit or near the camera. A game has the same events with soft bodies on and off. A replay looks right from any moment, also after a jump. Phones and far things keep today's simpler movement. Each part changes only where it looks better, measured against the flags of 13.26.
- **Shares its ground with:** 13.30 (folds in uniforms) and 13.45 (cloth on the graphics card). Settle first which one does what.
- **Depends on:** 13.51. **Owner:** Make the 3D picture look real

### Story 13.53: Dirt that reacts to slides and hops

The owner's wish of 2026-12-29. On 2026-12-30 it became a first-priority follow-up to 4.0.0, with the dusty dirt (13.61, [#899](https://github.com/gumlark/blipit-legends/pull/899)). It builds on the dust of 13.31.

- **Done when:** Where and how hard a slide, a dive, a foot or a hop meets the dirt decides how much dust rises and which mark stays. Marks last until the grounds crew drags the infield (13.24). Wet dirt marks more and dusts less. A hop off the grass leaves none. No grains are simulated, no result depends on it, and it costs no visible pictures on a phone.
- **Depends on:** 13.31, 13.24. Better after 18.46, which gives truer contacts. **Owner:** Make the 3D picture look real

### Story 13.54: The fans get a physics world of their own

The owner's idea of 2026-12-29, for later. For the picture only, and apart from the world that decides plays.

- **Done when:** A foul ball or a home run that lands in the seats is handed from the deciding world to the fans' world. There it bounces between seats and hands, and people near it duck, reach or go after it. Nothing goes back: the ruling and the score are the same with the fans' world on and off. Only people near the ball are in it, and it sleeps the rest of the time. Phones may keep today's reaction.
- **To settle:** The owner decided the same evening on one stadium world for everything (18.52). Whether the fans belong in it as well, or stay apart as they said before, is asked when this story comes up.
- **Depends on:** 13.51 for the picture world, 18.45 for the shapes of the stands. **Owner:** Make the 3D picture look real

### Story 13.55: Distances on the outfield wall

The owner on 2026-12-29: left, right and center have no numbers on them, as in a real ballpark.

- **Done when:** The wall shows its distance from home plate in feet, at both foul lines, in center and probably in the gaps. Each number is the fence's true distance in the engine, so it agrees with the distance shown for a hit. A test compares the two. Numbers don't cover signs or pads, center has a good place for its number on or beside the dark wall, and they can be read from behind the plate, by day and at night. Games and batting practice both have them. The owner has seen a picture from behind the plate and one on a phone before it goes in.
- **Order:** After 27.25 and 25.41, in a small pull request of its own. The parks all have the same shape today; with 23.5 each park shows its own numbers.
- **Depends on:** Nothing unfinished. **Owner:** Make the 3D picture look real

### Story 13.56: Cameras and light know what is in the way

The owner on 2026-12-29 said yes to using Rapier's rays also for views that are blocked and for shade. This is only about the picture, and no play changes.

- **Cameras:** Before a camera is chosen, rays say whether a player, a foul pole, a wall or a roof covers the ball or whoever has it. Then another camera is taken, or this one moves a little. The net behind home plate may be in the picture, as on television, but doesn't hide the play.
- **Shade:** Whether a spot is in the shadow of the stands at that moment comes from the park itself. The picture, fans who squint and the lightness of a player who walks from shade into sun all use the same answer.
- **Done when:** Over many whole games, the share of plays with a covered ball is counted before and after, and is clearly lower. Cameras don't jump more often than now. A replay chooses the same cameras. The rays cost less than a tenth of a millisecond a picture on a phone. It works with every park shape.
- **Agree with:** 13.32, which changes the same light.
- **Depends on:** 18.45. **Owner:** Make the 3D picture look real

### Story 13.57: Reflections and softer shadows on strong devices

The owner on 2026-12-29 said yes to this as the round of WebGPU after the next one.

- **Done when:** Helmets, glasses, wet ground and the big screen reflect what is around them in the picture, and shadows are sharp at the feet and get softer farther away, as in real sunlight. Only strong devices with WebGPU get it, and it switches itself off where it costs too much. Nothing flickers at the edge of the picture. The owner compares moving clips without knowing which is which, and the frame time is measured.
- **Waits for:** a passed trial (15.13).
- **Owner:** Build and compare WebGPU renderers

### Story 13.58: The 3D park is built from its own description

The owner on 2026-12-29 asked why the shapes and distances of the park are hard coded. Since [#815](https://github.com/gumlark/blipit-legends/pull/815) a park in the engine can describe its own side walls, dugouts, poles, net, bullpens, stands and materials. The 3D picture still draws one park from numbers in its own files.

- **Done when:** The picture builds the wall, fences, dugouts, poles, net, bullpens, stands, crowd and camera places from the same description that the ball bounces off. Today's park looks as before, picture for picture. A second, different park for tests is drawn where the ball hits it, with nobody sitting in the air and no camera inside a wall. It loads and runs as fast as before on a phone.
- **Until then:** No game may use a park with another shape.
- **Not in here:** Parks for players to choose or build. Nobody has asked for that yet.
- **Depends on:** 18.45. **Owner:** Make the 3D sky match the weather

### Story 13.59: Move the camera freely

The owner on 2026-12-30: "Maybe let me zoom in and control movement more? I seem to be stuck around a center point, ya?"

- **What it does:** "Move it yourself" goes closer to the ground, the ball and the players, zooms toward the fingers and on past the circled point, and a tap on a spot looks from there. A short hint says how. Mouse and keyboard do the same.
- **Done when:** The camera stays inside the park and out of people, on phone and computer, and the frame rate doesn't drop.
- **When:** After the first release of `next`, after the real grass (13.29).
- **Depends on:** 13.29. **Owner:** Make the 3D picture look real

### Story 13.60: Grass gives under the players

The owner on 2026-12-30: "Also walking on the grass should have pressure by players too?"

- **Priority:** Part of the dusty-dirt wish, so a first-priority follow-up to 4.0.0: trails in the grass matter too.
- **What it does:** Blades press down under shoes and stand up slowly, shoes sink in, and heavier players press more. Slides, dives and rolling balls leave a trace if it is cheap. Only the places near the camera are kept.
- **Done when:** The traces come from the recorded steps alone, so a replay shows the same. Blades never stand through a shoe. The cost is measured on a phone; the guess is well under half a millisecond a frame.
- **When:** After the real grass (13.29) and players' weights (18.47). How deep feet go is agreed with the movement work.
- **State:** Shoes in [#919](https://github.com/gumlark/blipit-legends/pull/919) and the rolling ball in [#918](https://github.com/gumlark/blipit-legends/pull/918), in the second batch ([#921](https://github.com/gumlark/blipit-legends/pull/921)). Weight that presses deeper waits for 18.47.
- **Depends on:** 13.29, 18.47. **Owner:** Make the 3D picture look real

### Story 13.61: Loose dirt with grains

The owner on 2026-12-30: the dusty dirt is important too. Up close the infield dirt looks like a slab of stone.

- **What it does:** Loose grains and small clods lie on the dirt wherever it is near enough to tell them apart, and the clay under them is grainier and less blotchy.
- **The rest of the same wish:** Puffs of dust, hop marks and cleat marks are 13.53, trails in the grass are 13.60, and cleats that grip are 18.74.
- **Done when:** Close up the dirt looks loose and dusty, next to a photo of a real infield. Low keeps a simpler version. The ball stays easy to see, and the cost is measured on a phone.
- **State:** Draft [#899](https://github.com/gumlark/blipit-legends/pull/899), stacked on the real grass (#870).
- **Depends on:** 13.29. **Owner:** Make the grass look real

## Epic 14: Broadcast presentation and ways to watch

Everything around the play: graphics, announcers, breaks and where you watch from.

### Story 14.1: Opening, line score, due up and career graphics

Title card, lineups, line score, due up and career numbers.

- **Done when:** Lineup names are not cut off on upright tablets.
- **Pull requests:** [#325](https://github.com/maniator/blipit-legends/pull/325), [#394](https://github.com/maniator/blipit-legends/pull/394) ("FINAL/10" no longer touches the score on phones)

### Story 14.2: Warm-ups between innings

Warm-up throws and the ball round the horn.

- **Done when:** The break never delays the next pitch at any speed.
- **Pull request:** [#328](https://github.com/maniator/blipit-legends/pull/328)

### Story 14.3: Stadium seat and radio

Pick a seat and watch from it, or listen without the 3D picture.

- **Done when:** The seat view works on an upright phone, and dugouts are not empty from a seat (`bench.test.ts`).
- **Pull request:** [#317](https://github.com/maniator/blipit-legends/pull/317)

### Story 14.4: Recorded TV announcers

Recorded voices from the first 3D game, a starter set up to 5 MB (VOICE-4).

- **Done when:** The starter set is recorded, credited as AI and downloads only for people who use it.
- **Pull request:** [#305](https://github.com/maniator/blipit-legends/pull/305)

### Story 14.5: Radio announcer and name recordings

Television knows the names: players, teams, cities, scores, hits, strikeouts and men on base. Home runs, doubles, triples and outs by name are being recorded with 14.12. The owner's decision on 2026-12-31 replaces the separate radio set with one call for everyone (14.34).

- **Depends on:** 14.12
- **Done when:** Home runs, doubles, triples and outs use the name for every last name the game makes up (`coverage.test.ts`). Radio and TV play the same recorded calls for a whole game. Unknown names use a description such as "the shortstop". The owner has the promised clip of recorded names and teams in real calls, and a sample without the picture.
- **Pull requests:** [#357](https://github.com/maniator/blipit-legends/pull/357), [#362](https://github.com/maniator/blipit-legends/pull/362), [#364](https://github.com/maniator/blipit-legends/pull/364), [#375](https://github.com/maniator/blipit-legends/pull/375)

### Story 14.6: Announcers mention every substitution, shift and run

No change on the field goes unmentioned (MGR-2).

- **Done when:** Every kind of change has a line, checked by tests.
- **Pull request:** [#343](https://github.com/maniator/blipit-legends/pull/343)

### Story 14.7: More menu for extra 3D buttons

Extra 3D buttons move into one menu.

- **Done when:** All buttons stay reachable at 360x640.
- **Pull request:** [#345](https://github.com/maniator/blipit-legends/pull/345)

### Story 14.8: Pinch runners

Manager Mode can send a pinch runner, in Classic and in 3D (MGR-3).

- **Done when:** The runner takes the base, an open steal question is asked again, the runner gets a stats line, 3D shows and announces a pinch runner (not a pinch hitter), and help explains it.
- **Pull request:** [#300](https://github.com/maniator/blipit-legends/pull/300)

### Story 14.9: 3D shows the new game facts

Pitches already land where the engine says ([#354](https://github.com/maniator/blipit-legends/pull/354)). Since 17.3, hits also go in the engine's direction and to its fielder; the distance is still made up for the picture (`timeline/battedBall.ts`). Left: check that against the engine's record, each umpire's name in 3D and a steady look.

- **Done when:** The ball crosses the plate and lands where the engine says, checked by tests. The plate umpire's name shows once before the first pitch, and the same umpire has the same face and build in every game, checked by a test. The code reads typed play events only, so that the new engine can feed it (18.6).

### Story 14.10: Team colors in 3D

3D uniforms use the colors picked in the team editor, with a preview from the editor.

- **Done when:** A picked pair shows in the game, and a road team that looks alike changes its colors.
- **Pull request:** [#359](https://github.com/maniator/blipit-legends/pull/359)

### Story 14.11: Close pitches with the strike zone

The owner asked on 2026-12-22 for replays of called third strikes and other close pitches, "or what the announcers think is close": the zone and the pitch coming in, while the announcers discuss whether it was a strike, like on TV. This replaces the small box with a dot for each pitch.

- **Done when:** On the new engine, a close pitch shows the zone over the live picture for a moment after the call, and the big ones get a slow replay with the zone. The announcers say what they thought before the picture shows it, and can be wrong. What is drawn and said always matches the engine's record, checked by tests, and nothing gives a call away early. The same game has the same talk, and the game itself never changes. A manager's decision comes before a replay, any press ends one, and the replay setting turns them off. Every line is recorded in the announcers' own voices.

### Story 14.12: Announcers who sound like people

The owner picked a new voice for Josie on 2026-12-22 (sample 19). Of the emotion in sample 20 they said: "Sounds good to me for now. We can always tune more later". So the full recording has started, for both announcers in that style. Later that day the owner replaced Josie with Jim Calder, a friendly younger man, also with a computer-made voice.

- **Done when:** All of the partner's lines are recorded in Jim's voice, and his and Josie's are never mixed in a game. No call ends in a cut-off sound: about 250 of the first 1,383 recordings did. Walt's big calls are recorded with the new emotion, and his calls by name for 99 last names. The words and pitch of every recording are checked. The owner has an inning to listen to. Both voices are free and credited as AI.
- **Pull requests:** [#429](https://github.com/maniator/blipit-legends/pull/429), [#517](https://github.com/maniator/blipit-legends/pull/517)

### Story 14.13: Music like a real ballpark

The owner asked on 2026-12-22 for more realistic music everywhere, and approved each sample that day:

- **Main theme**, the same tune with a full orchestra, on every page outside a game: in, with [#395](https://github.com/maniator/blipit-legends/pull/395)
- **Organ** played the way a person would, **TV break music**, and **walk-up songs** where each home batter keeps their own: in, with [#408](https://github.com/maniator/blipit-legends/pull/408)

The recorded claps and cheers stay as they are. The regular game is 21.5 and 21.6.

- **Done when:** The approved music is in the game. TV and radio have the break music, and a stadium seat doesn't. Every piece is original or openly licensed, with its source and license in `docs/broadcast/assets.md`, and works offline.
- **Pull request:** [#395](https://github.com/maniator/blipit-legends/pull/395)

### Story 14.14: A pregame with starters, lineups and warm-ups

The owner asked on 2026-12-22 for the starting pitchers and lineups to be introduced on television and radio, by the announcers and on the screen, "prior to playing ball", and for "starting pitcher warmups and team warmups". The running order is in, with the cards, the pictures and the announcers' words. Both teams loosen up in it first, with [#432](https://github.com/gumlark/blipit-legends/pull/432). To follow in their own pull requests: the recordings of those words, and the starters in the bullpens.

- **Done when:** Before the first pitch of a new game, both starters and both batting orders with positions are introduced on the screen and aloud, on television and on radio. The warm-ups are the picture behind it. One tap skips it all and never the first pitch. Manager moves still work during it, and a game that was already introduced, or has had a pitch, never replays it. Brisk shows the orders without reading them, Fast shows only the starters, and a stadium seat gets a short version.
- **Pull request:** [#426](https://github.com/maniator/blipit-legends/pull/426)

### Story 14.15: Radio plays on with the phone locked

The owner on 2026-12-22: "radio sounds stop when I leave the app or when I lock the phone". This is on Android, with the recorded announcers. The game's sound never tells the phone that it is media, so the phone silences it.

- **Done when:** Radio goes on with the screen locked and in other apps, until the game ends or it is paused, with play, pause and the score on the lock screen. A manager decision still waits as long as it does today, and the lock screen says so. It stops for a phone call and carries on afterwards. The owner has tried it on their phone, because a test browser can't lock one.
- **Pull requests:** [#412](https://github.com/maniator/blipit-legends/pull/412), and [#453](https://github.com/maniator/blipit-legends/pull/453) for games you continue. The owner on 2026-12-22, on their Android phone: "Radio continues now"

### Story 14.16: A tap shows or hides the controls

The owner on 2026-12-22: "tap on the 3d screen should hide icons like on YouTube etc, no?" Today a tap only shows them, and they fade by themselves after about four seconds.

- **Done when:** A tap on the picture shows the controls and the next one hides them, on TV, from a seat and with the free camera, tested at phone sizes. Dragging to look around doesn't count as a tap. The score stays. A waiting manager decision or an open panel never disappears, and a tap on a button only presses it. Keyboard and screen reader users still reach everything.
- **Pull request:** [#411](https://github.com/maniator/blipit-legends/pull/411)

### Story 14.17: Hear the field from your seat

The owner on 2026-12-22: "I should be able to hear things on the field as well if I'm in the upper deck in left or right field with no TV or radio on, right?"

- **Depends on:** the music of 14.13, by the same thread
- **Done when:** From a seat you hear the bat, the ball in the mitt, the umpire and players calling, quieter and later the farther away you sit, under the crowd around you, with the stadium announcer and organ from the speakers. Behind home plate and in the upper deck sound clearly different, and it follows a change of seat. The owner has heard a clip from both.
- **Pull request:** [#414](https://github.com/maniator/blipit-legends/pull/414)

### Story 14.18: Fielders who call for the ball

14.17 brought the bat, the mitt, the slides and the umpire to your seat. Fielders are still silent: nobody calls "I got it!" under a fly ball.

- **Done when:** The owner has approved a sample first. Fielders call for fly balls that more than one of them could catch, and the one who calls is the one who catches it. You hear it from where you sit, and on TV. It never gives a play away. Voices are free and credited as AI.
- **Pull request:** [#440](https://github.com/maniator/blipit-legends/pull/440)

### Story 14.19: The small window opens by itself

The owner on 2026-12-22, about how YouTube opens a small window when you switch tabs in Chrome: "if we can as well".

- **Done when:** In Chrome and Edge on a computer, leaving the tab during a 3D game on TV opens the small window by itself, once the browser allows it for the site. The TV sound counts as media for the browser, as radio already does. Browsers without it keep today's button.

### Story 14.20: Joke commercials between innings

The owner on 2026-12-22: Walt and Jim read joke commercials for made-up sponsors, Verticopolis and Gumlark.

- **Done when:** About two are heard in a game, never the same one twice, on TV, radio and in Classic. In a stadium seat without announcers they come over the park's loudspeakers. None play at Fast or in the seventh-inning stretch, and skipping cuts them off. Only the games that play them download them.
- **Pull request:** [#522](https://github.com/gumlark/blipit-legends/pull/522)

### Story 14.21: A sponsored play of the game

The owner on 2026-12-22 wanted a "Play of the game" with a made-up sponsor.

- **Done when:** After the final out, the biggest play of the game comes back as a replay with the sponsor's name, and one press skips it. It never plays before the result is shown. The owner has seen a picture first.
- **Depends on:** 13.21

### Story 14.22: Promos for shows that do not exist

The owner on 2026-12-22 wanted the announcers to promote made-up TV and radio shows, "8 Eastern 5 Pacific".

- **Done when:** About six recorded promos share the breaks with the commercials of 14.20, under the same rules. No real show or station is named. The owner has read the scripts before they are recorded.
- **Depends on:** 14.20

### Story 14.23: Small promos in the corner of the TV picture

The owner on 2026-12-22, as on real television: a small promo for a made-up show now and then in a corner.

- **Done when:** In the TV view, a small promo shows for a moment in a quiet spell. It never covers the ball, the score, a decision or the controls, also on a phone, and it doesn't show on radio or from a seat. The owner has seen pictures first.
- **Depends on:** 14.22 for the shows, and 13.21

### Story 14.24: The weather on the title card and the big screen

The owner on 2026-12-22 wanted to see the weather at the start of a game.

- **Done when:** The opening title card and the big screen show the weather that the game is played in, the same as in the stats under the picture. The owner has seen pictures first.

### Story 14.25: More to hear in the stadium seat between innings

From the owner's wish of 2026-12-22 for a livelier park between innings.

- **Done when:** From a stadium seat, breaks have more shows and the park calls for noise at big moments. The owner has heard a clip first. It stops when the game goes on.
- **Depends on:** 14.20

### Story 14.26: A call for a runner who goes from first to third

The announcers say nothing when a runner takes an extra base on a hit. `packages/broadcast/src/booth/writer/advances.ts` only speaks of runners who advance on an out.

- **Done when:** Walt calls a runner who goes from first to third, or scores from first, on a hit, on TV and radio. He never says it before the runner is safe. Not every time on TV. The lines are recorded, and a runner who is thrown out gets the call for that.
- **Depends on:** the draft [#646](https://github.com/gumlark/blipit-legends/pull/646)

### Story 14.27: A reaction when a ball drops between two fielders

When two fielders let a ball drop between them, nobody reacts: no call, no groan from the crowd, no gesture.

- **Done when:** The announcers name what happened and who was near. The two fielders look at each other or show it in some way. The crowd reacts for the right side. It happens only when the engine's own record shows two fielders who could have reached the ball, checked by a test over whole games.
- **Depends on:** the draft [#646](https://github.com/gumlark/blipit-legends/pull/646)

### Story 14.28: Playoff and finals games sound like it

The owner on 2026-12-24 asked for stories, banter and talk that are kept for the playoffs and the finals. Today the booth isn't told that a game is a playoff game.

- **Done when:** The booth knows the round, the state of the series and what a win would mean. The opening, the breaks and the farewell use it, on TV and radio, with lines that are never heard in the regular season. Every fact is true for that series, checked by a test over whole playoffs. No result is given away.
- **Depends on:** the draft [#646](https://github.com/gumlark/blipit-legends/pull/646)

### Story 14.29: Three takes of every line, and more of Jim

The owner wants less repetition and more banter. Eleven other takes by Jim and their rotation are in ([#623](https://github.com/gumlark/blipit-legends/pull/623)).

- **In parts:** Jim first, then Walt. Both views use the same takes (14.34). Jim also needs more chances to speak, before the game, in breaks and after it.
- **Also to record:** the two lines taken out in 2.0.0 because they sounded cut off or robotic ("And the side is retired." and "Base hit" with the direction), the show promos (14.22), and the short sponsor credits.
- **Done when:** The frequent lines have three natural takes and the others two, each listened to in full. Follow the [recording budgets and take counts](backlog-decisions.md) approved for #974. The originals and both lists stay under 45 MB, the starter under 5 MB and the other takes under 36 MB. Jim's share of the talk is measured over several games, and Walt never misses a play for it.
- **Pull request:** [#646](https://github.com/gumlark/blipit-legends/pull/646)

### Story 14.30: Classic reads plays only with voices on the device

In Classic, the browser may read a line with an online voice, which sends the words to the company behind it. Another of the studio's games uses only voices that are on the device.

- **The owner decides first:** a device without a voice of its own would then stay silent for lines that aren't recorded.
- **Done when:** Only voices with `localService` are used, in Classic and in 3D, and the captions still show every line. Tell the studio when it is live.

### Story 14.31: Choose which written lines get recorded

276 complete lines and 1,123 lines of banter are written but have no recording. A broadcast with recorded voices never uses them, so players hear less than what is written. The original pack has about 322 KB left of its 18 MB, room for roughly 27 clips. Counted for [#646](https://github.com/gumlark/blipit-legends/pull/646) on 2026-12-29. The first increase to 38 MB was superseded by the [#974 recording budget](backlog-decisions.md) on 2026-12-31.

- **Choose:** Rank the lines by how often a game would use them and how much repetition they save. Fill the room that is left with the best ones. A bigger limit is the owner's decision.
- **Done when:** The chosen lines are listed for the recording work of 14.29. Every other line is kept for later with a reason or removed. A count shows how many written lines have no recording, so the gap can't grow unseen.
- **After:** #646, which changes the same writer files.

### Story 14.32: Record the 201 new last names

The owner on 2026-12-29: put the names into the game, record them, and can't the announcer use just the first name if he doesn't know the last one? A name without a recording is called by position or number today. No first name is recorded.

- **Done when:** The radio and TV announcers and the stadium announcer say all 300 last names, in batches of about 50, each checked for its words and its sound, with the same voices as now. Each batch goes into the game as it is ready, and the names not recorded yet keep today's way out. The size of the voices stays within its limits (14.29), or the owner decides first.
- **An option in the same story:** Record the 245 first names, so that an announcer can use the first name when the last one isn't recorded, as for names that players type themselves. The owner's idea. First it is shown what that sounds like in a real call and how much it adds to the download.
- **Goes with:** 19.32, which puts the names into the game without waiting for the recordings.
- **Runs next to** the work for the shared world, the owner's word of the same evening.
- **State:** 102 names in eight calls each by Walt are live with 3.12.0 since 2026-12-30 ([#775](https://github.com/gumlark/blipit-legends/pull/775), [#831](https://github.com/gumlark/blipit-legends/pull/831)). The other 99 are listed in `namesToRecord.ts`, and Jim's follow.
- **State:** Draft [#901](https://github.com/gumlark/blipit-legends/pull/901) collects the names as they pass the checks.
- **Taking over:** The recordings are made on the owner's recording computer, folder announcer-voices, which holds the guide. The order of the lists, the scripts and what makes a good take are in [the handoff](../../docs/legends-3x-handoff.md#voice-recordings-taking-over).
- **Depends on:** Nothing unfinished.

### Story 14.33: Ads for each other's games

The owner on 2026-12-30: once the studio's hockey game is going, Walt and Jim could read an ad for it, and the other way around in the hockey game.

- **What it does:** Between innings, Walt and Jim read a short ad for the studio's hockey game. That game plays one for this one. Where the screen allows, it links to the other game.
- **Done when:** The owner has read the scripts before they are recorded. The ads share the breaks with the commercials (14.20) and promos (14.22) under the same rules, stay rare, and the link opens the other game without losing the one in progress.
- **When:** Not before the hockey game is really playable for everyone.
- **Depends on:** 14.20. **Owner:** Improve sound and announcers

### Story 14.34: BlipIt Broadcast, one call for TV and Radio

On 2026-12-31 the owner reported long gaps between innings and during play, especially on Radio. The owner chose the name BlipIt Broadcast for the shared call. Walt and Jim call the game on TV and Radio. Keep Off as the other choice. This replaces the separate announcing styles in 14.5 and VOICE-3. [PR #974](https://github.com/gumlark/blipit-legends/pull/974) carries the work. Improve sound and announcers owns it.

- **Baseline.** On c61e1ff50, simulate named games 1, 2 and 3 at Realistic speed with the full pack and no replays. For each wait up to the windup, measure the longest stretch without Walt or Jim using clip lengths and a virtual clock. Median silence in 47 ordinary half breaks was 9.7 seconds on Radio and 10.7 on TV. Across 163 hitter introductions it was 16.0 and 16.8 seconds. The crowd, organ and PA can still be audible.
- **Schedule what fits.** Give the score promptly. Bring the booth back for the next hitter after the break and after the stretch song has room to play. Space out the situation, introduction and a relevant insight or complete exchange while the hitter walks up. Use only facts already revealed, preserve cooldowns and leave natural pauses. Protect live calls and the pitch clock at every pace. No new recordings or larger downloads for scheduling.
- **One call.** Offer BlipIt Broadcast or Off before and during a game. Keep the picture choices, including Radio without a 3D download. For the same public game, playback clock, replay cues, recording pack and listening history, both views choose the same words, takes, promos and timing. Changing the picture must not restart the call. Keep existing mutes, volume, captions, seat defaults and saves. Go quiet or show captions when clips are missing. No automatic device speech.
- **Proof.** Compare the same games with starter and full recordings. Reduce the long gaps in breaks and introductions without adding missed live calls. Check that the whole exchange fits, the clock pauses and stale lines drop on skip or windup. Cover Realistic, Brisk (including the reported cut-off due-up call), Fast and Instant, unchanged Classic pacing, mute and restore, a TV to Radio round trip, offline playback and one caption per call. Record results and listening limits in #974.
- **Related work.** 14.29 and 14.32 own new takes and names. 25.6 owns switching feedback. Existing commercial and promo rules in 14.20 and 14.22 still apply. See [VOICE-3](../../docs/broadcast/requirements.md).

### Story 14.35: Consider a TV-only break after the shared call is proven

Later option for Improve sound and announcers, subject to the owner's approval after 14.34. Compare the shared version with a picture-led pause or a visual spot during an existing break. Measure whether viewers prefer it and listeners can still follow the score and next hitter. Keep the live call, captions and game clock intact. Do not add a separate commentary script or an extra ad to #974. Any studio cross-promotion stays in 14.33.

## Epic 15: 3D that is fast, stable and tested

3D starts quickly, never gets stuck and works on the devices people own.

### Story 15.1: First picture ready behind the loading bar

The first 3D picture is drawn before the loading bar goes away.

- **Done when:** Merged.
- **Pull request:** [#310](https://github.com/maniator/blipit-legends/pull/310)

### Story 15.2: Results stay hidden on reload, and failed downloads can be retried

No early result while the picture reloads, and a failed 3D download can be tried again.

- **Done when:** Both have a regression test.
- **Pull request:** [#342](https://github.com/maniator/blipit-legends/pull/342)

### Story 15.3: Stricter complete-game tests

Whole 3D games checked more closely.

- **Done when:** Merged and green.
- **Pull request:** [#334](https://github.com/maniator/blipit-legends/pull/334)

### Story 15.4: Offline and announcer voice tests

Browser tests for 3D offline, voices and interruptions.

- **Done when:** Merged and green.
- **Pull request:** [#318](https://github.com/maniator/blipit-legends/pull/318). Everything in it is on `master`, so it can be closed

### Story 15.5: 3D usage reports

Anonymous reports of how 3D is used and how it runs.

- **Done when:** Merged.
- **Pull request:** [#314](https://github.com/maniator/blipit-legends/pull/314)

### Story 15.6: Smooth on a computer

For 15.6–15.11 use the [sustained-play checklist](mobile-performance.md) and [reviewer scorecard](qa-scorecard.md).

Small pauses of 100 to 146 ms at inning breaks, cause unknown. Building the park also blocks the page for 1.3 to 4.3 s behind the loading bar. Both numbers are older than the new faces, uniforms and movement, so measure again first.

- **Done when:** On the Windows PC (RTX 3060, High), a complete game has no frame over 100 ms after the first pitch, and the loading bar never stands still for more than 1 s. The dated numbers are in the PERF-3 row of docs/broadcast/requirements.md.

### Story 15.7: Check on real devices

Needs a person with the device. One line each, with device, browser, date and result:

1. The installed app on an Android phone, in 3D and Classic
2. Frame rate on that phone, from TV and from a seat: 30 a second or better
3. Safari on an iPhone
4. Firefox
5. A screen reader through one managed at-bat
6. Sound on real speakers
7. One season game in 3D from start to finish
8. Radio through a phone call (14.15). That it plays on is already confirmed
9. The big screen from a stadium seat (13.13)

- **Passes when:** The game finishes with no error, no missing sound and no control out of reach.
- **Done when:** All nine are written under PERF-3 and A11Y-1 in docs/broadcast/requirements.md, and each failure has a story or a line in deferred-work.md.

### Story 15.8: 94% test coverage of the 3D code

TEST-1 asked for 94%. The last measurement, on 2026-12-21, was about 86%, and nothing stops it from falling: only the whole app has a limit.

- **Done when:** Coverage of `packages/broadcast/src` is measured again and written in the TEST-1 row. Then it reaches 94% of lines with tests that check behavior, and its Vitest configuration has a limit for that folder.

### Story 15.9: 3D browser tests that can be trusted

The 3D check isn't required, so failures reach `master` unseen: it failed on three finished runs in a row on 2026-12-22. The main checks failed on two. [#377](https://github.com/maniator/blipit-legends/pull/377), merged since, carries fixes for both. The ten Manager Mode tests that failed after that are fixed with [#403](https://github.com/maniator/blipit-legends/pull/403).

- **Depends on:** 22.3, for a check that always reports
- **Done when:** Ten finished runs in a row on `master` pass. Then the 3D check becomes required.

### Story 15.10: Whole app on phones (MOB-2)

Every screen, Classic included, at 360x640, 640x360, 390x844 and tablet size. The requirements call this a must, and nobody has started it. It needs no real device.

- **Done when:** Each page in `src/router.tsx` has a result for each size, nothing is cut off or out of reach, touch targets are at least 44 px, and each problem is a story or a line in deferred-work.md.

### Story 15.11: Keyboard, contrast and reduced motion in 3D (A11Y-1)

- **Done when:** A managed half inning can be played with the keyboard alone, focus is never lost when a panel closes, text over the picture has 4.5:1 contrast by day and at night, and reduced motion has a browser test.

### Story 15.12: See whether Wasm threads make anything faster

The owner asked for a look at Wasm threads, also with several games in other tabs. The physics already run in WebAssembly, without threads.

- **Done when:** A short report says what threads would speed up, measured on a computer and a phone, and what they cost: the page has to be isolated from other sites, which can break analytics, recordings and installed copies. Several open tabs are part of it. Then the owner decides.
- **Depends on:** 15.13

### Story 15.13: Compare WebGPU renderers with today's

**Master takeover · 2027-01-01 · in progress.** This draft delivers the renderer and evidence for the first gate. Keep the existing visual trial, stop rule and owner decision open. The first round did not pass (backlog-decisions.md 329–335). Further effects including grass, shafts and 13.39–41 remain separate.

1. Use master 9ecbe7d1e as the WebGL 2 control. Port selected Three 0.188 ideas from Naftali's local 591228966 (device checks, material factories and recovery from #633). The divergent 96ea138c4, pilot and #630 capture fixture predate current weather, camera and loading work. Keep their measurement ideas. A second scene or #635 Wasm bridge would duplicate assets and lifecycle.
2. In packages/broadcast/src/hooks/useBroadcastScene.ts (130–221), require a player opt-in in any build for Exhibition TV or batting practice on any device, a secure context and WebGPU support. Lazy load only then. After the owner expanded eligibility on January 1, phones and tablets can opt in too. WebGL 2 stays the default. Seat views requiring GL retain it. [Implementation, mobile research and evidence](../implementation-artifacts/15-13-webgpu.md). In renderer/scene/BroadcastScene.ts (298–376, 634–785) inject drawing and scene3d material choices into the existing game. Preserve clock, camera, assets, replay, controls and score. Record shader or quality gaps.
3. Require a native backend, device, canvas, successful validation and completed draw. Check visible live pixels separately. Test absent adapter, rejection, timeout, failed frame and device loss during load and play. Abort stale work, dispose once, replace the canvas and resume the same game on GL without retry loops. Keep existing GL failure handling. Roll back by choosing WebGL 2 or reloading. Revert the renderer changes to withdraw the option.
4. Compare output before and after adding the optional renderer (vite.config.ts 161–201), optional download and precache bytes, cold load and first picture. Exercise offline Radio and downloaded TV including fallback, touch, resize, seat transitions, pause, replay and save/resume. In batting practice keep the same drill, tally and basket through recovery. No engine, Rapier, keyed draw, save schema, fixture baseline, baseball rule or help changes expected. No dependency on other drafts.
5. Follow 3x-review.md 40–43. Match seed text 37, teams, play, camera, light, assets, quality and native buffer. Show paired full frames, aligned detail crops and a difference map. Reject mismatched framing. Retain paired frames and record adapter, first pixels, p50/p95, frames over 50/100 ms, memory source and sample size. Separate hardware, software, emulation, simulated failures and missing measurements. Never credit fallback. Run focused tests, type checks, lint and serial builds before independent review. Defer full-game sign-off until the thresholds below and blind review are met. Give #860 priority.

The owner chose on 2026-12-29: "Three.js only, then test". Three.js with WebGPU ([#633](https://github.com/gumlark/blipit-legends/pull/633), on [#630](https://github.com/gumlark/blipit-legends/pull/630)) goes on. Kiss3d in Rust ([#635](https://github.com/gumlark/blipit-legends/pull/635)) stops, and its branch stays. The question is whether the new renderer gives a clearly better picture than today's on a good computer. WebGL 2 stays the default and fallback on every device.

- **First:** The faults that the independent review found in #633 are fixed and reviewed: a black stadium after a failed shader, a freeze for good, and recovery after a lost device.
- **Then:** The trial, in this order: steady edges (13.40), bounced light (13.39), natural blur (13.41). TV on High and Ultra.
- **Comparison:** Moving clips of the same game and the same moments, without labels and in mixed order: the pitching camera, a batter close up with a full swing, a slide or a play at first, a pan over the crowd, and a night shot. They are compared with `master` as it is that day, so better pictures made without WebGPU count for today's renderer.
- **Passes when, all of these:** The owner clearly prefers the new picture without knowing which is which. It runs at 60 frames a second or better on the owner's PC at Ultra through a whole game, with processor and graphics times measured. Nothing stalls for more than 100 ms during play, no ghosting is noticeable, and the fallback works.
- **Stops when:** It still fails after one build and one round of fixes. Then the work goes into today's picture.
- **Done when:** The trial has passed or stopped, the owner has seen the result, and the comparison code is gone.
- **Owner:** Build and compare WebGPU renderers. Jim's recordings come first on the graphics card.

### Story 15.14: A better picture on iPhones that can carry it

From the ranked list of five researchers, 2026-12-29. On Automatic, `autoQuality` in `packages/broadcast/src/hooks/useBroadcastScene.ts` gives a touch device Medium from six cores. Safari reports only 4 or 8, so an iPhone with six cores should end up on Low, with fewer fans, a softer picture and no television finish. Read from the code, not yet seen on a phone.

- **Done when:** A recent iPhone starts on Medium on Automatic. It drops to Low by itself after slow frames or lost graphics, and stays there for that visit. A choice made by hand is never changed. Heat, memory and frame rate are checked for a whole game on a real iPhone before a release. Older phones stay on Low. The sentence "Low turns off shadows" in the settings, which isn't true, is corrected.
- **Near:** 15.7 and 25.25. **Owner:** Make the 3D picture look real.

### Story 15.15: Ultra again on Android phones and tablets

The owner on 2026-12-29 missed Ultra on an Android phone, where it had looked fine. Version 3.5.0 took it off every phone and tablet, because an iPhone ran out of memory with Ultra at 125% and reloaded again and again. The game has since learned to notice a picture that was too much for a phone, and comes back with a lighter one.

- **Done when:** Android phones and tablets offer Ultra again, as the player's own choice and marked as heavy. Automatic never picks it there. iPhones and iPads stay without it, also an iPad that reports itself as a computer. A device that runs out of memory comes back once, with a lighter picture and a message that says why, and never in a loop. A test covers that. Ultra at 125% was played for a whole game on a real Android phone, with memory, heat and frame rate written down.
- **The owner also asked:** What Ultra does on fast phones and tablets. The same game gives the answer, with a picture beside High.
- **Keep in step:** `docs/broadcast/display-settings.md` and the help, which say that phones don't get Ultra.
- **Order:** After 24.12, which changes the same settings.
- **Depends on:** 24.12. **Owner:** Make the 3D picture look real

### Story 15.16: A live game without hitches

The owner on 2026-12-30: make the live game better and not janky.

- **What it is:** Everything that makes a watched, managed or listened-to game stop for a moment, or a button answer late: between pitches, at contact, at a change of camera, at an inning break and when a menu opens.
- **Measure first:** The engine's thread times the page's hitches in whole games on 4.0.0: how often, how long, and what the page was doing. The list is ranked by what a player would notice, and mended from the top.
- **What is known:** The largest part measured so far is planning the 3D picture of each play on the page, and the engine's own step is much smaller. Both are 18.50, with the numbers. The pauses at inning breaks on a computer are 15.6.
- **Done when:** The numbers before and after are in the pull requests, on a computer, an Android phone and an iPhone. In a complete game on High on a computer no picture takes longer than 100 ms after the first pitch (the goal of 15.6), and a tap shows its answer at once also while a play is worked out. Phones get a goal of their own once they are measured. Nothing is made uglier or left out to get there without the owner seeing it.
- **Depends on:** Nothing. **Owner:** Switch to the new engine for the measuring and 18.50, with the 3D lead for the picture

## Epic 16: Regular game fixes

Fixes for today's engine. Only crashes, lost data and wrong scores are still fixed here, and other gameplay goes into epic 18. What a fix here protects must also hold on the new engine, so it goes on the list in the [new engine PRD](new-engine/prd.md).

### Story 16.1: Count kept after a caught stealing

- **Pull request:** [#292](https://github.com/maniator/blipit-legends/pull/292)

### Story 16.2: Waiting manager decisions

- **Pull request:** [#295](https://github.com/maniator/blipit-legends/pull/295)

### Story 16.3: Runner outs count toward innings pitched

- **Pull request:** [#296](https://github.com/maniator/blipit-legends/pull/296)

### Story 16.4: Imported teams no longer vanish

- **Pull request:** [#302](https://github.com/maniator/blipit-legends/pull/302)

### Story 16.5: Keep data when a database upgrade fails

Today a failed upgrade erases the player's data.

- **Done when:** A failed upgrade deletes nothing.
- **Pull request:** [#340](https://github.com/maniator/blipit-legends/pull/340)

### Story 16.6: Twelve regular-game fixes

Intentional walks asked of the right team, strategies that change strikeouts, season endings and more.

- **Done when:** Merged, with fixed-seed 3D tests adjusted.
- **Pull request:** [#320](https://github.com/maniator/blipit-legends/pull/320), merged through [#373](https://github.com/maniator/blipit-legends/pull/373)

### Story 16.7: Games stuck on Unknown Team

Games reopen with their teams after a reload or an early save.

- **Done when:** No dead "Unknown Team" row is left in Saves.
- **Pull request:** [#350](https://github.com/maniator/blipit-legends/pull/350), which replaced [#336](https://github.com/maniator/blipit-legends/pull/336)

### Story 16.8: Readable pinch hitter list on phones

- **Done when:** The list is readable and its buttons can be reached at 360x640.
- **Pull request:** [#344](https://github.com/maniator/blipit-legends/pull/344)

### Story 16.9: Called third strikes as rare as in the majors

About a quarter of strikeouts should be looking.

- **Done when:** Over 1,000 games of the custom test teams, 22% to 28% of strikeouts are looking, and strikeouts and walks stay at 20% to 24% and 7.5% to 9.5% of plate appearances. Starter teams are not covered; the new engine fixes those (18.2).
- **Pull request:** [#330](https://github.com/maniator/blipit-legends/pull/330), through [#384](https://github.com/maniator/blipit-legends/pull/384)

### Story 16.10: Skipped season games are really played

Games you skip are simulated instead of given a random score.

- **Done when:** A skipped game's box score adds up to its score. Its career stats count once, even when it is interrupted or played twice. An abandoned season gets no late result and no late stats.
- **Pull request:** [#379](https://github.com/maniator/blipit-legends/pull/379), through [#384](https://github.com/maniator/blipit-legends/pull/384)

### Story 16.11: Season teams can't be lost

Two ways to lose teams: deleting a team that is in an active season, and generating teams again from the same seed, which deletes the old ones. The second also covers "already exists" errors when creating a season.

- **Done when:** Neither loses a team, each with a test.
- **Pull request:** [#358](https://github.com/maniator/blipit-legends/pull/358)

### Story 16.12: Decision countdown problems

A manager decision can run out while the substitution panel covers it, and a waiting decision squashes the scoreboard.

- **Done when:** The clock stops while the game is paused or the decision is covered or scrolled away, and the scoreboard keeps its size on phones.
- **Pull requests:** [#348](https://github.com/maniator/blipit-legends/pull/348), [#344](https://github.com/maniator/blipit-legends/pull/344)

### Story 16.13: Game start and finish reports

Anonymous reports when games start and finish.

- **Done when:** Merged.
- **Pull request:** [#337](https://github.com/maniator/blipit-legends/pull/337)

### Story 16.14: Every league game you leave is kept

Only the last league game you left was kept, and opening another one threw the first away without a word. A save made during a league game went on as an exhibition game, so its result never counted.

- **Done when:** You can leave several league games and go on with each. A save of a league game goes on in its season, and says that it is a copy once the game or its season is over. Nothing is replaced or simulated over without asking. Each has a test.
- **Pull request:** [#401](https://github.com/maniator/blipit-legends/pull/401)

### Story 16.15: A reload brings you back to the same pitch

The owner on 2026-12-22: the notice for a new version asked them to reload in the middle of a 3D game, and the game went back at least one batter and a pitching change.

- **Done when:** After that reload, and any other, the game is on the pitch where it was, in Classic and 3D, exhibition and league, with an open manager decision still open. Each has a test.
- **Also to try:** letting the notice wait for a break or the end of the game.
- **Pull request:** [#417](https://github.com/maniator/blipit-legends/pull/417)

### Story 16.16: A first visit starts with two different teams

On a first visit, "Play Ball!" could stay gray, because both sides had the same team until you picked another.

- **Done when:** The home side moves to the second starter team as soon as it arrives, unless you already picked. A test lets the teams arrive one at a time.
- **Pull request:** [#439](https://github.com/maniator/blipit-legends/pull/439)

### Story 16.17: The home screen still offers your game after a reload

After a reload, the button to go on with a saved exhibition game was gone from the home screen, and only "Load Saved Game" led back. Reported by the owner on 2026-12-22.

- **Done when:** "Resume Current Game" is there after a reload whenever an unfinished game can go on, and opens that game. It stays away for games that are over or deleted.
- **Pull request:** [#437](https://github.com/maniator/blipit-legends/pull/437)

### Story 16.18: The game says when the device is full

The owner on 2026-12-22: "we need to inform a user if there is no more space on device for something, ya? And we need to track it". Until then a save that didn't fit was only written to the browser's console.

- **Done when:** The game, every other page and 3D in full screen say what wasn't saved, and stop once it is. "Free up space" removes downloads that BlipIt can do without. PostHog counts what didn't fit (`storage_full`), once per kind and page load. All of it is tried on a disk that is really full.
- **Found on the way:** With nothing left at all, Chrome erases everything the site has saved, and then lets it save again. The game notices and says so; it can't prevent it. A game started on a full device was never saved, even with room later; now it keeps trying.
- **Not possible:** A warning beforehand. Browsers don't say how much space is left.
- **Pull request:** [#515](https://github.com/gumlark/blipit-legends/pull/515)

## Epic 17: Truer calls, hits and umpires

Real places for pitches and hits, and umpires who are people.

### Story 17.1: Real pitch locations

- **Pull request:** [#312](https://github.com/maniator/blipit-legends/pull/312)

### Story 17.2: Named umpire crews

Every game has its own crew, and each umpire calls the zone a little differently.

- **Done when:** The seed picks the crew.
- **Pull request:** [#315](https://github.com/maniator/blipit-legends/pull/315)

### Story 17.3: Hit locations, fielding, errors and weather

Pitch, batter and weather decide where the ball goes, and a fielder has to get it.

- **Done when:** Over 1,000 games, every rate of balls in play is in its band (then `ballInPlayRates`, now the tests of `packages/engine`).
- **Pull request:** [#331](https://github.com/maniator/blipit-legends/pull/331), through [#384](https://github.com/maniator/blipit-legends/pull/384)

### Story 17.4: Ball and strike challenges

Umpires miss some calls, and each team can challenge two, kept when won. The owner on 2026-12-21: "We can do that much later after the new engine is settled". It gets built fresh on the new engine. On 2026-12-22 the owner agreed to close [#313](https://github.com/maniator/blipit-legends/pull/313), which was made for the old one, and to keep the feature for later.

What #313 worked out (last commit [`bb3cf5bc`](https://github.com/gumlark/blipit-legends/commit/bb3cf5bc23419602c8548b0dc016d0772b7df6a8), its branch is deleted):

- **Missed calls:** about 7% of called pitches, 5% to 9% depending on the umpire, and called strikes more often than called balls.
- **Challenges:** two for each team, kept when won, and one more in an extra inning for a team that has none left. The computer challenges for teams nobody manages.
- **The question:** "Called strike 3. Challenge it?", only for a call against your team that looks close or wrong. A switch turns challenges off. The call is held until the answer, never applied and undone, and replacing its batter or pitcher settles it first.
- **Measured on the old engine:** 4.2 challenges a game with 54% won, and slightly more walks and runs. On the new engine it has to be tuned again.
- **Later:** challenges on outs at the bases.

- **Depends on:** 18.7
- **Done when:** You are asked only on calls that look close. With every call accepted, the game plays exactly as without challenges. A missed call puts the pitch on the other side of the zone's edge. 3D shows the review and the umpire's habits.

### Story 17.5: Challenges on outs at the bases

Challenge safe and out calls.

- **Depends on:** 17.4
- **Done when:** An overturned out puts runners, runs and the inning back correctly, tested with a third out, a run on the play and a walk-off.

## Epic 18: New game engine

Replace today's engine with one where every player decides for themselves, with all of Manager Mode kept. Requirements: [new engine PRD](new-engine/prd.md); FR, NFR and item numbers below are its. Its list "Fixes that must carry over" is the only copy of that list; add new ones there. Order: 18.2 to 18.5, then 18.8 to 18.16 and 18.6, then 18.18 and last 18.7.

### Story 18.1: Core and referee

Seats, steps, randomness, events and rules, in `packages/engine`.

- **Done when:** 1,000 games finish with books that add up, a game goes on exactly after a save at any step, and a scripted person fills every seat (FR-1 to FR-5, FR-15, FR-37).
- **Pull request:** [#338](https://github.com/maniator/blipit-legends/pull/338)

### Story 18.2: Pitch, swing and call

- **Done when:** Over 1,000 games each, average, starter, generated and strong teams are inside the PRD's ranges for strikeouts, looking, walks, called strikes and pitches per batter; umpires stay within 1 point of their own miss rate; no strategy wins more than 54%; hitters swing at more strikes than balls at every count; early and late swings pull the ball and push it the other way (FR-6 to FR-9; carry-over lines of 312, 315 and 330, and line 2 of 320).
- **Depends on:** 18.1
- **Pull request:** [#376](https://github.com/maniator/blipit-legends/pull/376)

### Story 18.3: Ball, fielders and runners

Related evidence from [#636 on stadium physics and live player contact](3x-review.md#stadium-physics-and-live-player-contact).

Real ball flight, walls, dives, relays, foul pop-ups, bunts, and runners thrown out going for an extra base.

- **Done when:** `rates.test.ts` passes with `ENGINE_GAMES=1000`, every play ends, each scene in `fielding.test.ts` passes, and a fast and a slow runner reach the same base at different times, in the order of their speed ratings, over 1,000 tries (FR-3, FR-4, FR-10, FR-12, FR-14; carry-over lines of 331 marked piece 3). Rates on real swings are 18.12.
- **Depends on:** 18.1
- **Pull request:** [#380](https://github.com/maniator/blipit-legends/pull/380)

### Story 18.4: Manager Mode and today's screens

Exhibition games on the new engine behind the hidden switch `_newEngine`.

- **Done when:** Items 1 to 27, 29 to 39 and pinch runners pass, no order is lost in 10,000 games, and the browser project `new-engine` is green (FR-16, FR-17, FR-18 without closing the app, FR-20, FR-21, FR-23; every carry-over line marked piece 4). Item 28 passes for pausing on phones; its saves part, and items 40 to 42, belong to 18.8 to 18.10.
- **Depends on:** 18.1
- **Pull request:** [#374](https://github.com/maniator/blipit-legends/pull/374)

### Story 18.5: A place to store games of the new engine

Two new collections, one save per pitch, one tab per game. Not used by a screen yet.

- **Done when:** Whole games stored at every pitch and reopened end with the same box score; a full device never stops a game (FR-24, FR-26 and FR-33 at the storage level, FR-28 for the box score, NFR-3 for size).
- **Pull request:** [#383](https://github.com/maniator/blipit-legends/pull/383)

### Story 18.8: Save, resume and count exhibition games

Connects 18.5 to the screens: auto-save, Saves page, resume after a reload, career stats.

- **Done when:** The tests listed as `NEEDS_SAVES` in `playwright.config.ts` run on the new engine and pass; 1,000 of 1,000 games continue exactly when closed anywhere, prompt open included; stats are stored once with engine version 2; items 28 (saves), 40 and 41 pass; a second tab is told the game is open elsewhere; the three save slots are shared by both engines with the warning before a fourth; a whole game at Instant speed leaves the error log empty; the browser is asked to keep the data (FR-18, FR-24, FR-26, FR-28, FR-33; carry-over 320 lines 6, 8 and 11, 350 lines 1 and 3, 358). After closing and reopening the app, Home offers Resume for an unfinished game and opens it at the same point.
- **In parts:** save and resume, with the Saves page and Home; stats counted once; second tab, save slots and a full device
- **Depends on:** 18.4, 18.5
- **Pull request:** [#450](https://github.com/maniator/blipit-legends/pull/450)

### Story 18.9: Skipped season games on the new engine

Swaps only the part that plays one game. The settling written for 16.10 (`settleSeason`) stays. This is step 4, "settling", of the [league PRD](league-module/prd.md), so it also brings LG-6 to LG-9.

- **Done when:** A day stopped after every single write and reopened matches an uninterrupted one (FR-29); 200 skipped seasons each end with one champion and 56 games played (FR-30); season and career numbers are counted from stat rows only, and one that wasn't recorded shows "–" (LG-6 to LG-9); a game reads the season's own copy of a team, so editing the live team changes nothing; skipped games send nothing to sound or announcers; games run one at a time in a background worker, and the page doesn't freeze; the computer brings in the rested of two equal relievers; ten-inning results say so (carry-over lines "Skipped league games", "Game review of skipped games", 320 lines 3, 4, 5, 7 and 12, and the editor's rule on fielding in the stat cap; item 42).
- **In parts:** play one skipped game in a worker; settling and recovery; season numbers
- **Depends on:** 18.3, 18.5, and the league package (19.11)
- **Pull request:** [#460](https://github.com/maniator/blipit-legends/pull/460)

### Story 18.10: Watched and managed season games on the new engine

- **Done when:** FR-36 passes from all three ways back; FR-30 passes with watched, managed and skipped games mixed; a skipped and a watched game leave the same records (FR-27); season totals add up over 100 seasons (FR-31); a game abandoned in the seventh inning never counts (LG-15); a second tab can only look, and offers "Play here instead" (LG-16); two league games left halfway both resume; "Save current game" can't make a copy that counts its stats twice; a league game keeps its seed and season link after a reload; the clean-up of stuck games never touches it; watched games tire pitchers; the `@league` browser tests run on the new engine (FR-16 item 28 for watched games, item 42).
- **Depends on:** 18.8 and 18.9
- **Pull request:** [#460](https://github.com/maniator/blipit-legends/pull/460)

### Story 18.11: Real gloves, weather and errors reach the new engine

Related evidence from [#636 on stadium physics and live player contact](3x-review.md#stadium-physics-and-live-player-contact).

[#374](https://github.com/maniator/blipit-legends/pull/374) hands over the Fielding rating and the weather. Left are hitters' condition, pitchers' rest, and the proof that each one counts.

- **Done when:** The editor's Fielding rating arrives as (rating - 60) / 3; the seed's weather goes into the setup; the errors column and weather line show on new-engine games; fielders at 100 win about 58% and at 0 about 41%, within 3 points, through the adapter; hitters' condition and pitchers' rest are passed; for each rating, 1,000 identical plays with only that rating changed move the result the right way (FR-11, FR-23; carry-over 331 lines 2 and 5).
- **Depends on:** 18.3, 18.4
- **Pull request:** [#479](https://github.com/maniator/blipit-legends/pull/479)

### Story 18.12: Tune the whole engine to MLB averages

**Owner decision, January 1.** After [the #860 merge](https://github.com/gumlark/blipit-legends/commit/be07b88b8297741993461531fb22958e5195d7f4) into `next`, [#946](https://github.com/gumlark/blipit-legends/pull/946) can rebase and continue development in parallel with #1000 and #880. Final calibration, reserved validation and merge of #946 wait for [gameplay swings in #880](#story-1868-batters-swing-with-their-own-strength) to land on `next` and for owner clearance. Both changes can alter scoring. Record the final engine version and inputs, retire tuning games and validate on fresh games against that combined baseline. Keep the acceptance checks on each prerequisite.

**Season balance in [#946](https://github.com/gumlark/blipit-legends/pull/946).** Follow the [reconstruction plan](../../docs/closer-to-the-majors.md) on the [solid players branch](#story-1847-players-umpires-and-coaches-as-rapier-characters). Preliminary work on recognition, workload, runner and bullpen decisions uses development seeds 1–240. The first integrated reference is #860’s merge into `next` at [be07b88b8](https://github.com/gumlark/blipit-legends/commit/be07b88b8297741993461531fb22958e5195d7f4). The first broadcast comparison used [#1000 at 166959b31](https://github.com/gumlark/blipit-legends/commit/166959b316112759a9342b801e80c8024767839b). Audit effective rosters and matchups on both builds, verify the first 40 games against the earlier exports, then compare all six 40-game development leagues with full physics. Report paired changes and sensitivity to leaving out each league. Keep the strict walk test for every staff and all prerequisite checks.

**Turning for third after [#1000 merged into next](https://github.com/gumlark/blipit-legends/commit/b0cdc35cf70d829bf84eaccd260ad8762bcd7394).** The [first experiment](../../docs/closer-to-the-majors.md#one-out-diagnostic) cut triples but caused tags on the return. Test a more cautious decision while still on second with zero or two outs. Keep the existing reads once underway and with one out. [Compare all six development leagues](../../docs/closer-to-the-majors.md#the-decision-to-leave-second), matching the inputs and recording both the first turn and the play’s outcome. Preserve the strict checks, saved games and replay.

**Cutoff follow-up.** The [initial turn results](../../docs/closer-to-the-majors.md#initial-turn-results) preserved committed runs. Check whether the runner counts the time until a throw hits the ground even when the cutoff man can catch it sooner. [Test a visible forecast](../../docs/closer-to-the-majors.md#the-cutoff-throw) on fixed states, including misses. Use 262e29d77 as the control on the same six development leagues.

**Cutoff replay after the v4.8.0 sync.** None of the 88 advances during a throw to a named receiver had a subsequent throw. Follow the [95-play review plan](../../docs/closer-to-the-majors.md#review-after-the-v480-sync) after glove integration. Recover the original plays and the seven prior tags. Check whether an earlier legal throw could have led to an actual tag. Separate the original decisions from fresh choices. Keep reserved cohorts sealed.

**Batting drill on next.** [Match the seated control](../../docs/closer-to-the-majors.md#combining-pitcher-form-with-the-experimental-swing) to the practice outing after #1032. Keep the delivery seed, measured bat and fallback checks. Verify that ordinary practice retains its own physics. Continue to hold season calibration for #880.

**Practice after 4.9.1.** One pitcher should bring the same arm to every throw of a practice session. Check batting practice and the new bullpen against the [session plan](../../docs/closer-to-the-majors.md#pitcher-form-in-practice). Keep normal game setup, per-pitch variation, the selected pitcher and fresh counts. Recheck the loaded force and repeated-impact replay. The [95-play study](../../docs/closer-to-the-majors.md#what-a-throw-to-third-could-change) used a local glove experiment. Leave the throw threshold alone and repeat on combined gameplay before drawing season conclusions.

Report remaining misses separately from the historical patch. Require owner review of the replacement comparison. The video study in 18.28 stays separate. Audit ratings after conversion, freeze both builds and compare 12,148 games apiece within 152 groups of 16 clubs with no rematches. Keep the initial 600 and 2,400 games as nested controls on separate seeds. Check mixed strength separately.

The rates of 18.2 and 18.3 were measured apart: 18.2 without the new fielders, 18.3 with made-up batted balls. Now measure them together. Runners also start to choose their own leads (FR-10), because steals can't be tuned without them.

Starters on generated league teams also stay in too long. In 5,000 games on today's engine they average 7.4 innings and 105 pitches, and 20% of them reach 10 strikeouts. The majors are near 5.25 innings and 5%, figures still to be checked at their source. The main cause is the generator, which gives starters 72 to 90 stamina where the tuning teams have 60. Too few walks add to it. Today's engine isn't tuned for this; the new one hasn't been measured.

Scores are too close as well. Over all 12,148 major league games from 2021 to 2025 (Retrosheet), 28.4% were won by one run, 27.9% by five or more, and 13.2% were shutouts. The new engine, over 758 games on the code of 18.3, had 33.5%, 20.2% and 13.3%.

With Rapier's ball (18.67) too few balls fell in. [#833](https://github.com/gumlark/blipit-legends/pull/833) brings the majors' mix of grounders, line drives, flies and pop-ups. Hitters now put a small misread right and stay fooled by a big one. In 240 games of an independent check a team had 4.45 runs, 8.52 hits, 1.16 home runs and 22.3% strikeouts. The majors have 4.48, 8.20, 1.15 and 22.1%. It is reviewed and waits for its last tests, for `next`.

**The owner wants these brought to the majors' level** (2026-12-30), without pushing runs off, in 600 games of 4.0.0: doubles 1.93 a game for a team against 1.54, and one-run games about 40% (from an earlier test of 4.0.0) against 28%. Runs are 4.44 against 4.48. Before 4.0.0 there were 1.61 doubles and about 36% one-run games. The whole spread of scores and the swings and misses for each kind of pitch are being measured against the majors.

Also next: only 31% of the balls leave the bat at 95 mph or more. The share of hard-hit balls still has to be held against its source.

- **Done when:** Each number in the table under "How real it must be" was read at its source page, with the date noted; 10,000 games between average teams are inside every row; shutouts, blowouts and one-run games have rows in that table too, with a source; stock, starter, generated and strong teams each keep strikeouts and walks in range; innings per start and the share of starts with 10 or more strikeouts have rows too, and generated league teams are inside them; steals are offered to the teams that ship, and each 5-point band with 5,000 tries succeeds within 2 points of its forecast (FR-19).
- **In parts:** check the source numbers, which can start today; pitch and contact; how long starters last, right after 18.3; fielding; leads, running and steals. Lock each before the next
- **Depends on:** 18.3, 18.4, 18.11
- **Pull request:** [#441](https://github.com/maniator/blipit-legends/pull/441)
- **Also:** [#479](https://github.com/maniator/blipit-legends/pull/479)

### Story 18.13: Proof at full size

Checks run small on every change. This runs them at the PRD's sizes, on demand.

- **Done when:** One command or manual workflow runs, and a report in the pull request shows: FR-1 and FR-3 over 10,000 games, FR-13 over 10,000 choices for every kind of brain, FR-17 over 10,000, FR-25 at 2,000 of 2,000, 94% coverage of the engine (NFR-4), and 100 games byte for byte equal in Chromium, Firefox and WebKit.
- **Depends on:** 18.12

### Story 18.14: Speed on a real phone

- **Done when:** A page behind the hidden switch times one play, one save, a day of 4 games and a season of 56, and its numbers from a named mid-range phone meet NFR-1 and NFR-2 and are written in the decision log. A first run right after 18.4 may miss the targets; it only has to show how far off we are.
- **First finding, 2026-12-22, before #479:** On a server, a skipped league game takes about 0.6 seconds, against almost nothing on today's engine, so a 16-team season would take five minutes. Half of it is one sum about steals. The aim is 0.15 seconds or less. After #479 a whole game takes about 0.09 seconds on the test machine.
- **Depends on:** 18.4 for the first run, 18.9 and 18.12 for the final one
- **Pull request:** [#479](https://github.com/maniator/blipit-legends/pull/479)

### Story 18.15: Old saves stay readable

- **Done when:** Real saves from today's engine are listed, show teams, score, inning and play list, and export, with today's engine code not loaded, and none is changed (FR-35). Unfinished games are carried over where that is possible, as the owner asked on 2026-12-22, and a notice says beforehand which ones will be view only. An unfinished league game that can't be carried over starts again on the new engine.
- **Depends on:** 18.8, 18.10
- **Pull request:** [#474](https://github.com/maniator/blipit-legends/pull/474)

### Story 18.16: Tell sound, announcers and score when a play is shown

The two channels "happened" and "shown" from the PRD, "Passing events around the app", used by Classic; 3D joins in 18.6.

- **Done when:** On new-engine games, sound, announcers, score and the next prompt follow "shown" and never come before the picture; analytics follow "happened"; a listener that throws is logged and the rest go on; a screen opened mid-game gets no old events.
- **Depends on:** 18.4

### Story 18.6: 3D draws the engine's own plays

Includes a track for the pitch before contact and for the home run trot, and the plays today's play events can't say: runners out between bases, dropped third strikes, wild pitches, hit batters.

- **Done when:** Over 200 games there is no difference between events and picture; catches, throws and tags land on the recorded moment; turning 3D off changes no result (FR-22). In 3D, sound, announcers, score and prompts follow "shown", and if 3D fails the game still goes on. The 3D code reads no play result from today's state for these games.
- **In parts:** pitches, swings and fouls; batted balls, fielders, throws and the trot; the rare plays: runners out at home or between bases, dropped third strikes, wild pitches, home runs taken away, and errors by the fielder who made them
- **Depends on:** 18.3, 18.4, 18.16
- **Pull request:** [#456](https://github.com/maniator/blipit-legends/pull/456)

### Story 18.18: The new engine becomes the default

The owner on 2026-12-22: "Shouldn't we just use the new engine? Don't offer the old one". So there is no setting to choose an engine, and story 18.17, which planned one, is dropped. It isn't merged before 18.6, 18.8, 18.9 and 18.10 are in, full games test clean, and the owner has been told what happens to unfinished games (18.15).

- **Done when:** Every new game is on the new engine, watched, managed and skipped, also offline after one visit. Every lineup today's game accepts can be played, one without a catcher included. Every line of FR-1 to FR-37 passes, height aside. The same 100 games come out alike in Chrome, Firefox and Safari, and 50 complete games finish on phone, tablet and desktop sizes. Every row of 18.12 and 18.14 passes on that build. The saved format has a version step for every later change. `baseball-rules-delta.md` and the help pages describe the new rules.
- **Depends on:** 18.6, 18.8 to 18.16
- **Pull request:** [#506](https://github.com/maniator/blipit-legends/pull/506)

### Story 18.7: Remove the old engine

Last story of the epic, right after 18.18. The owner agreed on 2026-12-22 to what happens to unfinished games: they are carried over, except those saved before 2026-02-25, which can't be (18.15).

- **Done when:** Every carry-over line has a passing test (challenges excepted, they come after version 1); no open bug loses data or a manager function; 18.15 is live (the backup of 19.13 can follow, because old saves stay as they are); `saves` and `events` open only to view old saves; `gameplay/context` no longer simulates; bundle and tests build without it.
- **Depends on:** 18.18

### Story 18.19: Finer running, fielding and scoring

LATER. Leftovers of 18.2 and 18.3: height changes reach (FR-11), a pitcher covering home on a wild pitch, slow rollers, a double given when the throw went elsewhere, no save for a reliever who gets the last outs of a small lead, throws to first, pitchers with their own mix of pitches.

- **Done when:** Each has a scene, and 18.12's ranges still hold.
- **Depends on:** 18.12, and 23.4 for height

### Story 18.20: Home runs taken away at the wall

Outfielders in the new engine run to the fence and leap for a ball that would clear it.

- **Done when:** They leap only for balls they can't catch standing, runners are ready for either result, and the finished play says so, for the play-by-play and 3D.
- **Pull request:** [#441](https://github.com/maniator/blipit-legends/pull/441)

### Story 18.21: Checked swings, foul tips and kinds of fouls

The owner asked on 2026-12-22. The new engine records no checked swings or foul tips, and most fouls are only "a foul".

- **Done when:** A batter can start a swing and hold up, and the umpire rules on it. A foul tip the catcher holds is a strike and the ball stays live. Every foul says what kind it was and where it went. How often each happens is measured against major league seasons, and strikeouts and walks stay in range. Saves made earlier still open, and a batter told to take never swings.

### Story 18.22: The owner watches a full game on the new engine

A link that turns the new engine on for one phone, and one that turns it off, so that it can be judged before anyone else gets it (18.18).

- **Done when:** The owner can play an exhibition game to the end that way, in 3D and Classic, and sees for each pitch what the batter saw, where they aimed, how early or late they were, and what came of it. `?engine=new` and `?engine=today` switch it on and off and leave a clean address. The card never tells more than the picture has shown, and nothing changes for anybody else.
- **Pull request:** [#452](https://github.com/maniator/blipit-legends/pull/452)

### Story 18.23: How hard each pitch was

The owner asked on 2026-12-22 to "also display pitch speeds". The new engine throws every pitch at a speed of its own; today's engine doesn't, and shows none.

- **Done when:** After every pitch its speed and kind, like "94 mph Fastball", stand in the 3D score box and next to the count in Classic and Manager Mode, with the engine's own number and name. In 3D that is from the moment the ball gets to the plate, never with a hint of the outcome. It stays inside the score box on phones, clear of the play. Games on today's engine show nothing.
- **Depends on:** 18.3, 18.4
- **Pull request:** [#471](https://github.com/maniator/blipit-legends/pull/471)

### Story 18.24: Seven kinds of pitches, and speed that comes back off the bat

The owner wanted a faster pitch to come off the bat harder, and more kinds of pitches, close to major league numbers.

- **Done when:** Sinker, cutter and splitter join the four kinds there were. Every pitcher has three to six of them that stay his. The play-by-play, 3D and the announcers' script name them. Older saves still open, and the check against the majors passes.
- **Pull request:** [#502](https://github.com/gumlark/blipit-legends/pull/502)

### Story 18.25: Real rundowns

The owner on 2026-12-22: "Ya a rundown would be cool too." Today a runner who is caught between bases is chased once, with one throw at most.

- **Done when:** A rundown can have several throws back and forth, ends in an out, a safe return or an error, and is about as common as in the majors. The play-by-play and the scorer's numbers name every fielder who threw. 3D draws it as the engine recorded it, with the movement work. 18.12's ranges still hold.
- **Depends on:** 18.7 and 18.12

### Story 18.26: A green light at three balls and no strikes

The owner told a batter to swing at 3-0, and he let the pitch go. It works as written, but surprises. In `packages/engine/src/brains/plate.ts` the sign only makes him readier to swing at a good pitch: by the formula about 9 in 10 down the middle, half of them three quarters of the way to the edge, and 2 in 10 on the edge.

- **The owner chose on 2026-12-29:** the sign keeps its meaning and is called "Green light", as in a real dugout. The batter swings if it's his pitch, and may still take a strike. A short explanation says so.
- **Done when:** The button and the batter agree, a test plays 1,000 such pitches in each part of the zone, and the manager is told when the batter lets one go on purpose. Walks and strikeouts stay in the ranges of 18.12.

### Story 18.27: Replay the plays the owner reported on December 27

Three reports from the owner's own games were never replayed. A test with a made-up play ([#622](https://github.com/gumlark/blipit-legends/pull/622)) is no proof for them.

1. Seed `1ye35ly`: the runner on first stayed there on an error with two outs.
2. The same game: the right fielder held the ball while a run scored. Since 3.1.0, outfielders throw while they move.
3. A double when the center fielder just missed the ball. No seed was sent.

- **Done when:** The first two are replayed with the owner's team file, on the version they were played on and on `master`, and what happened is written down: the engine's record and the picture apart. What is still wrong gets a fix and a test. The third is searched for in many games, and either found or closed with the reason.
- **Results on 2026-12-29 (938e34eb9):** 1. The engine put the batter on second. The play-by-play only says "The batter is safe", which leaves out the extra base. 2. The right fielder held the ball for 2.12 s, now 1.62 s, and the run scores either way. 3. A near miss by the center fielder is the likely cause. It is not proven, since there is no seed.

### Story 18.28: Study five big-league seasons, with video

Asked for by the owner on 2026-12-29. The numbers of 2022 to 2026 are in ([five seasons of baseball](../../docs/mlb-balance-followup.md)): our games have too many double plays and one-run finishes, and too few wins by five or more. Numbers don't show why. This story watches real plays and ours side by side, with the [video review skill](../../.agents/skills/blipit-video-review/SKILL.md). It replaces pull request [#613](https://github.com/gumlark/blipit-legends/pull/613), whose script and tests are on `master`.

- **Look at:** double plays and the turn at second, runners who try for an extra base, and the last innings of close games and of one-sided ones, in all five seasons.
- **Done when:** Each difference has real footage with its source and date, our own play with its seed and version, what was seen in both, and how sure we are. Footage is used only as its license or terms allow. Where no usable footage exists for a season, the report says so. The findings name what 18.12 should change, and nothing in the game changes here.
- **Order:** After 18.27 and 18.26. It starts no balance runs.

### Story 18.29: The catcher asks the base umpire about a checked swing

Asked for by the owner on 2026-12-29, as a follow-up to 18.21. In the major leagues, the catcher or the manager may ask the plate umpire to check with a base umpire when a checked swing was called a ball, and the base umpire's answer counts.

- **Done when:** When the plate umpire calls a ball on a checked swing, the catcher can ask. The first-base umpire answers for a right-handed batter and the third-base umpire for a left-handed one. The answer decides the pitch, including strike three and what runners did meanwhile. The record says who asked, whom, and what was answered. Only a ball can be asked about, never a strike. The share of strikes barely changes, measured before and after. Earlier saves still open.
- **Picture:** The catcher points, the umpire signals safe or out, and the count waits for it. Owner: Make 3D players move naturally.
- **Sound:** The announcers have lines for the question and for both answers. Owner: Improve sound and announcers.
- **Order:** After 18.21 and 18.7.

### Story 18.30: Wind and temperature change during a game

Approved by the owner on 2026-12-29. Today a game keeps the weather of its first pitch.

- **Done when:** The wind and the temperature shift slowly during a game, worked out from its seed, so the same game always has the same weather. A pitch or hit uses the weather of its own moment, and the record keeps it. The booth, the stats and the 3D picture (13.26) show the current weather. Runs and home runs per game stay within the current targets, measured over 10,000 games. Earlier saves still open and finish with their old weather.
- **Order:** After 18.7. **Owner:** Switch to the new engine.

### Story 18.31: A rain delay with the tarp

Approved by the owner on 2026-12-29. A delay grows out of the light rain in 18.32, so that story comes first.

- **Done when:** When the rain gets heavy or the field too wet, the umpires stop play. The game always goes on later, with the same count, outs and runners, and is finished. Delays are about as common as in the big leagues, with the source noted. The player can skip the delay, keep watching or listening, change pitchers when play goes on, or leave and come back. A long delay tires the pitcher. A watching player never waits longer than a short scene. Skipped and simulated league games have delays too and don't get stuck, and the schedule doesn't change. Earlier saves still open.
- **Picture:** Heavy rain, umbrellas, the crew (13.24) rolling out the tarp and taking it off. The owner added that the tarp's color can vary: each home park has its own, from the team's colors or a plain white, blue or green, and it is the same every time that team plays at home.
- **Sound:** Rain, thunder far away, and lines for the announcers. Owner: Improve sound and announcers.
- **Order:** After 18.32, engine first, then picture and sound. **Owner:** Switch to the new engine.

### Story 18.32: Light rain that a game plays through

The owner asked on 2026-12-29 whether games go on in light rain, and what it does to the ball. They approved it the same day as the first rain story.

- **Done when:** Some games have light rain, and play goes on. The field gets wetter inning by inning, building on the damp field that the physics already has. A wet ball is a little harder to grip: slightly less spin and control, and a few more walks, wild pitches, drops and bad throws. It stays small, because the umpire hands out dry balls. A damp ball comes off the bat a little slower and carries less. Grounders skid on wet grass at first and slow down as it soaks. Players start and turn slower and slide farther. Each size has a public source or is marked as an estimate. Over 10,000 games, all totals stay within the current targets, and rainy games differ from dry ones only as much as planned. The same seed always gives the same rain. Earlier saves still open.
- **Picture:** Light rain, a wet field (13.26) and a gray sky.
- **Order:** After 18.30, before 18.31. **Owner:** Switch to the new engine.

### Story 18.33: The umpires can call a rainy game early

Approved by the owner on 2026-12-29.

- **Done when:** If the rain doesn't stop, the umpires can make a game final once five innings are played and a team leads, or four and a half if the home team leads. Otherwise the game goes on after the delay. The umpires decide, never the player. Playoff games are always finished. The box score, standings, career stats, announcers and highlights treat the game as final and say that it was shortened.
- **Order:** After 18.31. **Owner:** Switch to the new engine, with Improve leagues, stats and saves for the league side.

### Story 18.34: See a pitcher's pitches, and roll them again

Approved by the owner on 2026-12-29, who said that "certain pitchers can't do certain things". Five BMAD roles agreed on this first step. Today every pitcher throws three to six of seven pitches (18.24), but the set follows from his name (`packages/engine/src/people/arsenal.ts`). So a new name silently gives him other pitches, nothing is stored, and no screen shows them.

- **Done when:** Each pitcher's pitches, and how often he throws each, are stored with him. Every existing pitcher keeps exactly what he has, and games with the same seed give the same results as before, checked over whole games. A new name, an export, an import and a backup don't change them. The team editor shows them in plain words, each with a short explanation, and so does the player's page. You can roll the dice for a new set until the team is saved. Then it is locked like the main ratings. The set always has three to six pitches, with at least one fastball, sinker or cutter. Each game and league keeps the set that it started with. Teams from before this, and imported ones without a stored set, get the one from their name.
- **Leave room for:** the arm slot of 21.35 and the quality in 18.35, so that saved players need only one migration.
- **Order:** After 18.7. **Owner:** Switch to the new engine, with Let players customize faces and beards for the editor.

### Story 18.35: A best pitch, and picking pitches by hand

Approved by the owner on 2026-12-29 as the second step, soon after 18.34. Without it, rolling again may feel as if it doesn't matter, because all of a pitcher's pitches are equally good.

- **Done when:** Each pitcher has one best pitch, which is a little better than his others. The announcers and the play-by-play can name it when it gets an out. Until the team is saved, you can pick the set and the best pitch by hand, or roll them. Tests over thousands of games find no set that always wins, and a bigger set isn't simply better. Runs, strikeouts and walks per game stay within the current targets. Existing pitchers get a best pitch by a fixed rule only in new games and leagues, so nothing that is under way changes. Earlier saves still open.
- **Order:** After 18.34. Hand-picking waits until the balance is proven. **Owner:** Switch to the new engine, with Let players customize faces and beards for the editor.

### Story 18.36: Try Rapier for moving the ball

Step 4 of the [one-world plan](one-physics-world/brief.md). The owner's direction of 2026-12-29: Rapier decides everything it can, with as few formulas of our own as possible. Today Rapier finds contact with the bat, bodies, gloves and tags, and our own code moves the ball (`ball.ts`, `spinningPath.ts` and `environment.ts` in `packages/engine/src/physics`). This is a trial. It swaps nothing.

- **What is compared:** 1,000 launches from real games, three ways: Rapier moves the ball, with air as one force; Rapier only finds the contact and our formulas answer; today's code. The ground is tried three ways: our two formulas, bounce, friction and damping for each surface, and a small soft patch under the ball.
- **Also tried:** Running ahead for the fielders, whose forecast (`physics/track.ts`) has a roll of its own today. A kickball and a bowling ball, with only their definitions changed (18.39).
- **Done when:** A report gives, for each way: time for a hit and for a skipped game with the pitches and throws counted, whether half the step gives the same answer, the distance from measured real balls, or "unknown" where no measurement exists, and whether the same seed gives the same result in Chromium, Firefox and Safari's engine. The limits are in the [test plan](one-physics-world/test-plan.md). The owner sees the ways side by side in 3D and decides.
- **Result, 2026-12-29:** The owner saw six balls side by side and wants to go on. In a trial with 671 balls, the ball lands within 0.7 m of today's. The usual ground ball stops about 2.5 m shorter, and 5 in 100 at least 18 m shorter, because Rapier lets a ball slide until it grips. Grass and dirt need one property of their own, the speed that yielding ground takes. Soft grass is neither fast nor steady enough to decide a play. The numbers and what is still open are in [#693](https://github.com/gumlark/blipit-legends/pull/693).
- **Depends on:** 18.39 and 18.40. **Owner:** Switch to the new engine

### Story 18.37: Bat meets ball in the shared Rapier world

Step 5 of the [one-world plan](one-physics-world/architecture.md#steps). Today the engine builds small worlds for single moments, such as a tag or a slide, and throws them away.

- **First trial, 2026-12-29:** On 574 solid hits the usual hit is within 0.1 m/s and 0.2 degrees of today's when Rapier starts at the moment of touch. Letting bat and ball run into each other in normal steps loses hits, so the sweep that finds the touch stays ([#712](https://github.com/gumlark/blipit-legends/pull/712)).
- **Done when:** A game has one Rapier world, made when it opens and freed when it closes, that is built again from the engine's numbers and never saved. Bat on ball is found there. Two games at once, such as one that is watched and one that is skipped, don't disturb each other. A turning bat meets the ball at every starting moment, at half the step as well. Over 10,000 games, runs, hits, home runs and extra bases move by no more than was expected. Running games and leagues go on. The picture shows the ball where the engine recorded it, within 2 cm. The old check stays for one release as the way back.
- **Works either way:** Whether Rapier or our formulas move the ball is decided by 18.36 and built in 18.41. This story doesn't wait for a yes there, only for the result.
- **Live with 4.0.0:** Since 2026-12-30.
- **Depends on:** 18.36, 26.1. **Owner:** Switch to the new engine, with Make 3D players move naturally

### Story 18.38: Play skipped games in a web worker

The owner asked on 2026-12-29 whether Rapier's work can move to a worker. Today it can't: the engine and Rapier run on the page itself, and only the made-up voices and a small ticker have workers (checked on PR 677 at `e2f20a766`). A skipped game stops every 30 ms so that the page can go on (`engineAdapter/headless.ts`). The plan is in [docs/wasm-threading.md](../../docs/wasm-threading.md).

- **First:** Two pull requests. One only cuts the engine's ties to React, the database and `localStorage`, with no change in behavior. The other adds the worker with its way back. Skipped and simulated games run whole in one worker, with the engine and Rapier in it. The page keeps the schedule and does all the saving, in today's order.
- **Then:** Several workers share the games of one day, if it is measured to be faster on real phones too. The next day waits, because rest and standings come from the day before.
- **Done when:** The page answers taps and scrolls smoothly while a week or a whole season is played. The same seed gives the same game, stats, standings and champion as without a worker, however many workers there are. A game is saved once, also after a cancel, a crash or a second tab. If a worker can't start, the game is played on the page as today. It works offline and right after an update. Time, memory and slow moments are measured before and after, on a computer, an Android phone and an iPhone.
- **Not part of it:** Games you watch or manage (18.50).
- **Details:** Step 2 of the [one-world plan](one-physics-world/architecture.md#steps).
- **Order:** Can be built now, on top of PR 677, and reaches master after it. It waits for no other step of the plan. **Owner:** Switch to the new engine, with Improve leagues, stats and saves for the saving.
- **Live with 4.0.0:** Since 2026-12-30.

### Story 18.39: One definition for every ball, bat and surface

The owner asked for it on 2026-12-29: another ball should be simple. Today sizes, weights, bounce and friction sit in the code that uses them.

- **Done when:** A ball, a bat, a base, a wall, grass and dirt are each defined once, with their physical values, and any number of them can be made from that, in one world or in several. Bounce and friction of ball and surface are multiplied, and a test fails if a new surface forgets to ask Rapier for that, because Rapier averages them by default. The world, the definitions, the air and the making of bodies sit in a package of their own that knows nothing about baseball, and the rules of the game build on it. It can move to the studio's shared packages later (owner, 2026-12-29); nothing moves now. With the baseball's definition, games come out as before. A kickball or a bowling ball needs only another definition and a 3D model, and no change to the code for bat, walls or ground.
- **To settle in 18.36:** A bounce that gets weaker with speed, which one number can't describe.
- **Since 4.0.0:** Balls, surfaces and walls are definitions ([#717](https://github.com/gumlark/blipit-legends/pull/717)). Whether bats and bases are too, and a test with a second kind of ball, is still to be checked.
- **Depends on:** Nothing unfinished. **Owner:** Switch to the new engine

### Story 18.40: Our own small build of Rapier

Decided by the owner on 2026-12-29. Rapier cuts a ball's spin to an eighth of a turn per step. The Rust engine has a switch for that, and the JavaScript package 0.21.0 doesn't pass it on.

- **Done when:** A script that anybody can repeat builds release 0.21.0 with the switch, with the same deterministic setting as the published package. With the switch off, both give the same bytes. The switch is on for the ball only, because fast turning breaks Rapier's own check for fast contacts for things that aren't round. The app, the worker and the picture use this one build, `@gumlark/blipit-physics` included, and none is shipped twice. The license stays with it, and changed files are marked, as Apache 2.0 asks. Download size and time are written down.
- **Dropped again:** Once the JavaScript package has the switch (18.51 offers it to its makers).
- **Live with 4.0.0:** Since 2026-12-30.
- **Depends on:** Nothing unfinished. **Owner:** Switch to the new engine

### Story 18.41: Rapier moves the ball in games

The step that swaps. The owner saw the trial (18.36) on 2026-12-29 and said to keep it coming. It is built on the branch `next` ([#695](https://github.com/gumlark/blipit-legends/pull/695)), and reaches `master` only when the owner says so.

- **Done when:** Rapier moves pitches, hits and throws, and the formulas it replaces are gone. Fielders and runners judge the ball by the same path, and a new touch changes it for all of them. 10,000 games against the old code show no shift that wasn't expected, before leagues in progress move over. `ENGINE_VERSION` goes up. A skipped game takes no longer than the owner accepted. It is a release of its own, and the old code stays for one release as the way back.
- **Before that:** Wind acts on the ball as today, which the trial left out. The number of steps a second is fixed and part of `ENGINE_VERSION`, because it changes how far a ground ball rolls. How far hard ground balls really roll is checked against more real plays.
- **License:** The built Rapier file ships with its license and with the notices of the other Rust packages inside it.
- **Live with 4.0.0:** Since 2026-12-30.
- **Depends on:** 18.36, 26.1. It comes before 18.37, and whichever is built first makes the world that lasts a game. **Owner:** Switch to the new engine

### Story 18.42: A ball that hits a base

One of three new plays that the owner chose on 2026-12-29. A grounder or a throw meets the bag and changes direction. A batted ball that hits a base is fair.

- **Done when:** It happens as often as in real games, from a source that is named, or within a stated range where no count exists. The ruling and the scoring follow the rule book, and Gil (umpire) has checked them. In 3D the cause can be seen, players react, and the announcers have a line for it. Classic says it too. It can be left out by itself if something is wrong.
- **State:** Batted balls bounce off bases, and off the mound as a hill ([#733](https://github.com/gumlark/blipit-legends/pull/733)), in [#729](https://github.com/gumlark/blipit-legends/pull/729), reviewed. Throws and dropped balls bounce off them too in [#784](https://github.com/gumlark/blipit-legends/pull/784). The announcers' line and the count against real games are still to come.
- **Live with 4.0.0:** Since 2026-12-30.
- **Depends on:** 18.41. A release of its own. **Owner:** Switch to the new engine, with Make 3D players move naturally and Improve sound and announcers

### Story 18.43: A comebacker off the pitcher

One of three new plays that the owner chose on 2026-12-29. A hard hit through the middle strikes the pitcher and bounces to somebody else, or stays there. Nobody gets hurt in the first version.

- **Done when:** It happens as often as in real games, from a source that is named, or within a stated range where no count exists. The ruling and the scoring follow the rule book, and Gil (umpire) has checked them. In 3D the cause can be seen, players react, and the announcers have a line for it. Classic says it too. It can be left out by itself if something is wrong.
- **Live with 4.0.0:** [#756](https://github.com/gumlark/blipit-legends/pull/756). Still to come: the announcers' line.
- **Depends on:** 18.46 for the pitcher's body and glove, and after 18.42. A release of its own. **Owner:** Switch to the new engine, with Make 3D players move naturally and Improve sound and announcers

### Story 18.44: A throw that hits a runner

One of three new plays that the owner chose on 2026-12-29. A throw strikes a runner and rolls away. The umpires decide whether the runner got in its way on purpose.

- **Done when:** It happens as often as in real games, from a source that is named, or within a stated range where no count exists. The ruling and the scoring follow the rule book, and Gil (umpire) has checked them. In 3D the cause can be seen, players react, and the announcers have a line for it. Classic says it too. It can be left out by itself if something is wrong.
- **State:** [#804](https://github.com/gumlark/blipit-legends/pull/804), on top of [#784](https://github.com/gumlark/blipit-legends/pull/784). Fielders look for a clear lane, throw half a meter past a runner, or step aside for up to 0.4 seconds. Without that, a runner was hit in every seventh game. With it, 9 were hit in 363 games. He is not out, the ball stays live, and it is the thrower's error if somebody gets a base for it. The announcers' line is still to come.
- **Live with 4.0.0:** Since 2026-12-30.
- **Depends on:** 18.46 for the runner's body, and after 18.43. A release of its own. **Owner:** Switch to the new engine, with Make 3D players move naturally and Improve sound and announcers

### Story 18.45: Walls, fences and the net in the shared world

Step 6 of the [one-world plan](one-physics-world/architecture.md#steps), moved up: the owner wants it as part of the work right after Rapier's ball (2026-12-29).

- **Everything the ball can hit:** The outfield wall and the foul poles, the fences along the sides and at the back, the backstop, and the net. Padding, corners, rails and poles each have their own bounce.
- **The net:** It is high, starts behind home plate and reaches past the far end of both dugouts, as in the big leagues. It is soft: it gives when a ball hits it, takes the speed, and the ball usually drops down along it.
- **Two parts for the net:** The world that decides plays uses a simple shape that takes the ball's speed and gives the same answer every time. A formula draws the net as it bulges and swings back. A soft body in Rapier takes its place in 18.60.
- **Foul poles of steel:** Each is a solid pole with its screen, as high as the drawn one. A ball that hits it rings and jumps off hard. In the air it is a home run, wherever it goes from there. After a bounce it is two bases. Practice counts it the same way.
- **State:** The shapes of everything in the park that a ball can hit are in [#721](https://github.com/gumlark/blipit-legends/pull/721), on `next` with batch 3. A park can describe its own walls, dugouts, poles and net since [#815](https://github.com/gumlark/blipit-legends/pull/815). The picture follows in 13.58.
- **Done when:** The wall or net that is drawn, the one that the ball meets and the one that a fielder plans for have one shape. A ball in the air that hits the pole or its screen is a home run, in games and in practice, and the steel can be heard. No ball goes through at any speed that a game can reach. A ball off the backstop or the net comes back as far as in real games, from a source that is named, or within a stated range. The rulings on balls that touch the net or a fence are right, and Gil (umpire) has checked them. A foul ball over the net still reaches the fans. The net spoils no camera and no seat, on a phone too. A game has the same events with the soft picture on and off. Extra bases, wild pitches and passed balls stay in balance over 10,000 games. The old check stays for one release.
- **Live with 4.0.0:** Since 2026-12-30.
- **Depends on:** 18.41, 18.39, and 13.51 for the net's picture. **Owner:** Switch to the new engine, with Make the 3D picture look real

### Story 18.46: Mitts, tags, slides and bodies in the shared world

Step 7 of the [one-world plan](one-physics-world/architecture.md#steps), one kind of contact in each release.

- **Done when:** Catches, tags, slides and bodies are found in the same world as the ball, and the small worlds for single moments are gone. What is recorded and what is seen agree within 2 cm over three whole games. Catches, tags, errors and stolen bases stay in balance over 10,000 games. Each old check stays for one release.
- **Every kind of catch:** The leather, the hand that closes and the ball's speed decide each of these, and no chance is drawn for any of them:
  - Throws to a base and dives, in [#731](https://github.com/gumlark/blipit-legends/pull/731) for `next`.
  - Flies and line drives, also on the run and at the pitcher, in [#737](https://github.com/gumlark/blipit-legends/pull/737).
  - Still to come: ground balls, also on a bad hop and backhanded. A throw in the dirt that the first baseman scoops. A leap at the wall, and a ball that sticks in the tip of the glove.
  - The catcher's blocks in the dirt, in [#797](https://github.com/gumlark/blipit-legends/pull/797), and slides into the real base, in [#806](https://github.com/gumlark/blipit-legends/pull/806).
  - A dropped ball bounces out through the opening of the glove, in [#811](https://github.com/gumlark/blipit-legends/pull/811).
  - A line drive back at the pitcher, in draft [#838](https://github.com/gumlark/blipit-legends/pull/838). The owner on 2026-12-30: the liner into the pitcher's glove didn't look natural, and after three tries the movement still looked weird. The movement made anew after that "does look much better". It comes after batch 6.
  - A hard ball drives any fielder's glove back, and elbow and forearm turn the glove to the ball instead of a wrist that folds back, in [#849](https://github.com/gumlark/blipit-legends/pull/849) and [#862](https://github.com/gumlark/blipit-legends/pull/862), in batch 6 ([#858](https://github.com/gumlark/blipit-legends/pull/858)).
  - Still to come: every pitch that the catcher takes, with foul tips and balls that get away from him. A ball taken with the bare hand. A ball that a tag or a collision knocks out of the glove.
  - Relays, pickoffs, the lob back to the pitcher and warm-ups use the same glove, so that all of them look alike.
- **In the picture:** The glove shuts around the ball and stays shut until the bare hand takes it out, in [#738](https://github.com/gumlark/blipit-legends/pull/738).
- **Order:** Together with the bat (18.37), after the walls. The owner asked for bats and gloves next on 2026-12-29.
- **Live with 4.0.0:** Every kind named with a number above, but for the liner back at the pitcher, which follows in [#902](https://github.com/gumlark/blipit-legends/pull/902). So does a foul tip that isn't held: it pops out of the mitt and falls, in [#916](https://github.com/gumlark/blipit-legends/pull/916). The owner on 2026-12-30: the liner "still seems eh, but let's ship it for now", and the catch itself seems unnatural. A second pass compares it with how real pitchers snag liners.
- **Depends on:** 18.45, 18.37. **Owner:** Switch to the new engine, with Make 3D players move naturally

### Story 18.47: Players, umpires and coaches as Rapier characters

**January 1.** [#860](https://github.com/gumlark/blipit-legends/pull/860) brought the first shared body measurements, movement, contact and recovery to `next`. [#1000 carries the remaining work](one-physics-world/solid-players-follow-up.md), including both phone reports. Check segment mass, joint frames, torque and speed across builds. Keep bracing distinct from powered motion. Require owner review of synchronized running, stopping and collision comparisons and verify phone performance. The same owner takes [18.68](#story-1868-batters-swing-with-their-own-strength) in #880. [18.12](#story-1812-tune-the-whole-engine-to-mlb-averages) can proceed in parallel. Final calibration, reserved validation and merge remain on hold.

The owner's wish of 2026-12-29. Rapier's character controller moves one body at a time, stops it at things and lets it slide along them. It moves no arms or legs.

- **Firm inside, soft outside:** The owner on 2026-12-30: "The bodies need to be rigid inside with soft outside", and weight and frame should change how a player runs, and be seen. Bones and muscle are the firm inside, made from his own height, weight and build. It decides where he stands and what he can't go through. A layer over it gives in at a touch, by a size that is measured or named, and springs back. The drawn body is the same one: what is wide in the picture is wide in the world. How that layer moves by itself is 18.66, how weight changes his running is 18.71.
- **Players do touch, as in the majors:** Today they never run into each other. Two fielders after one ball, a runner and a fielder on the base path, and a play at the plate can end in a bump, as rarely as in real games. Weight and speed decide who gives how much. Nobody is badly hurt.
- **An umpire rules on it:** Obstruction by a fielder without the ball, interference by a runner, and the rule for collisions at the plate. Gil (umpire) checks each. A call shows on screen, is heard, and is told in Classic too.
- **First a trial:** Everybody on the field in a skipped game, and what that costs. Whether it can replace today's rule that keeps players from going through each other. Two people who run at each other still overlapped in a first test, unless the world was stepped between the two moves.
- **To work out with it:** Who gives way, a collision on purpose, a slide into a base and a climb at the wall. Those stay decisions of the game.
- **Done when:** The trial's numbers are written down, and how often players touch in the majors, from a source that is named or within a stated range. The owner has seen a clip with a light and a heavy player and said yes or no. If yes, contact and its calls come about as often as that, nobody goes through a person, a wall, a rail or a mat in whole games, and the time of a skipped game stays within the limit of 18.36.
- **State:** Draft [#860](https://github.com/gumlark/blipit-legends/pull/860), together with 18.71. The first count, in 20 games: a runner goes through a fielder about 78 times a game, nearly always at a base, because whoever covers it stands in the middle of the runner's path.
- **Depends on:** 18.46. **Owner:** Switch to the new engine, with Make 3D players move naturally

### Story 18.48: Research: jointed players that follow our movements

A question, not a promise. The owner asked for it on 2026-12-29: bodies made of joints with limits and motors, which follow today's movements.

- **Clothing belongs to it:** A jersey and trousers rest on simple bone and muscle shapes made from the player's own size, instead of on guessed distances. One player first, because of phones. The owner added in the evening that clothes can decide a play, such as a pitch that touches the jersey, so worn clothes belong to the world that decides (18.52).
- **Done when:** Runners and fielders are shown next to today's. A short report says whether it looks at least as natural, what it costs with everybody on the field, whether it is stable at 50 steps a second, whether skipped games need it, and whether it is equal on every device. An earlier measurement: 13 such bodies took about 0.3 s for a play of 6 seconds, far too much for skipped games.
- **What it no longer has to answer:** The batter's swing by forces is a story of its own (18.68). What is learned there answers most of this one, so it comes later.
- **Depends on:** 18.36, 18.68. **Owner:** Make 3D players move naturally, with Switch to the new engine

### Story 18.49: Balls that hit helmets, masks and faces

The owner's wish of 2026-12-29: balls can hit heads, helmets, masks and faces too. There is no blood and no serious injury.

- **What can happen:** A foul tip off the catcher's or the umpire's mask, a pitch or a throw off a helmet, a hit that strikes a player in the face or on the head. A helmet, a mask and a face each have their own shape and bounce.
- **How it looks:** The player flinches, shakes it off or goes down on a knee, and somebody comes to look. A helmet or mask can be knocked loose (18.63). He then plays on.
- **Who decides:** Rapier says what the ball touched and where it goes. The engine keeps the rules: a pitch that hits the batter's helmet is a hit by pitch, a ball off a runner or an umpire has its own ruling, and Gil (umpire) has checked each.
- **Done when:** It happens as often as in real games, from a source that is named, or within a stated range where no count exists. In 3D the cause can be seen, and the ball never goes through a helmet, a mask or a face. The announcers sound concerned and never make fun of it. Classic says it too. No player is out of the game because of it.
- **State:** Fouls off the catcher's and the umpire's masks are in [#729](https://github.com/gumlark/blipit-legends/pull/729), reviewed. The reaction, and the pitcher's body, are in [#720](https://github.com/gumlark/blipit-legends/pull/720).
- **Still wrong:** A foul off the catcher's mask may still be caught by the rules. Today it is dead at once. Off the umpire's mask that is right.
- **Later, with a yes of its own:** Injuries that keep a player out.
- **Depends on:** 18.46, after 18.43. A release of its own. **Owner:** Switch to the new engine, with Make 3D players move naturally and Improve sound and announcers

### Story 18.50: Work out watched and managed games in the worker

The owner asked on 2026-12-29 how a live game can use the worker of the skipped games (18.38), and pointed out that the next play can't be worked out ahead when somebody manages or bats.

- **Measured on 2026-12-30:** When a live game hitches, the larger part is planning the 3D picture of a play, not the engine. On one computer the planning takes 40 ms in a typical play and 86 ms in the worst, and 164 and 436 ms at a quarter of the speed. The engine takes 8 to 13 ms a pitch. Looking for the ball in the pitcher's glove is a third of the planning.
- **In this order:**
  1. Plan each play's picture in a worker, while the picture on the screen keeps moving. The way it works today stays as the fallback.
  2. Make that planning cheaper, starting with the ball in the pitcher's glove.
  3. The engine's own step beside the page, a person's swing included.
- **Pull requests:** [#909](https://github.com/gumlark/blipit-legends/pull/909) plans each play's picture beside the page, and [#911](https://github.com/gumlark/blipit-legends/pull/911) works out the next pitch ahead, both in [#902](https://github.com/gumlark/blipit-legends/pull/902)
- **How the third step works:** The worker holds the running game. The page asks for the next step and shows it. The page keeps the picture, the saving and the buttons.
- **Never ahead of a person:** In a managed game, nothing is worked out past the next question to the manager. A play is worked out after the answer, never before and then thrown away, so nothing that hasn't happened can leak or be lost. A game that is only watched may be one step ahead.
- **A person's swing, planned in from the start:** Batting in a game (27.1, 27.4) is built on this worker, so the messages between page and worker have a place for a swing and for a pitch that is still in the air. The page notes the time of the tap itself, so a busy page or a slow message never makes a swing late. The worker works out what the bat did with it.
- **After that, practice:** Batting practice, and pitching practice later (27.15), use the same worker, so there is one of it. Practice moves over only if the time from the tap to the hit is measured to be no longer than today, on a phone too. Otherwise the moment of contact stays on the page there.
- **Why now:** The owner on 2026-12-30: a live game that is smoother and not janky is a first priority, with the other follow-ups after 4.0.0. The page then only draws and takes taps, and the math runs beside it.
- **Still to measure:** The same numbers on an Android phone and an iPhone, and all of them again after each step. The other causes of hitches are 15.16.
- **Done when:** Each step can go out without the next, and practice doesn't hold up the others. The picture of a play is the same whether the worker or the page planned it. The same seed and the same choices give the same game with and without the worker. Manager Mode keeps all it can do: every question comes in time and every answer counts. Speed changes, pausing, leaving the page, a second tab, saving and reopening work as before. Only what the page needs is sent, since the whole state of a game is about 700 KB. If the worker fails in the middle of a game, the page goes on from the last step without losing a pitch. It works offline and right after an update.
- **Depends on:** 18.38, 18.41. **Owner:** Switch to the new engine

### Story 18.51: Offer our Rapier change to its makers

The owner on 2026-12-29 asked whether our change to Rapier (18.40) should go to its makers. If they take it, we no longer need a build of our own.

- **Found so far:** The JavaScript package doesn't have it, and nobody has asked for it there. Its makers take code written with AI if a person has checked it.
- **Done when:** The smallest general change is written with a test that passes in their package, and a short description that stands on its own. It says nothing about our plans. The owner has read the exact text and said yes before anything is opened outside our repositories. Their answer is written here. Once a published package has the switch, our own build goes, with a check that games stay the same.
- **State:** Open at Rapier as [pull request 1123](https://github.com/dimforge/rapier/pull/1123). Now it is up to its makers.
- **Depends on:** 18.40. **Owner:** Switch to the new engine

### Story 18.52: One stadium world for everything, hair and flags included

The owner on 2026-12-29, evening: a person and their hair shouldn't live in two worlds. So the game has one Rapier world, with ball, bat, gloves, players, their clothes, park, hair, flags and nets. This replaces the picture's own world.

- **Done when:** Watched games and batting practice have one world, and the small ones for single moments are gone. Hair and flags are pushed by players, ball and wind and never push back. The same game ends the same with hair and flags, without them, and skipped, compared over many games on several devices, to the last digit of the ball's path. Leaving out hair on a weak phone changes nothing in the game. Clothes that a player wears can decide a play: a pitch or a tag that touches the jersey counts. So they are in skipped games too, in a form that gives the same answer every time.
- **First a trial:** The same games with everything in one world and with the picture apart, for results and speed, with the full park and all players. A split comes back only if the trial shows that one world can't do this, and only with the owner's yes.
- **Clothes:** They follow once 18.48 has shown how, and the rest doesn't wait for them.
- **Depends on:** 13.51, 18.45, 18.46. **Owner:** Switch to the new engine

### Story 18.53: A park that keeps what happens to it for the whole game

The owner on 2026-12-29: the world should stay during a game, because divots can be made in the ground and other things can change.

- **Done when:** Divots, scuffed and dug-up dirt, wet ground and a base knocked out of place last for the rest of the game. They are saved with it, are the same after reopening and in a skipped game, and a ball that meets them bounces accordingly. The picture shows each one where the ball feels it, so that a bad hop has a cause one can see. The grounds crew drags the dirt smooth and puts a base back (13.24). Hits, errors and double plays stay in balance over 10,000 games.
- **Open:** Whether one Rapier world lives for the whole game, or is made new for each play with all these changes put in. The first is what the owner expects. The second makes it easier for a reopened game to go on exactly the same. The player sees no difference. The owner hasn't answered this yet.
- **Next to it:** 13.53 has the look of dirt that flies.
- **Depends on:** 18.41, 18.42, 13.24. **Owner:** Switch to the new engine, with the grounds crew's owner for the ground

### Story 18.54: One weather for the whole stadium world

The owner on 2026-12-29: the same wind, rain, snow, sleet, hail, tornado and so on should affect the entire physics world.

- **Done when:** There is one weather for each moment of a game, and everything in the world reads it: ball, hair, clothes, flags, net, dust and ground. No part has a wind or rain of its own, and a test finds one that does. A gust that carries a fly ball also lifts the flag and the hair at that moment. Wet or snowy ground changes grip and bounce, dries or gets worse, and belongs to what lasts for the whole game (18.53). The weather follows from the game's seed, so the same game has the same weather watched, skipped and reopened. A new kind of weather needs only another definition: what it does to the air, the ground and a wet ball.
- **Uses what is there:** Wind and temperature that change (18.30), light rain (18.32), and a sky, ground and flags that match (13.26). Snow and sleet are 18.55, hail, lightning and tornadoes 18.56.
- **Depends on:** 18.30, 18.52, 18.53. **Owner:** Switch to the new engine, with Make the 3D sky match the weather for the picture

### Story 18.55: Snow and sleet

Named by the owner on 2026-12-29 as weather that should act on the whole world. None of our weather stories had them.

- **Done when:** On rare cold days early or late in a season it snows or sleets, only where the park and the date make it believable. Flakes and sleet move in the game's own wind. Snow that stays on the ground slows a rolling ball and dampens its bounce, and players slip a little sooner. A cold ball carries less. As in real baseball, a light flurry is played through, and the umpires stop play when it covers the field or nobody can see the ball. The delay, the end of the game and a postponement work as with rain (18.31, 18.33, 19.45). The grounds crew clears the field. Each size has a public source or is marked as an estimate.
- **Depends on:** 18.54, 18.31. **Owner:** Switch to the new engine, then the picture and sound threads

### Story 18.56: Hail, lightning and tornadoes stop the game

Hail and tornadoes were named by the owner on 2026-12-29. Lightning is our addition, because it is the usual reason to stop at once.

- **Done when:** In these the game isn't played on. As in real baseball, the umpires stop play and everybody leaves the field, and the game goes on, ends early or is postponed by the same rules as with rain (18.31, 18.33, 19.45). Before that, the storm acts on the whole world: gusts on the ball, flags, net and clothes, and hailstones that bounce off ground, seats and roofs. Hail that lies on the grass is cleared before play goes on. A tornado is very rare and stays far away: a dark sky, a siren, the warning from the announcers, and the stands empty. Nobody gets hurt and no park is destroyed. A watching player can skip the wait. How often each happens, and how a real park handles it, has a public source.
- **Settled by us, for the owner to change:** The tornado stays far away, and nobody gets hurt.
- **Depends on:** 18.54, 18.31. **Owner:** Switch to the new engine, then the picture and sound threads

### Story 18.57: The hand makes the pitch

The owner on 2026-12-29: the grip and the angle of the throw should spin the ball appropriately. Today speed, spin and release point come from measured averages for each kind of pitch, and the hand is moved to where the ball starts.

Later that evening the owner widened it: the pitcher should push for real, with proper math, and every pitch should be made up as little as possible.

- **The pitcher throws for real:** His whole body has masses and joints with torques. Legs, hips and shoulder bring the hand up to speed, and the fingers press on the ball with real force. The recorded movements are only what the body aims for. Speed and spin are whatever the ball has when it leaves the fingers: they are never chosen first, and no luck is added to them.
- **Good and bad pitches have a cause:** A bad grip, a tired arm or a body that repeats its movement less exactly makes a worse pitch. Ratings decide how strong and how exact a pitcher is.
- **Done when:** Speed, direction and spin follow from the body, the grip, the arm's angle, the wrist, the path of the fingers and the speed of the hand, and the ball's break follows from its spin in the air. The hand that is drawn could really throw that pitch: ball and hand don't jump at release, for all seven pitches, lefties and righties, and different arm angles. The measured averages stay as the check: over thousands of pitches, speed, spin and break of each kind stay close to real ones, and so do strikeouts, walks and runs. A game with the same seed has the same pitches watched and skipped. It works in games and in batting practice.
- **Shape of the model:** The grip comes in as places of the fingers on the ball, not as one of seven names, so that a grip of a player's own (27.29) works too. The arm can later be driven by a swipe (27.15).
- **First, only the picture:** [#732](https://github.com/gumlark/blipit-legends/pull/732) makes the drawn hand carry the ball through the release and changes no result. Measured before it, the hand stood still as the ball left it, and about half the arms were too short for the recorded release point.
- **Then a plan and a trial:** The plan goes into the [one-world folder](one-physics-world/brief.md) and is reviewed before anything is built. The trial has very different pitchers. It shows what a body and fingers in Rapier cost in a skipped game, and that the pitches come out like real ones.
- **Uses what is there:** The grips and seams of 12.29, each pitcher's form (12.30) and his pitches (18.24).
- **Plan:** [The real throw](one-physics-world/the-throw.md), with the trial's numbers, comes with [#755](https://github.com/gumlark/blipit-legends/pull/755). A fastball of 91 mph and a curveball of 79 mph came out of forces alone. Working out one pitch takes about half a second, so each arm slot and pitch is worked out once and shipped as numbers.
- **State:** Batting practice throws both ([#782](https://github.com/gumlark/blipit-legends/pull/782), [#800](https://github.com/gumlark/blipit-legends/pull/800)), on `next`. Overhand, three-quarter, sidearm and submarine at big league speed are in [#814](https://github.com/gumlark/blipit-legends/pull/814), on `next` with batch 4 too. Left, in this order:
  - The other pitches, and 20 different bodies against the full throw.
  - The slider and the curveball spin about 10% too little: 2,199 against 2,411 turns a minute, and 2,270 against 2,531, at the usual arm angle in 4.0.0. The other five are within 2%. The owner wants them right, from the throw itself and never by adding spin (2026-12-30).
  - The overhand fastball loads the elbow more than the strongest pitchers measured.
  - Each pitcher keeps his own delivery: the throws are learned along the first recorded one too, not only along one form for each arm slot.
  - The games: done with 4.0.0, in [#867](https://github.com/gumlark/blipit-legends/pull/867).
  - All 28 throws learned again within what real joints can do, with spin close to the majors': done with 4.0.0, in [#869](https://github.com/gumlark/blipit-legends/pull/869), with mended idle fingers in [#887](https://github.com/gumlark/blipit-legends/pull/887). The first ones bent the wrist up to five times as far as a real one goes.
  - Pitches of one arm slot should leave the hand close together. From the side and from below they are up to half a meter apart in height, so a hitter could tell them apart.
- **Open P1 investigation (December 31, 2026).** The pitching arm snaps forward as the ball leaves the hand in 4.4.0. [Reproduce the release and compare the two delivery paths](one-physics-world/the-throw.md#investigate-the-snap-at-pitch-release) before changing the motion. Keep the ball on the fingers until release and preserve the pitch in games, practice and replays.
- **Left out on purpose, for later:** The ring finger is placed beside the ball and doesn't press on it, and the elbow is bent more at release than a real one. Both are 18.73.
- **The hand in the glove:** Before a throw the pitcher's bare hand goes into the glove through its opening and stays out of the leather, in [#846](https://github.com/gumlark/blipit-legends/pull/846), on `next` with batch 5 ([#834](https://github.com/gumlark/blipit-legends/pull/834)). The owner saw it go through on 2026-12-30.
- **Depends on:** 18.41. **Owner:** Plan live pitching and swinging, with Switch to the new engine for its place in the engine

### Story 18.58: One hand for pitches, throws, the bat and the glove

The owner on 2026-12-29: the hand has a palm and fingers of its own, and that also decides how tight or loose a batter holds the bat, how a fielder throws to another, and how he closes his glove and reacts to a catch.

- **Done when:** There is one hand with a palm, a thumb and four jointed fingers, made once and used by every player everywhere: the grip of a pitch, a fielder's throw, both hands on the bat, and the hand inside the glove. A loose or tight hold on the bat can be felt in the hit as far as real measurements support it. A fielder's throw starts from this hand too, and the throw itself is 18.62. The glove closes around the ball, and a glove that closes late or badly can drop it. The hand that is drawn is the hand that decides.
- **Skill decides:** How well a hand does its job follows from the player's ratings, so a good fielder closes his glove in time more often. Hits, errors and throws stay in balance over 10,000 games.
- **Same game everywhere:** A skipped game ends the same as a watched one. If jointed fingers cost too much for skipped games, a simpler rule decides in both, and the fingers show it.
- **In steps:** The pitch first, with 18.57. Then the fielder's throw with 18.62, the grip on the bat with 18.37, and the glove with 18.46. Those stories don't wait for the hand.
- **Depends on:** 18.57. **Owner:** Make 3D players move naturally, with Plan live pitching and swinging for the pitch and Switch to the new engine

### Story 18.59: Pitching forms that make the pitch

The owner on 2026-12-29: if the forms have to change for the pitch to be real, change them. They should all be realistic, and don't have to differ as little as today's.

Since 12.30 every pitcher has a form, an arm height and a reach of his own, but the form is only a look. The shape of his pitches is a separate set of traits.

- **Done when:** The form makes the pitch, so a sidearm pitcher's ball runs to the side because of his arm. Forms differ much more: over the top, three-quarter, sidearm and now and then from below, high leg kicks and quick slide steps, big turns and compact ones. Each is a delivery that a real body can do, and each is about as common as in the majors, from a source that is named. A pitcher keeps his form from game to game. His kinds of pitches stay his (18.24, 18.34), and fit his arm. Strikeouts, walks and runs stay in balance over 10,000 games.
- **The owner sees it first:** Different forms side by side, before they go in.
- **Open:** What happens to a pitcher in a league that has begun, if his new form throws his pitches differently.
- **Later:** The slot can be chosen by hand in the team editor (21.35). Everything else about a pitcher's form is chosen in 21.34.
- **Depends on:** 18.57. **Owner:** Plan live pitching and swinging, with Make 3D players move naturally

### Story 18.60: The net as a real soft body

The owner said yes to it on 2026-12-29. With 18.45 a simple shape stops the ball, and a formula of our own draws how the net bends.

- **Done when:** The net behind home plate is a soft body in Rapier, hung from its posts and cables. A ball pushes it in, loses its speed there and drops down along it, and the net swings back. What is seen is what Rapier worked out. A skipped game ends the same as a watched one. If the soft net can't promise that, the simple shape goes on deciding where the ball goes, and the owner gets the numbers. The net is awake only when it is hit. The cage in batting practice works the same way. It keeps the picture smooth on a phone.
- **State:** [#750](https://github.com/gumlark/blipit-legends/pull/750), on `next` with batch 4: the drawn net hangs by the real weight of its cord, and the ball falls as that net lets it go. The simple shape in the engine goes on deciding, as said above.
- **Part of:** the one stadium world (18.52), and the first soft thing in it.
- **Live with 4.0.0:** Since 2026-12-30.
- **Depends on:** 18.45. **Owner:** Make the 3D sky match the weather

### Story 18.61: Gloves that are broken in and really close

The owner on 2026-12-29: a glove should close much more, and be much more pliable, because it is well used. In the game today they all look like new mitts that nobody has broken in. The hand inside should be built like the pitcher's, for all players.

- **Done when:** A glove looks and moves like well-used leather: it hangs a little open, folds at the pocket and the heel, and closes around the ball until the ball is held. It gives as the ball comes in. Fielders wear a fielder's glove, the catcher a round, thick mitt, and the first baseman a long scoop, each with a shape of its own that is drawn as well as hit. The fingers that close it are those of the hand inside. The glove that is drawn is the glove that decides, and no ball or finger goes through the leather. It works for lefties and righties, with every body size, and on a phone.
- **The owner sees it first:** A clip of a catch with each of the three, close up and slowed down.
- **In steps:** First softer leather that closes further, on the gloves of 18.46. Then the shared hand (18.58) moves it from inside. The first step doesn't wait for the second.
- **Uses what is there:** The physical gloves of [#731](https://github.com/gumlark/blipit-legends/pull/731) have the three kinds already. A first baseman's mitt isn't drawn yet.
- **State:** The drawn glove shuts at the catch in [#738](https://github.com/gumlark/blipit-legends/pull/738). Everybody has a broken-in glove that folds shut around the ball, the catcher a padded mitt and the first baseman a long scoop, in [#772](https://github.com/gumlark/blipit-legends/pull/772). Sculpted shapes for both mitts are in [#774](https://github.com/gumlark/blipit-legends/pull/774), on `next` with batch 5 ([#834](https://github.com/gumlark/blipit-legends/pull/834)). Gloves that give with a hard catch ([#849](https://github.com/gumlark/blipit-legends/pull/849), [#862](https://github.com/gumlark/blipit-legends/pull/862)) are in batch 6 ([#858](https://github.com/gumlark/blipit-legends/pull/858)).
- **Live with 4.0.0:** Since 2026-12-30.
- **Depends on:** 18.46. **Owner:** Make 3D players move naturally, with Make the 3D picture look real

### Story 18.62: Fielders throw for real

The owner on 2026-12-29: real throwing from the players, and real catching too. A fielder's throw should be made the way the pitcher's pitch is made in 18.57, instead of getting its speed and its misses from a formula.

- **Done when:** The legs, hips, shoulder, arm and fingers bring the ball up to speed, and speed, direction and spin are whatever it has when it leaves the hand. They are never chosen first, and no luck is added. The ball then flies in the shared world with that spin, and lands in a real glove. What is drawn is the throw that counts, and ball and hand don't jump as they part.
- **Every kind of throw:** across the infield, on the run, sidearm and off balance, a long one from the outfield and its relay, the catcher's to a base on a steal, a pickoff, the short underhand toss of a double play, a rundown, and the easy ones back to the pitcher and in warm-ups. Left-handers and right-handers, every body size and position.
- **A bad throw has a cause:** hurry, feet that aren't set, a poor grip, a long way or a tired arm. Ratings decide how strong and how exact an arm is.
- **The players and the manager still decide:** Where to throw, and whether to throw at all, stays with the fielders' heads and the manager's calls. Physics only decides how it comes out.
- **Checked against real baseball:** Speed by position, the time from catch to release, throwing errors, assists, double plays and stolen bases stay close to real numbers from named sources over 10,000 games. The same game comes out watched and skipped, and the time that a skipped game takes is measured first.
- **The owner sees it first:** Clips of a throw across the infield, one from the outfield and a double play, close up and slowed down.
- **In steps:** The infielder's throw to first as a trial, then the catcher and the outfield, then the short ones. The body, the hand and the release are those of 18.57 and 18.58, and nothing is built twice.
- **Depends on:** 18.57, 18.46. **Owner:** Make 3D players move naturally, with Switch to the new engine and Plan live pitching and swinging

### Story 18.63: Caps, helmets and masks that come off

The owner on 2026-12-29: a cap can fall off a head, and it is a soft body. Somebody has to put it back on. The pitcher and other players take theirs off now and then. The same goes for helmets, and for the catcher's mask on a pop fly. Today nothing ever leaves a head: the catcher chases a pop fly with his mask on.

- **By itself:** A cap flies off in a hard sprint, a dive, a slide or a leap at the wall, and strong wind can take it. A batting helmet comes off on a hard run, a slide or a swing that spins the batter around, and a ball can knock off a helmet or a mask (18.49). It happens because of what the head and the air do, and about as often as in real games. Helmets come off mostly on triples, seldom on doubles and hardly ever on the way to first. No count for the whole league was found, so our own shares are guesses, marked as such and judged by eye. A loose cap or helmet is a player's habit, and he keeps it.
- **By hand:** The catcher throws his mask away from the ball on a pop fly, and gets it back before the next pitch. Pitchers and others lift the cap to wipe the brow or fix their hair, between pitches only. Batters take the helmet off after an out, on the way in and when they celebrate.
- **What it does out there:** A cap is soft: it flutters, folds and lies flat. A helmet and a mask are hard: they bounce, roll and come to rest. All of them are bodies in the shared world, so wind moves a cap and nothing sinks into the ground or goes through a player.
- **A whole head underneath:** The owner added later that evening that whoever has no hat or helmet on must still have the top of his head. Under every cap, helmet and mask there is a closed skull with full hair, for every hairstyle and length, also bald, thinning and gray. No gap or cut edge shows where the cap sat, and the hair is pressed a little flat right after it comes off. The headgear itself is hollow inside, on the ground and in a hand.
- **Back on:** The player, a teammate, a coach or the bat boy picks it up and puts it on properly before the next pitch, with a hand that really holds it. Nobody bats or runs in the next play without a helmet, and nothing stays on the field after the inning.
- **The rules:** A ball that touches a cap or a mask on the ground by accident stays in play. Nobody ever throws his gear at a ball. A runner who loses his helmet runs on. Gil (umpire) checks each of them.
- **Done when:** All of this can be seen in 3D, for left-handers, right-handers and every hairstyle. The hair under a cap that comes off looks right, moves, and fits back under it. The same game comes out watched and skipped, and leaving out what is only for the eye changes nothing in the game. It holds its frame rate on a phone. A test goes through all faces, hairstyles and headgear, and fails if anybody shows an open or missing head.
- **The owner sees it first:** A cap lost on a dive, a helmet lost on a slide, and the catcher's mask on a pop fly, each until it is back on.
- **In steps, each its own pull request:** First, whole heads without a hat ([#802](https://github.com/gumlark/blipit-legends/pull/802)). Then the catcher's mask on a pop fly, his mask after a ball that got away, the runner's helmet, the soft cap that falls and gets picked up, and the cap lifted to wipe the brow. The two kinds of mask (21.27) come last.
- **The first version is for the eye only:** Headgear lands away from the ball, the bat and everybody's feet, so no result and no engine version changes. The same game shows the same hat at the same moment. Without Rapier, or on a slow device, it follows a worked-out path to the same place.
- **After that:** Wind that takes a cap, a ball that knocks off a helmet or a mask (18.49), a ball that touches gear on the ground, and batters who take their helmet off.
- **State:** Whole heads are live with 3.11.0 ([#802](https://github.com/gumlark/blipit-legends/pull/802)). In `master` since 2026-12-30, not released yet, all with [#805](https://github.com/gumlark/blipit-legends/pull/805): the mask on a pop fly, the mask after a pitch that got away ([#808](https://github.com/gumlark/blipit-legends/pull/808)), the runner's helmet ([#809](https://github.com/gumlark/blipit-legends/pull/809)), the soft cap ([#813](https://github.com/gumlark/blipit-legends/pull/813)), how Rapier makes them fall and a hand puts them back on ([#826](https://github.com/gumlark/blipit-legends/pull/826)), and the cap lifted to wipe the brow ([#829](https://github.com/gumlark/blipit-legends/pull/829)). Left is what stands under "After that".
- **Next:** The catcher takes either kind of mask off and puts it on with his hand, and so does the plate umpire, in [#912](https://github.com/gumlark/blipit-legends/pull/912). A ponytail hangs from the head under caps and helmets ([#914](https://github.com/gumlark/blipit-legends/pull/914)), and the batting helmet is as narrow as a real one ([#923](https://github.com/gumlark/blipit-legends/pull/923)).
- **Depends on:** Nothing for the first version. **Uses:** the hair of 13.51 and the hand of 18.58, if they are there by then, and 18.49 for what comes after. **Owner:** Let players customize faces and beards, with Make 3D players move naturally and Switch to the new engine

### Story 18.64: Players only react to what they can see

The owner on 2026-12-29 said yes to using Rapier's rays for what they are meant for: is anything between an eye and the ball? They also asked for sunglasses, and glare for players. Today the engine knows how close the ball is to the sun for batters and fielders, but nothing ever blocks a view, and nobody can protect his eyes.

- **Who sees the ball:** A ray goes from the eyes to the ball, for the batter, the catcher, the fielders and the plate umpire. A player, a wall or the pitcher's own body can be in the way. Whoever sees the ball late reacts late, and whoever loses it for a moment goes on by what he saw last.
- **The sun:** Glare follows the sun of that moment, also in a game that turns into evening, when the sun goes down. In the shade of the stands or of a cap's brim there is less of it. Sunglasses cut it for whoever wears them over his eyes, eye black a little if a source supports it. A fielder shields his eyes with his glove or hand, or flips his glasses down. At night, a ball in the lamps can be hard to see.
- **As small as in real baseball:** Balls lost in the sun are rare. How much each part counts follows a named source or a stated range, and hits, errors and called strikes stay in balance over 10,000 games.
- **Umpires:** A blocked view may only add to the few wrong calls that umpires make already, never come on top of them unseen.
- **Done when:** A fielder behind another one starts late, a catcher in front of the umpire can hide a low pitch, and a fly ball out of the sun is harder without glasses than with them, each with a test. The same game comes out watched and skipped, on every device. The time that the rays cost a skipped game is measured first. It comes with an engine version of its own. The announcers may only say that somebody lost the ball if he did.
- **In 3D:** The player squints or shields his eyes when the engine says that the sun bothers him.
- **Goes with:** 18.30, whose changing weather shares the sun of the moment, and the glasses of 21.28.
- **Depends on:** 18.46. **Owner:** Switch to the new engine

### Story 18.65: Glasses and headbands on the move

The owner on 2026-12-29: also how glasses are worn when they aren't on the face, and they have gravity and can go flying too.

- **Where they sit:** Over the eyes, up on the brim or the crown, backwards on the back of the cap or the neck, or hanging from the collar. Each player has a habit of his own and keeps it.
- **When they move:** Down for the sun and a high fly, up in the shade, at night and in the dugout, and off or up before batting if that is his habit. A hand does it, between pitches or on the way to the ball, never by itself.
- **They can fly off:** Glasses are hard bodies with a weight and a hold that can give way in a dive, a slide, a collision or a sprint. They bounce, lie on the ground and go along when a cap falls off. A headband or bandana is soft and can slip.
- **Afterwards:** The same rules as for caps (18.63). Somebody picks them up before the next pitch, a ball that touches them stays in play, and nothing stays on the field after the inning.
- **Done when:** All of this can be seen in 3D on fielders, batters and catchers, with every cap, hairstyle and beard, and nothing goes through a face, a cap or a hand. Whoever wears his glasses up has no help against glare (18.64). The same game comes out watched and skipped. It holds its frame rate on a phone.
- **How often:** No source was found for how often glasses come off. Our share is a guess, says so, and is judged by eye. The habits of wearing them follow a source where there is one.
- **The owner sees it first:** Glasses flipped down for a fly ball, and a pair lost on a dive, until it is back on.
- **Depends on:** 18.63, 21.28. **Owner:** Switch to the new engine, with Make 3D players move naturally

### Story 18.66: Soft parts of the body move with it

The owner on 2026-12-29: whatever isn't bone and muscle, such as fat, should move as much as it does on real people when they run, swing or pitch. Today a body is one firm shape.

- **One body with 18.47:** There he gets a firm inside and an outside that gives in when something touches it. Here that same outside also moves by itself when he runs, swings or stops. There is no second body for the picture.
- **What moves:** Belly, cheeks, chest, thighs and upper arms lag behind a little and settle. A lean player shows next to nothing, muscle a little, a heavy one more. How much follows from his weight and build and from how hard he really speeds up or stops.
- **Always subtle:** It looks like a real athlete, never like a joke about anybody's body.
- **How:** A few soft masses on springs for each player in the shared world, with the jersey lying on them. If that costs too much, only the nearest players have it, and a slow device leaves it out.
- **Done when:** Running, swinging, pitching, sliding and being hit show it on a lean, a middle and a heavy player, next to video of real players. This movement never changes a play: the game comes out the same with it, without it, watched and skipped. What the layer does at a touch belongs to 18.47, and is the same in all of them. No jersey, belt or arm goes through the body. It holds its frame rate on a phone.
- **The owner sees it first:** The lean and the heavy player side by side, at normal speed and slowed down.
- **Comes with the bodies:** Draft [#860](https://github.com/gumlark/blipit-legends/pull/860) does it with 18.47 and 18.71. It no longer waits for the one stadium world (18.52), which it joins when that exists.
- **Depends on:** 18.47. **Owner:** Make 3D players move naturally, with Let players customize faces and beards

### Story 18.67: Throws, pickoffs and dropped balls fly in Rapier

The batted ball already flies in Rapier. Throws, pickoffs and balls that get away still follow the older formulas. This moves them over, so that every ball in a game follows one set of physics.

- **Same for everybody:** Skipped, watched and managed games use the same path. The wind and the air of the day act on a throw as they do on a hit.
- **Measured:** In 360 games with the walls of 18.45, a team has 4.18 runs, 8.06 hits and 0.80 double plays. The majors have 4.48, 8.20 and 0.75. Computer batters see a pitch a little better than before (they keep 56% of their first mistake, not 58%), because Rapier's ball had brought the runs down to about 4.0. What is still off goes on in 18.12.
- **State:** [#784](https://github.com/gumlark/blipit-legends/pull/784), on `next` with batch 4 ([#821](https://github.com/gumlark/blipit-legends/pull/821)). Shorter games follow from [#822](https://github.com/gumlark/blipit-legends/pull/822): a throw that is caught isn't worked out to its end, which saves about a fifth of the time and changes no result.
- **Done when:** No ball in a game flies by the older formulas while the physics is loaded. The same seed gives the same game, a skipped league day takes no longer than the limit in 18.38, and the counts stay within luck.
- **Live with 4.0.0:** Since 2026-12-30.
- **Depends on:** 18.41. **Owner:** Switch to the new engine

### Story 18.68: Batters swing with their own strength

**Two stages in [#880](https://github.com/gumlark/blipit-legends/pull/880), January 1.** Sync the [shared player model](#story-1847-players-umpires-and-coaches-as-rapier-characters) from `next`, check its remaining dependencies with #1000 and correct the visual trial. Both initial corner films were rejected. Require separate owner approval of the revised high-inside and low-outside comparisons before full offline training. Then use the shared body, joint torques, grip, balance and timing to determine the bat's speed and path at impact and the resulting play in games and practice. Keep the draft open until the engine, replay, old saves, batting distributions, physical phones and owner review all pass. The visual trial alone cannot close this story. [27.21](#story-2721-swipe-left-or-right-to-aim) follows the complete story. [18.12](#story-1812-tune-the-whole-engine-to-mlb-averages) also requires owner clearance.

The owner asked on 2026-12-30 whether batters use real muscle power yet, and said to do it whenever it makes sense. It comes right after solid players (18.47). Today the bat has its real weight and shape, and Rapier decides how the ball comes off it. The swing itself plays a recorded movement, and its speed is a number.

- **The same way as the pitcher's throw (18.57):** The batter's body has masses and joints with torques. Legs, hips and shoulders bring the bat up to speed, and both hands hold it with real force. The recorded swing is only what the body aims for. How fast the bat is and where it goes at the ball follows from that, and no luck is added.
- **Strength and balance count:** A strong hitter gets more bat speed. Somebody who is fooled and off balance, late or protecting the plate gets less. Ratings decide how strong and how exact a hitter is.
- **What it costs:** Working out one of the pitcher's throws takes half a second, too long for a skipped game. As with the pitches, swings are worked out ahead and shipped as numbers, for watched and skipped games alike. A trial shows whether that is enough when every pitch comes somewhere else and a swing can be checked halfway.
- **Also in the trial:** How firmly a batter grips the bat, and swings that finish with one hand.
- **First a trial:** One right-handed and one left-handed batter, at pitches high, low, inside and outside, next to today's swing. The owner sees it before it goes into games.
- **Done when:** In games and in batting practice, bat speed, the path of the bat and the hit come from the body's forces, for lefties and righties, light and heavy players, full, checked and defensive swings. Hands and bat never part. Average bat speed, its spread between hitters and the speed of the ball off the bat stay close to real ones, and so do hits, home runs and strikeouts. A game with the same seed is the same watched and skipped.
- **State:** The trial began on 2026-12-30.
- **Next, a style for each batter:** 12.35 gives every hitter a stance and swing of his own, and 21.24 lets you choose it.
- **Not in here:** Everybody else on the field as a jointed body. That stays a question (18.48).
- **Batting yourself in games doesn't wait for it:** 27.1 to 27.7 work with today's swing. When this comes after them, their measurements are repeated.
- **Swipes wait for it:** Aiming (27.21) and swinging hard (27.22) push on this body.
- **Depends on:** 18.37, 18.47, 18.57. **Owner:** Switch to the new engine, with Make 3D players move naturally and Plan live pitching and swinging

### Story 18.69: A few pitchers who throw 102 or 103

A handful of pitchers should reach 102 or 103 mph, like the few real ones who do. The owner said yes on 2026-12-30. For later: it is not in the first release of `next`.

- **How many:** As rare as in the majors. The number of pitchers who reach 102 mph in a season is counted at [Baseball Savant](https://baseballsavant.mlb.com) first, with the date noted.
- **The rating reaches that far:** The rating for a pitcher's speed has a top that gives such a fastball. Only a few generated pitchers get there, and nobody who is in a team already changes.
- **The body has to carry it:** The same throw at a faster pace needs strength with the square of the speed: 103 mph against an average of 94.7 mph is about 18% more. By the forces, today's throws load the elbow with 52 to 104 N m, and the strongest real pitchers measured 113. What a throw at 103 mph needs is worked out before anything is built. If it is more than a real elbow takes, the way of throwing changes, not the limit.
- **Done when:** Over many generated leagues as many pitchers reach 102 mph as counted, within a stated range. The throw comes out of the forces of 18.57 and looks right. Such a pitcher gets more misses, tires as others do, and isn't unbeatable. Strikeouts, walks and runs of a whole league stay where 18.12 has them, over full games. The speed on the screen and the announcers' words go with it.
- **Depends on:** 18.57, 18.12. **Owner:** Plan live pitching and swinging for the throw, Switch to the new engine for how common they are and for the full games

### Story 18.70: Hitters and pitchers who learn each other

A hitter should get used to a pitcher, and the pitcher should answer. The owner asked for it on 2026-12-30: "Dynamic learning basically." For later: it is not in the first release of `next`.

- **Today:** A hitter only remembers the pitches of this one time at bat, and the last one throws off his timing. Nothing stays for his next time at bat, or for the next game. Pitchers get easier to hit late in a game only because they tire.
- **How:** Each hitter keeps a small scouting card for each pitcher he has faced, with simple counts and averages, not a trained model. It holds how many of each kind of pitch he has seen from him, how fast they were, how they moved and the arm slot. As the counts grow, his guess about timing and place gets better, up to a limit.
- **Where it lives:** On the player's device, in the league's save, a few numbers for each pair. It works offline and needs no server. In a single game it is gone when the game ends.
- **In a game:** Each pitch a hitter really sees helps him read that pitcher a little better: its kind, speed, movement and the arm slot it came from. What he has seen most, he reads best. A reliever starts fresh. There is no flat bonus for the third time through the order.
- **Over a season:** A small edge against a pitcher he has faced a lot, which fades with time.
- **The other side:** Pitcher and catcher see what a hitter has got used to and mix their pitches more. A pitcher with more kinds of pitches is harder to learn.
- **Playing it yourself:** The computer's hitters learn only from pitches already thrown, never from a drawing or a choice that is still open. A person at bat gets no hidden help from it.
- **What the majors show:** Hitters do about 9 points of wOBA better the second time they face a starter than the first, and about 8 more the third time ([Tango and others, 2007, quoted in Brill, Deshpande and Wyner](https://arxiv.org/abs/2210.06724)). How much of it is learning and how much a tired arm is open: that study finds a steady decline and little sign of a jump at each new time through. So learning and tiredness are measured apart, and tiredness gives up what learning takes over, or it would count twice.
- **Done when:** Over full games, results by time through the order match the majors within a stated range, with the source and its date noted, for starters and for relievers. With learning switched off in a test, the share that comes from tiredness is known. A pitcher with two kinds of pitches loses more than one with five. Runs, hits, strikeouts and walks of a whole league stay where 18.12 has them. The same seed and the same choices give the same game, watched or skipped. Saves and leagues from before it open, their finished games don't change, and a game in progress keeps the rules it began with. What a league remembers stays small and has a limit: its size for a full season in the largest league is measured.
- **A follow-up:** The announcers can use the card: "He's seen that slider six times today."
- **Before building:** The engine's owner agrees on how the card gets into a game and what a skipped game gives back, and the effect on speed is measured.
- **Begins with 27.3:** There a hitter expects a pitch and a place from the last 10 to 15 he saw. The card is the longer memory of the same pitches, not a second system.
- **Depends on:** 18.12, 18.57, 27.3. **Owner:** Switch to the new engine, with Improve leagues, stats and saves for what is kept over a season

### Story 18.71: A player's weight and frame show in how he runs

The owner on 2026-12-30: a player's weight and frame should affect his running, and it should show on his body.

- **What is there today:** The engine already works out from height, weight and build how hard a fielder can push off and brake, and how a slide stops at the bag. Runners all speed up and stop alike, and the top speed comes from the rating alone.
- **What changes:** One rule for everybody who runs, fielders and runners alike. How fast he gets going, how long he needs to stop, how wide he goes around a base, how he starts back, how hard he slides, and how he takes a bump. A heavy player needs longer for each and is harder to move. A light one is quick to turn and gets knocked aside.
- **His speed rating stays in charge:** It says how fast he gets, so a heavy player with a high rating is still fast. Weight changes the way there. Nobody is punished twice, and teams that exist keep their ratings. Runners, fielders and skipped games use the same rule.
- **How it looks:** Stride, lean, arms and steps to a stop follow from the same numbers, so what you see is why he was out. It looks like a real athlete, never like a joke about anybody's body.
- **Real numbers first:** The numbers of today's rule are checked against times to first base and to top speed by weight and height, from public tracking data. Where nothing is found, a stated range.
- **Done when:** A light, a middle and a heavy player with the same rating run from home to first, from first to third and after a fly, and the owner sees them side by side. Steals, infield hits, extra bases and double plays stay in balance over 10,000 games. The game is the same watched and skipped, and a league in progress goes on.
- **Order:** Right behind 18.47, whose bodies it uses. The movement of soft parts (18.66) comes later and rests on it.
- **State:** In progress in draft [#860](https://github.com/gumlark/blipit-legends/pull/860). See the [shared measurements, remaining tests and owner comparisons for 18.47, 18.71 and 18.66](one-physics-world/solid-players.md).
- **Depends on:** 18.47. **Owner:** Switch to the new engine, with Make 3D players move naturally

### Story 18.72: Bunt whenever the manager says so

From playtest notes that the owner passed on, on 2026-12-30. The manager can call a bunt only as a sacrifice: with a runner on first or second, fewer than two outs and fewer than two strikes. The tester expected to bunt at any count and with nobody on, as in real baseball.

**Recommended, not decided yet.** The tester and we recommend it. The owner leans toward a warning instead of a refusal, but isn't sure. It is built in a preview first, and the owner tries it there before it is settled.

- **Proposal:** A bunt can be called with nobody on, with any number of outs and at two strikes. At two strikes, and with two outs, the panel warns instead of refusing. A foul bunt with two strikes stays strike three.
- **Two kinds, two names:** A bunt for a hit and a sacrifice have their own words in the panel, in the play-by-play and from the announcers. On the first the hitter runs with the bunt, on the second he gives himself up. The box score follows rule 9.08: whoever bunts for a hit and is out gets no sacrifice, even if a runner moved up.
- **The panel:** Today Call bunt sets the sign and the game waits until Done. The tester found that extra step hard to guess. Choosing the bunt and letting the game go on become one clear step, with a way to take the sign back.
- **Done when:** All of that works in 3D, on Radio with the field and with the keyboard. Infielders come in for a hitter who may bunt. Over thousands of games, the share of bunts that become hits stays close to the majors, with the source noted, so that bunting every time is no way to win. The computer's managers may use it too, no more often than real ones. Games in progress go on.
- **Uses what is there:** `buntBlock` in `packages/engine/src/steps/bunt.ts` holds the limits of today, and `docs/bunting.md` the reasons for them. The scorer calls a bunt with nobody on an out or a hit already.
- **When:** After the first release of `next`. It needs a new engine version.
- **Depends on:** 18.41. **Owner:** Switch to the new engine, with Improve screens for new users for the panel

### Story 18.73: The ring finger holds the ball, and a straighter elbow

The owner on 2026-12-30, about a shortcut in the pitchers' real throws: "Can we log that shortcut in the backlog to fix?"

- **The shortcut:** In the throws worked out from forces (18.57), only the thumb, the index and the middle finger push on the ball. The ring finger and the little finger are placed beside it and never press on it. On a real hand the ring finger rests against the ball and steadies it a little.
- **What changes:** The ring finger touches the ball and presses on it with a real force, as the other three do. Where it lies and how hard it presses is learned, not set. The little finger stays off the ball in the grips where a real one does.
- **A deeper hold:** Real hands hold the ball deeper, with the thumb tucked farther under it. A board of real grips beside the game's hand showed it. That changes the throw too, so it is learned in the same round.
- **The elbow with it:** At release the arm is bent about 40 degrees at the elbow, and a real one about 25. Speed and spin shift a little with each of these, so all go into one round and all 28 throws are learned again only once, with their other grips.
- **Real numbers first:** The bend at release and what the ring finger does in each grip are checked against published measurements and photos of real grips, with the sources noted.
- **Done when:** In all 28 throws the ring finger touches the ball until release wherever the real grip has it there, with a force that the same body can give. The elbow is within the measured range at release. Every joint stays within what a real one can do, and the load on the elbow stays below that of the strongest pitchers measured. Speed, spin and break of each pitch stay as close to the majors as before, and over full games so do strikeouts, walks and runs. The drawn hand is the one that threw. The owner sees fastball, curveball and slider up close, bones beside the player.
- **Games under way:** They play on. New throws need a new version of the engine, as with every change to the ball.
- **Not here:** How those two fingers look is being fixed now with 18.57: they were tipped and turned in a way no hand can do.
- **When:** A later round, after the first release of `next`.
- **Depends on:** 18.57. **Owner:** Plan live pitching and swinging for the throws, Switch to the new engine for the full games

### Story 18.74: Cleats grip the ground

The owner on 2026-12-30, with the dusty dirt: cleats should grip.

- **What it does:** A player's cleats hold the ground when he starts, stops, turns, plants and slides. How well they hold follows from what he stands on (grass, dirt, a base, wet ground), his weight and how hard he pushes. Feet that are planted don't skate.
- **Done when:** Starts, stops and turns show planted feet on grass and on dirt, for a light and a heavy player, watched in slow motion. Steals, infield hits and extra bases stay in balance over many games, and watched and skipped games come out the same.
- **Order:** With 18.47 and 18.71, whose bodies and weights it uses.
- **Depends on:** 18.47. **Owner:** Give players real weight and bodies

### Story 18.75: Skipped games work out only what counts

The owner on 2026-12-30, about the time a simulated game takes: it should only need the things that matter.

- **Today:** Four games at once bring a week of 28 games from 35 seconds down to 19 (#885), about as before 4.0.0. A single simulated game is still slower than it was.
- **What changes:** A skipped game works out only what can change a result or a stat. What is just for the eye is left out: where a dead ball rolls to a stop, a net that swings, a cap that falls, a player's way back to the dugout.
- **Measure first:** Where the time goes inside one skipped game. The numbers go to the owner.
- **Done when:** With the same seed a watched and a skipped game have the same plays, score, stats and tiredness, over many games and also when one is opened again halfway and watched. The time for one game and for a week is measured before and after, on a computer and a phone. Saved games and leagues from before open and play on.
- **Depends on:** 18.38. **Owner:** Switch to the new engine

## Epic 19: Teams, saves, leagues and stats

Seasons you can trust, then playoffs, injuries, trades and carry-over. Requirements: the [league PRD](league-module/prd.md), approved by the owner on 2026-12-21; LG numbers below are its. It replaces the order of versions 2 to 4 in `league-mode-distillate/`. Release 1 is stories 19.9 to 19.15 with 16.10, 18.9 and 18.10, and 19.2 is its final check. The storage package, backup and new-season rules (19.12, 19.13, 19.15) no longer have to be finished before the switch to the new engine (18.18), because old saves stay as they are. Order: 19.11, 18.9, 19.12, 19.13, 19.15, with the others beside them. Beside those, since 2026-12-22: 19.27, the home games and ties of 19.15, 19.3 and 19.4. Stories 19.4 to 19.8 are whole releases; split each once its requirements are written.

### Story 19.1: Review the league requirements

- **Done when:** The owner approves the plan. Approved 2026-12-21.
- **Pull request:** [#341](https://github.com/maniator/blipit-legends/pull/341)

### Story 19.2: A season you can trust

The final check of release 1. Its safety net, recorded results of today's leagues and saves, is in ([#356](https://github.com/maniator/blipit-legends/pull/356)).

- **Depends on:** 18.9, 18.10 and 19.9 to 19.15
- **Done when:** 200 seasons, stopped after every single write, end the same as ones never stopped. Backup, clear and restore gives the same data. It all works offline (LG-N6).

### Story 19.3: The final

Release 2 of the PRD: LG-22 to LG-25, and the playoff part of LG-7.

The owner on 2026-12-22: "Build all of it now", in parallel with the new engine, because leagues are a module of their own. So it starts from `master` and goes live with today's engine, for new seasons only. League code never knows which engine played a game. Until tired pitchers pitch worse (18.11), only rested starters can be chosen.

- **Depends on:** the tie-breaks and the ruleset version of 19.15, which come before it
- **Done when:** 200 seasons each end with one champion who won exactly two games of the final. Playoff games stay out of the standings, and older seasons keep their champion. You can choose your starter and see their rest, a final game can be left and resumed, and a finished season's page shows champion, standings and leaders. The leaders come with the redrawn finished season page (pull request 444); the story stays open until both are in.
- **Left for later:** the game itself doesn't say yet that it is the final (a line in the play-by-play, the 3D title card).
- **Pull request:** [#458](https://github.com/maniator/blipit-legends/pull/458)

### Story 19.4: Bigger leagues and full playoffs

Release 3 of the PRD. Its numbered requirements come first. It needs two database upgrades. Started on 2026-12-22, in small parts, each with its requirement in the PRD first: 28 and 42 games for eight teams, a four-team playoff with the bracket page, 16 teams in two leagues of two divisions, then playoffs in both leagues.

- **Depends on:** nothing for more games and 16 teams; 19.3 for the playoffs; 19.13 (backup) before a database upgrade
- **Done when:** Every team plays exactly the games of its season (28, 42 or 60), half of them at home. Every bracket finishes, ties included. Leaders appear in under a second on a mid-range phone (LG-N4).
- **Pull request:** [#469](https://github.com/maniator/blipit-legends/pull/469)

### Story 19.5: Your roster matters

Release 4 of the PRD. Its numbered requirements come first.

- **Depends on:** 19.4
- **Done when:** Healthy regulars start 90% to 94% of games and catchers 75% to 80%. Opening roster plus moves always equals today's roster.

### Story 19.6: Trades

Release 5 of the PRD. Its numbered requirements come first.

- **Depends on:** 19.5
- **Also:** the leagues page says "Coming later: trades and injuries." (the owner, 2026-12-22). Take trades out of it with this story, and injuries once they are in.
- **Done when:** Over 200 seasons with trades, every roster keeps its legal size and positions, a trade never changes anyone's rest, and none lands after the deadline. A traded player keeps their number if it's free on the new team, by the rule of 19.21 (`shirtNumbersAfterMoves` in `packages/league/src/teams/shirtNumbers.ts`).

### Story 19.7: Years instead of single seasons

Release 6 of the PRD. Its numbered requirements come first.

- **Depends on:** 19.6
- **Done when:** One shared seed gives the same season on two devices with the same version, and archiving changes no career.

### Story 19.8: League plans waiting on a condition

Release 8 of the PRD. Each part has its own condition:

- 24 teams with 120 games: when 1,440 games fit the agreed time and size on a phone
- Managing every team: after 19.5 and 19.6
- Minor leagues: after 19.5 and 19.7

**Done when:** Each has its own requirements once its condition is met.

### Story 19.9: Teams keep their history

LG-1 to LG-4. A team in an active season is already safe (16.11). Today, deleting a team after its season leaves the season pointing at nothing, and a generated team whose players you edited can be used again as if it were new.

- **Depends on:** 19.11. Refusing a season with a missing team is in (22.4).
- **Done when:** A team that has played can be hidden and brought back but not erased. An edited generated team is never reused. A season doesn't start with a missing, doubled or too short team.

### Story 19.10: Finding your way in leagues

LG-26 and LG-27, what is left of League v1. "View teams" opens all teams instead of that season's, and the editor says a team is locked only after you press Save.

- **Done when:** "View teams" opens that season's teams. Cards of locked teams show a lock, and Edit says why before you type. Generated teams show "Auto". The last 11px text, in the season setup page, is 12px. Going back from a player to the team page returns to the player that was tapped, not to the top. League pages don't say "not found" or "no games" before they have looked: the hub, season, schedule and setup pages move to `useStoredRecords`.

### Story 19.11: League package

Move teams, stats and season rules into `@blipit/league`, with no change in behavior (LG-N1, LG-N3, LG-N5).

- **Done when:** The recorded results of 200 seeds match byte for byte, the import check fails on database, clock or screen code, and coverage is 94%.
- **Pull request:** [#396](https://github.com/maniator/blipit-legends/pull/396)

### Story 19.12: Storage package

Everything saved goes through `@blipit/storage` (LG-21, LG-N2). Loading all teams with one query instead of one per team comes along (item 1 of [perf-big-o-audit.md](../../docs/future-tasks/perf-big-o-audit.md), the only one still worth doing). Don't move the code for old saves. So it is prepared now and merged after old games have been carried over and the old engine is gone.

- **Depends on:** 18.9, and before it is merged 18.15 and 18.7
- **Done when:** Only this package imports the database library, and real old databases with odd rows added all open. When one table's upgrade fails, the others still open (FR-32). The recorded results of 200 seeds still match, and coverage is 94%.

### Story 19.13: Backup and restore

LG-17, LG-18 and the engine's FR-34. Since 2.2.0, Settings backs everything up in one `.blipit` file ([#587](https://github.com/gumlark/blipit-legends/pull/587)). A restore opens a checked copy beside the old data, and you can switch back.

- **Done when:** Back up mid-season, clear, restore, and the season ends the same as one never moved. Before a restore, you are offered a file of what is there now. A damaged or newer file changes nothing, and a restore cut short leaves the old data or the new, never a mix.

### Story 19.14: Share one team, game or season

LG-19 and LG-20. Today's season import, which no screen uses yet, loses the link to the champion.

- **Depends on:** 19.13
- **Done when:** Each row of the PRD's import table has a test, and every id in an imported season leads to a record.

### Story 19.15: New-season rules

LG-5 and LG-10 to LG-14: starters rotate, relievers rest, home games are even, ties are settled, and with the designated hitter off the pitcher bats. The new version of the team generator also brings more city and team names and fixes "Twirllers"; today's list can't change, because seeds depend on it. Seasons of 16 teams have those names already (generator version 4, 19.29), so seasons of eight get them here, in version 5. The setup no longer asks about the designated hitter, because the answer did nothing (19.26). Bring it back here as one small checkbox, on by default, not as a page of its own.

- **In parts:** even home games (rules version 2); ties by the games between the teams (rules version 3); starters and rest; designated hitter; the new team generator
- **Depends on:** 18.9 and 18.12 for rest and pitchers who bat, because rest is tuned on real pitch counts. Even home games and ties can start: they come first, before 19.3
- **Done when:** 1,000 seasons never run out of pitchers, every team has 6 or 8 home games, and two and three-team ties each have a test. In a new season with the designated hitter off, pitchers bat in watched and skipped games. A season saved halfway finishes with its old rules.

### Story 19.16: Season health in usage reports

The PRD measures "no season ends stuck" and how many started seasons get finished. The app reports neither.

- **Done when:** Starting, finishing and abandoning a season each send one report. Opening a season that is stuck, has no champion or doesn't add up sends one too. No names or ids.

### Story 19.17: A league player's stats, one tap from the team

The owner on 2026-12-22: "From clicking on a team in a league, why cant I click player to see stats?" The team page only printed the names.

- **Done when:** Every name on a league team's page opens that player, with this season's stats first and the career one tap away. Back returns to the page the reader came from. It also works for a player without games and for a deleted team. With a mouse the rows stay close together ("their seems to be a large amount of spacing btw lines"); on a touch screen they are tall enough for a thumb.

### Story 19.18: A page for every finished league game

The owner on 2026-12-22: "how do I see a game breakdown from the league history page?" and "on wider screen shouldn't I see the full team names?" A finished score in the schedule opened nothing, and a phone held sideways still showed three-letter names.

- **Done when:** Every finished game in the schedule opens its own page, with runs by inning, batting and pitching for both teams, and the winning and losing pitcher. For older skipped games, where only the score was saved, the page says so. Player names open the page of 19.17. The schedule shows full team names wherever they fit. The results on a team's page open the same pages, with full names too ("why cant I click to see the individual game stats?").
- **Left for the new engine:** errors, the order in which substitutes came in, and saves, which today's records don't have (18.9 and 18.10)

### Story 19.19: Team salaries and a payroll limit

The first half of "Contracts", release 7 of the PRD. The owner asked on 2026-12-22 whether salaries and free agency are planned. They are for later, and the exact rules and numbers get their own round with the owner first.

- **Depends on:** 19.6, 19.7
- **Done when:** The PRD has its numbered requirements. Over 200 seasons, every player has a salary, and no signing or trade puts a team over the limit.

### Story 19.20: Free agency between seasons

The second half of "Contracts", release 7 of the PRD. A player whose contract ends can sign with another team between seasons. Each league keeps its own free agents, so two leagues never sign the same player. Today's players without a team belong to the whole device, and may at most be offered when a league starts.

- **Depends on:** 19.7, 19.19
- **Done when:** The PRD has its numbered requirements. Over 200 leagues of several seasons, nobody is on two teams, every roster keeps its legal size and positions, and no other league or custom team changes.

### Story 19.21: Every player has a number of their own

Numbers were made up for the 3D picture, so teammates could share one. The owner on 2026-12-22, asked whether to choose them: "Sure! Make them random for existing teams etc and save to DB in next load".

- **Done when:** Every player has a saved number that nobody else on the team wears. Existing teams get theirs the next time the app loads, safe when interrupted or open in two tabs, and players who have one keep it. You can change it in the team editor, which says so when it's taken. Lineups, stats and 3D show it, and season results stay the same. One rule covers every way to join a team: the number stays if it's free there, otherwise the newcomer gets a new one. Tested on recorded databases.
- **Pull request:** [#448](https://github.com/maniator/blipit-legends/pull/448)

### Story 19.25: The Balanced end of the parity slider is balanced

Pushed all the way to Balanced, the slider in the league setup made teams less even than in the middle.

- **Done when:** It goes one way, from lopsided to balanced, and its label says what you get. Tests cover the edges of each range.
- **Pull request:** [#420](https://github.com/maniator/blipit-legends/pull/420)

### Story 19.23: A finished season worth looking back on

The owner on 2026-12-22 wanted the page of a finished season to be exciting, and liked the first pictures.

- **Done when:** It opens with the champion in the team's colors, and shows the title race, the season's leaders, the standings, the best games and past champions of that league. It says plainly how a tie for first was decided. "Play season 2" (19.27) sits there. Deleted teams still show by name.
- **Pull request:** [#444](https://github.com/maniator/blipit-legends/pull/444)

### Story 19.22: Simulate one game from the schedule

The owner on 2026-12-22, about the schedule: "shouldn't every game have a watch or simulate button? Why only watch?" Games could only be simulated from the season page, a whole day at a time.

- **Done when:** Every unfinished game of the current day has a Simulate button next to Watch, also the managed team's game. It plays only that game and shows its score in the same row. A game that was left partway is played again only after a question. The last game of a day opens the next day, and the last game of the season crowns the champion. Later days stay closed, because each game decides who is rested for the next.
- **Pull request:** [#419](https://github.com/maniator/blipit-legends/pull/419)

### Story 19.26: Manage a team in a generated season

The owner on 2026-12-22: "why when I created a complete autogenerated season could I not manage a team?" The setup said they could pick later, and no screen offered it. About the designated hitter page: "shouldn't we remove this page from the wizard?" Nothing in the game read that choice.

- **Done when:** The last step of the setup lists every team of the season, the generated ones by the names they will get, and asks which to manage, or nobody. A running season without a managed team can pick one on its page, once, and keeps it after a reload. The designated hitter page is gone, and every season is saved with the designated hitter on.
- **Pull request:** [#430](https://github.com/maniator/blipit-legends/pull/430)

### Story 19.27: Play the next season of a league

The owner on 2026-12-22: "there doesn't seem to be a way to play season 2 with the same league currently?" The start of 19.7, without new rules or a database upgrade.

- **Done when:** A finished season has a "Play season 2" button. It starts a season with the same teams, their rosters as they are now, the same managed team and a new schedule. The seasons of a league know each other, so its page can list past champions. An abandoned season doesn't use up its number, two taps or two tabs start one season, and a deleted team is named instead of leaving a gap.
- **Pull request:** [#436](https://github.com/maniator/blipit-legends/pull/436)

### Story 19.28: Skipping games is quick

The owner on 2026-12-22 asked for longer seasons now, which are too slow to skip as things were: on a 4-core server a 16-team, 60-game season took two minutes, a day at a time. Nearly all of that is saving and reading, not playing.

- **Done when:** Recording a result reads the season's games once, and every result, standing and stat is the same as before. A player can play a week, or play to the end, and sees how far it is. Stop ends it after the game being played, and what was played stays. Closing the app halfway loses nothing.
- **Not in this story:** Stored totals per player, which need a database upgrade and so come after the backup (19.13).
- **Pull request:** [#443](https://github.com/maniator/blipit-legends/pull/443)

### Story 19.30: Longer seasons for eight teams

The owner on 2026-12-22: "when will we have full seasons with playoffs etc?", then "Build all of it now". Part of 19.4, taken forward.

- **Done when:** A new season can have 14, 28 or 42 games for each team. With 28 and 42, every team hosts exactly half and meets every other team equally often. All pages count the days of the season's own length, and the schedule has a link to the current day.
- **Pull request:** [#451](https://github.com/maniator/blipit-legends/pull/451)

### Story 19.29: Sixteen teams in two leagues

The owner on 2026-12-22: "when will we have full seasons with playoffs etc?", then "Build all of it now". Part of 19.4, taken forward. Its playoffs, LG-34 and LG-35 of the league PRD, are the part of 19.4 that comes after it.

- **Done when:** A new season can have 16 teams with 60 games each, 30 of them at home, in two leagues of two divisions of four. A team plays 12 games against each division rival and 6 against each team of the other division. The season page has a table for each division, and the next season keeps the divisions. Generated teams never share a city, nickname or abbreviation within a season, and seasons of eight teams come out as before.
- **Pull request:** [#457](https://github.com/maniator/blipit-legends/pull/457)

### Story 19.33: Set up the divisions yourself

The owner on 2026-12-22: "shouldn't we allow for users to set up divisions themselves after team creation? (Theoretically)". Before this, a 16-team season always drew its divisions at random.

- **Done when:** The setup of a 16-team season has a step in which you can swap teams between divisions, rename the two leagues and four divisions, or draw again. The random draw is the starting point, so you can also leave it alone. Every division keeps four teams, two leagues or two divisions of the same league can't share a name, and the schedule is made from the divisions you chose. Once the season is created they are fixed. The next season keeps teams and names. It works by touch and by keyboard.
- **Not in this story:** changing divisions between seasons.
- **Depends on:** 19.29
- **Pull request:** [#473](https://github.com/maniator/blipit-legends/pull/473)

### Story 19.35: Several leagues at once

The owner on 2026-12-22: "We need to allow for multiple leagues happening at once", "the same teams can't go in both leagues", "we should have a way to see all leagues currently in play", and about the leagues page while a season runs: it "looks like crap". Before this, only one season could be active in the whole app.

- **Done when:** You can start a league while others play. A team plays in one league at a time: the setup shows which league a team is in, and neither a new league, the next season nor an import can take it. Between seasons a team is free, and "Play season 2" names a team that has joined another league. The leagues page has a card for every league in play, with its day, standings, next games or open playoff series, and lists the leagues between seasons. After an abandoned season, both pages say that it is over, and from season 2 on they offer to start that season over, from day 1. The home page says how many leagues are in play. Buttons and setup say "league" where a new league is meant.
- **Not in this story:** trades between leagues, mergers, and starting an abandoned first season over (a new league does the same).
- **Pull request:** [#513](https://github.com/maniator/blipit-legends/pull/513)

### Story 19.39: A way to your leagues from the home page

The owner on 2026-12-22: "There's no way to view leagues from the homepage. You can click on the current league and then press back in the top corner that gets you to the leagues page, but it's kind of weird and awkward."

- **Done when:** While one league is in play, the home page's league card has its name, its day, "Continue" and a "View Leagues" button for the leagues page. With several, it has a row for each, up to three, with the one played last on top, also when its game was left halfway, and "View Leagues" says how many are in play when there are more. Between seasons, "View Leagues" stands under "Start a League". Before the first league there is one button, since the leagues page is where a first league starts. Back on a league returns to the page it was opened from, home or leagues, also after a look at its schedule, a team or a game.
- **Why rows:** the owner asked "But what does continue continue if two leagues are running at once?" and wanted UX reviewers and new players to choose. All of them chose rows by name over "Continue", "Continue Harbor League" and a single button to the leagues page.
- **Depends on:** 19.35
- **Pull request:** [#503](https://github.com/maniator/blipit-legends/pull/503)

### Story 19.40: See who made errors

The owner on 2026-12-22, watching in 3D: "There was an error, how do I see that stat?"

- **Done when:** In 3D, the stats under the picture start with the score by inning, with runs, hits and errors, and the weather. Under each team's batting stats, a line names the fielders who made errors, with a number for more than one, and there is no line without errors. New league box scores have the same line. A last half inning that the home team didn't need shows an X, not a 0. Nothing is shown before the play is over on screen.
- **Not in this story:** errors in career stats, and the names for league games that finished before it.

### Story 19.41: Each game has its own time of day

The owner on 2026-12-22: the time of day should belong to the game, not to a setting ("Perfect" to this plan).

- **Done when:** A league's schedule says when each game is played, an exhibition game asks before the start, and the setting is gone. A saved game keeps its time, and older saves and leagues open with a sensible one. 3D, the title card and the schedule agree. The owner has seen pictures first.

### Story 19.32: More player names

A player's feedback, passed on by the owner on 2026-12-22: "widen the naming pool a bit, at least with the last names of players". League teams drew from 23 last names, so one league had about 12 players with the same one.

- **Done when:** New teams never have the same last name twice, and teams made together use every last name once before one comes back. Nobody is called Adam Adams or like a famous player. League and single teams share one list. First names go from 68 to 245. Saved teams keep their names.
- **Then:** 201 more last names, for 300 in all. They go into the game now, by the owner's word of 2026-12-29, and their recordings follow in 14.32. **Replaces** the rule that each name waits for its recording. Until then an announcer says the position or the number.

### Story 19.34: The empty champion banner starts the next season

The owner on 2026-12-22, about "Who's next?" on the leagues page: it "looks like a cta", but a tap did nothing. And about the 16 teams: "Divisions drawn at random every season? Or does it stay in season 2 onwards?"

- **Done when:** A tap on the banner starts that league's next season, as "Play season 2" (19.27) does, and it names the league when the banners are of several. It isn't there when no season can follow. The setup says that divisions are drawn once and kept.
- **Pull request:** [#468](https://github.com/maniator/blipit-legends/pull/468)

### Story 19.36: Trades between leagues

A later idea of the owner's from 2026-12-22, once several leagues can run at once: "Eventually we might want cross league trades etc, but we can put that in the back burner along with mergers etc". Nobody builds it yet. This is about separate leagues, each with its own seasons. Trades inside one league, also a 16-team one, are 19.6.

- **The owner decides first:** when two leagues can trade, since they can be at different points of their seasons, and whether both have to agree to it.
- **To work out:** what happens to the player's stats, rest and shirt number, and later to their salary and contract (19.19, 19.20).
- **Depends on:** several leagues at once (19.35, which comes with its own pull request), 19.6

### Story 19.37: League mergers

The second later idea from the owner's message quoted in 19.36: two leagues become one. Nobody builds it yet.

- **The owner decides first:** what a merger is. For example, whether all teams come along, what the new league is called, and whether it can only happen between seasons.
- **To work out:** league sizes, since a season takes only certain numbers of teams, new divisions, two teams with the same name, and keeping both leagues' champions and stats.
- **Depends on:** several leagues at once (19.35, which comes with its own pull request), 19.7, 19.29

### Story 19.38: Career stats by league and season, and player cards

The owner on 2026-12-22, about the career stats page: "it should be broken down a little more by season, league etc etc, no?", "Same for player stats pages", and "Maybe player stats pages can look more like the back of a baseball card maybe?"

- **Done when:** A team's page has its record in every season of every league, with playoffs and exhibitions apart, and one pick changes every number on the page. A player's page is the back of a baseball card with a line for each season, also when opened from a league. The lines add up, forfeits and old games included. What was never saved is said, not guessed. Nothing changes in what is saved.
- **The card's career line** counts regular seasons only, as on real cards. Playoffs and exhibitions have lines of their own.
- **Later:** a portrait on the card, once players have a permanent look (12.23), and "led the league in" on it.
- **Pull request:** [#504](https://github.com/maniator/blipit-legends/pull/504)

### Story 19.42: A league game has no saves to choose from

The owner said that league games shouldn't have saves. Saving by hand is gone from them, and the window says that the game is saved as you play. But Saves still opens in a league game and lists other games (`src/features/saves/components/SavesModal/index.tsx`).

- **Done when:** A league game shows no Saves button and no list of other games. It still says that it is saved, and leaving and coming back keeps the count. Exhibition games keep their saves.

### Story 19.43: Open backups from older versions

A backup file opens only in a version with the same database layout. After a release that changes the layout, every older backup stops opening, and someone who kept a file for safety can lose a season. The leagues work found this on 2026-12-29. No released layout has changed since backups shipped in 2.2.0, so nobody has lost anything this way that we know of.

- **Rule until then:** no release changes the layout of a saved collection before this story is in.
- **Done when:** A backup made with an older layout is upgraded when it is opened, with the same steps that upgrade the saved data in the app, and the season ends the same. A file from every released layout is kept as a test. A file from a newer version changes nothing and says that the game must be updated. If an upgrade fails, the old data stays as it was.
- **Depends on:** 19.13

### Story 19.44: League crowds follow the season

The owner asked in December for crowds that fit the point in the season, and for an easy way back to Leagues. Since 3.1.0 a crowd follows both teams and the playoffs.

- **Done when:** A team's first home game draws a big crowd, an ordinary day a smaller one, and crowds grow late in the season for teams that win, never above a playoff game. On a phone, a league game shows Leagues in the header, one tap away.
- **After it:** 13.23, so that a full park also looks full.

### Story 19.45: Postponed games and doubleheaders

Approved by the owner on 2026-12-29, who asked whether a rained-out game could be made up in a doubleheader. Today each team plays at most one game a day, and the next day opens only when every game of the day is final.

- **Done when:** A regular-season game that hasn't started can be rained out. It is made up as a doubleheader the next time the two teams meet, at the same home park if they meet there again, otherwise at the other park with the original home team still batting last. If they don't meet again, it is played before the playoffs, which wait for it. Playoff games are never postponed, and a made-up game isn't postponed again. The schedule, standings, skipping ahead and the player's own game show all of it clearly.
- **How the league keeps it:** The game moves to its new day and remembers the old one, so the next day opens as today. That needs a new field, a new schema version and a migration. Rain follows from the game's stored seed and is never drawn again. Only seasons that start after this have postponements.
- **Two games in a day:** A first and a second game are stored, and the second opens only after the first is final. Pitchers' rest is counted by day instead of by game, so the second game gives nobody an extra day. With one game a day, the numbers are exactly today's. "Day 1 / 14" and the size of the crowd stay right when a season gets extra days.
- **Not part of it:** Tired catchers and fielders. A game that has started is never postponed: 18.31 and 18.33 cover it.
- **Order:** After 18.33. **Owner:** Improve leagues, stats and saves.

### Story 19.46: Stop a simulation right where it is

The owner's wish of 2026-12-29, for later: when you stop a simulation, the games should stop wherever they are, instead of waiting for the one in progress to finish. Today Stop shows "Stopping after this game…" and lets that game play to its end (`SkipAhead.tsx` and `playDay.ts`).

- **What helps already:** A league can hold a half-played game. One that you watch and leave is kept with its inning, score and place in the season (16.14, `EngineGameStore`), and is never simulated over without asking. Only a simulated game keeps nothing before its last out: `in_progress` in the schedule is just a mark that it is being played, and is cleared on the next visit.
- **Every way of simulating:** One game, a day, a week, to your team's next game, to the playoffs, through the playoffs and to the end. Today only a week and "to the playoffs" or "to the end" have a Stop button.
- **Done when:** All of these have the same Stop button. It answers at once, also on a slow phone. No further game starts after it. The game under way stays in the league at its inning and score, and the schedule shows both. From there you can simulate on, watch it, or manage it if it is your team's. Going on by simulation gives the same result as if it had never been stopped. Its result, stats, standings and pitchers' rest count only once it is final, and only once. Finished games stay finished. Simulating the league again first finishes that game, without a question, because nobody has touched it since. A game that you watched or managed still asks first. A reload, a second tab, a full device and a season that is ended meanwhile lose nothing else.
- **To settle first:** Games played by several workers at once would leave several games half-played. One worker is the plan today (18.38).
- **Depends on:** 18.38. **Owner:** Improve leagues, stats and saves, with Switch to the new engine for the worker

## Epic 20: Extra 3D features

Approved ideas that were set aside for hit locations and fielding (17.3). Those are in, so highlights are being built again, and photo mode after them, because they change the same files. Next big moment runs the game ahead, so it waits for the new engine instead of being built twice. Photo mode and Next big moment each have a branch with the work so far, about 680 commits behind `master`, so their first step is merging `master`.

### Story 20.1: Highlights after a 3D game

Play the best plays in a row from the final card.

- **Done when:** Five to eight plays run in a row, each with the inning and score of that moment, on an upright phone and a wide screen. Nothing hints at the result before the end. A game resumed from a save says that only the plays since then are included. `broadcast-highlights.spec.ts` passes. The code reads typed play events only, so that the new engine can feed it.
- **Pull request:** [#400](https://github.com/maniator/blipit-legends/pull/400)

### Story 20.2: Photo mode

Pause, move the camera and save a clean picture. Opened from the More menu, but not while a manager decision waits.

- **Depends on:** 20.1
- **Done when:** The saved picture has no controls, and one taken in a replay shows the score of that moment or none. Saving and sharing are tried on a real phone.

### Story 20.3: Next big moment button

Runs ahead quietly and stops before a tense at-bat. First row of the More menu.

- **Depends on:** 18.6. Six of its browser tests failed in the cloud for an unknown reason, so explain those first
- **Done when:** It judges only the situation, never the coming result. It always stops for manager decisions and before the last out can fall. A complete game played by skipping matches Classic line for line.

## Epic 21: Team looks and help

Small additions outside the game itself.

### Story 21.1: Choose team colors in the editor

A color picker for each team.

- **Done when:** Merged after the data fix in 16.5.
- **Pull request:** [#322](https://github.com/maniator/blipit-legends/pull/322)

### Story 21.2: Searchable help site

How to Play becomes several pages with search.

- **Done when:** Merged.
- **Pull request:** [#316](https://github.com/maniator/blipit-legends/pull/316)

### Story 21.3: Help for 3D Broadcast and pinch runners

The two topics the help site still owes.

- **Done when:** Both topics are found by search.
- **Pull requests:** [#360](https://github.com/maniator/blipit-legends/pull/360), [#300](https://github.com/maniator/blipit-legends/pull/300)

### Story 21.4: Help for the More menu, seats and radio

These are live, and help doesn't mention them: the More button, "Watch from", "Change seat", "Big screen", and radio without the picture.

- **Done when:** Help explains all three ways to watch, searching for "seat" and "radio" finds them, and every button on the 3D bar is in the table.

### Story 21.5: Ballpark sound in Classic

The first request asked for organ and crowd sound in both Classic and 3D. Only 3D has it, though ORG-2 was marked done for both.

Comes after 14.13 and 21.6, in the same thread. The sound follows what is shown on screen, so that the new engine can feed it later (18.16).

- **Done when:** In Classic you can turn on organ and crowd sound, with their own volume and mute. Nothing downloads until you do, and after that it works offline. Rally music plays only in a real rally. Someone has listened to a full Classic game.

### Story 21.6: The right tune at the right moment in Classic

Found on 2026-12-22 while working on the music. In the regular game, the seventh-inning song had wrong notes and the win fanfare played when your team lost.

- **Done when:** The stretch song matches its public-domain score note for note. The fanfare plays only when your team wins, and a loss has its own ending or silence. Each has a test.
- **Pull request:** [#414](https://github.com/maniator/blipit-legends/pull/414)

### Story 21.7: New logo and icons

The owner on 2026-12-22: "Can you also have a swarm redesign iconography and the logo? I really don't like it". Covers the logo, the app icon and the icons inside the game.

The owner picked "The Legend" the same day.

- **Done when:** The new logo is a true vector, still reads at the smallest app icon size, is original, and replaces the old one everywhere, including the installed app and the help site. Icons keep their labels for screen readers, and `docs/style-guide.md` describes the new set.
- **Pull request:** [#425](https://github.com/maniator/blipit-legends/pull/425)

### Story 21.11: The announcers call the regular game

The owner asked on 2026-12-22 for the recorded radio announcers in Classic, which uses the browser's own voice.

- **Depends on:** the recordings of 14.12, by the same thread
- **Done when:** With the announcer's sound on, the recordings of Walt and Jim call the game and the next pitch waits for them as it does for the voice today. One voice calls a whole game: the browser's own only where there are no recordings, so two never mix. On Fast he makes only the short calls of plays and gives the final score, and Instant stays silent. Lines without a recording stay on screen, and so do manager decisions. Nothing downloads with the sound off, and only what is heard is kept on the device: the whole set is saved by 3D Broadcast or when you ask for it.
- **In two steps:** Walt alone first (2026-12-22, PR 496). Then Jim, with the welcome, the sign-off, a word on the bigger plays and some talk between pitches.
- **Pull requests:** [#496](https://github.com/maniator/blipit-legends/pull/496), [#517](https://github.com/maniator/blipit-legends/pull/517)

### Story 21.12: The main theme plays on in help

The theme stopped when you opened help from the home screen.

- **Done when:** It carries on from the same spot on every help page and back in the app, with one mute for both. Someone who comes straight to help, or opens it in a game, hears nothing.
- **Pull request:** [#418](https://github.com/maniator/blipit-legends/pull/418)

### Story 21.13: A link to our studio

The last line of the home screen says "A Gumlark game" and leads to the studio's page in a new tab, where the other games are. It takes the place of a link to Verticopolis ([#424](https://github.com/maniator/blipit-legends/pull/424), closed).

- **Done when:** The link is on the home screen and clear of the sound controls at every phone size. It goes in only once gumlark.com opens without a security warning.
- **Pull request:** [#463](https://github.com/maniator/blipit-legends/pull/463)

### Story 21.14: The studio's intro on the first visit

The owner wants the studio's short "Big Chew" clip when the game opens, without slowing the game down.

- **Done when:** It plays once on each device, only when the app opens at the home screen, while the app loads underneath. A tap or a key skips it. It doesn't play with reduced motion, and if anything in it fails, the game just carries on. It goes in together with 21.13.
- **Pull request:** [#461](https://github.com/maniator/blipit-legends/pull/461)

### Story 21.8: Report forms on GitHub

The owner on 2026-12-22: "we should make issue templates for GitHub than can be linked to instead of the current 'create GitHub issue' link", and Contact should open GitHub in a new tab instead of the contact page.

- **Done when:** GitHub has a form for something broken, one for a play or call that looks wrong, and one for an idea. The home screen and the crash screen lead straight to them in a new tab. The report page keeps the email address, at the end, for players without a GitHub account.
- **Pull request:** [#413](https://github.com/maniator/blipit-legends/pull/413)

### Story 21.9: Better colors for new teams

The owner on 2026-12-22 asked how a new season's teams get their colors, and agreed to better ones. Until now there were ten pairs, given out at random.

- **Done when:** Teams made for a new season get their colors saved with them, out of about 60 pairs, and no two teams of an 8-team season look alike, teams the player picked included. A name that suggests a color gets it when it's free. Teams made earlier keep the colors they have.

### Story 21.10: A logo for every team

The owner on 2026-12-22: "should it generate some sort of team logo". Out of five styles they chose mascots, with a decorated letter on caps.

- **Done when:** Every team, old or new, has a logo drawn in the app from its name and colors, always the same and also offline. It shows on league pages, standings, schedules, team pages, scoreboards and lineups, and on 3D caps and jerseys. In the team editor you can pick another mascot, or take the logo off the 3D uniforms. Uploading a picture is not part of it.
- **Pull request:** [#464](https://github.com/maniator/blipit-legends/pull/464)

### Story 21.15: Choose the team's jerseys

The owner on 2026-12-22: the logo belongs on the front of the jersey, and "maybe have options for the user? With defaults". From a page with every option they chose the hat logo as the front that teams start with.

- **Done when:** In the team editor you can pick the front of the jersey (hat logo, short name, small or big mascot) and its stripes (automatic, five kinds), see both at home and on the road, and go back to the automatic jersey. The choice shows on 3D players and in the app's drawings of uniforms, is saved with the team, and can change during a season. Teams made earlier keep their stripes and get the hat logo, unless they took their logo off.
- **Later, if the owner wants it:** team name at home and city on the road, gray road jerseys, and player names on or off. After that sleeve, cap logo, brim, cream or club color at home, and a small number on the front.
- **Pull request:** [#510](https://github.com/maniator/blipit-legends/pull/510)

### Story 21.16: A guide for new teams, and one page for each team

The owner on 2026-12-22 found the team editor in need of "a wizard or tabbed somehow", with players always shown in 3D, and picked the design with a guide and a team page.

- **Done when:** A new team takes three steps, and "Fill the rest" can finish it. A saved team has one page for its look, lineup, bench and pitchers, and its name can be changed. Viewing or editing a player always shows them in 3D with their own face and number, and something sensible shows while that loads or where 3D can't run. Every error leads to the place to fix. A designer, an accessibility reviewer and new players who haven't seen the design have tried the built version, and what they found is fixed.
- **Depends on:** 12.23

### Story 21.17: No long dashes in what players read

Agreed with the owner on 2026-12-22.

- **Done when:** The play-by-play and the other sentences that players read have no long dashes. A dash that stands for "nothing" in a stats table can stay.

### Story 21.18: The help tells the truth about backups

The help page on saves still has a section "No backups or transfers yet", though Settings can back everything up in one file since 2.2.0.

- **Done when:** The section explains the backup and the restore as they work today, a search for "backup" finds it, and nothing else in the help says that it can't be done. Goes with 25.7.

### Story 21.19: Choose a player's face, beard and features

The owner on 2026-12-29 asked for more features to set on players' faces, "such as beards, eyes, mouth, nose, etc.", and that it works on the web. The same day they added hair color, length and style, and said yes to the pieces in 21.20 to 21.25, which come after it one by one. It is the first part of 23.15, the later screen for a player's whole look.

- **Done when:** In the team editor on a phone, a tablet and a computer, you can change a player's beard, hair (color, length and style), eyes, eyebrows, nose and mouth, next to what can be chosen today, and see the player in 3D while you do. The game shows the same face in 3D, close up and from far away, on every picture quality, also under a cap and a helmet. The choice is saved with the player and survives a roster change, export, import and backup. Players from before keep their exact look, checked on a recorded database. Generated players may use the new features, but no player who exists changes. Every choice works with a keyboard and a screen reader. Size of the download and frame rate are measured before and after.
- **Today:** You choose one of 30 faces, a skin shade, height and build. The saved look and the 3D model already know three beards (goatee, full, scruff), but the editor has no control for them. Eyes, nose and mouth come with the face and can't be changed.
- **Watch out for:** A saved look counts as missing if a field is missing, so everything new goes into one optional part of the look, and nobody's look is redrawn. Face names are saved data and are never renamed.
- **Checked with it:** 25.30 and 25.34, faces that look flat. **Owner:** Let players customize faces and beards.

### Story 21.26: New hair and beards for everyone, once

The owner on 2026-12-29 asked that the next version gives the demo teams hair and beards, and rerolls the hair of all players on all teams on a device, one time.

- **Done when:** The first time the new version opens on a device, every saved player gets new hair and a new beard from the choices of 21.19, and it never happens again there. Hair that somebody chose by hand stays. The demo teams have varied hair and beards. Nothing else about a player changes: not the rest of his look, his stats, ratings, saved games or seasons. Older backups still open. It is safe with two tabs open and when the app closes halfway. Tested on a database from before.
- **Changes an earlier rule:** A saved look otherwise never changes by itself (12.23). This is the one exception, by the owner's wish.
- **Order:** After 13.38, before 21.20. **Owner:** Let players customize faces and beards.

### Story 21.20: Gear on the face and arms

One of the ideas for a player's look that the owner said yes to on 2026-12-29.

- **Done when:** You can give a player eye black, a necklace, wristbands and one or two arm sleeves. Glasses are 21.28. Nothing goes through the face, cap, helmet, hands or sleeves while the player moves. Saved in the same optional part of the look as 21.19, and nobody who exists changes. Shown in 3D in the editor and in the game, on every picture quality.
- **Order:** After 21.26. **Owner:** Let players customize faces and beards.

### Story 21.21: Age, freckles and scars

One of the ideas for a player's look that the owner said yes to on 2026-12-29.

- **Done when:** You can give a player wrinkles and age, freckles and scars. All of it is optional, and generated players get none unless the rule for them says so. Saved in the same optional part of the look as 21.19, and nobody who exists changes. Shown in 3D in the editor and in the game, on every picture quality.
- **Order:** After 21.20. **Owner:** Let players customize faces and beards.

### Story 21.22: Tattoos on the arms

One of the ideas for a player's look that the owner said yes to on 2026-12-29.

- **Done when:** You can choose tattoos for a player's arms from our own designs, each with its source and license noted. They follow the arm as it bends and disappear under a sleeve. Saved in the same optional part of the look as 21.19, and nobody who exists changes. Shown in 3D in the editor and in the game, on every picture quality.
- **Order:** After 21.21. **Owner:** Let players customize faces and beards.

### Story 21.23: How the cap is worn

One of the ideas for a player's look that the owner said yes to on 2026-12-29.

- **Done when:** You can choose how a player wears the cap, for example with a flat or curved brim, or pushed up. It never covers the eyes or goes through the head, also when the player runs or looks up. Saved in the same optional part of the look as 21.19, and nobody who exists changes. Shown in 3D in the editor and in the game, on every picture quality.
- **Order:** After 21.22. **Owner:** Let players customize faces and beards.

### Story 21.24: Choose a batting stance

A player's stance was one of the ideas that the owner said yes to on 2026-12-29. On 2026-12-30 the owner asked for more than the stance, because batters don't all hit the same way either, and for it to stay with the player until it is changed.

- **Done when:** A hitter has a Batting section. You choose how his feet stand (open, square or closed), how deep he crouches, how high he holds his hands, a leg kick, a small stride or hardly any, and a finish with one hand or two, each in plain words. The 3D player beside it takes one swing after each choice, the same as in a game, and again when you ask. It can be stopped, and with less motion turned on in the device's settings it waits for you.
- **It stays with him:** The choice is saved in an optional part of his look, like `pitching` in 21.34. It goes along to another team, into leagues, an export, an import and a backup, and lasts until somebody changes it. Saves from before open as they are.
- **Nobody changes by himself:** A hitter without a choice keeps the style he has from 12.35, also as an imported copy, which gets a new id today. One button brings his own style back.
- **Only a look:** The swing still starts and meets the ball at the same moment, so results don't change, and he can change it at any time, also in a running season. Whether a style should ever help or cost something, such as a leg kick for more power, is a question for the owner once the engine's own swing comes from the body. It would need its own balance.
- **Where:** On the one player page (27.17), built with 21.34 so that both sections look and work alike. The owner sees pictures first.
- **Depends on:** 12.35, 27.17. **Owner:** Improve screens for new users, with Make batters swing with real strength for the swings

### Story 21.25: Choose a player's walk-up song

One of the ideas for a player's look that the owner said yes to on 2026-12-29.

- **Done when:** You can choose the song that plays when a player of your team walks up at home, and listen to it first. Only songs that the game has, each with its source and license. Without a choice, the song follows the batting order as today. Saved in the same optional part of the look as 21.19, and nobody who exists changes.
- **Order:** After 21.23, agreed with Improve sound and announcers. **Owner:** Let players customize faces and beards.

### Story 21.27: Choose the catcher's mask

The owner on 2026-12-29: consider the other kind of catcher's mask as an option too.

- **Two kinds:** The traditional one of today, bars and pads over a skull cap, and the one-piece helmet that looks like a hockey goalie's.
- **In steps** (the owner, 2026-12-30): First the new traditional mask goes on every catcher, as a small change of its own in the follow-up release right after 4.0.0. Then the one-piece helmet and the choice in the team editor, taking both off and putting them back on, and removing the old gear. Both models are in [#850](https://github.com/gumlark/blipit-legends/pull/850).
- **Done when:** You can choose the kind for each catcher in the team editor, and see it in 3D there and in the game, in the team's colors, on every picture quality. Saved in the same optional part of the look as 21.19. Without a choice a catcher keeps what he has. Teams that the game makes get both kinds, about seven traditional masks to three of the other, as counted among professional catchers in 2015. The shape that a ball meets is the one that is drawn, so it leaves each of them in its own way. The head and beard fit inside.
- **Taken off (18.63):** The traditional mask is flipped off and the skull cap stays on. The one-piece helmet comes off whole.
- **Under both:** a whole head with hair, as in 18.63.
- **Umpires:** They wear both kinds too, if it is the same work.
- **State:** The regular mask in [#907](https://github.com/gumlark/blipit-legends/pull/907), part of [#902](https://github.com/gumlark/blipit-legends/pull/902). The one-piece mask, the choice in the team editor and both taken off by hand in [#912](https://github.com/gumlark/blipit-legends/pull/912), for the second batch.
- **Depends on:** Nothing unfinished. It uses the shapes a ball meets, made with the fouls off the mask. **Owner:** Let players customize faces and beards, with Switch to the new engine

### Story 21.28: Choose glasses, headbands and bandanas

The owner on 2026-12-29 asked for sunglasses, then for different kinds of glasses, and for bandanas or the like. The sunglasses that were part of 21.20 are here now.

- **Glasses:** Sporty wraparounds, flip-downs, classic sunglasses, and clear ones for whoever needs them to see. The colors of lenses and frames can be chosen. No real brands and no copies of their designs.
- **On the head:** Headbands and bandanas in plain colors or the team's, alone or under a cap or helmet. They are soft cloth, and the hair fits around them.
- **How he wears them:** Over the eyes, on the cap, backwards on the neck, or on the collar.
- **Done when:** You can choose all of this for a player in the team editor and see it in 3D there and in the game, on every picture quality. Nothing goes through the face, ears, hair, beard, cap, helmet or mask. The sky and the lamps shine in the lenses, and you can still tell who it is. Saved in the same optional part of the look as 21.19, so nobody who exists changes. Teams that the game makes wear them now and then. Every choice works with a keyboard and a screen reader.
- **The owner sees it first:** Pictures of every kind, on several faces.
- **Later parts:** What sunglasses do against glare is 18.64. How they move and fall off is 18.65.
- **State:** Three pairs of glasses, a tied bandana and two headbands are modeled in draft [#922](https://github.com/gumlark/blipit-legends/pull/922). Nobody wears them yet.
- **Depends on:** 21.19. **Owner:** Let players customize faces and beards

### Story 21.29: A face that fits the body

The owner on 2026-12-29: why doesn't the face change when the body's weight does? Today height and build change the body only, so a heavy player has a lean man's face.

- **Done when:** Cheeks, chin, jaw and neck get fuller or leaner with the player's weight, smoothly, on every face, in the editor while you move the slider and in the game. It stays the same person: you recognize him at every weight. Beard, hair, cap, helmet, mask and glasses still fit, and the shape that a ball hits changes with the face. Nothing new is saved, since it follows from the weight that is there. An average player looks as before. The owner sees one face at three weights first.
- **State:** Live with 3.11.0 since 2026-12-30 ([#796](https://github.com/gumlark/blipit-legends/pull/796)).
- **Depends on:** 21.19. **Owner:** Let players customize faces and beards

### Story 21.30: A swapped player keeps his position, and drags always count

Three faults that a test of the team editor found on 2026-12-30.

- **Done when:** A substitute who goes back to the bench has his own position again, and one picked by hand stays. A quick drag on a busy device moves the player. The 3D picture never shows the previous player after "Next".
- **Pull request:** [#874](https://github.com/gumlark/blipit-legends/pull/874)
- **Depends on:** Nothing unfinished. **Owner:** Improve screens for new users

### Story 21.31: A saved player keeps his face, height and skin

From a test that the owner passed on on 2026-12-30. The owner would rather have a saved player's face, height and skin stay as they are, while hair, muscle and build stay open. Skin moves from Body to Face.

- **Not settled:** The owner sees a preview first.
- **Proposed:** Eyes, nose, mouth and jaw count as the face, beard and eyebrows as hair. A new player stays open until the first save. Teams saved before this were told that looks stay open, so they stay open until their next save, which warns first. That needs a mark on saved teams. "New looks" for many players skips what is fixed, and the window that asks before saving names it. Height also changes power and speed a little, and ratings are locked after saving already.
- **Done when:** The owner has approved the preview, and old teams, unsaved drafts and backups are tested.
- **When:** After the first release of `next`.
- **Depends on:** 21.19. **Owner:** Improve screens for new users, with Let players customize faces and beards

### Story 21.32: See the players while you set the lineup

From a test that the owner passed on on 2026-12-30: small pictures of the players beside the lineup.

- **Done when:** On wide screens the lineup shows the same small pictures as the rows of the player list, and so does "Move to the bench". That one is the browser's own list today, which can't show pictures, so it becomes a list of our own that works with the keyboard and with a screen reader. Phones keep their room.
- **When:** After the first release of `next`, built with the shared player picker (27.17).
- **Depends on:** 21.19. **Owner:** Improve screens for new users

### Story 21.33: A finger outside the glove

From a test that the owner passed on on 2026-12-30.

- **Done when:** A player can wear the index finger outside the glove, as many real fielders do, chosen in the editor. An infielder's glove has been compared with a real one, in size and pocket, and what is off is mended. Catches and the glove's shape in the physics still fit.
- **Also the size:** Today every fielder has the same open glove, 29.8 cm (11.7 in) from heel to tip and 27.7 cm across. That is large for an infielder and small for an outfielder, so a size by position would be fair. The finger outside changes nothing in how the ball meets the glove; whether it can be drawn without a new model isn't known.
- **Open:** How much work the finger is, asked of the thread that makes the gloves.
- **When:** After the first release of `next`.
- **Depends on:** 18.61. **Owner:** Make 3D players move naturally, with Let players customize faces and beards for the editor

### Story 21.34: A Pitching section: how he winds up

The owner asked on 2026-12-30 whether any of a pitcher's options can be set, and said "Yes please" to a Pitching section in the team editor. Today only ratings can, such as velocity, control and movement. How he throws follows from who he is. This story is the section and everything in it that is only a look. The arm slot is 21.35.

- **Done when:** A pitcher has a Pitching section, for any player who is on the pitching staff. You choose windup, or always from the stretch, how high he kicks, how far he turns, and where he holds his hands, each in plain words. The 3D player beside it throws one pitch after each choice, with the same throw as in a game, and again when you ask. How he stands while he takes the sign and comes set is part of it. It can be stopped, and with less motion turned on in the device's settings it waits for you. With a runner on base he still pitches from the stretch.
- **Only a look:** Speed, movement, strikes and stolen bases stay the same, checked over whole games with the same seed. So it may change at any time, also in a running season, like hair.
- **It stays with him:** The owner on 2026-12-30: chosen for each player, and it stays with him until it is changed. It goes along to another team and into leagues too.
- **Nobody changes by himself:** A pitcher without a choice keeps exactly the form he has now, the same in every game. The form follows from his id today and an imported copy gets a new one, so his form is stored before he is copied. The choices are saved in the optional part `pitching` of his look, whose names are agreed, and go along in an export, an import and a backup.
- **Pitches in the same place:** His pitches (18.34, 18.35) are shown here too once they are stored, so that there is one place for everything about his pitching.
- **When:** After the first release of `next`, together with the Batting section (21.24), on the one player page (27.17). The owner sees pictures of the section first.
- **Depends on:** 12.30, 21.19, 18.57 for the preview, 27.17. **Owner:** Improve screens for new users, with Plan live pitching and swinging for the throws

### Story 21.35: Choose a pitcher's arm slot

The second part of the owner's yes of 2026-12-30: overhand, three-quarter, sidearm or submarine. Unlike the windup, this changes how the ball moves, so it is a real choice and not only a look.

- **Done when:** You choose the slot in the Pitching section (21.34) and the 3D player throws one from it. The game says in plain words what it does to the ball. The slot is stored with the player, apart from his look, and the engine and the picture read the same one. A watched game and a skipped one end the same.
- **Nobody changes by himself:** Today the slot follows from the player's id, and an imported copy gets a new id, so its pitcher can throw from another slot. A stored slot ends that. Every existing pitcher gets the one he has now, and a team saved without a choice plays exactly as before with the same seed.
- **No slot is simply the best:** Tests over thousands of games find none that always wins, and runs, strikeouts and walks stay within the targets.
- **Games and seasons under way:** Each keeps the slot it started with, like the pitches in 18.34.
- **To settle with the owner:** The owner said later on 2026-12-30 that a style stays with the player until it is changed. For the slot, which changes results, that could mean: change it at any time, and games and seasons under way keep the old one. The proposal before that was: you can choose until the team is saved the first time, then it is locked like the ratings. The owner decides whether teams saved before this may choose once.
- **Together with 18.34 and 18.35:** Slot, pitches and best pitch are stored in one step, so that saved players change their format only once. Pitches fit the arm, as 18.59 asks.
- **Not here:** A grip for each pitch comes with 27.29, in practice first. Whether an own grip may be used in real games is still open.
- **When:** After the first release of `next`.
- **Depends on:** 21.34, 18.59, 18.34. **Owner:** Improve screens for new users, with Plan live pitching and swinging for the throws and Switch to the new engine

## Epic 22: Project tools and older open work

Reviews, checks and pull requests from before the 3D work.

### Story 22.1: Game review skill

- **Pull request:** [#335](https://github.com/maniator/blipit-legends/pull/335)

### Story 22.2: Ten reviewers for game reviews

- **Done when:** Merged.
- **Pull request:** [#346](https://github.com/maniator/blipit-legends/pull/346)

### Story 22.3: Own checks for the 3D browser tests

3D tests run apart from the required checks, checks for replaced commits stop, and the last browser shard is a required check again.

- **Done when:** 3D has one check that reports on every pull request, even one that skips the 3D tests, so that it can become required (15.9).
- **Pull requests:** [#339](https://github.com/maniator/blipit-legends/pull/339), [#363](https://github.com/maniator/blipit-legends/pull/363), [#393](https://github.com/maniator/blipit-legends/pull/393) (documents-only pull requests skip the tests)

### Story 22.4: Game session refactor

Bring over what is worth keeping from [#270](https://github.com/maniator/blipit-legends/pull/270), built again on today's code. The full list, with who builds what and what is left behind, is "Brought over from pull request 270" in the [new engine PRD](new-engine/prd.md).

- **Done when:** Each league game has its own address that leads back to its schedule. A reload resumes the game, a bookmark never starts one, and a game that can't be opened says why. Seasons can be named and renamed. A season with a missing team is refused. A manager notification opens the right page. Screen readers read the update banner properly.
- **Pull request:** [#389](https://github.com/maniator/blipit-legends/pull/389). #270 was closed on 2026-12-22 with the owner's yes, and its branch is kept

### Story 22.5: Dexie storage migration foundation

First step of a move from RxDB to Dexie. Closed without merging on 2026-12-22, because nothing in the current plans needs it and its code would have to be rewritten. The idea is story 23.11.

- **Done when:** Merged or closed.
- **Pull request:** [#248](https://github.com/maniator/blipit-legends/pull/248)

### Story 22.6: PostCSS update

[#271](https://github.com/maniator/blipit-legends/pull/271) was closed on 2026-12-22: the old copy it names is pinned by styled-components and stays, and it doesn't reach players, because only the React Native build of styled-components loads it. What is left are small updates to build tools, done fresh on `master`.

- **Done when:** In `yarn.lock`, PostCSS 8.5.8 is at least 8.5.15, Vite 7.3.2 at least 7.3.3 and picomatch 4.0.3 at least 4.0.4, and the required checks pass.

### Story 22.7: README and architecture docs match the code

The owner asked on 2026-12-22 whether they are kept up to date. They didn't mention 3D or the packages, and the page on how saves are stored had old names and left out leagues.

- **Done when:** Both are merged, with the README also covering [#374](https://github.com/maniator/blipit-legends/pull/374) and [#396](https://github.com/maniator/blipit-legends/pull/396), and the two paragraphs on spotting duplicate players and teams in `docs/rxdb-persistence.md` corrected.
- **Pull requests:** [#399](https://github.com/maniator/blipit-legends/pull/399), merged, and [#398](https://github.com/maniator/blipit-legends/pull/398)

### Story 22.11: 3D players in their own package

The owner on 2026-12-22: "Which monorepo package will store the skeletons and animations etc? That will be a separate module, ya?" The 3D player models, skeletons and animations, and the code that plays them, move out of the app into a package of their own, apart from the engine and from the screens of 23.7.

It is one package, `packages/scene3d` (`@blipit/scene3d`): players, movements, ballpark, cameras and the big screen, with their models and the scripts that build them. What reads the state of a game stays in the app: turning plays into scripts, and `BroadcastScene` with the seven files around it. The owner on the same day: "Add to backlog and stack that work please". So it is built now, on top of the open 3D work.

- **Merges when:** It breaks none of the open 3D pull requests: each of them is merged first, or comes across with `scripts/broadcast/move/bring.mjs`.
- **Done when:** The app shows the same 3D as before, checked with the photo booth of 13.9. The package doesn't import from the app, and it changes no game result. The source and license of every model and animation move along, and the credits page still shows them. The package has its own README and docs. 3D is still downloaded only when it is first opened, and works offline after that. The scripts that build the models work from the new place.
- **Pull request:** [#484](https://github.com/maniator/blipit-legends/pull/484)

### Story 22.8: Shared lists stop causing conflicts

Almost every 3D pull request adds a line to `docs/broadcast/regressions.md`, `docs/broadcast/assets.md` and `credits.ts`, so they keep running into each other.

- **Done when:** Each entry has its own file, the tables in `docs/e2e-testing.md` sit next to the tests they describe, and the credits page shows the same as before.

### Story 22.9: PostHog instead of Google Analytics

The owner on 2026-12-22: "Can we add proper posthog analytics to blipit so everything in the studio is using the same analytics suite as best as possible?", and "Yes replace it" about Google Analytics. How it works: `docs/analytics.md`.

- **Done when:** The game and the help pages report page views and every event they had to BlipIt's own PostHog project, from `blipit.net` only, without cookies, saved ids, recordings, IP addresses or names. Google Analytics is gone and its cookies are removed. The Privacy section says so. Events are seen arriving from the live site.
- **Pull request:** [#475](https://github.com/maniator/blipit-legends/pull/475)

### Story 22.10: Ask before cookies and recordings

The owner wanted cookies and recordings, only for players who say yes to a small question, and approved pictures of both on 2026-12-22.

- **Done when:** Players are asked once and can change their answer later. Without a yes, everything stays as in 22.9. Recordings hide what people type and name. The rules for children have been checked, and the owner has approved the question and what a recording shows.
- **Depends on:** 22.9
- **Pull request:** [#481](https://github.com/maniator/blipit-legends/pull/481)

### Story 22.12: See the errors players run into

The owner on 2026-12-22 wants error reporting in PostHog for all of the studio's projects.

- **Done when:** Errors that nothing catches reach PostHog by themselves, with a readable place in the code, and without names or save contents.
- **Depends on:** 22.9
- **Pull request:** [#481](https://github.com/maniator/blipit-legends/pull/481)

### Story 22.13: Search engines find BlipIt and its help

The owner on 2026-12-22: "Is proper seo set up for blipit and all related pages?", and "Ok fix it all please" about the Gumlark project's advice. How it works: `docs/seo.md`.

- **Done when:** The home page says what the game is without scripts, and links to the help. The home screen keeps its one short line, as the owner asked. `/sitemap.xml` is a real site map, `robots.txt` names it and the help's, and both are submitted in Google Search Console. Every help page has its own title, description and share picture. Structured data names Gumlark as the publisher. The owner has seen the new words before they go live.

### Story 22.14: See which visits come from search

The owner on 2026-12-22: "And how analytics for seo stuff should be set up". It needs no new events and no change to the game or the help, which already report the site a visitor came from.

- **Done when:** The BlipIt dashboard in PostHog shows visits from search engines and AI assistants, the first page of those visits, and how many of the search visits start a game. It counts visits, not people, and shows the help apart from the game.
- **Not now:** Linking Google Search Console to PostHog. The studio looks again at about 100 search clicks a month.

### Story 22.15: Run only the checks a change needs

The owner on 2026-12-22, about the code moving into packages: "And then we can have ci run based on what package module changed, yea?"

- **Done when:** A pull request checks the packages it changes, the packages that use them, and the app's unit tests that import what changed. App changes skip the package tests. Shared files, and every push to `master`, still run everything. The required checks always report. Which change runs what is in `docs/e2e-testing.md`.
- **Depends on:** 22.11
- **Pull request:** [#495](https://github.com/gumlark/blipit-legends/pull/495)

### Story 22.20: Every build says which release it is

The owner on 2026-12-22: "we need to stamp and do version releases like verticopolis".

- **Done when:** `/version.json`, every analytics event of the game and the help pages, and every exported save carry the number in `package.json`; the first two also the commit. Seen on an event from the live site.

### Story 22.16: A staging site

The owner on 2026-12-22: "every merge to main won't goto prod", and a staging address like the one Verticopolis has.

- **Done when:** `staging.blipit.net` shows the newest `master`, keeps its own saves, stays out of search engines and opens on a phone. Its analytics arrive and stay apart from the players' numbers.
- **Depends on:** 22.20

### Story 22.17: Releases with a number

Only a release goes to `blipit.net`. Merges keep going live as before until this works from start to end.

- **Done when:** Merging a release pull request raises the number, writes the changelog from the notes in `.changes/`, tags the commit, publishes a GitHub release and puts it live. An older release can be put back in one short, written step, and that has been tried. The owner has approved how players see the number and the notes.
- **Depends on:** 22.20, 22.16
- **Pull request:** [#520](https://github.com/maniator/blipit-legends/pull/520)

### Story 22.18: Know where visits come from and how long they last

The numbers can't tell an arrival from a page opened inside the site, or a game that was watched from one that ran by itself. The owner asked on 2026-12-22 to find and fill such gaps, and to count visits between the studio's sites.

- **Done when:** Every event says whether the app is installed. Page views say where they came from. The time a game runs in front of the player is reported, in Classic too. The link to the studio's site is counted. Errors on the help pages arrive. The event list and the Privacy section say all of it, and each event has been seen once on the live site.
- **Depends on:** 22.9, 22.12

### Story 22.23: The studio's privacy text and window

One privacy text for all of the studio's games, with a small window in each game.

- **Done when:** The home screen and the help open a short privacy window with a "Don't count me" switch and a link to the studio's policy. Language and country are reported only from then on. The owner has seen pictures of it on phone and desktop before it goes live.
- **Depends on:** 22.18 and 22.17
- **Proposed by the studio on 2026-12-29, in this order:** link "Privacy" and "What we collect" to `https://gumlark.com/privacy` from the home screen and the help. Then take the old privacy text out of `help-site/src/content/docs/saves.mdx`. The studio's page has to cover the choice not to be counted first. Tell the studio when the link is live.

### Story 22.19: Know what managers, leagues and teams do, and leave tests out

The rest of the gaps found for 22.18, and the owner's wish of 2026-12-22 that visits by tests and AI don't count, on the live site, staging or a preview.

- **Done when:** The answers to the manager's questions, seasons that start, end or are given up, saved teams, saves that fail and games that get stuck are reported, and every game says which engine played it. Tests, previews, robots and pages opened with `?count=off` send nothing, and `?count=test` sends with a mark. The event list and the Privacy section say all of it, and each event has been seen once on the live site.
- **Depends on:** 22.18

### Story 22.21: Faster checks

The owner on 2026-12-22, about the checks on GitHub: "because this is ridiculous, it's so slow."

- **Done when:** The checks of a full run take clearly less machine time, and the slowest one is no longer about twice as long as the others. No test is dropped, no check stops being required, and the coverage limits stay.
- **Decided by the owner on 2026-12-22:** The Pixel 5 and the iPhone 15 Pro Max run only on `master`, after a merge.
- **Depends on:** 22.15
- **Pull request:** [#514](https://github.com/gumlark/blipit-legends/pull/514)

### Story 22.22: Say what is new, and keep an update in reach

The owner on 2026-12-22: "how do we signal to a user that closed this modal that an update is waiting?" The studio's games share one answer.

- **Done when:** The notice of a new version shows its number and up to three lines of what is new, with Later and Update now. After Later, an Update button stays on every page and in games. The help lists every release. Updating in the middle of a game goes on from the same pitch, and if the game can't be saved nothing reloads. The owner has seen a phone and a desktop picture.
- **Depends on:** 22.17
- **Pull request:** [#520](https://github.com/maniator/blipit-legends/pull/520)

### Story 22.24: Send Legends events through the official PostHog SDK

- **Priority** P1. The studio wants every Gumlark app to use the official SDK for its PostHog events. Coordinate Verticopolis Web and other apps with their owners.
- **Owner** Legends analytics lead, with the release coordinator. Follow up on 22.9, 22.10, 22.12, 22.16, 22.18 and 22.19.
- **Scope** Replace the custom PostHog transport for game, help, error and performance events. Keep the typed event checks and consent controls. Use a single sender for each event, including when the recorder is active. Keep the separate Vercel integration unchanged.
- **Approved diagnostics** Allow SDK dead clicks for fixed button names and INP, LCP and CLS component labels for approved regions. Drop unknown controls and keep numeric timings for unknown targets. Verify private labels, selectors and resource URLs never leave the client, pending clicks clear on navigation or opt-out, and recording remains independent.
- **Done when** The [production verification checklist](../../docs/analytics.md#posthog-sdk-migration) passes on both Legends production hosts and their staging counterparts. Confirm the destination of real browser requests, safe page exits and Web Vitals, accurate session IDs and a production report that counts anonymous returning visits independently of recording. Record the release and any remaining data gaps.
- **Tests** Cover first visits, reloads, fresh tabs, 24-hour rollover, help pages, history navigation and restored pages. Exercise all three privacy choices, migration of saved choices, browser privacy signals, offline use and blocked requests. Verify that declining recording still allows anonymous counts and that opting out stops queued sends. Use intercepted requests and synthetic data for automated tests.

### Story 22.25: Release a hotfix while staging holds other work

Asked for by the owner on 2026-12-29. The first case is 3.4.1 (PR 665): two fixes from `master`, on top of 3.4.0.

- **Done when:** "Cut release" can make a hotfix release from the version that is live, with only the chosen commits. It gets the same checks and the same independent review as any other release, and nothing else that waits on staging comes along. Its version, changelog lines and fixes get back to `master`, without a note that is announced twice and without a second release. The steps are written in "Versioning" in `CONTRIBUTING.md`, and one hotfix has gone through them.
- **Still open:** how it works in detail. The releases thread sends its recommendation, and the owner decides.
- **Order:** Before 3.4.1 goes live. **Owner:** Run releases, analytics and search.
- **Depends on:** 22.16, 22.17

### Story 22.26: Rename master to main

Asked for by the owner on 2026-12-29. Prepared next to the release, and done only when that release is live and the owner has said go.

- **First:** The workflows, staging and the release scripts work with either name (`claude/main-or-master-1229`), merged after the release and before the rename.
- **Done when:** The branch is called `main` on GitHub and on staging. Its required checks and its protection hold at every moment, open pull requests point at it, and one normal pull request has gone through checks, merge and staging. blipit.net showed the same version throughout. Every thread and every copy on a computer follows the new name, and the documents say `main`. The way back is written down before the first step.
- **Later:** The old name leaves the workflows and scripts once every open branch is up to date.
- **Depends on:** 22.25. **Owner:** Run releases, analytics and search

### Story 22.27: See when 3D fails and where people leave

A phone that closes the page never throws an error, so those visits vanished without a word.

- **Done when:** Every visit reports how and on which page it ended. A visit that leaves while 3D loads says how far it got, and a page that the device closed is reported the next time a game opens. Leaving isn't counted as a failed download, and a failed download says why: a missing file, no connection or no space. One chart page shows 3D starts, load times, failures and leaving, by kind of device. Checked with real reports from a phone after the release. Only fixed codes and numbers are sent, listed in `docs/analytics.md`, and the privacy choices hold for all of them.
- **Depends on:** 15.14, for the reports about 3D
- **Owner:** Run releases, analytics and search, with Make the 3D picture look real for the reasons of a failure

### Story 22.28: Keep reports made offline and send them later

The game works without a connection, but what happens then is never counted.

- **Done when:** Reports made without a connection wait on the device and go out once it is back, each once and with the time it happened. Few are kept, for a few days, and the oldest go first. Reports never crowd out a save: when the device is full, they are dropped. Someone who chooses not to be counted, or whose browser asks for it, has nothing kept, and changing that choice empties what waits. Our own visits stay out. The privacy text says that reports can wait on the device. Tested with a game played offline, a closed tab, two tabs and a full device.
- **Depends on:** 22.27
- **Owner:** Run releases, analytics and search

### Story 22.29: A Rapier skill and a physics engineer among the reviewers

Asked for by the owner on 2026-12-29: read all of Rapier's documentation, and make a skill and a persona that uses it.

- **Done when:** `.agents/skills/blipit-rapier-physics` says how Rapier 0.21.0 works, where it surprises and what we measured, each fact marked as documented or measured. Joss, the physics engineer, is one of the reviewers and uses it. An independent review has checked the facts against Rapier's own source.
- **Pull request:** [#686](https://github.com/gumlark/blipit-legends/pull/686), corrections in [#687](https://github.com/gumlark/blipit-legends/pull/687)
- **Owner:** Switch to the new engine

### Story 22.30: Every new feature ships with its usage reports

The owner on 2026-12-29 asked whether batting practice has proper usage reports, and if not, to make it a rule for new features. Practice reports three things so far: that it was opened, how somebody swings, and how much was played.

- **The rule:** `AGENTS.md` says that a new feature ships with its reports, listed in `docs/analytics.md`, and with a chart. Reports hold totals and fixed words only, never who, and follow the player's privacy choices.
- **Practice now:** Check that 3.7.0's reports really arrive, and give practice its own row of charts.
- **Practice's gaps:** List what isn't reported yet and give it to the threads that build there, for their next pull requests. Candidates: a 3D picture that was lost or failed, Flick or Tap, swipes up and down, distances, refills of the basket, and changed settings.
- **Done when:** The rule is in, the chart row shows real numbers, and each gap is either reported or written down with a reason why not.
- **Order:** After the next release. **Depends on:** Nothing unfinished. **Owner:** Run releases, analytics and search, with Plan live pitching and swinging and Improve screens for new users for the gaps

### Story 22.31: Offer an update sooner

The owner on 2026-12-29 wondered why the installed app on a phone takes about a minute to get an update.

- **First, find out:** When the app looks for a new version, how much it loads before the message appears, and how much of that hasn't changed since the last version. Then say what would make it quicker.
- **Done when:** The answer is written here with measurements from a phone, and the owner has chosen what to build, if anything. An update still works offline afterwards and never interrupts a game.
- **Found:** The browser fetches only three files of a new version at a time, and most are tiny. [#724](https://github.com/gumlark/blipit-legends/pull/724) fetches six at a time. On a slowed test server, with 0.3 s for each answer, an update took 16 s instead of 46. Not measured on a real phone yet. What else would help is in 22.32 and 22.33.
- **Order:** After the next release. **Depends on:** Nothing unfinished. **Owner:** Run releases, analytics and search

### Story 22.32: Fewer and larger files in an update

Found while looking for the reason in 22.31. From 3.7.0 to 3.8.0 an update fetched 146 files, 1.2 MB in all, and 79 of them were under 3 kB. Most of the wait is asking for each one.

- **Done when:** The many tiny files are joined, so that an update asks for far fewer. A small change still doesn't make people load everything again. The first page isn't slower, and offline play works. Time and number of files before and after are written here, from a real phone if possible.
- **Depends on:** 22.31. **Owner:** Run releases, analytics and search

### Story 22.33: Save the help pages after an update, outside of it

Found while looking for the reason in 22.31. Of the 146 files in the update to 3.8.0, 25 were help pages.

- **Done when:** An update is ready without waiting for the help. The help is saved right afterwards and still works offline, always in the version of the game.
- **Depends on:** 22.31. **Owner:** Run releases, analytics and search

### Story 22.34: Move to Node 26

The owner asked on 2026-12-30 whether the app's Node version should be updated, with Node 26 on his own computer. BlipIt is built and tested with Node 24. Players don't notice it: nothing of Node runs in their browser.

- **No hurry:** Node 26 has long-term support since 2026-10-28. Node 24 still gets security fixes until 2028-04-30.
- **A small pull request of its own:** `.nvmrc`, which all GitHub checks read, and `engines` in `package.json`, which Vercel follows ([its versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)). Then the pages that name Node 24, and the commands for the Playwright container. Vercel's own setting is put on 26 too, so that both say the same.
- **Done when:** All checks pass on 26: units, browsers, the 3D pictures, the help site and the release run. The same seeds give the same games as on 24. A preview and staging are built with 26. Whoever has 24 on their computer gets a clear word on how to switch, with NVM or without.
- **When:** Our proposal, not answered by the owner yet: right after the first release of `next`. Before it, a red check should have one possible cause less.
- **Depends on:** Nothing unfinished. **Owner:** Run releases, analytics and search

### Story 22.35: Update now does something on a poor connection

On a phone, Update now did nothing on 2026-12-30: no reload and no word.

- **Done when:** A tap on Update now always shows at once that something happens. If the new version can't be fetched, it says so and can be tried again, and the game in progress is kept. A browser test does it on a slow and on a broken connection.
- **State:** In `master` since 2026-12-30 with [#863](https://github.com/gumlark/blipit-legends/pull/863), for the release after 3.14.0.
- **Known gap:** While a second window still holds the old version, reloading the updated window brings the old one back until it lets go.
- **Later:** The service worker gives up its own stuck downloads when it is asked to let go. Then the way around it is hardly ever needed.
- **Depends on:** Nothing unfinished. **Owner:** Run releases, analytics and search

### Story 22.36: A simpler question about recording

The owner on 2026-12-30: the question with three buttons is confusing and may scare people. It should be like the one in Verticopolis, with its words and two buttons, OK and No thanks. As soon as possible.

- **Done when:** Two buttons, and links to the studio's policy and to "Don't count me". Nothing is recorded before OK, closing the question is never a yes, and earlier answers stay. Every sentence is true for BlipIt, so the ones about cookies and the main language are left out. On small phones held sideways the home page stays within reach.
- **With it:** An Install button on the home screen, as in Verticopolis: the browser's own window where there is one, otherwise the steps, and gone in the installed app.
- **Pull request:** [#875](https://github.com/gumlark/blipit-legends/pull/875)
- **Later:** On a phone held sideways the two answers can lie below the edge until you scroll; beside the words they would show. The country in the text comes from Vercel Analytics. Look at that sentence again when it goes. The studio's policy has to name the same button for people under 16.
- **Since then:** [#886](https://github.com/gumlark/blipit-legends/pull/886) keeps both answers in sight on a phone held sideways and puts the choice and the policy link in Settings.
- **Depends on:** Nothing unfinished. **Owner:** Run releases, analytics and search

### Story 22.37: One player ID across BlipIt's sports games, only after OK

The owner asked for it on 2026-12-30: know when the same player comes back, and which of the studio's sports games he plays, if he said OK to it.

- **Without an OK nothing changes:** Visits are counted as before, and nobody is recognized from one visit to the next.
- **After OK:** One random ID in a cookie that only blipit.net and its subdomains can read. It ends half a year after the last visit, and at the latest a year after the OK. Then the question comes again. An earlier OK is asked again too, because the question didn't mention this.
- **No thanks and "Don't count me"** delete the ID at once, in every game, also in a window that is open somewhere else, and what comes before is never joined to what comes after.
- **Done when:** The question, Settings, Help and the studio's policy say the same. The policy is live before the release. The saved charts that count unique users are looked at again, since one person is now one user.
- **State:** [#898](https://github.com/gumlark/blipit-legends/pull/898), reviewed several times, in the first follow-up batch ([#902](https://github.com/gumlark/blipit-legends/pull/902)).
- **Depends on:** 22.36. **Owner:** Run releases, analytics and search

### Story 22.38: Unit tests that test one unit, and checks that are quick again

Asked for by the owner on 2026-12-30: "unit tests test that way, testing a unit and nothing outside, outside is mocked", integration tests are "as advertised", and the rule goes into all agent rules and skills, so that the checks don't swell again. Other work in progress waits for the first part.

- **The rule:** A unit test tests one unit. What has behavior of its own is mocked: stores, the engine, the network, the clock, other components. Types, constants and tiny pure helpers may stay real. An integration test checks how real parts work together. It is no slow unit test with a new name.
- **The audit:** All 969 unit test files, each with a plan: 528 stay, 257 are integration tests, 103 are cut in two, 54 only need mocks, 17 join another test and 10 go. The 528 are looked at again against the rule above, not only by their time.
- **First part, its own pull request:** The integration tests get their own ending and group. A pull request runs them only when code they use changes, and `master` runs them all. All unit tests run in one job, without parts. A guard names a unit test that loads Three.js or Rapier, or takes too long. The rules stand in the testing document, with a short version in every file that agents read and in the skills that write or review tests.
- **Second part, area by area:** The mocks, the cuts and the joins, with one commit per area.
- **The commit hook:** Every commit runs all unit tests that it touches, and leaves only the integration tests to GitHub. `long-unit-tests.json` and `slow-unit-tests.json` shrink and then go. A fresh clone gets its hooks by itself, if that can be done.
- **Done when:** No rule of the game or fixed fault loses its test: code broken on purpose in each area still makes a test fail. The coverage limits stay where they are. The required checks keep their names, or the merge rules change with them. All unit tests take about 10 minutes of machine time, where the audit measured about 5 hours for all tests, and the time of a usual commit is measured before and after.
- **Later, a small pull request each:** The same rules in `blipit-core` and the studio's other games.
- **Depends on:** [#925](https://github.com/gumlark/blipit-legends/pull/925), which films a game once for all tests of a file. **Owner:** Use mocks in all unit tests

### Story 22.39: Quicker integration tests, and fewer browser tests

Asked for by the owner on 2026-12-30: "there must be a way to get integration tests down below 14 mins", "why do we need to play them out fully vs using a fixture?", and the list of what is slow and its fix in the repository.

- **Integration tests:** 97 slow files, each with its time, its fix and how far it is, in `docs/test-audit/slow-integration-tests.md`. Most start from a few saved plays instead of films of whole games.
- **Browser tests:** 798 tests, each with whether it stays, joins another, moves down or goes, and why, in `docs/test-audit/browser-tests-list.md`. The steps and their order are in `browser-tests.md` beside it. First the ones that fail by chance, then one Chrome and one Safari, then the rest.
- **Together:** One pull request, [#959](https://github.com/gumlark/blipit-legends/pull/959), after 22.38. Each piece is reviewed as it joins, and the list in the description is kept current.
- **Done when:** No integration test file takes over a minute on GitHub, and the longest part about 3 minutes. Before a test goes, the code it guards was broken and another test failed.
- **Depends on:** 22.38. **Owner:** Use mocks in all unit tests

## Epic 23: Later, once the current work is in

Wishes and plans kept for later. Each needs its own requirements before work starts.

### Story 23.1: Play it yourself

Pitch, swing, field and run yourself. Planned on 2026-12-29 as Epic 27, which replaces this story.

- **Done when:** The stories of Epic 27 are done.
- **Depends on:** 27.10, for the part without fielding and running (27.13)

### Story 23.2: More manager calls

More control, like baseball sims of the late 90s and early 2000s.

- **Depends on:** 18.7
- **Done when:** Requirements written.

### Story 23.3: Real ads on stadium signs

Paid ads in the park. Settle first whether MLB team and city names may be used in a game that earns money.

- **Done when:** The names question is answered, then requirements are written.

### Story 23.4: Height and weight in player stats

Stored and editable, and matched by the 3D body.

- **Depends on:** 18.18, because height sets the strike zone, and 19.13, because it changes saved players
- **Done when:** A changed height shows in 3D and sets the strike zone.

### Story 23.15: A screen to create a player

A later idea of the owner's from 2026-12-22, "after we set up the monorepo properly": "a character creation screen to set height, weight, and all the facial and body features". The face comes first, as 21.19. Nobody builds the rest yet.

- **Done when:** You can set a player's height, weight, face and body features and see the player in 3D while you do. The look is saved with the player and is the same in every game. The rest gets worked out with the owner first.
- **Depends on:** saved looks for every player (12.23), 21.19, 22.11, 23.4, 23.7

### Story 23.5: Varied stadiums and jerseys

Parks and jersey designs you can pick. Trim that differs by club comes with 12.3.

- **Done when:** Requirements written.

### Story 23.6: 3D as the default view

New games open in 3D.

- **Depends on:** 15.7 and 18.18
- **Done when:** The owner gives a final yes.

### Story 23.7: Screens in their own package

Move the screens to their own package in the monorepo. The 3D parts get one of their own (22.11). The engine already has one, and the rules for teams, stats and seasons have theirs since 19.11.

On 2026-12-22 the owner agreed to wait until the new engine is in. The move renames nearly every file, so new 3D work would have to pause for it, and the old code would be moved only to be deleted.

- **Depends on:** 18.7
- **Done when:** The app builds from the new package with no visible change.

### Story 23.8: Light and dark mode

Stages A to E in [light-dark-mode/plan.md](light-dark-mode/plan.md).

- **Done when:** See the plan. It is older than 3D and the help site, so check its file lists first. Text keeps 4.5:1 contrast in both modes, and the choice survives a reload.

### Story 23.9: Settings page

The `/settings` page from [docs/settings-ia.md](../../docs/settings-ia.md).

- **Depends on:** 18.18
- **Done when:** The spec is updated for the 3D settings. Then every setting that isn't about the current game is on `/settings`, with the same saved values.

### Story 23.12: Real people record the announcers

Shelved by the owner on 2026-12-22: the computer-made voices of 14.12 are the plan. This comes back only if those don't satisfy the owner.

A script for recording both announcers, Walt Brannigan and Jim Calder, is ready and kept in the project, not in this repository. It is three PDFs with about 3,250 numbered lines. The lines heard most come first, after a test of ten lines.

- **Starts when:** The owner has listened to both computer-made voices and wants people instead.
- **Before recording:** Write the script again if the announcers' words changed, but never renumber it once recording has begun. The ten test lines come first, with the reader's written permission to use the recordings in the game.
- **In parts:** Jim's first 74 lines, about 20 minutes, then 420 of Walt's, about an hour and a half. All of it is an estimated 3 hours for Jim and 6.5 for Walt. Before Walt can switch over, he needs a few more lines without names: with only those 420 he stays silent on 3 to 7 plays a game.
- **Done when:** An announcer switches to the recordings only when they can carry a whole game, and a person's voice and a computer's are never mixed for one announcer. The credits say who speaks, and the note that the voices are AI goes away for that announcer.
- **Depends on:** 14.12

### Story 23.13: An online paid service

An idea of the owner's from 2026-12-22, for the backlog only. Nobody plans or builds it, and what it would include is open.

- **The owner decides first:** what is paid and what stays free, whether players get accounts, and what it may cost to run. Also what it offers beyond a server that people run themselves (23.14).
- **Depends on:** 19.12, because online saves need all saving in one place, and 23.14
- **Done when:** Written once the owner has decided.

### Story 23.14: A server anyone can run

The owner on 2026-12-22: "we can add a server package that anyone can run to host online services if we ever don't host ourselves (and give people an option to add a server) like Minecraft does". For the backlog only. Nobody plans or builds it yet.

- **How it could work:** A server package in the monorepo, and a setting in the game to add a server by its address. A server of our own would run the same package. The engine and league packages already run without screens or a database, so a server could use them as they are.
- **Done when:** Its requirements come first. Proposed for them: the server decides every result, not the player's device, so nobody can cheat. The game keeps working offline without any server.
- **Depends on:** 18.18, 19.12

### Story 23.16: The game in the phone app stores

Asked for by the owner on 2026-12-29, for later: the whole game, with the practice modes, as an app on Google Play and in Apple's App Store. The PRD leaves store apps out of the first version, so change it when this starts.

- **Settle first:**
  - How the web app is wrapped for each store. Apple turns down apps that are little more than a website, so the app needs to work fully offline and feel at home on the phone. Check both stores' current rules then.
  - How saves move. The app may not see what the browser saved, so players need an easy way across. The backup file is a start.
  - What comes inside the app and what is downloaded later: 3D files, faces and both voice packs, within each store's size limits and without a connection.
  - Whether 3D runs well and stays up inside the app on real phones (15.7, 15.13).
  - Names and licenses: the game's name in each store, and every picture, sound, voice, font and library checked for use in a store app.
  - The privacy forms and age rating, which must match the privacy text (22.23) and what the app really sends.
  - Who releases it, how store reviews fit with our own releases and hotfixes, and how long an old version must keep opening saves.
  - Developer accounts. They cost money and belong to the studio, so the owner opens them.
- **Done when:** Requirements written and agreed with the owner. Then: the app installs from both stores on real phones, plays a whole 3D game with voices without a connection, and opens a backup made in the browser with nothing lost.
- **Depends on:** 27.14, 27.15

### Story 23.17: A hidden bonus for one player name

A wish of 2026-12-30, just for fun.

- **What it does:** A player given one particular name gets some extra powers. The name is not written down here.
- **To settle when it is built:** What the powers are, and whether that player stays out of league results and records or is plainly marked, so that games stay fair.
- **Done when:** The powers work, nothing changes for any other name, and league results and records stay fair.
- **Depends on:** Nothing unfinished. **Owner:** Improve leagues, stats and saves

### Story 23.11: Replace RxDB with plain Dexie

RxDB, the database library, is pinned to a beta and limits how many tables can be open: 16 there, 13 in the current release. Blipit now has 13. It also can't save to two tables in one step. Dexie, which RxDB uses underneath, has neither limit.

- **Starts when:** The old engine is gone (18.7), and the storage module, the only code that touches the database, is in together with backup and restore (19.12 and 19.13). Even then, only if a 14th open table is needed, a browser or security problem has no fix in an RxDB version that fits, or RxDB is shown to cause slowness or lost data.
- **Start fresh:** [#248](https://github.com/maniator/blipit-legends/pull/248) is reference only. Its branch, `storage/dexie-migration-foundation-v2`, keeps the plan.
- **Keep from it:** Old save files must still import, so their signature key `ballgame:rxdb:v1` never changes. Copy the data once, never reset it, and never write to both databases.
- **Fix in its plan:** The copy leaves out seasons and the new engine's games. If it is cut short, the next try refuses to run. Switching back to RxDB can leave games behind on the other side. Its newer Dexie can't load beside the one RxDB brings.
- **Done when:** A real old database, seasons included, opens with every record intact, an interrupted copy finishes on the next try, and RxDB is gone.

## Epic 24: What new users ran into

Problems found on 2026-12-22 by testers who played the live site as new users, and by the owner in a live game.

### Story 24.1: Create a team without getting stuck

Making a team was the lowest-graded part of the new-user test: "Generate Random" wiped the typed name, one empty spot meant starting over, errors came one at a time, new players broke the stat limits, and a reload lost everything.

- **Done when:** A typed name, city and short name stay when players are generated. Open spots can be filled, and the last roster brought back. Every problem is listed at once, next to Save. Unsaved work survives a reload. Stats stay closed until asked for.
- **Pull request:** [#491](https://github.com/maniator/blipit-legends/pull/491)

### Story 24.2: Say what each strategy does

The owner on 2026-12-22: "We should also define what all these mean in the live game, no?" and that the native list should not be used. Design and accessibility reviews agreed.

- **Done when:** A list that is a bottom sheet on phones and opens in place elsewhere, in Classic and 3D, says what each strategy gains and costs, in words measured in whole games. The pinch hitter's question says it too. Looking through the list never changes the game.
- **Pull request:** [#491](https://github.com/maniator/blipit-legends/pull/491)

### Story 24.3: Show the field on small phones

In Manager Mode on a 360 by 640 phone the controls took all the room and the field was gone.

- **Done when:** On phones the field comes right after the score, and the field and the pause button are both in view at 360 by 640. No control is lost.
- **Pull request:** [#491](https://github.com/maniator/blipit-legends/pull/491)

### Story 24.4: Keep technical extras out of the way

Boxes for pasted JSON on Teams and Saves, a seed box between a new user and Play Ball, and a career stats page full of zeros.

- **Done when:** Pasting is folded away, the seed comes after Play Ball, and career stats opens on a team that has played or says how to get stats.
- **Pull request:** [#491](https://github.com/maniator/blipit-legends/pull/491)

### Story 24.5: Tidy the panels left over from Classic

The owner on 2026-12-22: "should we remove some things that were needed in classic like the logs shown to the user?" They then chose to tidy both views. The Hit Log and the play-by-play told the same game twice, neither well: the play-by-play named no batters.

- **Done when:** The play-by-play has a line for each play, by name, also after a reload, and a button for every pitch and manager's decision. The Hit Log is gone, the umpires are folded, and player details show only for a picked batter. In 3D all of it is one closed line under the picture, and screen readers hear each play's result in both views, never before it is shown.
- **Pull request:** [#491](https://github.com/maniator/blipit-legends/pull/491)

### Story 24.6: Rename a saved team and its players

Every field of a saved team was locked, so a typo in a name stayed for good. The owner on 2026-12-22 chose "Names yes, ratings stay locked".

- **Done when:** A saved team's name, city and short name and its players' names can be changed, and the new names show in the career pages. Ratings stay locked. A team in a running season keeps its names until the season is over, and the page says so.

### Story 24.7: One standard for windows and buttons

The browser's own question boxes, and buttons that swap sides from screen to screen, made testers unsure what a tap would do.

- **Done when:** `docs/windows-and-buttons.md` holds the rules shared with the studio's other games, and deleting a team or save and leaving the team editor with unsaved changes ask in the game's own window, which follows them.
- **Left:** The [Codex dialog design swarm](league-and-staging-qa.md#dialog-design-swarm) owns the remaining seven prompts. Preserve warnings, cancellation, focus, keyboard behavior and safe rechecks. Include league batches, playoff games, existing progress, the oldest save and league rewind.

### Story 24.8: The newest tab gets the game

The owner on 2026-12-29: opening a game that is already open in another tab gives "a weird error message", and somebody with many tabs open has to hunt for the old one. The owner asked whether the other tab can close or pause.

- **Done when:** Opening a game in a new tab brings it there. The older tab saves, stops and says that the game moved, with a button to bring it back. A different game in another tab is paused. It works for a tab that is asleep and for one that runs an earlier version. The older tab's progress is stored before the new one goes on, and no play is lost or counted twice, league games included. A test covers a tab that never answers.
- **Owner:** Improve screens for new users. The claim on a game (`claimGame`) belongs to the storage code, so changes to it are agreed with Improve leagues, stats and saves.

### Story 24.9: Backup and restore without hunting for tabs

"Back up or restore progress" says "Close the other Legends tabs or app windows on this site, then try again". The handover of 24.8 could spare players that hunt.

- **Done when:** Backing up or restoring asks the other tabs to save and stop by itself. Only a tab that doesn't answer has to be closed by hand, and the page says so. Nothing is written by another tab while a restore runs, and the other tabs say what happened.
- **Depends on:** 24.8

### Story 24.10: Fewer Home buttons

The owner on 2026-12-29, as a follow-up to PR 677: the Home button on many pages is redundant, because the logo in the header leads home.

- **Done when:** Pages with the header have no separate Home link. Links that lead somewhere else, such as from a player's page or a league's pages, stay, and so does a way home where there is no header. The logo is plainly a link home by touch, by keyboard and for a screen reader. Browser tests and help texts no longer speak of the Home link.
- **State:** Live with 3.10.0 since 2026-12-30 ([#745](https://github.com/gumlark/blipit-legends/pull/745)).
- **Depends on:** PR 677 in master. **Owner:** Improve screens for new users

### Story 24.11: A new home page, and a page for practice

The owner on 2026-12-29, when Practice joined the home page: the buttons should line up with any number of them. They chose one of eight concepts, the version that the group of designers made together.

- **Done when:** Start a League, Exhibition and Practice are in the picture. Below it, one list called "Your clubhouse" leads to leagues, teams, saves and career stats. Nothing moves when an entry fills up; only its small text changes. "Pick up where you left off" shows the last game and the next game of each league. Start a League keeps its words. The Practice page has batting large, and pitching as a slim row that is plainly off, without a button's shape, an arrow or a reaction to the pointer. It works with doubled text, by keyboard and at 320 pixels.
- **Pull request:** [#677](https://github.com/gumlark/blipit-legends/pull/677), together with 27.14. **Owner:** Improve screens for new users

### Story 24.12: Shorter broadcast settings, and a camera button

The owner on 2026-12-29: the broadcast settings are far too long, worst on phones, and it is hard to find anything in them. They also asked whether cameras belong in a menu of their own.

- **Done when:** A camera button sits on the picture's own bar on every size, with the ways to watch, the cameras and the automatic replays. The gear opens a short list that leads to pages, and each row shows its current value. Every setting of today is still there, a tester finds quality and resolution without help, and focus returns to the row it came from. The owner has seen real screenshots before it is merged.
- **The same settings in batting practice:** Practice has the game's picture quality, resolution, motion and sound, and its pause screen looks like the game's settings. Both are built from the same parts: panel, header, rows, switches, sliders and pages. Each screen only says which rows it has. The shared parts hold no baseball words, so that other games can use them later. A change in one place counts in the other.
- **Sound is easy to find:** One slider for all sound comes first, and the row for the single volumes right under it says what is inside. No sound option of 3.7.0 is gone.
- **State:** In `master` with [#704](https://github.com/gumlark/blipit-legends/pull/704) (batch #709). [#716](https://github.com/gumlark/blipit-legends/pull/716), in batch #718, makes one camera menu of it: a seat and a player stay under the same tabs.
- **Order:** After #694, which changes the same pause screen.
- **Depends on:** Nothing unfinished. **Owner:** Improve screens for new users

### Story 24.13: Show that a team is being saved

The owner on 2026-12-29, after saving a team on a slow device seemed to do nothing: it needs a window that says it is saving.

- **Done when:** Saving a team, starting a league and starting the next season show a small window while they work. It appears before the slow part starts, and is announced to a screen reader. A second tap can't save twice. A test covers it on a slowed processor.
- **State:** Started on `claude/saving-window-1798566587`, paused for the release.
- **Depends on:** Nothing unfinished. **Owner:** Improve screens for new users

### Story 24.14: A crash report you can copy

The owner on 2026-12-29 came back to batting practice on a phone, got the crash screen and asked for a way to get the crash data.

- **Done when:** The crash screen has a report to copy, with the version, page, error, browser and the last steps before it. It holds no names and no IDs and is never sent by itself. It stays on the device for 30 days and is offered on the Contact page after a reload. The screen no longer guesses that saves are damaged, and has no button that erases anything.
- **State:** On `master` with PR 684. The crash itself, a phone that takes the 3D picture away in the background, was fixed in PR 677.
- **Owner:** Improve screens for new users

### Story 24.15: Main buttons in settings and practice match the rest of the app

The owner on 2026-12-29, looking at the new settings and batting practice ([#704](https://github.com/gumlark/blipit-legends/pull/704)): the yellow main buttons there match no other part of the app.

- **Done when:** The main buttons in the broadcast settings and on every batting practice screen look like the main buttons elsewhere, taken from the button rules in `docs/style-guide.md` and the shared colors, not from colors of their own. That includes how they look when pointed at, focused, pressed and switched off. Text on them is easy to read (contrast of at least 4.5 to 1). If the style guide and the app disagree, the difference is settled in the style guide first. The owner has seen pictures on a phone and a desktop, beside a button from another page.
- **Order:** A follow-up, after 24.12 is in.
- **Depends on:** 24.12. **Owner:** Improve screens for new users

### Story 24.16: Designs that are settled can be reused

The owner asked on 2026-12-30 whether the new designs have been carried over to the shared components or elsewhere for reuse, and said "Yes please" to putting that in the backlog.

- **What it does:** A design moves into the shared components package once it is settled, so that there is one copy of it.
- **Order:** First the two-button recording question and the Install button (22.36), after 3.14.3. Then the player page with the buttons at the sides (27.17), built from the start so that it can move. Then the controls over the practice picture, once the owner has picked their design.
- **Done when:** Each of these lives in the shared package, this game uses it from there, and it looks and works as before, at phone and desktop sizes, by keyboard and with a screen reader.
- **Depends on:** 22.36. **Owner:** Improve screens for new users

## Shipped without a story

Between 2026-12-23 and 2026-12-28 these went live without a story of their own. The [changelog](../../CHANGELOG.md) has the details.

| What                                                                                         | Pull requests           | Release |
| -------------------------------------------------------------------------------------------- | ----------------------- | ------- |
| Teams of 26, and a league that needs full rosters                                            | 577                     | 2.0.0   |
| No import and export of single teams and games                                               | 577                     | 2.0.0   |
| Only your own team can be managed in a league                                                | 573                     | 2.0.0   |
| Tag-ups, double plays called as they happen, "Let's go" with the team's name                 | 579                     | 2.0.0   |
| One seed decides a whole season                                                              | 564                     | 2.0.1   |
| New home screen, a menu on every page, road jerseys in the team's color                      | 583, 584                | 2.1.0   |
| Bat, ball, glove, tag and slide contact by physics                                           | 591, 598, 599, 600, 601 | 3.0.0   |
| Pickoffs, the three-batter rule, fans who reach for balls, league crowds, radio with a field | 618, 619, 621           | 3.1.0   |
| Larger captions, less motion, 3D resolution, a bunt between pitches                          | 632, 637, 638           | 3.3.0   |

## Epic 25: A first game and a season players can trust

See the [3.x review map](3x-review.md) for the earlier staging checklist and the [current handoff](../../docs/legends-3x-handoff.md) for the active order. The [first-run plan](first-run-qa.md) assigns five workstreams. The [QA ledger](league-and-staging-qa.md) separates production and staging, links the active fixes and records what still needs proof. Extend [24.7](#story-247-one-standard-for-windows-and-buttons) for in-app questions.

P1 covers production trust, usability, investigations and regression evidence. A P1 investigation means gather evidence before deciding what to change. P2 designs safe transfer while existing profile recovery remains available. P3 tests new depth with players before a large build.

### Story 25.1: Choose a role and game speed before starting

- **Owner:** Sally, first-run UX
- **Dependencies:** Use the current setup options and the settings terms shared with 25.7. Coordinate the Broadcast settings label with #637 and #638.
- **Done when:** Before Play, a player can choose Watch or manage a named side, compare Realistic, Brisk, Fast and Instant, and find a short, dismissible tip about the count or runners. Explain that Watch lets the computer manage, a manager gets decisions, and TV or Radio changes presentation. Point to global Settings for app preferences and backup, and Broadcast settings for Speed, Sound and available Picture controls. Explain which choices persist. Keep the existing defaults and a direct path to play.
- **Tests:** Extend ExhibitionSetupPage and setup-window.spec.ts. Try Watch, manage home and manage away across speeds, dismiss the tip, reload and revisit. Verify the selected pace, manager prompts only for the chosen side, and keyboard access to both settings surfaces. Include the tasks in 25.4.

### Story 25.2: Explain where Advance Season stops

- **Owner:** Amelia, league hub
- **Dependencies:** Use the current schedule and managed team. Coordinate terminology with 25.1. Leave simulation to the league module.
- **Done when:** Before a managed player acts, explain “Simulate other games until your team plays next.” Show the next opponent or a saved game to continue. Stop before playing the user's game. Distinguish Simulate Next Day when no side is managed and explain completion when no fixtures remain.
- **Tests:** Extend SeasonHomePage and league-qa-followup.spec.ts for an immediate fixture, an off day, a saved fixture, no selected team and the last day. Compare game IDs and totals before and after repeated activation. Run the full schedule once in 25.12.

### Story 25.3: Show team requirements before Save

- **Owner:** Amelia, team editor
- **Dependencies:** Reuse the editor's validation rules and the summary from 24.1 and 21.16.
- **Done when:** Mark required inputs before typing. On blur or moving between steps, explain a missing name, an invalid short name or an incomplete roster beside the relevant control. Keep city optional. Clear each message as it is fixed. Save still lists every problem together with links back to the right field or roster step. Preserve the draft.
- **Tests:** Extend CustomTeamEditor tests and custom-team-editor-accessibility.spec.ts. For the blank fixture expect exactly four fixes covering name, short name, lineup and pitcher. Exercise whitespace, short-name length, keyboard navigation from the summary, generation, reload, correction and a single saved team.

### Story 25.4: Observe a new player's first game

- **Owner:** Mary, player research
- **Dependencies:** Prepare tasks now. Use the integrated 25.1–25.3, 25.7 and 25.9 changes for the final pass.
- **Done when:** At least one person new to Legends completes the uncoached tasks in the [session guide](first-run-qa.md#first-time-player-session). Record attempts, explanations, errors and prompts, including where they got stuck. Assign each concern to the owning story. Repeat a blocked task with a fresh participant after a fix.
- **Tests:** Use disposable profiles and synthetic teams. Compare the participant's expected and actual role, speed, next game, manager choice and settings destination. Record an assisted completion as assisted. A scripted run does not count as this study.

### Story 25.5: Measure and protect the first visible TV frame

- **Owner:** Broadcast playback lead
- **Dependencies:** Extend 15.1 and feed timings to 15.6. Start on shipped WebGL 2. Share the [measurement protocol](first-run-qa.md#first-visible-tv-frame) with #633.
- **Done when:** Account for the interval between starting TV and seeing real game pixels. Reproduce or document the limits of the reported wait. Keep useful progress or a usable fallback visible until the first live picture, including during retry. Explain delays without exposing the play's result. Any prewarming needs measured benefit and must preserve Radio's startup, downloads and memory budget.
- **Tests:** Extend broadcast-watch.spec.ts and broadcast-offline.spec.ts with a delayed first draw, a failed load and return to TV. Attach cold and warm measurements and a timed strip of frames. Check the first visible frame separately from the first pitch. Re-run on each eligible renderer using that team's build.
- **Classic too:** Measured on 2026-12-29 on `18ceaddd9`, one run each, Chromium as a Pixel 7: from leaving the setup page to the score took 1.8 s, 8.6 s with the processor slowed 6 times, and 16.3 s at 12 times. Find out what takes the time, and add a measurement that shows when it grows. The browser tests now wait up to 20 s ([#649](https://github.com/gumlark/blipit-legends/pull/649)), so they no longer show it.

### Story 25.6: Keep a pending TV or Radio switch understandable

- **Owner:** Broadcast controls lead
- **Dependencies:** Preserve the existing ViewSwitcher queue. Reuse the loading handoff from 25.5 and coordinate the shared overlay with #629 and #637.
- **Done when:** During a play, show the destination, why the switch waits and how to cancel. Keep the cue accessible after closing More in fullscreen. Tell paused players when they need to resume. Cancel leaves the current view intact. A completed switch applies once at the safe boundary, preserves focus and game state, and offers recovery if TV cannot load.
- **Tests:** Extend ViewSwitcher and BroadcastStage tests and the browser matrix in [Switching views](first-run-qa.md#switching-views). Verify both directions, both Radio field choices, cancellation, pause, replay, a second choice and failure. Compare against an uninterrupted control at the same play boundary.

### Story 25.7: Explain what players can back up today

- **Owner:** Paige, recovery guidance
- **Dependencies:** Use the existing whole-profile recovery path and agree on global Settings wording with 25.1. No dependency on new file formats.
- **Done when:** Teams explains that custom clubs are local to this browser or installed app, single-team transfer is unavailable and global Settings offers Back up or restore progress for the whole profile. Explain the scope and effect of restore before sending someone there. Do not offer a transfer that the installed version cannot perform.
- **Tests:** Extend ManageTeamsScreen and the global-header navigation test. Check the recovery link online and offline, Back and cancel with unchanged teams and saves. Retain no-file-transfer.spec.ts for individual records. In 25.4 ask which data would move.

### Story 25.8: Design a versioned, additive team transfer

- **Owner:** Winston, storage architecture
- **Dependencies:** Reconcile 19.12–19.14 with the shipped recovery path and LG-17–LG-21. The design can start now. Any team importer belongs to 19.14 after review of 19.13.
- **Done when:** Approve or revise the [file contract and migration plan](first-run-qa.md#team-transfer-design) with a compatibility table, example synthetic files, failure behavior and rollback proof. Keep whole-profile backup separate. The proposal cannot silently overwrite a team, rewrite a save, activate a different profile or change existing league history.
- **Tests:** Specify executable fixtures for round trips, duplicates, remapped links, older and unknown versions, malformed content, interrupted writes and recovery. Require passing them before enabling imports. Keep current safeguards in place until the approved feature changes their scope.

### Story 25.9: Explain a manager's choice and its result

- **Owner:** Buck, baseball decisions
- **Dependencies:** Build on 24.2 and the current decision history. Use 25.1 for entry wording. Coordinate bunt examples with #632. Leave #609 paused.
- **Done when:** For one batting and one fielding decision, say what the options attempt, what is at risk and what happens on decline or timeout. Show the choice taken and the observed result only after the play resolves. Distinguish an order from a successful outcome. Keep explanations optional, with no hidden information, new strategy or change to the decision clock.
- **Tests:** Extend manager-mode.spec.ts and broadcast-manager-decisions.spec.ts. Cover accept, decline, timeout, pause, reload, a failed attempt and Watch. Compare the same seeded game and inputs with help open and closed. Verify one decision and one result in the correct order. Check understanding in 25.4.

### Story 25.10: Test why players would come back

- **Owner:** John, product discovery
- **Dependencies:** Use 25.4 and 25.12 findings and existing stories 19.23, 19.27 and 20.1. Start only after the core flows are understood.
- **Done when:** Evaluate season storylines, milestones, progression and finding highlights as four separate hypotheses. Record an advance, revise or stop decision for each using the [player experiments](first-run-qa.md#player-experiments). Bring an evidence-backed proposal back for prioritization before a large build.
- **Tests:** Observe players using the existing game first. Compare one low-cost prototype per demonstrated need against that baseline. Record unaided discovery, comprehension and actual return behavior separately. A successful first highlight is part of the baseline.

### Story 25.11: Protect a complete exhibition and its saves

- **Owner:** Amelia, end-to-end automation
- **Dependencies:** Start from existing fixtures. Reuse the focused cases from 25.1, 25.3, 25.6 and 25.9. Own the journey between screens.
- **Done when:** With synthetic data, create and reopen a team, launch an exhibition, read live stats, save, reload and finish. Exercise TV and both Radio views. Reconcile the final score, box score, player totals and available highlights. Restore the same starting point and prove the same outcome without duplicate results.
- **Tests:** Extend the [exhibition and recovery runs](first-run-qa.md#exhibition-and-recovery). Cover normal play, Instant, offline recovery and failed writes. Attach the seed, recorded choices, expected states and evidence from the run. Keep observed scores separate from fixture expectations.

### Story 25.12: Follow one league through the final result

- **Owner:** League QA lead
- **Dependencies:** Extend 19.2, 19.3, 19.4, 19.22, 19.23, 19.27 and 19.28 using the [separate production and staging cases](league-and-staging-qa.md). Coordinate dialogs with 24.7.
- **Done when:** One league runs from creation through the regular season, any configured postseason, champion and reopened season summary. Include Watch, Manager, simulation, an off day and an interrupted saved fixture. Demonstrate exactly one result per completed game and no skipped user fixture.
- **Tests:** Run the [season checks](league-and-staging-qa.md#complete-league-season) twice with identical inputs, once uninterrupted and once after restart. Compare schedule, standings, statistics and champion. Record which rules and season size ran.

### Story 25.13: Check access, sound and performance across devices

- **Owner:** Release QA lead
- **Dependencies:** Use evidence from 25.5, 25.6, 25.11 and 25.12. Feed results into 15.7, 15.10 and 15.11. Coordinate with #623, #637 and #638.
- **Done when:** Publish the [device and accessibility matrix](first-run-qa.md#device-and-accessibility-matrix) with per-case results, device and build, evidence and named follow-up owners for failures. Mark untested items explicitly. Include human listening, assistive technology and real lower-end hardware.
- **Tests:** Run keyboard, focus, contrast, touch, zoom, screen reader, reduced motion, audio and performance checks. Pair automated results with manual evidence. Verify recovery on device and flag settings or graphics regressions to their owning drafts.

### Story 25.14: Keep FINAL on screen after changing speed

- **Owner:** Broadcast graphics lead
- **Dependencies:** Follow the two production reproductions in the [league log](league-and-staging-qa.md#production-league). Coordinate the league page with 25.12.
- **Done when:** Instant to Realistic, Brisk or Fast cannot revive a skipped graphic or an earlier inning once FINAL is visible. Explicit highlights still work. A live speed change continues from the current play. Keep Back to schedule reachable and the final score and standings unchanged.
- **Tests:** Reproduce with the final out and a walk-off. Test a paused final and a change while the last graphic is active. Check the overlay, scorebug, team lines and saved fixture before and after changing speed and reloading. Do not assume a presentation fault corrupted a save.

### Story 25.15: Describe the champion without guessing who managed

- **Owner:** League recap lead
- **Dependencies:** Correct the claim in 19.23. Use the postseason fixtures in 25.12.
- **Done when:** A followed champion gets a truthful congratulations even after full simulation. Avoid attributing choices without reliable evidence. Preserve runner-up, eliminated team, spectator and historical summaries.
- **Tests:** Exercise a mixed season and a simulated sweep, a non-qualifier, a team losing the final, no selected team and a reload after starting Season 2. Match names, records and championship history.

### Story 25.16: Distinguish a running build from a published release

- **Owner:** Build and release lead
- **Dependencies:** Use the existing release stamp and Git deployment metadata. No deployment as part of QA.
- **Done when:** Keep the version, release reference, update notices and saved app version stable. Make the actual revision and source branch distinguishable for staging, production and previews, including a production wrapper commit. Identify unknown metadata explicitly. Compare the loaded copy with the hosted build without modifying saves.
- **Tests:** Use two builds of one release, a production Live commit, detached or missing Git metadata and offline use. Verify no stale service worker or HTML fallback answers the build metadata request. Record build provenance separately for each environment in the [QA ledger](league-and-staging-qa.md).

### Story 25.17: Protect saved player and club edits

- **Owner:** Editor regression lead
- **Dependencies:** Extend 12.2, 21.1, 21.16 and 24.6 using the [staging editor sample](league-and-staging-qa.md#staging-team-editor).
- **Done when:** Test the 180-point cap, main-rating locks, editable fields, height, build and estimated weight, both uniforms, generated short name and player and club rename across reopen. Preserve the existing contract.
- **Tests:** Add deterministic cases to stat-budget.spec.ts, team-colors.spec.ts and TeamColors tests. Wait for settled previews. Check the roster, tile and reopened editor, including an invalid save followed by correction.

### Story 25.18: Align Short name and City

- **Owner:** Team editor layout lead
- **Dependencies:** Use 21.16 and coordinate inline errors with 25.3.
- **Done when:** Remove the unintended fieldset outline without losing disabled or focus semantics. Inputs align when labels wrap or an error appears. Narrow layouts stack in reading order.
- **Tests:** Check 320, 390, 844, 1023, 1024 and 1280 CSS pixels, doubled text, keyboard focus, errors, locked team, tap size and contrast. Compare field bounds and styling against the surrounding editor.

### Story 25.19: Keep the whole player in view and the glove clear

See [the two Gear views in the staging screenshot index](league-and-staging-qa.md#staging-screenshot-index).

- **Owner:** Editor 3D lead
- **Dependencies:** Build on 12.2, 12.3 and 21.16. Confine changes to the editor preview.
- **Done when:** Fit the head and cap in the default Body view at every allowed height. Preserve deliberate zoom. Measure thigh and glove mesh clearance on both sides in Gear. Resolve confirmed penetration and use a natural resting pose. Distinguish silhouette overlap from a mesh collision.
- **Tests:** Exercise both throwing hands, catcher, first base, infield, outfield and pitcher, at height and build extremes. Inspect front, side and three-quarter views, Home and Road, reset, rotate and resize. Compare skinned geometry as well as pixels.

### Story 25.20: Inspect leg shape, motion and umpire transitions

See [the Baker and umpire frame in the staging screenshot index](league-and-staging-qa.md#staging-screenshot-index).

- **Owner:** Animation lead
- **Dependencies:** Extend 12.2 and 12.5 using the [staging TV observations](league-and-staging-qa.md#staging-tv). No renderer fork.
- **Done when:** Compare the jog, batter, pitcher and catcher with baseball reference footage. Isolate proportions, uniform fit, deformation and camera perspective. Inspect umpire transitions independently. Record evidence for each before scheduling a change.
- **Tests:** Sample planted and swinging legs across a stride, both body sides and builds. Check stance transitions frame by frame for a bind pose or discontinuity. Retain the actual poses and timing when comparing images.

### Story 25.21: Trace the crowd cut after a foul

- **Owner:** Stadium animation lead
- **Dependencies:** Use the same locator as 25.20 and keep the test independent of both WebGPU branches.
- **Done when:** Identify the shot and its time window. Inspect seat placement, foot support, row offsets and body overlap during the cut. Separate genuine intersections from perspective. Record an exact reproduction or the missing evidence.
- **Tests:** Compare ordinary crowd staging and a foul landing near occupied seats through approach, scramble and reset. Measure separation and check for sliding or simultaneous pose jumps, including transitions between levels of detail.

### Story 25.22: Make stats, the game seed and hidden pitches easy to find

- **Owner:** Game details UX lead
- **Dependencies:** Revisit the collapsed layout of 24.5 with #629. Coordinate with 25.23 on announcements.
- **Done when:** Compare open by default with always open, including the space needed for live controls. Make the disclosure and seed obvious. Distinguish no events from no completed plays with hidden pitches. Make the filter, heading styles and capitalization consistent with Batting Stats and Umpires.
- **Tests:** Before the first completed appearance, verify a foul and swinging strike are discoverable. Toggle both ways, finish the appearance and reload. Test focus, hidden future results, keyboard, zoom and narrow phone layouts with a first-time player.

### Story 25.23: Make the last pitch clear without duplicate announcements

- **Owner:** Broadcast accessibility lead
- **Dependencies:** Coordinate with 25.22 and 15.11. Use the existing revealed event.
- **Done when:** Document the current badge, position, duration and pause behavior. Keep a visible result available to silent viewers. Evaluate a visual option when commentary conveys the same result. Ensure one accessible result per revealed pitch.
- **Tests:** Test all audio and caption combinations, paused and rapid pitches, display changes and replay. Check with screen readers and people who rely on text. Verify the score, caption and result stay clear of each other.

### Story 25.24: Check the batter’s neckline and jersey silhouette in motion

See [the neckline close-up in the staging screenshot index](league-and-staging-qa.md#staging-screenshot-index).

- **Owner:** Character art and rigging lead
- **Dependencies:** Share the 25.20 pose sample with the #633 renderer lead. Start on the current WebGL 2 path.
- **Done when:** Isolate collar, jersey, undershirt and skin across a whole movement. Separate geometric intrusion, seam gaps, depth or light artifacts and the shirt outline. Assign the fix at the first layer where the defect appears.
- **Tests:** Compare front, side and rear views before and throughout a bat lift, stance, swing and return. Test both hands, builds, uniform colors and detail changes. Inspect silhouette and seam clearance with neutral lighting, then compare matched frames on each supported renderer.

### Story 25.25: Explain the picture settings and actual resolution

- **Owner:** Display settings lead
- **Dependencies:** Use #637 for guidance and #638 for controls and tests. Share the sizing contract with #633.
- **Done when:** Distinguish effects and detail from 3D render scale. Say that 100% uses the selected preset’s starting size, which can differ from native pixels. Show actual drawing width and height and flag automatic reductions and safe limits. Explain how lowering scale trades sharpness for smoother motion.
- **Tests:** Verify real drawing dimensions at each scale with zoom, DPR changes, resize, pause, fullscreen and automatic reductions. Test accessible labels without live chatter. Confirm game timing, audio, readable detail and input on a desktop and lower-end phone before sign-off.

### Story 25.26: Make the shelf gloves look like fielding gloves

- **Owner:** Ballpark props lead
- **Dependencies:** Use the dugout cut in the staging ledger. Leave wearable models to 25.19.
- **Done when:** Shelf props read as used leather gloves from the actual camera, with a pocket, thumb, fingers, web and natural support. Keep the existing park budget.
- **Tests:** Check geometry, normals, visible side, shelf contact and triangle cost. Inspect both dugouts in day and night at low and Ultra with players in front.

### Story 25.27: Review spectator clapping

- **Owner:** Crowd animation lead
- **Dependencies:** Use an applause shot independently of the seat movement in 25.21.
- **Done when:** Capture a complete clap cycle and its transition with spectators in neighboring seats. Compare timing, palm contact, variation and pose against reference before proposing a fix.
- **Tests:** Review several spectators at normal speed and frame by frame. Compare detail changes, replay and reduced motion.

### Story 25.28: Verify apparent thumb and leg contact

- **Owner:** Player rigging lead
- **Dependencies:** Identify the player and action around the bottom-first transition. Separate from 25.19 and the general leg shape in 25.20.
- **Done when:** Record a time window, inspect hand and thigh surfaces and classify overlap, occlusion or insufficient evidence.
- **Tests:** Check both hands, poses before and after the cut, two angles and the solved thumb against the skinned pants.

### Story 25.29: Check the catcher’s turn

- **Owner:** Catcher animation lead
- **Dependencies:** Find the transition in the staging capture. Keep the face assessment separate.
- **Done when:** Determine whether a rapid turn reflects play direction, a pose discontinuity, a cut or another cause. Document the evidence before editing.
- **Tests:** Sample torso, head, feet and facing across the turn and return at normal speed and slow replay, then check adjacent camera shots.

### Story 25.30: Review the catcher’s face at Ultra

- **Owner:** Character art lead
- **Dependencies:** Match the Ultra shot and camera distance, independently of 25.29.
- **Done when:** Identify what makes the face read as a flat picture. Compare depth, expression, head rotation, mask, lighting and texture at fixed geometry.
- **Tests:** Review front and oblique views in motion and pause, compare detail tiers and record any actual asset fallback.

### Story 25.31: Check Jensen’s neck while crouched and looking up

- **Owner:** Rigging lead
- **Dependencies:** Locate the rear pre-pitch close-up at Ultra. No close-up screenshot has been captured.
- **Done when:** Reproduce the look up from a crouch and document visible continuity of neck, head and shoulders. Record the view and angles before proposing a cause.
- **Tests:** Review entry, hold, head movement and exit in side and rear views at real speed and frame by frame.

### Story 25.32: Review Jensen’s pitching motion

- **Owner:** Pitch animation lead
- **Dependencies:** Use the pitch following the 25.31 shot if available. Keep delivery timing separate from face and neck appearance.
- **Done when:** Compare the delivery with real pitching references. Describe which phases, if any, look unusual. Retain the runner as a motion control.
- **Tests:** Track set, leg lift, stride, plant, release and follow-through at normal speed and in slow motion, from fixed and broadcast cameras.

### Story 25.33: Review leg appearance across the roster

See [the batter and catcher comparison in the staging screenshot index](league-and-staging-qa.md#staging-screenshot-index).

- **Owner:** Character art lead
- **Dependencies:** Use the same samples as 25.20. Own the static outline and fabric comparison, while animation owns motion.
- **Done when:** Check the rear silhouette described as two rigid separate legs across roles, body types and stances. Report whether the same appearance is present in matched plain and striped uniforms.
- **Tests:** Hold camera, pose, lighting and player fixed while swapping uniforms. Compare hip-to-thigh continuity and full leg outline on batter, pitcher, runner, fielders and catcher.

### Story 25.34: Inspect flat-looking faces under batting helmets

- **Owner:** Character shading lead
- **Dependencies:** Compare against the separate catcher report 25.30. Use Ultra first.
- **Done when:** Document depth, light, detail and motion of faces with and without helmets. Isolate any differences before choosing a fix.
- **Tests:** Check multiple batters and face types, helmet shade and orientation, front and profile shots and detail transitions.

### Story 25.35: Assess uniform variation at the waist

- **Owner:** Uniform art lead
- **Dependencies:** Review after the fit investigation in 25.24. Preserve team uniform rules.
- **Done when:** Compare tucks across the field. If visual repetition is confirmed, test subtle variations that keep the jersey tucked without clipping belts or obscuring numbers.
- **Tests:** Compare multiple players at rest, running and batting. Repeat with different body shapes and identical uniform settings.

### Story 25.36: Check the apparent missing part of Jensen’s left arm

See [the circled front view in the staging screenshot index](league-and-staging-qa.md#staging-screenshot-index).

- **Owner:** Character rendering lead
- **Dependencies:** Use the Ultra close-up immediately before Turner’s first pitch in the bottom of the first. Keep this forward-looking shot separate from the crouched look up in 25.31.
- **Done when:** Identify which camera, mesh and detail level drew the arm. Document whether anything is actually missing, occluded or clipped. Use the later circled frame and compare other pitchers.
- **Tests:** Step into and out of the shot from both sides. Compare the posed arm and sleeve from a second camera. Check depth, near plane, culling, triangle winding, skinning, draw ranges, detail changes and possible foreground blockers one at a time.

### Story 25.37: Check Young’s side-tracking walk-up

- **Owner:** Playback and camera lead
- **Dependencies:** Ultra, bottom first, following Turner’s strikeout.
- **Done when:** Separate actor movement, camera tracking and frame delivery. Identify the irregularity or report what evidence is missing.
- **Tests:** Match world, camera and projected foot positions to frame timestamps. Compare fixed and tracking views at 1× and paused steps.

### Story 25.38: Check Young’s horizontal stretch grip

- **Owner:** Batting motion lead
- **Dependencies:** Inspect the pre-bat stretch, separately from the walk-up. No screenshot.
- **Done when:** Identify the active motion and check both grips against the rendered handle and barrel through turns and release.
- **Tests:** Sample both hands, finger closure and bat transform through entry and exit. Compare left and right batters and body sizes.

### Story 25.39: Inspect the catcher immediately after the return throw

- **Owner:** Catcher animation lead
- **Dependencies:** Bottom first, called strike. Use the return to the mound and the next transition, independently of the umpire.
- **Done when:** Document the T-like stance and apparent shoulder gap or identify missing evidence. Distinguish occlusion from deformation and a rest-pose flash.
- **Tests:** Track the actual release to the next ready pose, including a cut. Check both shoulders and protector, visible triangles, actor reuse and replay from multiple angles.

### Story 25.40: Isolate how build, clothing and joint controls affect the silhouette

- **Owner:** Character engineering lead
- **Dependencies:** Use [the source and measurement handoff](league-and-staging-qa.md#what-gives-a-limb-its-shape) to support 25.20, 25.24, 25.33 and 25.36.
- **Done when:** Record which geometry changes with the belly, muscle, leg shaping and joint controls. Distinguish animation bones from physics proxies and visible anatomy. Recommend a change only after matched comparisons.
- **Tests:** Vary one influence at a time on a frozen skeleton. Compare bent and straight poses, normals, contact, contour and draw cost, then test motion without altering game outcomes.

### Story 25.41: A pitcher's legs turn into lines from the side

The owner on 2026-12-29, with a video of batting practice in 3.7.0 on an Android phone: seen from the side, the pitcher's legs turn into lines. From the front they look right. In the video the shin and knee of the raised leg are only a line or two wide, though the shoe has the right size, and in the walk back the lower legs are too thin as well.

- **Cause and fix:** The simplest model for far players had flat pants and shin guards. [#714](https://github.com/gumlark/blipit-legends/pull/714) gives it round ones, and a test measures the leg's width from 12 sides.
- **Done when:** It is reproduced with a phone's quality and resolution at the mound's distance. It is known which model level has it, since which version, and whether real games have it too. The cause is fixed, not hidden by another camera or level. A test sets a lowest width for thigh, knee and shin seen from every side, on every level and in the poses of a pitch and a walk. The owner sees a picture from before and after.
- **See also:** 25.33, 25.36 and 25.40, about the shape of legs and pants.
- **Depends on:** Nothing unfinished. **Owner:** Make the 3D picture look real

## Epic 26: Two managers, two phones

The owner on 2026-12-29 asked for "nfc or Bluetooth games against another person", then said "QR codes sounds awesome" and "Take it to a proper planning swarm". Five BMAD roles planned it in two rounds. The owner said yes to the plan and its choices the same day ("Yes let's gooo"): a small server that only introduces two phones, throwing over to first in the first version, three innings with nine as an option, no career stats, and a start with the proof. 26.1 comes right after 18.7. The rest stays for later until it passes.

- **Why a QR code:** Web pages can't link two phones by NFC (Chrome on Android only, and only for tags) or by Bluetooth (not in Safari). A direct WebRTC connection works in all current browsers, and a QR code can start it.
- **How it works:** Both phones play the game from the same setup and seed, and swap only decisions. The phone that invited keeps one numbered list of them and alone declares that time is up. Both store the list. After each pitch they compare a fingerprint of the game, and on a mismatch the second phone loads the first one's position.
- **First version:** 26.1 to 26.7. One exhibition game between friends, no accounts, no leagues, no career stats.
- **Room for later:** Every message names its seat (manager, pitcher or batter) and its pitch, so that playing it yourself (23.1) can use the same connection.

### Story 26.1: Prove that two phones can play the same game

- **Done when:** 100 whole games with physics and with decisions from both managers give the same record in Chrome, Firefox and Safari, and some of them on a real iPhone and a real Android phone. On December 22 that held for 100 games, but before the engine got its physics. `tagArm.ts` and `bodyRig.ts` in the app's `engineAdapter` use `Math.sin` and the like, which can differ between browsers. Two real phones connect over the same Wi-Fi and over the hotspot of each, with one scan and with two. The delay, a locked screen and the way back are measured and written down.
- **Also part of it (step 3 of the [one-world plan](one-physics-world/architecture.md#steps)):** Rapier's deterministic build, or our own with the same setting (18.40), everywhere in the app, and the engine's own math instead of `Math.sin` and the like in `bodyRig.ts`, `tagArm.ts` and `@gumlark/blipit-physics`. A hash of every event of these games is kept in the repository and changes only together with `ENGINE_VERSION`. From then on, a difference between browsers blocks a release.
- **If it fails:** Fix the numbers that differ. If that can't be done, one phone runs the game and the other shows it, and this epic is planned again.
- **Depends on:** 18.7. No iPhone is at hand yet, so Safari's engine on a computer comes first, and the question comes back before release.

### Story 26.2: Two people's seats and one list of decisions

Today the app knows one managed team. `choices.ts` in `engineAdapter` sends the settings of one phone for both teams, and substitutions for either team are accepted from anywhere.

- **Done when:** Both manager's seats can belong to people. Each phone can send only its own team's settings, orders and answers. The numbered list works on a simulated line that delays, repeats, drops and swaps messages, and both games stay the same after every pitch. Only the inviting phone declares a timeout. A question can also say that it has none, because silence never counts as letting a pitch go by (27.12). A player who is on both teams is handled. The first message carries the finished setup, never the ID of a team that the other phone doesn't have. Games against the computer play exactly as before.
- **Depends on:** 26.1

### Story 26.3: Calls that two managers make at once

With both seats held and nobody answering, 40 games had about 36 questions each, almost all for the team at bat. So these games use the fuller calls of 23.2 and the design of [#609](https://github.com/gumlark/blipit-legends/pull/609).

- **Calls:** At bat: steal or hold, bunt, take, protect or normal, and a pinch hitter. In the field: intentional walk, new pitcher, new fielder. The engine needs orders for the ones that are only answers today.
- **Done when:** Substitutions and walks show on both phones at once, and the other manager can respond. Then both choose signs at the same moment. A sign is sent sealed and opens only when both are in. There is a clock of about 12 seconds only for a new batter or a moved runner. Other pitches use the sign that was set during play, and Hold gives more time. When time runs out, take or protect stays, but a steal or a bunt never happens by itself. The other side sees only "Choosing" or "Ready". The picture, the announcers, the result card, the play-by-play and the fingerprint give nothing away. An untimed setting, a thumb on a small phone, a screen reader and a switch that hides your own signs are tested. A game lasts three innings, or nine if the players choose that, and suggestions for late innings fit that length.
- **Order:** Whichever comes first, this or 23.2, builds the calls for both. Not at the same time as #609.
- **Depends on:** 26.2

### Story 26.4: Throw over to first, for the team in the field

Without it, the fielding manager mostly watches. In 100 three-inning games the computer changed pitchers 0.13 times a game and never walked anybody on purpose.

- **Done when:** The manager in the field can call for a throw to a base with a runner on, by the major league limit of two free ones for each batter. It competes with a steal in a way that neither side can always win, measured over thousands of games. The computer uses it sensibly. Totals stay within the current targets, and earlier saves still open.
- **Depends on:** 26.3

### Story 26.5: Invite a friend with a QR code

- **Decided on 2026-12-29:** We may run a small server that only introduces the two phones. A paid service for it needs its own yes from the owner.
- **Done when:** One phone shows a QR code, a short code and a link. The friend opens it with the phone's camera and joins without an account, also without having played before. Someone who uses the installed app can type the code, because links open Safari on an iPhone. Both see the lineups and confirm. The server keeps two encrypted messages for at most ten minutes, deletes them after joining, and learns nothing about the game. A link preview doesn't use up the invitation. Different versions ask for an update before joining. If the phones can't reach each other, the page says so within 15 seconds and what to try. The privacy page covers it.
- **Depends on:** 26.2

### Story 26.6: Leave, come back and finish

- **Done when:** A lost connection pauses the game on both phones, and it comes back by itself after a locked screen, a call or a reload. After 60 seconds the other person can keep waiting, let the computer manage that team, or save for later. The seat can be taken back between pitches. Nobody loses by leaving. Both phones keep the game and its box score, once each, and it stays out of career stats. Either can pause, speed changes need both, and the next pitch waits until both have shown the play. Each phone has its own view, camera and sound, and only one starts with the announcers on.
- **Depends on:** 24.8, 26.5

### Story 26.7: Two friends try it, then it is released

- **Done when:** Two people play a whole game on an iPhone and an Android phone without help, in one room. What confused them is fixed and tried again. The help explains it. The question that counts: do both finish, and do they want another game?
- **Depends on:** 26.3, 26.4, 26.6

### Story 26.8: Join without internet, with two scans

- **Done when:** Two phones that already have BlipIt connect without internet or a server. One shows a code, the other scans it and shows the answer, and the first scans that. It needs a small QR reader of our own, because Safari has none.
- **Depends on:** 26.7

### Story 26.9: Pitchout and the other calls

- **Done when:** Pitchout, pinch runner and Green light can be called in games with a friend and against the computer. Challenges (17.4, 17.5) and the question about a checked swing (18.29) join when they are built. The balance is measured as in 26.4.
- **Depends on:** 26.7

### Story 26.10: Play a friend who is somewhere else

- **The owner decides first:** the monthly cost. By older industry figures, 10 to 30% of connections over the internet need a relay server.
- **Done when:** An invitation works between two homes and on mobile data, and a limit keeps the cost where the owner set it.
- **Depends on:** 26.7

### Story 26.11: Friend games in stats and leagues

- **Decided on 2026-12-29:** For now these games don't count. This story is for the day the owner wants to change that, or wants friends in one league.
- **Done when:** Written once that is decided. League games need a rule for who may manage which team, and for cheating: a changed copy of the game could look ahead. Only a server that decides the results (23.14) prevents that.
- **Depends on:** 26.7

## Epic 27: Play it yourself

You bat and pitch in the big moments, and the computer plays the rest. The player's ratings still decide how well it goes. Your timing and your choices decide the rest. First against the computer, later against a friend on a second phone (Epic 26). Reviewed on 2026-12-29 in two party mode rounds with eight roles. **Order, chosen by the owner on 2026-12-29:** 27.14 comes first and is released as soon as it is ready, then 27.15. After that, 27.1, 27.2 and 27.4 to 27.7 are the small first version in real games: batting only. **When, asked for by the owner on 2026-12-30:** right after the first release of `next`, for the team you manage. Nothing is built before that release. The order is 27.1 and 27.2 side by side, then 27.4, 27.5, 27.6 and 27.7, then leagues (27.9). Pitching in games (27.8) comes after pitching practice (27.15). The batter's own strength (18.68) can follow: a tap says when the bat reaches the plate, and the ratings and the engine's swing do the rest, whichever swing that is.

**Rules for every story here**

- The engine decides every result, from the time of the tap and the ratings. No table where a good tap is a hit, no hidden help, and nothing that changes the odds because of the score.
- A slower pitch is only shown slower. The tap is converted back to the engine's time.
- While the ball is in the air, nothing on screen, in the sound or in the announcers' words gives away the pitch or where it will land.
- Games that nobody plays by hand stay exactly the same, seed for seed.

### Story 27.1: Show a pitch before its result is known

Today the 3D picture is built from a finished, recorded play. Here the flight has to start while the engine still waits for the swing.

- **Done when:** The picture shows the windup and the flight, the swing starts on the frame after the tap, and the recorded play takes over at contact without a visible jump, at the frame rate of a normal game. The tap means the moment the bat reaches the plate, which is what `at` means in the engine's answer. The data given to the picture has no field for the kind of pitch or its landing spot. Works at 1, 1.5, 2 and 2.5 times the real flight time, slowing the pitcher and batter along with the ball. A scripted answer stands in for a person.
- **What practice already has:** Each practice pitch is a small game of its own whose picture is built twice, for a pitch let go and again at the tap. In a real game the count, runners, fielders and pitcher go on, so a finished game can't be thrown away. Start from that code (`engineAdapter/practice.ts`).
- **Waits for:** The first release of `next`, since the pitch, the ball and the bat come from there. Removing the old engine (18.7) isn't needed: all games play on the new one since 18.18. The two change the same files, so they don't run at the same time.
- **Depends on:** 18.18, 18.50 (the math runs beside the page, and the worker takes the swing)
- **Owner:** 3D movement, with the engine

### Story 27.2: Measure real thumbs and real phones

The numbers so far come from a simulated person, with 24 games for each kind. A real person is also steadily late, because of the screen and the touch, and may be less exact when the pitch is slower.

- **Done when:** At least ten people take 60 swings each on their own phone at two speeds, with the playable test page or 27.1. We know how late and how uneven they are, for a cheap Android phone and an iPhone among them. From that: the starting speed, and a ten-tap setup that cancels a phone's usual delay. Only timings are collected, with the person's yes.
- **Waits for:** Nothing but people and their phones. Batting practice can be used instead of the test page. A game's starting speed needs it, so it runs next to 27.1.
- **Depends on:** Nothing. It can start with the test page.
- **Owner:** Engine

### Story 27.3: Hitters notice a pitcher who repeats himself

In 24 games of fastballs and other pitches always aimed down the middle, the computer's hitters batted .212 and scored 2.33 runs a game, less than against the computer's own pitchers (.262, 3.75). A person would find that by the third inning.

- **Done when:** Hitters expect a pitch and a place from the last 10 to 15 pitches they saw, weighted by the count and fading with time. Good hitters notice sooner. A right guess gives better timing and aim, a wrong one worse. They only know pitches already thrown, never the choice being made. It works the same against the computer's pitchers, and the major league totals still hold. In 1,000 games each, neither always the middle, always one corner nor two pitches in turn does better than a sensible mix.
- **Next to the scouting card:** Hitters who learn a pitcher over a game and a season (18.70) build on this. The two share one memory of the pitches that were really seen.
- **Not needed for batting:** Only for pitching in games (27.8).
- **Depends on:** 18.18
- **Owner:** Engine
- **Note:** It also makes games between two computers better, so it may move up.

### Story 27.4: Bat yourself with one tap

This is "Time it", which the owner chose on 2026-12-29.

You tap as the ball reaches the plate, or let it go by. The hitter's ratings decide where the bat goes. You can guess fastball, breaking ball or changeup before the pitch: a right guess helps and a wrong one costs. A flick up or down shapes the swing.

- **As in batting practice:** What the owner settled there is the start here too: tap anywhere or press Space, no Swing button by default, Flick or Tap (27.24) with Up, Straight and Down (27.20), a strike zone outline that stands still, and the words after a swing. Practice and games share the same parts. Aiming left and right waits for 27.21.
- **A tall picture on an upright phone:** The owner on 2026-12-30: the TV picture needs more height for it, as in batting practice. **Our proposal, not decided by the owner yet:** In a game where you bat, the picture is tall from the first pitch to the last, so it never changes size between watching and batting. The score, the manager's buttons and decisions and the guesses then get a place over or under it, and never cover the pitcher's hand, the ball's way or the strike zone. Designed first, with pictures for the owner, on a small phone too.
- **Screens:** Phone sideways and desktop: the picture fills the screen, controls at the edges. Keyboard: Space swings, the arrow keys up and down shape the swing, 1 to 4 guess. The camera is low behind the batter, on the side that leaves the zone free, and mirrored for left-handed hitters. Controls fade while the ball flies. After a swing: one big word and one reason, such as "Early".
- **For everybody:** left-handed controls, targets of at least 48 pixels, no meaning by color alone, a calm camera, a tap instead of every flick, and a choice without timing, where you say swing or take before the pitch and the hitter times it.
- **Done when:** All of that works in an exhibition game behind a setting. Taps count from the time of the touch itself. Swiping never reloads or leaves the page. Fed the computer hitters' own timing, this path gives the same totals as today in 2,000 games. With timing errors of 10, 15, 20, 25 and 35 ms, 1,000 games each, results fall evenly, and good hitters beat poor ones at every step. Always guessing fastball isn't better than never guessing.
- **The batter's own strength (18.68):** Not needed first. When it comes, this path asks for the same swing as the computer's hitters, so taps, screens and saves stay. The two measurements above are then repeated, because bat speed moves the results.
- **Waits for:** 27.1 for a pitch in a real game, 27.2 for the starting speed.
- **Depends on:** 27.1, 27.2, 18.50 (the math runs beside the page, and the worker takes the swing)
- **Owner:** Screens, with the engine

### Story 27.5: Pause, leave and come back in the middle of an at-bat

- **Done when:** The pitch is saved before it leaves the hand, so a reload brings back the same pitch and never a better one. After a pause, a call or a hidden tab, the pitch starts again from the windup. A second interruption in the same at-bat counts the pitch as let go by. "Let him hit" hands the at-bat to the computer at any time. A game played by hand can be saved, opened and replayed with the same result, in 500 games.
- **Waits for:** 27.4, because there is no tap to save before it. The rule for what is saved, and when, is agreed with the engine's owner while 27.1 is built. If the saved game gets a new field, the database needs a new version and a way over for older saves. An at-bat in progress keeps the engine version it began with, also over an update of the app.
- **Why it comes before a release:** On a phone, calls and hidden tabs are common. Without it, a reload would be a way to a better pitch.
- **Depends on:** 27.4
- **Owner:** Leagues, stats and saves

### Story 27.6: Watch, Manage or Play, with key moments

One choice before the game. Play gives you Manager Mode plus the bat in the big moments. The rest plays by itself.

- **Done when:** Six to ten at-bats in a normal game are yours, chosen by how much they can change the game, and not always the same inning. You can turn one down. Getting there takes about five seconds, and a tap skips it: score and runners, the batter with one line from the announcers, then your camera. The first pitch waits for your Ready. There is no cut from the windup to the result. At contact the broadcast takes over and keeps the picture until the play is dead. Announcers are silent from the windup to the result. Substitutions work as in Manager Mode.
- **Whose at-bats:** Only those of the team you manage, as the owner asked on 2026-12-30.
- **Walt's quips from practice:** The owner on 2026-12-30: they can be used here too. Some of them, after a swing of yours: on a miss, a foul, a hit, a streak. The call of the play always comes first and a quip never talks over it, nor over the windup and the flight. It is dropped if there is no time before the next pitch. Lines that only fit practice stay out: the cage, the bucket, the next speed, "after practice". A line that makes light of the moment stays out of a close finish. So the lines get a mark for where they fit. Each is said once in a game. Only where Walt is on the air, and only from his recordings.
- **Waits for:** 27.4 and 27.5. The choice before a game (25.1) is live.
- **Depends on:** 25.1, 27.4, 27.5
- **Owner:** Screens, with cameras and announcers

### Story 27.7: New players try it, then batting is released

- **Done when:** New players are offered batting practice (27.14) before the first real pitch, with "You can let it go by" said once. Five people who don't know the game play a whole game with key moments without help. They can say why they missed. The help explains it. The question that counts: do they want another at-bat?
- **Waits for:** 27.6, and five people. Batting practice (27.14) is live.
- **First for:** Single games. Leagues follow with 27.9.
- **Depends on:** 27.6, 27.14
- **Owner:** Screens

### Story 27.8: Pitch yourself with Draw it

You pick the pitch and draw its line up to the zone. Where the line ends is where you aim, and how well it matches the pitch's shape decides how close it gets, together with the pitcher's control. The owner chose this on 2026-12-29, after trying three ways. Mouse: draw the same way. Keyboard: 1 to 7 pick the pitch, arrow keys aim, hold Space and let go as the dot reaches the zone.

- **Done when:** It works in the three layouts, with the camera behind the pitcher. Only the pitches that this pitcher throws are offered. The last pitches to this hitter are shown. A tired pitcher is easy to see. Key moments include innings on the mound. The computer's hitters never learn from a drawing, only from pitches already thrown. In 1,000 games each, no single habit beats a sensible mix.
- **Depends on:** 27.3, 27.7, 27.15
- **Owner:** Screens, with the engine

### Story 27.9: At-bats played by hand in leagues and careers

- **The owner decides first:** what counts. Recommended: wins and stats count in the season, so that box scores add up. At-bats played by hand are marked with their speed, and records and leader lists leave them out unless you ask for them.
- **Done when:** League games offer Play. The marks survive a backup and an older save still opens. In 200 seasons with an average thumb, playing adds no more than about five wins over managing the same team in 162 games, or the key moments are reduced.
- **After single games:** The owner agreed on 2026-12-30 to begin with single games and to add leagues once hitting feels fair, because at-bats played by hand change a league's stats and records.
- **Waits for:** 27.7 and what it shows about fairness, the owner's answer on what counts, a safe way to leave in the middle of an at-bat (27.5), and marks in the stats, which need a new version of the database. Batting comes first. Pitching by hand counts only after pitching in games is there.
- **Depends on:** 27.5, 27.7
- **Owner:** Leagues, stats and saves

### Story 27.10: Play every pitch, or one player

- **Done when:** Besides key moments you can choose the whole game, only batting, only pitching, or every at-bat of one player. The choice is remembered. A whole game has a quick way from one pitch to the next.
- **Depends on:** 27.8
- **Owner:** Screens

### Story 27.11: See my swing

- **Done when:** After an at-bat you can see bat and ball at the moment you tapped, through the batter's eyes. Only homers, big strikeouts and close plays offer it by themselves, once, for about four seconds, and it can be skipped.
- **Depends on:** 27.7
- **Owner:** Cameras

### Story 27.12: Pitch and bat against a friend

- **How delay is kept out:** The pitcher's choice travels during the windup. The batter's phone starts the flight on its own clock and sends back the time of the swing, so a slow connection can't make anybody miss. The pitcher's phone shows the pitch slightly later. If an answer is late, that phone holds before the plate and never guesses a result.
- **Done when:** Two phones play three innings with 20, 100 and 300 ms of added delay, with spikes and lost messages, and both games stay the same after every pitch. Letting a pitch go by is a message of its own. Silence pauses the game and never becomes a take. The hitter's guess is locked before the pitch is sent. Both see pitches at the same speed, the slower of the two choices. Lineups open at the same moment. The help says plainly that a changed copy of the game could cheat, so there are no rankings.
- **Depends on:** 26.7, 27.8
- **Owner:** Two-phone play, with the engine

### Story 27.13: Field and run yourself

The engine already has orders for both. Every game with this either slows down or hands most of it to the computer, so it waits until people ask for it.

- **Done when:** Requirements written, with what players of 27.10 asked for.
- **Depends on:** 27.10
- **Owner:** Engine

### Story 27.14: Batting practice

Asked for by the owner on 2026-12-29: a place to get better at batting before it counts. It has a page of its own, so nothing in a real game changes. It also builds the first half of 27.1, a pitch that is shown before its result is known. The owner played several previews that day, and their answers changed the first plan. The newest rules are below; the earlier ones are in [backlog-decisions.md](backlog-decisions.md#batting-practice-2714).

- **What it does:** Choose one of your teams, a batter in 3D, a speed, and a right- or left-handed pitcher. The game picks the pitcher. Tap anywhere, click or press Space as the ball arrives, and flick up or down to steer. Nine levels go up by themselves after good hits, never down by themselves.
- **Done when:** It works with a finger, a mouse and the keyboard, on a phone upright and sideways and on a desktop. The real engine decides every hit. The picture before a swing is the same whatever follows. The outline of the strike zone stands still. Nobody catches a ball: every hit lands, the camera follows it, a cone marks the place, and the result waits until the ball is down. There is no Swing button unless it is turned on in the pause menu, and it can sit on either side. Nothing is written to stats, saves or leagues.
- **Pull request:** [#677](https://github.com/gumlark/blipit-legends/pull/677). It goes out without waiting for 27.15.
- **Owner:** Play it yourself, with movement for the cage and screens for the menu entry

### Story 27.15: Pitching practice

- **What it does:** Choose who pitches, and with or without a hitter in the box, from any team including your own. Draw it, with targets to hit in the zone. After each pitch you see where you aimed, where it went and how close your line was to the pitch's shape. Targets get smaller as you hit them. A lesson of three pitches opens it the first time and can be skipped.
- **Done when:** Draw it works with a finger and a mouse, and with hold and release on the keyboard, in the same three layouts as 27.14. Only pitches this pitcher throws are offered. Nothing is written to stats, saves or leagues. The setting is the bullpen. Counts, never names, show how much each mode is played, and are listed in `docs/analytics.md`.
- **Order:** In a pull request of its own after 27.14, which doesn't wait for it. Until then the Practice page shows it as switched off.
- **Depends on:** 27.14
- **Owner:** Play it yourself, with movement for the bullpen

### Story 27.16: High scores in practice

Asked for by the owner on 2026-12-29, for later.

- **What it does:** Both practice modes keep a list of best results: the longest hit, the most home runs in a round, and the best round of targets for pitching. Each entry has the player's name and the date.
- **Done when:** The lists stay on this device and are still there after closing the app. A new best result is shown right after the round. Nothing is written to season or career stats, saves or leagues. The lists can be cleared.
- **Rounds (agreed by the owner on 2026-12-29):** 10 swings for batting, 10 pitches for pitching. A pitch the batter lets go does not use up a swing, but a batting round ends after 20 pitches in all. A round ends with a short summary and Play again. Practice without an end stays the default, and only rounds count for the lists of rounds. Each difficulty has its own lists.
- **Depends on:** 27.14, 27.15
- **Owner:** Play it yourself

### Story 27.17: One player picker for practice and the team editor

Agreed with the owner on 2026-12-29, as a follow-up to PR 677.

- **When:** Right after the first release of `next`, said by the owner on 2026-12-30.
- **One layout for both pages:** Practice's framed 3D picture, with the buttons to turn and zoom down its two sides, big arrows left and right of the name, and one orange button at the bottom: Start batting, or Done. The owner picked it on 2026-12-30 from pictures.
- **The list:** On a phone the name opens a window with face, name and position of each player, under Lineup, Bench and Pitchers. On a computer that list is always open on the left, the picture is in the middle and the settings are on the right.
- **Faces:** Plain faces show at once. Real ones are drawn on phones only after a real phone was timed.
- **Done when:** Editing a team's players and batting practice use this one page. Every control works at 320 px, with doubled text, sideways, by keyboard and with a screen reader. Changes that aren't saved, and Undo, survive Done and switching players.
- **One copy:** The component knows nothing about baseball, so that other games can use it, and there is one copy of it. The owner sees pictures before it is built.
- **State:** Draft [#903](https://github.com/gumlark/blipit-legends/pull/903).
- **Depends on:** 27.14, and PR [#876](https://github.com/gumlark/blipit-legends/pull/876). **Owner:** Improve screens for new users, with Plan live pitching and swinging for practice's side and Let players customize faces and beards for the Hair and Face tabs

### Story 27.18: A funky home run derby

The owner's idea of 2026-12-29, for later: a home run derby with other things to hit, such as kickballs and bowling balls.

- **What it does:** A round in the batting practice park, where each pitch can be another ball. A kickball floats, a bowling ball hardly moves.
- **Done when:** Each ball is only a definition and a 3D model (18.39). It flies, bounces and rolls by the same physics as the baseball, and looks and sounds like what it is. Distance and home runs count for the round and for the lists of 27.16, and never in stats, saves or leagues.
- **Depends on:** 18.39, 18.41, 27.14, 27.16. **Owner:** Play it yourself, with Switch to the new engine for the balls

### Story 27.19: No cuts between practice pitches, and a basket of balls

The owner on 2026-12-29, on a preview of batting practice: the scene jumps between two pitches, and the pitcher's next ball should come from somewhere.

- **Done when:** Pitcher, batter and camera go from one pitch to the next in one movement, right- and left-handed, also when you tap to skip ahead, with the bat in the hands all the time. The pitcher takes each ball from a basket beside him. The balls lie, shift and roll like real ones, there is one fewer after each pitch, and when it is empty the catcher throws him more. The line of your swipe shows only for a touch that really swung, and ends when the swing is decided. If the phone takes the picture away in the background, practice comes back paused, with level and hits kept. The wait between pitches doesn't get noticeably longer, and the timing of a swing stays the same.
- **Pull request:** [#688](https://github.com/gumlark/blipit-legends/pull/688), one commit for each change.
- **Depends on:** 27.14. **Owner:** Plan live pitching and swinging

### Story 27.20: Swipe up or down for an uppercut or a chop

The owner on 2026-12-29 asked whether the length and direction of a swipe change power and angle, because the player always looks as if he swings the same way. They want the swipe to affect everything about the swing, and to end at the crack of the bat. They approved the design the same day, in steps: up and down first. Left and right (27.21) and hard swings (27.22) follow with the bat as a jointed body.

- **Design:** The [game design](swipe-swing/gdd.md), the full list of [eleven points](swipe-swing/stories.md) and the [limits](swipe-swing/test-plan.md).
- **First part:** The engine is asked once for each swing, at the crack ([#705](https://github.com/gumlark/blipit-legends/pull/705)). Live with 3.8.0.
- **Second part:** The smooth amounts, the finishes, the keys and the words are in [#711](https://github.com/gumlark/blipit-legends/pull/711), a draft that the owner plays before it goes in.
- **Done when:** All eleven points hold. In short: the touch alone sets the timing. A move of less than 14 px is a tap, and a tap is today's swing. A longer swipe up or down makes the swing steeper or flatter, up to the limits. The hitter finishes high, level or low as asked, on a hit, a foul and a miss, right- and left-handed. Bat and ball are in the picture where the engine recorded them. The words say what you asked for and what came of it, and never claim that the ball obeyed when it didn't. The arrow keys give the same swings, and so does Tap (27.24), which also turns the swipe off. The words are Up, Straight and Down everywhere. A swipe to the side counts only by its height, and nothing on screen promises more. A game without a shape gives the same events as before.
- **After it:** The owner's phone sets the sizes of the swipes before more is added.
- **Depends on:** 27.14, 27.19, 27.23. **Owner:** Plan live pitching and swinging

### Story 27.21: Swipe left or right to aim

**Dependency, December 31.** After 27.20 and the complete gameplay version of [18.68](#story-1868-batters-swing-with-their-own-strength) land, open a separate PR from master. Recheck the swipe measurements against the physical swing. The earlier 18.48 reference in the swipe plan does not release this hold.

The second step of the swings shaped by a swipe. The owner decided on 2026-12-29 that it waits for the jointed bat.

- **Done when:** The seven points in the [stories of the plan](swipe-swing/stories.md) hold. In short: a swipe to the right sends more balls to the right of the screen, for right- and left-handed hitters. A swipe only to the side doesn't change how high the ball goes, within the limit. Height and side both count in a diagonal, and a swipe that is almost straight up doesn't aim. Android's back gesture never closes practice. Hips and chest show the side, the words name the side the ball went to, and the arrow keys do the same.
- **Before building:** The amounts are measured again with the jointed bat.
- **Depends on:** 27.20, 18.68. If its trial ends with a no, the owner decides again. **Owner:** Plan live pitching and swinging

### Story 27.22: Swipe big to swing hard

The third step of the swings shaped by a swipe. The owner decided on 2026-12-29 that it waits for the jointed bat.

- **Done when:** The six points in the [stories of the plan](swipe-swing/stories.md) hold. In short: a big, quick swipe swings harder by its length, up to a limit, and a long but slow one doesn't. The ball leaves faster when he gets it, and he gets it cleanly less often. The timing is as forgiving as before. The body shows it, on a miss too. Shift does the same as the swipe.
- **Practice only:** Real games don't get it until always swinging hard stops paying off. In the first measurements it still paid a little too well at level 9.
- **Depends on:** 27.20, 27.21, 18.68. If its trial ends with a no, the owner decides again. **Owner:** Plan live pitching and swinging

### Story 27.23: Home runs to center, a catcher for the refill and your farthest hit

From the owner's rounds of batting practice on 2026-12-29. They hit a home run to straight center and saw the ball go through the floor, missed their farthest hit on the screen, and wanted to know what was thrown and how hard they hit it.

- **Done when:** A home run to straight center lands on the hill behind the fence or bounces off the big wall, in real games too, and ball, cone and camera are never below the drawn ground. When the basket is empty, a catcher throws the pitcher more balls. His arms don't jump after a foul, and the bat no longer sounds hollow. The farthest hit stands on the screen all the time, home runs included, fouls not. After the swing, never before it, one small panel says the kind of pitch and its speed, and after a hit how fast the ball left the bat. The pause screen says in plain words what a tap does: Up, Straight or Down.
- **Pull request:** [#694](https://github.com/gumlark/blipit-legends/pull/694) with #698, #703 and #705, and #699, together in #707.
- **Depends on:** 27.19. **Owner:** Plan live pitching and swinging

### Story 27.24: Choose how you swing: Flick or Tap

The owner on 2026-12-29 couldn't tell what "Every swing without a flick: Lift, Level, Low" meant, and asked for a switch between tap and flick that shows those choices, with explanations, only for tap.

- **Done when:** "How you swing" in practice's settings has Flick and Tap, and is remembered. Flick is what you start with: one line says that a flick up or down does it, and a plain tap swings straight. With Tap you pick Up, Straight or Down, each with a short explanation (up for fly balls and home runs, straight for a normal swing, down for grounders and low liners), and a finger that slips changes nothing. No swipe line shows with Tap, because nothing is read from the swipe. The arrow keys work in both. A swing's time doesn't depend on the choice. The first hints and the words after a swing use the same three words.
- **Pull request:** [#704](https://github.com/gumlark/blipit-legends/pull/704), together with 24.12, so that the pause screen changes only once.
- **Depends on:** 27.23. **Owner:** Improve screens for new users, agreed with Plan live pitching and swinging

### Story 27.25: Practice and 3D games come back after you switch apps

The owner on 2026-12-29, on 3.7.0: after switching apps, practice had no picture, and going back and starting again lost the level and the results. Android takes the 3D graphics away from an app in the background. Practice starts its picture again by itself since #688.

- **Done when:** A 3D game starts its picture again too, instead of falling back to Classic, with the same shared code. Practice in progress stays on the device for a few hours, also after the app was closed: level, pitches, results and the marks on the grass. The start page then offers "Go on" with the results so far, or "Start over". Practice still writes nothing to stats, teams or leagues. A browser test takes the graphics away and closes the page.
- **State:** [#713](https://github.com/gumlark/blipit-legends/pull/713), live with 3.9.0. Results stay for 12 hours. Not tried in Safari or on a real phone yet.
- **Depends on:** 27.19. **Owner:** Make the 3D picture look real

### Story 27.26: Replays of your great hits

Asked for by the owner on 2026-12-29, as a follow-up once Walt's lines for practice are in: a replay of a great hit, in batting practice and in the derby (27.18).

- **Done when:** After a great hit the picture shows it once more, with the cameras of the automatic replays in 3D games, and Walt has a line over it. The replay shows exactly the hit that was played. A tap, a click or a key skips it at once, and that touch never counts as a swing. It doesn't slow the next pitch down for somebody who skips it, and it can be turned off. With less motion turned on in the device's settings, it doesn't start by itself. Without Walt's voice on the device the replay still works.
- **Open, for the owner:** Which hits count as great. Ideas: a new farthest hit, a ball over the big wall in center, a ball off the wall. It has to stay rare enough to be special.
- **Depends on:** 27.23, and Walt's recorded lines for practice. The derby gets it once 27.18 is built. **Owner:** Plan live pitching and swinging, with Improve sound and announcers

### Story 27.27: Practice as one session instead of a game for each pitch

Our own proposal of 2026-12-29. The owner hasn't been asked yet. Today each practice pitch is a tiny game of its own, and the picture joins them, which is where the jumps between pitches came from (27.19).

- **What it would do:** Pitcher, batter, balls and basket live in one session that goes on from pitch to pitch, so there is nothing left to join.
- **Done when:** No position jumps from one pitch to the next, without the code that joins them today. Hits come out as before for the same swing. Practice that goes on later (27.25) still works.
- **Before building:** The owner's yes, and a look at whether anything still jumps by then.
- **Depends on:** 18.41 in `master`. **Owner:** Plan live pitching and swinging, with Switch to the new engine

### Story 27.28: Hear the ball land and the people at practice

The owner on 2026-12-29 asked why the fans at batting practice make no noise, and missed the sound of a hit ball coming down.

- **Done when:** Every bounce on grass, dirt, wall and seats makes a sound, louder the harder it hits, in games and in practice. A caught or rolling ball and a throw stay silent, and a bounce right after the crack doesn't make the bat sound hollow. The people at practice can be heard, more quietly than in a game, with a hand for long hits and a cheer for home runs. The player's volumes count for all of it. The owner has listened.
- **Pull request:** [#706](https://github.com/gumlark/blipit-legends/pull/706), in `master` with batch #709.
- **Depends on:** 27.23. **Owner:** Improve sound and announcers

### Story 27.29: Preset grips, then your own

Asked for by the owner on 2026-12-29 as a follow-up, once pitching practice is there: preset grips first, and then try your own.

- **Done when, step one:** In pitching practice you see the ball in the hand, close up, and choose a preset grip for each known pitch. Each says in plain words what it does. Only this pitcher's pitches are offered, as in 27.15.
- **Done when, step two:** You make your own grip by placing the fingers on the ball, with a finger, a mouse or the keyboard. Speed, spin and break follow from it by the same model as every other pitch (18.57), so nothing is made up for it. You see the result right after the throw, next to a preset. Places that a hand can't reach aren't offered. A grip can be named, kept on this device and removed.
- **In the team editor later:** The Pitching section (21.34) has a place for the grip of each pitch, if the owner says yes to the next point.
- **Open:** Whether an own grip may ever be used in a real game. Until the owner decides, it stays in practice and changes no stats, saves or leagues.
- **Depends on:** 27.15, 18.57. **Owner:** Play it yourself

### Story 27.30: See where the bat met the ball

In practice "Perfect" used to mean only that the timing was right, so a ball fouled straight back could be "Perfect". Now a swing shows when and where the bat met the ball.

- **Two meters:** Early to late, and on top to under. They can be turned off in the pause menu, under "Batting help".
- **One headline for both:** Such as "Right on time, but under the ball". "Perfect" and green need the timing, the middle of the ball, the good part of the bat and a ball that was hit well.
- **Nothing is guessed:** The place comes from what the engine measured.
- **Done when:** No foul, miss or weak hit is ever "Perfect", for both kinds of hitters, and everything fits on a small phone, upright and sideways.
- **Pull request:** [#761](https://github.com/gumlark/blipit-legends/pull/761)
- **Depends on:** 27.14. **Owner:** Play it yourself

### Story 27.31: The pitcher walks to his basket, and hit balls roll until they lie still

Two things between practice pitches that didn't look right. The pitcher shuffled to his basket in a crouch and reached through its wire. The next pitch came 1.8 seconds after a hit had landed, even with the ball still rolling, and then the ball was gone.

- **The pitcher:** He stands up, walks over, takes a ball out over the rim and walks back. The basket is waist-high.
- **The balls:** The camera stays with a fair ball until it lies still, at most 4 seconds. A tap still goes on at once. The last 12 balls stay on the field, and one that rolls on does so behind the next pitch.
- **Done when:** His feet don't slide and his hand and legs stay clear of the wire, for both arms. No ball stops in the air or vanishes from the grass.
- **Pull requests:** [#765](https://github.com/gumlark/blipit-legends/pull/765), [#766](https://github.com/gumlark/blipit-legends/pull/766)
- **Depends on:** 27.19. **Owner:** Play it yourself, with Switch to the new engine

### Story 27.32: A coach pours the balls into the basket

When the pitcher's basket is empty in batting practice, the catcher threw new balls into it from beside the cage. Now a coach comes out of the dugout with a full bucket, waits off to the side while the last balls are thrown, walks up, pours them in and goes back. The balls are real ones in Rapier: none appears, and none follows a drawn path.

- **Done when:** No ball leaves the bucket before he pours, none goes through it or through him, and those that miss the basket roll away. The pitcher never reaches into an empty basket. The wait stays below 10 seconds, at any frame rate and for both arms. Changing the pitcher's arm on the way gives no second bucket. The owner has seen the clip.
- **State:** [#844](https://github.com/gumlark/blipit-legends/pull/844), live since 2026-12-30 with 3.14.0. The owner on 2026-12-30: two balls dropped out before the pour, since he lifted the bucket too fast. He lifts it smoothly now, and in 32 refills of an independent check none left it early or went through him.
- **His sound:** The balls rattle and clatter with sounds cut from recordings of real baseballs, in `master` since 2026-12-30 with [#856](https://github.com/gumlark/blipit-legends/pull/856), for the release after 3.14.0. The first ones, which were computed, sounded like ping pong balls to the owner.
- **Later:** If the pitcher's arm is changed while the coach waits, another one walks all the way from the other dugout, about 17 seconds.
- **Depends on:** 27.31. **Owner:** Plan live pitching and swinging

### Story 27.33: Side replays while Walt jokes

The owner on 2026-12-30, after a clip from the side of a hitter who knocks away the ball that hit him: "we can add replays like this for walt quips too".

- **What it does:** Now and then batting practice shows the last pitch once more from the side, while Walt says one of his recorded lines about it: a pitch that hit the hitter, a big miss, a monster home run.
- **Done when:** The replay shows what really happened, and the line fits it. It is short and stays rare, never before every pitch, and the next pitch waits for it. A tap, a click or a key skips it at once and never counts as a swing. One switch turns it off, together with the replays of 27.26. With less motion turned on in the device's settings, it doesn't start by itself. Without Walt's voice there is no such replay, only those of 27.26.
- **Our reading, not the owner's words:** short, rare, easy to skip and with a switch. The owner sees a clip before it goes out.
- **When:** After the first release of `next`. Built together with 27.26, which needs the same replay.
- **Depends on:** 27.23. Walt's lines for practice are there since 3.14.0. **Owner:** Plan live pitching and swinging, with Improve sound and announcers

### Story 27.34: The hitter who got hit, and a lesson that waits

Two things from playing batting practice on 2026-12-30. A pitch that hit the hitter was called a ball, and it lay at his feet for the rest of the round. And the first lesson went on to fly balls and grounders after a swing that missed.

- **The hitter:** The words say that it hit him. Once it stops hurting he knocks the ball away with the bat, as fast as the bat really sends it, and steps back in. The pitcher waits for him.
- **The lesson:** It stays with the timing until the bat has met the ball, says whether the last swing came too soon or too late, and goes on after three tries.
- **Pull requests:** [#868](https://github.com/gumlark/blipit-legends/pull/868), [#871](https://github.com/gumlark/blipit-legends/pull/871)
- **Depends on:** 27.31. **Owner:** Plan live pitching and swinging

### Story 27.35: Change the level while batting

The owner asked for a quick way to change the level while batting, and then for a design round first.

- **What it does:** A small control on the picture lowers or raises the level without leaving practice.
- **State:** Draft [#895](https://github.com/gumlark/blipit-legends/pull/895): the level at the right edge, the layout the owner picked.
- **Done when:** The owner has picked a design from pictures. It works at 320 px, with doubled text, sideways and by keyboard, it never covers the result, and the new level counts from the next pitch.
- **When:** In its own pull request after [#876](https://github.com/gumlark/blipit-legends/pull/876), which had a first version that was taken out for this.
- **Depends on:** 27.23. **Owner:** Polish batting practice

### Story 27.36: A batting language of swipes

The owner on 2026-12-30: a flat line is a bunt, an L one way does this, an L the other way does that. "We can have our own batting language."

- **What it does:** You draw a shape and the hitter does what it stands for. A flat line is a bunt. The game has one list of shapes, and each means one thing everywhere.
- **The pitcher never waits:** The owner's rule of the same day. Drawing a shape must not hold up the pitch, in practice, in a game, or when two people play on two phones (Epic 26), where one pitches and the other swings at nearly the same moment. Whoever hasn't finished drawing plays without the shape.
- **Chosen by the owner on 2026-12-30: draw anywhere, then tap.** The batter draws his plan anywhere on the picture during the windup, until the ball leaves the pitcher's hand. After that a touch is today's swing, flick included. So the clock tells a bunt from a flick to the side (27.21), and there is always time to draw.
- **The first shapes:** A flat line is a bunt. A V protects the plate. A circle takes the pitch. An L is kept free until something in the rules needs it.
- **Without drawing:** A button and a key do the same for each of them.
- **On two phones:** Each batter is timed on his own phone, so the pitcher never waits for a drawing.
- **Done when:** The owner has tried the shapes on a phone. No pitch comes later because of a shape, measured on one device and on two. A crooked, small or slow shape is still understood. One that isn't clear does nothing and says so, and never swings or bunts by itself. Everything a shape does also has a button and a key, named for a screen reader. A help page shows the list with pictures. The shapes work for left- and right-handed hitters, and Android's back gesture doesn't get in the way.
- **In a game:** Only what the rules and the moment allow counts.
- **Before building:** The engine has a bunt, a take and protecting the plate as orders. Hit and run, and showing a bunt and then swinging, would be new to it. Bunting for a hit goes with 18.72.
- **Depends on:** 18.68, 27.21. **Owner:** Plan live pitching and swinging, with Switch to the new engine for the new plans
