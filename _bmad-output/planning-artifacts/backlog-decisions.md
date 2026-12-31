---
title: "Backlog decisions"
created: 2026-12-29
updated: 2026-12-29
status: kept up to date
---

# Backlog decisions

Why the stories in [epics.md](epics.md) are the way they are: what the owner asked for, what was decided and why, and what was turned down. It starts with the talks of December 29, 2026. Before that, reasons are in the stories themselves and in the logs below.

**How to keep it**

- Every change to the backlog adds its reasons here, in the same pull request. That includes ideas that were turned down, so that nobody proposes them again without a new reason.
- The newest decision wins. Say what it replaces instead of deleting the old line.
- Write "the owner", never a name. This repository is public: no business or price thoughts, no private details, no visitor numbers, no other games.
- Mark what was only recommended and not yet answered.

**Work with a decision log of its own:** [one physics world](one-physics-world/decision-log.md), [new engine](new-engine/decision-log.md), [league module](league-module/decision-log.md), [swings shaped by your swipe](swipe-swing/decision-log.md). Their reasons are only summed up here.

## How we work and release

| Asked or raised                                                   | Decided, and why                                                                                                                                                                                                                                       | Turned down                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Releases shouldn't get this big again                             | Small, frequent releases, written down for every agent in `AGENTS.md`. A release goes live once its checks pass, without a second approval. Starting one still needs the owner's yes, each time                                                        | Going live by itself after every merge: `master` still goes to staging first |
| A fix has to reach players while staging holds other work (22.25) | A hotfix path that takes only chosen commits on top of the live version. The first case was 3.4.1                                                                                                                                                      | Waiting for the next full release                                            |
| Finish what is open before starting something new                 | At midday all new work was paused until the open work was in `master` and released. Later the same day the owner allowed building ahead on branches stacked on the right pull request                                                                  |                                                                              |
| Documents and code in one pull request                            | Separate pull requests. Plans and stories belong in the BMAD folder, not in `docs/`                                                                                                                                                                    | Keeping the physics plan in `docs/`                                          |
| Rename `master` to `main` (22.26)                                 | Prepared so that everything works with either name. Done only after the release and with the owner's go                                                                                                                                                | Renaming in the middle of a release                                          |
| A study of five big-league seasons (18.28)                        | The study goes on, with video. Pull request #613 was closed, because its script and tests were already in `master`                                                                                                                                     | More balance runs before the study says what to change                       |
| Does batting practice have proper usage reports? (22.30)          | It has three, with gaps. The owner made it a rule: a new feature ships with its reports and a chart. Totals and fixed words only, never who                                                                                                            |                                                                              |
| The installed app takes about a minute to get an update (22.31)   | Find the reason with measurements first, then choose what to build. Found: many tiny files, three at a time. Six at a time is in PR 724. Joining files (22.32) and saving the help afterwards (22.33) are ideas for later that the owner hasn't picked |                                                                              |

## Physics

### One Rapier world (18.36 to 18.48, 13.51 to 13.54, 26.1)

- **Asked:** Hard and soft bodies in one world, with Rapier's work in a worker if possible, and hair that follows the same physics as everything else.
- **Decided:** Rapier decides everything it can, the ball's path included, with as few formulas of our own as possible. The owner sees both ways side by side before the ball is swapped (18.36, then 18.41).
- **Replaces:** The first recommendation, in which Rapier only finds what the ball touches and our formulas move it. It rested on cost. A new measurement showed that the cost came from very small steps, and that 50 steps a second are enough once the ball may spin fast.
- **Our own small build of Rapier (18.40):** Approved, because the JavaScript package doesn't pass on the switch for fast spin. Dropped again once it does. Turned down: many small steps instead, which made a skipped game several seconds slower.
- **The owner's answer to the trial (18.36):** They saw six balls side by side on 2026-12-29, liked the one off the wall best, and said to keep it coming. So the ball gets swapped (18.41).
- **One shared branch, `next`:** The owner asked for it, because this work goes to the root of the game. All Rapier pull requests go into it, it has a preview, and nothing goes from it to `master` without the owner's word.
- **The order after the ball:** A ball off a base (18.42), walls, fences and the net (18.45), then bats and gloves (18.37, 18.46), a comebacker (18.43), a throw that hits a runner (18.44), and balls off helmets, masks and faces (18.49). Then players as characters (18.47). **Replaces** the order of the same afternoon, in which bat on ball and all three new plays came before the walls. Reason: the owner asked for bases, fences and the net as part of the next work, and then bats and gloves.
- **The net (18.45):** The owner wants the net of today's big-league parks, high and soft, so that it gives and the ball rolls down. **Settled by us:** a simple shape decides where the ball goes, and the soft net is for the picture. The trial showed that a soft body's answer changes with the length of a step, so it can't decide plays. It moved here from 13.52, which keeps flags and cloth.
- **Heads and faces (18.49):** The owner wants the ball to be able to hit them. **Our reading:** without blood or serious injuries, since the game is for everybody. Injuries that keep a player out would need a yes of their own.
- **Our change to Rapier (18.51):** The owner asked whether it should go to Rapier's makers. **Decided:** yes, prepared here first, and nothing is opened before the owner has read the exact text. It spares us a build of our own. It comes after the work on `next`.
- **What the trial left open:** Wind, how many steps the ground needs, and how far hard ground balls really roll. No published measurement was found, and three plays timed from video are too few. All three are in 18.41.
- **Leagues in progress get the new physics,** as with earlier engine updates. Turned down: keeping old seasons on the old physics.
- **One stadium world for everything (18.52):** The owner's decision in the evening of 2026-12-29: a person and their hair shouldn't live in two worlds. **Conditions, settled by us:** hair and flags never push the ball or the players, and a skipped game without them ends the same. A trial compares both ways. **Replaces** "two worlds, not one", our technical decision of the same day, in which the picture had a world of its own for hair, nets and cloth, because hair could change an out and a skipped game would have to work it out. The split comes back only if the trial shows that one world can't do it, and with the owner's yes.
- **Clothes can decide a play (18.52, 18.48):** The owner pointed out that a pitch that touches the jersey hits the batter. So worn clothes count for the rules and aren't only for looks.
- **A park that keeps its divots (18.53):** The owner wants the world to stay during a game, because the ground and other things change. **Decided:** what changed lasts for the game, is saved with it and affects bounces, and the grounds crew can repair it. **Open:** one world that lives all game, or a new one for each play with the changes put in.
- **One weather for the whole world (18.54 to 18.56):** The owner wants the same wind, rain, snow, sleet, hail and tornado to act on everything in it. **Decided:** ball, hair, clothes, flags, net, dust and ground all read one weather, and wet or snowy ground is one of the changes that last. Rain was planned already (18.30 to 18.33, 19.45). Snow and sleet, and hail and tornadoes, are new and get stories of their own for later. **Settled by us:** play stops as in real baseball, a tornado stays far away, and nobody gets hurt. Lightning is added.
- **Every ball is one definition (18.39):** The owner wants a kickball or a bowling ball to be simple, for a funky home run derby one day (27.18). The general parts stay apart from the rules of baseball, so that they can move to the studio's shared packages when this is done. Nothing moves now.
- **Turned down:** `react-three-rapier`, a React layer over Rapier, because it ties the physics to a scene, which skipped games don't have, and its version brings no soft bodies.
- **For later or as research:** Players as Rapier characters (18.47). Jointed players, with clothing that rests on simple bone and muscle shapes, one player first because of phones (18.48). Dirt that reacts to slides, from contacts instead of simulated grains (13.53). The fans' own world (13.54), which the owner said can wait.
- **Reviewers:** The owner asked for a Rapier skill and a persona who uses it. Joss, the physics engineer, now sits among the reviewers (22.29).

### Skipped games in a worker (18.38), and Stop (19.46)

- **Asked:** Whether the physics can move to a worker. Then, separately: a simulation that is stopped should stop where it is, for one game, a week or up to the playoffs, instead of finishing the game in progress.
- **Decided:** Whole skipped games run in one worker. A stopped game stays in the league at its inning and score. Going on later gives the same result as never stopping.
- **Turned down:** Moving the physics of watched games as well. A swing needs its answer at once. That became 18.50, with that limit.
- **Order:** 19.46 is for later and comes after 18.38, because the worker decides how a game is stopped.
- **Watched and managed games (18.50):** The owner asked how a live game can use the same worker, and saw the catch: the next play can't be worked out ahead when somebody manages or bats. **Decided:** the worker waits at every question to the manager. **Turned down:** working out both answers in advance, or working ahead and throwing it away, because a play that never happened could leak into a save or the picture. The moment of contact when you bat yourself stays on the page.

## Playing it yourself

### Controls (27.4, 27.8)

- **Asked:** Pitching and swinging by hand, first against the computer and later against a friend, with ideas from 25 years of baseball games.
- **Decided:** After trying a test page on a phone, the owner chose "Time it" for batting (tap as the ball arrives) and "Draw it" for pitching (draw the pitch's line). Swapping the sides of the controls is a must. The picture fills the screen, also sideways.
- **Turned down:** The other two ways to pitch on the test page. Free aiming of the bat: in a measurement with a simulated person it broke the statistics.
- **When, 2026-12-30:** The owner asked to work on in-game batting for the managed team once the first version of `next` is in. **Decided:** 27.1, 27.2 and 27.4 to 27.7 move up to come right after that release, then leagues (27.9). Nothing is built before it.
- **Before or after the batter's own strength (18.68)?** **Settled by us:** Batting yourself can come first. You choose when, the ratings and the engine's swing do the rest, so a better swing can take its place later without new taps, screens or saves. Waiting would put solid players (18.47), a trial and a new swing in front of it. **The price:** The measurements with thumbs and seasons are done twice.
- **A tall picture (27.4):** The owner on 2026-12-30: the TV picture needs more height for it on a phone, as in batting practice. **Our proposal, not answered yet:** It is tall for the whole game when you bat, so it doesn't change size at each at-bat.
- **Walt's quips (27.6):** The owner on 2026-12-30: "Also can incorporate walts practice quips too lol". **Settled by us:** Only those that fit a real game, after the call of the play.
- **Single games first (27.9):** We asked whether leagues should come from the start. **Decided:** The owner agreed on 2026-12-30: single games first, then leagues once hitting feels fair, because at-bats played by hand change a league's stats and records.
- **Recommended, not answered yet:** The first version is batting only, in key moments. In leagues, at-bats played by hand count but are marked, and records leave them out (27.9).

### Batting practice (27.14)

- **Why practice comes first:** The owner found batting hard and wanted a place to learn before it counts. So practice is built and released before playing in real games.
- **Replaces the first plan,** which let you choose any pitcher from any team, slowed down again after misses, had a Swing button and was to be released together with pitching practice. The owner's answers after playing it:

| Subject             | Decided                                                                                                                                | Turned down, and why                                                                                            |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Release             | Batting practice goes out as soon as it is ready                                                                                       | Waiting for pitching practice                                                                                   |
| Teams               | One team of your own. You choose the batter and the speed, and the game picks the pitcher                                              | A second team, and choosing each pitcher                                                                        |
| Pitcher's hand      | Right- or left-handed, on the setup page and in the pause menu                                                                         | "Righties and lefties" mixed: the choice didn't make sense to the owner                                         |
| Swinging            | Tap anywhere, flick, click or press Space                                                                                              | A Swing button by default. It can be turned on in the pause menu                                                |
| Lift, Level and Low | Only in the pause menu, because a flick does the same. Since 27.24: Up, Straight and Down, only for Tap                                | Buttons over the picture                                                                                        |
| When to swing       | A strike zone outline that stands still, with switches for the timing help and the box                                                 | A box that shrinks or flashes, which was unpleasant to look at. A dark border around the ball                   |
| Speed               | Nine levels that go up by themselves, with a message                                                                                   | Going down by itself                                                                                            |
| After a hit         | Every ball lands, a cone marks the place, the camera follows it and the distance shows once the ball is down. Balls spin and roll      | Fielders who catch, the batter running, results before the ball is down. The timing word still comes at contact |
| Pitches let go      | They don't count against you                                                                                                           |                                                                                                                 |
| Sound               | You hear the pitch come in. The swing sounds as it did in the first version. Walt has a short line now and then on great and poor hits | Game music, and the metal pings of the cage after a swing, which hurt. Jim in practice. Lines about fielders    |
| Swipe line          | A fading line shows your swipe, and can be turned off. From 27.19 on it shows only for a touch that swung                              | A line for any scribble on the screen                                                                           |
| "Coming soon"       | Not on the batting page. Pitching shows as switched off on the Practice page                                                           | A button for pitching that looks as if it works                                                                 |

### Between pitches (27.19) and the swipe (27.20 to 27.22)

- **Asked:** No jump from one pitch to the next, a place where the pitcher's next ball comes from, and a swipe that shapes everything about the swing.
- **Decided:** Every pitch may come from a basket beside the pitcher, with balls that move like balls, and the catcher refills it. This gets round the catcher blocking the view on a return throw. It is a follow-up, so that 27.14 isn't held up.
- **The swipe got a design first.** The owner asked for a proper round of specialists and saw one page before anything was built. Six roles agreed that the touch alone sets the timing, that a tap stays today's swing, and that extra power must cost something: in the measurements, a faster bat had no drawback at all. The plan is in [swipe-swing](swipe-swing/gdd.md).
- **Decided on the swipe, by the owner:** It ends at the crack of the bat. It comes in steps, not all at once: up and down now (27.20), then left and right (27.21) and hard swings (27.22) with the jointed bat of the shared Rapier world (18.37, 18.48).
- **Why this split:** Side and hard depend most on the bat's weight and joints, and would otherwise be tuned twice. The gesture, the timing, the words and the keys stay the same with any bat. Waiting with all of it would have kept the complaint, that he always swings the same, until a research story is finished. If 18.48 ends with a no, the owner decides again about 27.21 and 27.22.
- **Settled in the design:** Smooth amounts instead of a few steps. Pulling the ball no longer lifts it. A sloppy swipe costs nothing, a full one has a price with limits.
- **Turned down:** A shorter time window for hard swings, because timing must never get harder. A power meter. Holding longer for power. The other reasons are in its [decision log](swipe-swing/decision-log.md).
- **Still open:** Whether a hard swing needs an added price once the bat has real weight. Until always swinging hard stops paying off, it stays in practice.

### After playing 3.7.0 (27.23 to 27.28, 24.12)

- **Asked, on the evening of 2026-12-29:** Why a ball that lands on the field goes through the floor. The farthest hit on the screen. What was thrown and how fast, and how hard it was hit. The game's picture settings in practice too, in the same design. What "Lift, Level, Low" means. And practice that is still there after switching apps.
- **The ball through the floor (27.23):** It was a real home run. Behind the fence in straight center lies a hill in front of the big wall, and ball, cone and camera didn't know about it, in real games either. It is fixed in today's code and doesn't wait for the Rapier world.
- **Pitch and speed (27.23):** Only after the swing, so that nothing gives the pitch away before it.
- **Flick or Tap (27.24):** The owner asked for the switch, with the three choices and their explanations only for Tap. **Settled by us:** Flick is what you start with, and the words are Up, Straight and Down everywhere. **Replaces** "Lift, Level and Low" in the pause menu, and "My usual swing" and "Swipe shapes my swing" in the plan for the swipe. "Level" was also the word for the difficulty.
- **One set of parts for settings (24.12):** The owner confirmed that practice and games use the same parts. **Turned down:** A copy for practice, and putting the new settings inside practice's old pause screen, which looked older than the game's.
- **Replays of great hits (27.26):** The owner wants them later, "when we have Walt especially", in practice and in the derby. **Our reading:** built on the replay cameras of real games, skipped with a tap, and never in the way of the next pitch. **Still open:** which hits count as great.
- **No swipe line with Tap (27.24):** The owner's question, and right: with Tap nothing is read from the swipe, so a line would promise something.
- **Sound (27.28):** People were there, but too quiet to notice. They get louder, still below a real game.
- **One session instead of a game for each pitch (27.27):** Only proposed by us, not yet put to the owner.
- **Practice that goes on (27.25):** **Settled by us:** It is kept for a few hours on the device only, and still counts for nothing.

### Meters, the basket and rolling balls (27.30, 27.31)

- **Two meters instead of one:** Timing alone was called "Perfect" even for a foul. **Turned down:** Working out the place from where the ball went, since the engine measures it.
- **How long a rolling ball holds up the next pitch:** 4 seconds at most. In 500 test swings the next pitch came 3.3 seconds after a landing, against 1.8 before. **Turned down:** Waiting for every ball to stop, which would make a round drag.

### High scores (27.16) and the funky derby (27.18)

- **Asked:** A list of best results, later. How long is a round?
- **Decided:** 10 swings or 10 pitches, a batting round ends after 20 pitches, and each difficulty has its own list. Practice without an end stays the default.
- **Derby:** For later. It waits for one definition for every ball (18.39).

### How a pitch gets its spin, and grips of your own (18.57, 27.29)

- **Asked on December 29, 2026:** The grip and the angle of the throw should spin the ball. Later, in pitching practice, preset grips first and then your own.
- **Decided:** The hand makes the pitch in every game (18.57), and the measured averages become the check instead of the source. Choosing and making grips comes later, after pitching practice (27.29).
- **Settled by us:** The model takes the places of the fingers, not the name of a pitch. Otherwise it would have to be rebuilt for a grip of your own. An own grip stays in practice for now, so that no odd grip can upset a league.
- **Widened later that evening:** The owner asked whether the pitcher pushes for real. He didn't: speed and spin were picked first, and the arm was fitted to them. **Decided:** the whole body throws, with masses and torques. The recordings are only the aim, speed and spin come out at release, and no luck is added. That answers the question between a simple model of the release and fingers that touch the ball, as long as a skipped game can afford it. A plan comes first.
- **One hand for everything (18.58), asked the same evening:** A palm and fingers of its own, which also decide how tight a batter holds the bat, how a fielder throws, and how he closes his glove. **Decided:** one hand is made once and used for all four, and it starts with the pitch. **Settled by us:** ratings decide how well a hand does its job, and bats and gloves don't wait for it. **Open:** how many of the fingers a skipped game can afford.
- **Pitching forms (18.59):** The owner allows the forms to change and to differ much more, as long as all are realistic. **Decided:** the form makes the pitch, instead of being only a look, and the owner sees different forms side by side first. **Open:** pitchers in leagues that have begun.
- **Gloves (18.61), asked the same evening:** They should close much more and be pliable, because they are well used, and today they look like new mitts. The hand inside should be the pitcher's kind of hand, for all players. **Decided:** 18.58 is for every player, also inside the glove, and gloves get broken-in leather with a mitt for the catcher and a scoop for the first baseman. **Settled by us:** softer leather comes first and doesn't wait for the hand.
- **Throwing and catching for real (18.62, 18.46), asked the same evening:** Real throwing from the players and real catching as well. **Decided:** fielders throw with the pitcher's body, hand and release, in a story of its own after 18.57, so that nothing is built twice. Catching was planned already, but its story only named throws, dives and ordinary catches. It now lists every kind, with ground balls, scoops in the dirt, leaps at the wall and everything the catcher takes. **Settled by us:** physics decides how a throw comes out, never where it goes. That stays with the fielders and the manager. **Open:** what a throwing body costs in a skipped game.
- **Headgear that comes off (18.63, 21.27), asked the same evening:** Caps are soft and can fall off, somebody puts them back on, and players take them off now and then. Helmets the same, and the catcher's mask on a pop fly. A second kind of catcher's mask as an option. **Decided:** one story for all that leaves a head, because picking up, putting back on and lying on the ground are the same work, and a small one of its own for choosing the mask. **Settled by us:** the mask on a pop fly comes first, because it can be seen in most games. The soft cap comes after the hard helmet, because cloth costs more. A cap on the ground doesn't stop a play. **Added by the owner the same night:** without a hat or helmet, the top of the head is still there. That is now a condition of 18.63, with a test over every face and hairstyle. **How often, looked up on 2026-12-30:** nobody seems to count it for the whole league.
  - Helmets come off mostly on triples, far less on doubles, hardly ever on the way to first ([Pebble Hunting](https://pebblehunting.substack.com/p/helmets-baby)). Caps come off more often for pitchers than for fielders ([Uni Watch](https://uni-watch.com/2006/08/29/green-beret/)). Both were read as search extracts only.
  - Our starting shares are guesses: a helmet on 30% of triples, 7% of doubles and 15% of headfirst slides, and a cap on 3% of long runs and dives. One player in 20 has a loose helmet, and one pitcher in 25 loses his cap now and then.
  - On a pop fly the catcher rises with the mask in his hand, finds the ball, then throws the mask away from his path ([drill](https://sports.bluesombrero.com/Portals/5598/docs/Drills/Catching/FoulBall.pdf)). On a steal it stays on.
  - Of 596 professional catchers in 2015, 71% wore the two-piece mask and 30% the hockey style ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5983467)).
  - **Settled by us:** the first version is only for the eye, and headgear lands where the play doesn't go. **Turned down for now:** gear on the ground that a ball can touch, because that changes results and needs the shared world.

### The ring finger and the elbow (18.73)

- **Asked:** The owner on 2026-12-30, after hearing that the ring finger is only placed beside the ball: "Can we log that shortcut in the backlog to fix?"
- **Joined the same day:** Real hands hold the ball deeper, with the thumb farther under it, seen beside photos of real grips.
- **Why one round:** All three change speed and spin a little, and each would need all 28 throws learned again.
- **Why later:** The games get today's throws first ([#867](https://github.com/gumlark/blipit-legends/pull/867)). What looks wrong about the two outer fingers is fixed before that, apart from this.

### Balls hit back at the pitcher, throws and the hand (18.43, 18.67, 18.58)

- **Glove first:** The pitcher reacts after 0.2 seconds, measured on balls hit back at softball pitchers. What gets by his glove can strike his foot, leg, body or arm. A ball off him is still in flight, so a catch is an out. In 180 games he gloved 0.52 a game and was struck 0.23 times. Runs and double plays stayed within luck.
- **Left for later:** His head, and how he looks when he is struck.
- **One hand for everybody:** It knows bones, joints and forces, and nothing about baseball, so a bat, a glove and a throw can all use it.

### Batch 4: runs, throws past runners and the park's description (18.67, 18.44, 18.57, 13.58)

- **Runs with Rapier's ball (18.67, 18.12):** Rapier's ball falls in less often, and a team scored 4.0 runs instead of 4.5. **Decided for `next`:** Computer batters keep 56% of their first mistake about where a pitch goes, not 58%. That gives 4.18 runs. **Turned down:** 55%, which scores a little more, but then there are too few strikeouts. Also wider limits in the test: it plays 120 games now, and its limits stayed.
- **A throw that hits a runner (18.44):** The first version hit one in every seventh game, some of them right in front of the thrower. **Decided:** Fielders look for a clear lane as real ones do. No count for real games was found, so once in 30 to 40 games is a guess.
- **Pitches by forces (18.57):** Working out one pitch takes half a second, and a skipped game has 300. **Decided:** Each arm slot and pitch is worked out once and shipped as numbers, for watched and skipped games alike. Pace and aim follow from two rules that were checked against the full throw. **Open:** At big league speed the elbow carries more than the strongest pitchers measured, by one of the two ways it was measured.
- **Why the park is hard coded (18.45, 13.58):** The owner's question. **Decided:** A park describes itself, and one wrong number turns the whole description down. The picture comes later as a story of its own, because stands, crowd and cameras all hang on it.
- **Caps, helmets and masks (18.63):** The owner on 2026-12-30: they move by real physics and never by a drawn pop. The drafts wait until the owner has seen them.

### A simpler question about recording (22.36)

- **Asked:** The owner on 2026-12-30: two buttons and the words of Verticopolis, for the next release.
- **Changed from those words:** BlipIt sets no cookies and doesn't note the language, so it doesn't say so. It does keep the dates of visits on the device.
- **Kept:** "Don't count me", now as a link. Closing counts as No thanks.

### A Pitching section in the team editor (21.34, 21.35)

- **Asked:** The owner on 2026-12-30: "Can we set any of these options?", about the ways a pitcher throws. To a Pitching section, for after the first release of `next`: "Yes please and add to bmad backlog appropriately".
- **Why two stories:** Windup, kick, turn and hands are only a look and can change at any time. The arm slot changes how the ball moves, so it belongs to the player's saved record and the engine, with the care that ratings get.
- **Nobody changes:** A team saved without choices keeps exactly what it has now.
- **Joined with what was planned:** The forms are 18.59, the pitches 18.34 and 18.35, the own grip 27.29. The section only gathers them in one place.
- **Batters too, and it stays (12.35, 21.24, 21.34):** The owner on 2026-12-30: "not all batters stand in the box the same and not all of them hit in the same way", and pitching stances "could be configured and stay with the player until changed". So 21.24 grew from a stance to a whole style, 12.35 is new, and both sections are built together as second priority.
- **Why only a look at first:** A style that changed results would turn a matter of taste into a choice with one right answer, and would need its own balance. The arm slot is the exception, because it really moves the ball.
- **Why the batter's own style comes before choosing one:** Players nobody edits are nearly all players. The learned swings must also work from every stance before a stance can be offered.
- **Still the owner's to decide:** Whether the slot is locked after the first save, whether older teams may choose once, and whether an own grip may be used in real games.

### The team editor after a test (21.30 to 21.33)

- **Asked:** The owner passed on a test's notes on 2026-12-30 and would rather have face, height and skin fixed after saving. That is a wish, not a decision, so a preview comes first.
- **Why old teams wait for their next save:** Their owners were told that looks can still change.
- **Order:** The three faults now, the rest after the first release of `next`.
- **Asked, not a story yet:** Do ratings change as a player plays in leagues? Today they don't, only a pitcher's tiredness goes from game to game. Whether players should get better or worse over seasons is the owner's to decide.

### Designs to share, the camera, the grass and gloves (24.16, 13.59, 13.60, 21.33, 27.35)

- **Shared designs (24.16):** The owner on 2026-12-30: "And have all these designs been backported to blipit-components or elsewhere in core for reuse?", then "Yes please". A design moves once it is settled, the recording question first.
- **Camera (13.59):** Asked on 2026-12-30: zoom in and move more freely, not only around one point.
- **Grass (13.60):** Asked on 2026-12-30: walking on the grass should press it down.
- **Gloves (21.33):** From the team editor test: one glove size for every position. Our reading: a size by position would be fair.
- **Level while batting (27.35):** The owner asked for a quick way and then a design round, so it left #876.

### Replays for Walt's quips (27.33)

- **Asked:** The owner on 2026-12-30, laughing at the clip of the hitter who knocks the ball away: replays like that one for Walt's quips too.
- **Why a story of its own:** 27.26 is about great hits. This one is about funny moments, with other lines and a view from the side. They share the replay and its switch, so they are built together.
- **Our limits, not asked for:** Rare, short, and one touch ends it. Practice is about the next pitch.

### Bunts and bats after a playtest (18.72, 12.34)

- **Asked:** The owner on 2026-12-30 passed on a tester's notes on the preview of batch 6: do with it as you will. **Open:** Whether a bunt may be called at any count and with nobody on. The tester recommends it, with a warning at two strikes and the manager's own choice, and says that the owner suggested the same but wasn't sure. We recommend it too, because real managers may do it. The owner tries it in a preview before it is settled.
- **Why it was refused until now:** The button was made as a sacrifice sign, which only makes sense with a runner to move and an out to give.
- **Bats:** The notes only suspect the same marks. The code confirms that all bats share one piece of painted wood. How much of it can be seen is checked before anything is made.
- **Not here:** The pitcher who seems to slide backward in a crouch, and the points on batting practice, are with the areas that own them.

### Unit tests with mocks (22.38)

- **Asked for on 2026-12-30:** A unit test tests one unit and nothing outside it, integration tests are what their name says, and the rule stands in all agent rules and skills. The commit hook should work properly again.
- **Decided:** Other work waits, so that it goes on with the faster checks. All unit tests in one job instead of parts. Two pull requests instead of one, so that nobody waits for the conversions.
- **Our reading of "outside":** What has behavior of its own is mocked. Types, constants and tiny pure helpers may stay real.
- **Turned down:** Judging a test only by its time, and renaming slow unit tests to integration tests.

### Node 26 (22.34)

- **Asked:** The owner on 2026-12-30, with Node 26 on his own computer: should the app's Node version be updated? **Our proposal, not answered yet:** Yes, right after the first release of `next`. **Turned down for now:** Before it. Players get nothing from it, Node 24 has security fixes until April 2028, and a problem in that release should have as few possible causes as can be.

### Solid players with weight (18.47, 18.66, 18.71)

- **Asked:** The owner on 2026-12-30: "The bodies need to be rigid inside with soft outside", and "their weight and frame should effect their running etc and it should show through their frame". **Decided:** One body with a firm inside and a soft outside, the same in the world and in the picture.
- **Players may touch:** **Replaces** the rule that nobody ever runs into anybody. It happens as rarely as in the majors, and an umpire rules on it.
- **Running by weight is a story of its own (18.71):** **Settled by us:** It changes the engine and the balance of games, while 18.47 is about who can't go through whom. Together they would be too much for one step.
- **The speed rating stays (18.71):** **Settled by us:** Weight changes how a player gets to his speed and stops, not how fast he is. **Turned down:** Weight that lowers the rating, because it would change every team that exists.
- **What the soft outside may change:** **Settled by us:** A touch counts in the game (18.47). The wobble of a body that runs doesn't (18.66), so that a slow device can leave it out.
- **Open:** How often players touch in the majors, and how much weight costs at the same top speed. Both are looked up first.

### A batting language of swipes (27.36)

- **Asked:** The owner on 2026-12-30, after hearing that a swipe to the side does nothing yet: properly catalog the swipes right after the batter's real swing. A flat line means a bunt, and other shapes, such as an L in each direction, mean other things.
- **Changed with it:** 27.21 goes from P3 to P2, since this comes right after it.
- **The owner's rule:** The pitcher never waits for a drawing, above all with two people on two phones: one pitches, the other swings, at nearly the same moment. **Turned down with it:** our first proposal, in which the pitcher waits until the finger is up.
- **First a design round:** The owner wants several ideas from a group of specialists before choosing. The list of shapes comes from there.
- **Decided on 2026-12-30:** Draw anywhere during the windup, then tap to swing. **Turned down:** Two other ways to draw that the owner could try beside it, and lifting the finger as the swing, because then a tap and a drawing would each have a timing of their own.

### Batters who swing with their own strength (18.68, 18.48, 27.21, 27.22)

- **Asked:** The owner on 2026-12-30: do the batters use real muscle power yet? The answer was no, only the hit is real. **Decided:** "Whenever it makes sense to do it", so right after solid players (18.47).
- **Why a story of its own:** 18.37 is the bat meeting the ball, and it is built. 18.48 is a question about everybody on the field. Neither builds a swing. The pitcher's throw (18.57) has shown that it works and how to pay for it.
- **Changed with it:** 18.47 goes from P3 to P2, because 18.68 waits for it. Aiming and swinging hard by swipe wait for 18.68, no longer for a yes in 18.48. If the trial ends with a no, the owner decides again, as before. 18.48 comes after it.

### Hitters and pitchers who learn each other (18.70)

- **Asked:** Whether hitters learn over time how a pitcher pitches, so that he gets easier to hit. They hardly do: they only remember the current time at bat. **Decided:** The owner on 2026-12-30: "Sure. Dynamic learning basically. Add to backlog". It comes later, after the first release of `next`.
- **Both sides learn:** Without an answer from pitcher and catcher, every starter would just get worse.
- **A scouting card, not a trained model:** The owner asked whether it would be a machine learning algorithm that is stored somewhere. **Decided:** The owner on 2026-12-30: "Sounds like a plan stan", to simple counts for each hitter and pitcher, kept in the league's save on the device. **Turned down:** A trained model. It would be a bigger download and slower on phones, and it would be hard to tell why a hitter suddenly got too good. The card can be tuned to real numbers.
- **Turned down:** A flat bonus for the third time through the order. It would jump at a line that studies of the majors don't clearly see, and would treat a pitcher with two kinds of pitches like one with five.
- **Open:** How much of the real effect is learning and how much a tired arm. The sources disagree, so both get measured apart before the size is set.

### A few pitchers who throw 102 or 103 (18.69)

- **Asked:** Whether a handful of pitchers should reach 102 or 103 mph like the real ones. **Decided:** The owner on 2026-12-30: "Sure." It comes later, after the first release of `next`.
- **Why not right away:** The first release of `next` only takes fixes now. The hardest throws already come near what a real elbow carries, so the load has to be worked out first, and more strikeouts can move the balance of whole leagues.

### The majors' mix of batted balls (18.12)

- **Decided for `next` ([#833](https://github.com/gumlark/blipit-legends/pull/833)):** Hitters put a small misread right and stay fooled by a big one, and the computer's bat is a little slower in return. That is what brought line drives up without fewer misses.
- **Turned down in review:** The slower bat for people too. The same 350 swings in batting practice gave 18 home runs instead of 56. A person aims alone and gets nothing for it, so a person's bat keeps its speed.
- **A ball counts in play** when it is fair or caught in foul ground, as the majors count it.

### Sight, sun, glasses and soft parts (18.64 to 18.66, 21.28, 21.29, 13.56, 13.57)

- **Asked, on the evening of 2026-12-29:** Use Rapier's rays for what they are meant for. Sunglasses, and glare for players. Different kinds of glasses, bandanas or the like. How glasses are worn when they aren't on the face, and that they have gravity and can go flying. Why the face doesn't change with the body's weight. That everything besides bone and muscle, such as fat, moves as much as in real life.
- **Decided:** What a player can see belongs to the engine and can change a play (18.64). What a camera can see and where the shade falls is only the picture (13.56). So they are two stories with two owners.
- **Settled by us:** Glasses are split in three: choosing them (21.28), what they do against glare (18.64) and how they move and fall off (18.65), because each can be shown by itself. They come out of 21.20 so that they don't wait for necklaces and sleeves. The effect of the sun stays as small as real numbers say. Things on the ground follow the rules for caps. No source was found for how often glasses come off, so that share is a guess too.
- **Soft parts (18.66):** Only for the eye, subtle, and after the shared world, because it needs the bodies and the jersey there. The face that fits the weight (21.29) comes much earlier and needs no physics.
- **Reflections and softer shadows (13.57):** Approved for the WebGPU round after the next one, so it waits for a passed trial.
- **Open:** How often glasses and caps come off in real games, and how much eye black helps.

### The net and the foul poles (18.60, 18.45)

- **Asked on December 29, 2026:** Should the net be a real soft body? And don't forget the metal foul poles.
- **Decided:** The net becomes a soft body in Rapier (18.60), after the simple one that stops the ball (18.45). The poles are solid steel with a screen, a ball in the air that hits one is a home run, and it rings. That belongs to 18.45.
- **Why the simple net stays first:** It gives the same answer every time, so games can be played with it now. If the soft one can't do that, the simple one goes on deciding.

### One player picker (27.17)

- **Asked:** The team editor should use the same player picker as batting practice, as one shared component that could also serve elsewhere.
- **Decided:** A follow-up to PR 677. The component knows nothing about baseball. The owner sees pictures first.
- **Turned down:** A copy for each screen.
- **When, and which layout:** The owner on 2026-12-30: "Right after next next release we are making the batter page on practice consistent with the player page on team editor, ya?" From pictures the owner picked buttons at the sides of the 3D picture.
- **Turned down:** The buttons in a row below the picture leave less room for the settings and are too wide for the narrowest phones. A big Next at the bottom would give orange two meanings. It is better for accessibility, so it comes back for the editor if people keep leaving by mistake.

### A coach who refills the practice basket (27.32)

- **Decided:** A coach pours a bucket of balls, in place of the catcher who threw them in from beside the cage. The balls are real bodies in Rapier. **Turned down:** Balls that appear in the basket or follow a drawn path. **The owner on 2026-12-30,** about the first clip: two balls dropped out before the pour. So the lift gets smoother.

## Two managers, two phones (Epic 26)

- **Asked:** Games against another person over NFC or Bluetooth.
- **Decided:** A QR code starts a direct connection, helped by a small server that only introduces the two phones. A first version with throwing over to first, three innings with nine as an option, and no career stats. Before all that, a proof that two phones play the same game (26.1).
- **Turned down:** NFC and Bluetooth, because web pages can't link two phones with them in every browser. A server that runs the game is not needed for friends (23.14 keeps the idea).
- **Open:** A paid service for the small server needs its own yes from the owner. No iPhone is at hand for the proof yet.

## The engine and the rules of the game

| Story        | Asked                                                              | Decided, and why                                                                                                                                                                                                        | Turned down                                                           |
| ------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 18.26        | The batter ignored "Swing" at three balls and no strikes           | The sign keeps its meaning and is called "Green light": he swings if it is his pitch                                                                                                                                    | Forcing a swing at any pitch                                          |
| 18.29        | Can the catcher ask another umpire about a checked swing?          | Yes, as in the major leagues: only a ball can be asked about, and the base umpire's answer counts                                                                                                                       | Asking about a strike                                                 |
| 18.30, 18.32 | Do games go on in light rain, and what does it do to the ball?     | Weather that shifts during a game first, then light rain that the game plays through. Effects stay small, because the umpire hands out dry balls                                                                        |                                                                       |
| 18.31        | What can the player do in a rain delay? Can the tarp's color vary? | Skip it, keep watching or listening, change pitchers when play goes on, or leave and come back. Each home park has its own tarp color                                                                                   | A long wait for somebody who watches                                  |
| 18.33, 19.45 | Can a game be canceled, and made up in a doubleheader?             | The umpires can end a rainy game after five innings. A game that hasn't started can be postponed and made up in a doubleheader                                                                                          | The player calling off a game. Postponing or shortening playoff games |
| 18.34, 18.35 | Certain pitchers can't throw certain pitches                       | Show and store each pitcher's pitches, and let players roll them again until the team is saved. A best pitch and picking by hand come second, once the balance is proven. Existing pitchers keep exactly what they have | Picking by hand right away                                            |
| 18.7         | What happens to half-played games of the old engine                | Settled on December 22 and not opened again on December 29                                                                                                                                                              |                                                                       |

**Asked for on 2026-12-30, after the owner compared 4.0.0 with the majors:** doubles and one-run games to the majors' level (18.12), slider and curveball with their real spin (18.57), and skipped games that work out only what can change a result or a stat (18.75). A watched and a skipped game stay the same game. 4.0.0 didn't wait for any of them.

## The 3D picture

- **First-priority follow-ups to 4.0.0 (2026-12-30):** The owner asked for the list of what comes next to be prioritized as follow-ups, and for the backlog to say so. In order: players with real weight and bodies (18.47, 18.71, 18.66), batters who really swing (18.68), one player page for practice and the team editor (27.17). The dusty dirt (13.61, 13.53, 13.60, 18.74) is a first priority beside them. All stand behind the looks-only follow-up release. **Replaces** P2 and P3 for these. What they wait for is P1 too, and so is what that waits for, down to the first parts of the shared world (some already on `next`) and removing the old engine (18.7). 18.66 no longer waits for 18.52, because it is being built with the bodies.
- **A smoother live game (15.16, 18.50):** The owner asked on 2026-12-30 whether a worker would help the live game too, and then to make the game less janky a first priority with the list above. It won't make players look more alive: that comes from weight, swings and dirt. The hitches are measured first, so that the real causes are mended. **Replaces** "built only if it shows a gain".
- **The picture's planning first (18.50):** Measured on 2026-12-30: planning the 3D picture of a play takes 40 ms in a typical play and 86 ms in the worst on one computer, and the engine 8 to 13 ms a pitch. **Decided** by the engine thread: the planning moves into a worker first, then it is made cheaper, and the engine's own step comes third. **Replaces** the engine's step as the first thing to move.
- **The same worker for batting and pitching (18.50, 27.1, 27.4, 27.15):** The owner, the same day: use it for practice, and above all for batting in a game, so that drawing and math are apart. **Decided:** batting in a game is built on it, and it takes a person's swing from the start. The page takes the time of the tap. Practice moves over only if tap to hit gets no slower. **Replaces** contact always being worked out on the page.
- **Catcher's masks (21.27):** The owner, the same day: the new masks belong in the first follow-up release, at least the new traditional one on every catcher. The one-piece helmet and the choice follow.
- **Dirt (13.61, 18.74):** New, the owner the same day: grains, puffs, dents and cleat marks, trails in the grass, and cleats that grip. Grains are a new story, marks and dust are 13.53, grass is 13.60, grip is 18.74.

### WebGPU (15.13, 13.39 to 13.49)

- **Asked:** A much better picture than today's, and new features faster. Equal quality isn't the goal. Which renderer is the right one, and does it come before more recordings?
- **Decided:** One version, Three.js, and a short trial in moving clips that the owner judges without knowing which is which. It stops if it doesn't clearly win. Today's renderer stays for phones and as the way back. Recordings go first on the shared graphics card.
- **Turned down:** Kiss3d and building two versions side by side. #635 is closed and its branch stays.
- **First round of the trial:** Not passed. The owner leaned to today's picture by day and clearly to WebGPU's at night. So a second round tries one or two things that only WebGPU can do, grass blades first, then light shafts at night, by the same rules. Meanwhile today's picture got richer night colors.
- **At the same time:** Realism that doesn't need WebGPU goes on (13.28 to 13.38).

### Weather, evening and grounds crew (13.24 to 13.26, 13.50)

- **Asked:** A grounds crew, before the game too and perhaps in the seventh inning. A sunset that turns to night, and a sky that matches the weather. Later the same day: fans and dugouts dressed for the weather.
- **Decided:** Each home park has its own steady routine, because real crews differ: most come out after the third and sixth, some in the middle of the seventh. The crew changes the picture only, never the ball. Clothes for the weather are a pull request of their own.
- **Turned down:** The first chalk, which appeared without anything drawing it ("not physically possible"); now it is white only behind the cart or under the hand. The first knitted hats, which didn't look like knitted hats; the beanies that replaced them are approved. A crew at Brisk and Fast speed, where the break is too short: there, the dirt is simply raked.

### Hair, beards and faces (21.19 to 21.26, 13.38, 13.49, 13.51)

- **Asked:** More to set on a face, then hair that looks like hair and moves with the player.
- **Decided:** The hair of 13.38 is good enough as the first version, and later versions improve it. All players on a device get new hair and beards once, and the demo teams get varied hair (21.26). Single-strand hair comes only on devices with WebGPU (13.49).
- **How it moves (13.51):** Links with springs in one picture world. **Turned down:** Making today's hair simply faster or its springs weaker, because it then folds up in a run. Soft ropes, which cost about twice as much. A world for each head, which was slower and kept hair from touching a shoulder.
- **After it, one by one:** Gear, age, tattoos, the cap, a stance and a walk-up song (21.20 to 21.25).

### Ultra on phones (15.15)

- **Before:** 3.5.0 took Ultra off all phones and tablets, after an iPhone ran out of memory and kept reloading.
- **Asked:** The owner wants it back on Android, where it looked fine.
- **Decided:** It comes back there as the player's own choice, because the game now returns with a lighter picture instead of looping. **Replaces** the rule for all phones. iPhones and iPads stay without it, because their browser gives a page less memory.

### The ballpark and the pitcher's legs (13.55, 25.41)

- **Asked, on the evening of 2026-12-29:** Distances on the wall in left, center and right, as in a real ballpark. And why the pitcher's legs turn into lines from the side.
- **Decided:** The numbers are the engine's true distances, because the game already says how far a hit went and the two must agree. Pictures go to the owner first. **Order:** The legs come first, because that is a fault in the live version.

### Clipping (12.33)

- **Asked:** Nothing should go through anything else in the live 3D picture.
- **Decided:** A check that plays whole games and lists every case, then the worst kinds are fixed first.

## Screens

| Story       | Asked                                                                                   | Decided, and why                                                                                                                                                 | Turned down                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 24.8, 24.9  | A game that is open in another tab gives an odd message                                 | The newest tab gets the game, and the older one saves and stops. Backups should work the same way later                                                          | Only a clearer message: the owner would still have to find the old tab                                      |
| 24.10       | The Home button on many pages is redundant                                              | It goes wherever the header with its logo shows. Links that lead somewhere else stay                                                                             |                                                                                                             |
| 24.11       | Home buttons that line up with any number of them                                       | The joint version of eight concepts. "Pick up where you left off" was approved from pictures of every mix of games in progress                                   | Seven other concepts. Buttons that move or change their words when something is in progress                 |
| 24.12       | Broadcast settings are far too long. Cameras in a menu of their own?                    | A camera button on the picture's own bar, and settings divided into pages                                                                                        | Cameras as a group inside the settings. In our own review also tabs and a search box                        |
| 24.13       | Something should show while a team is being saved                                       | A small window for saving a team, starting a league and starting the next season                                                                                 |                                                                                                             |
| 24.14       | A way to get the crash data                                                             | A report to copy. It is never sent by itself, and holds no names                                                                                                 | "Reset & Reload", which claimed to delete saves but only cleared settings. The guess that saves are damaged |
| 24.15       | The yellow main buttons in the settings and in practice don't match the rest of the app | They follow the style guide's button rules, in a follow-up, so that 24.12 isn't held up                                                                          |                                                                                                             |
| In 3.6.0    | A footer on every page to report problems, and stats that are always in view            | The footer is on every page, the game included. Stats and play-by-play stay open, and batting stats follow the team at bat. Saves has no "Back to Game" any more |                                                                                                             |
| 19.14, 25.8 | Import and export                                                                       | Only the full `.blipit` file for now. Sharing one team, game or season comes later                                                                               | JSON import and export, which are turned off                                                                |

## Sound and announcers

- **Taking over the recordings (14.29, 14.32):** The owner, 2026-12-30: note where the work is, so that a future agent can carry on if this one runs out, without saying what the computer is. The handoff names only the folder. **Turned down:** Paths, the computer's name or its hardware in a public repository.
- **How many takes:** The owner agreed on 2026-12-30: three of the practice lines and the lines heard most, two of every other line. **Turned down:** Three of everything, which needs a higher size limit.
- **Ads for each other's games (14.33):** Asked on 2026-12-30. Walt and Jim advertise the studio's hockey game, and the other way around. Not before that game is really playable, so that nobody is sent to something unfinished.
- **New takes (14.29, 14.31):** The owner listens on staging. Takes that pass the automatic checks may go into a release unheard, and faults are fixed in the next one. **Replaces** the rule that no unheard take is released.
- **Recording budgets.** On 2026-12-31 the owner approved raising the originals and both lists from 38 to 45 MB for [#974](https://github.com/gumlark/blipit-legends/pull/974#discussion_r5109804843). The 708 new lines bring the total to 44,284,124 bytes with LF line endings. The starter stays below 5 MB and the alternate takes stay below 36 MB. Both the importer and the shipped-file test enforce these limits. This supersedes the 2026-12-29 increase from 18 to 38 MB. Keep all 708 lines outside the starter.
- **New last names (19.32, 14.32):** The 201 names go into the game right away and are recorded in batches at the same time. **Replaces** the rule that each waits for its recording. **The owner's idea for names without one:** the announcer uses the first name. No first name is recorded today, so that needs 245 recordings of its own and stays an option until its sound and size are known.
- **Order:** Jim's recordings come before Walt's.
- **A question must sound like one:** Walt's question about the ice sounded like a statement, so he recorded such lines again.
- **Leaving the page:** While the picture is popped out, the one in the page stops, for radio with the field too.

## Later ideas

- **One player ID, only after OK (22.37):** Asked for on 2026-12-30. It needs a yes of its own, so everybody who said OK before is asked again. **Turned down:** Recognizing players who didn't agree, and joining what they did before a No thanks to what comes after.
- **A hidden bonus for one player name (23.17):** A wish of 2026-12-30, just for fun. Kept fair: it stays out of league results and records, or is plainly marked. Which of the two is settled when it is built.
- **An app in the phone stores (23.16):** Asked for by the owner. It waits for both practice modes, and starts with the questions in the story.
- **See where 3D fails and where people leave (22.27, 22.28):** The owner said yes to both. Reports hold fixed codes and numbers only.
