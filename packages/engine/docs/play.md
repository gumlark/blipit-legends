# How a play works

> Part of [`@blipit/engine`](../README.md). What comes before contact is in [How a pitch works](pitch.md).

A play begins with contact, with a runner who left on the pitch, or with a pitch that got away. From then on the ball is live, and time moves in ticks: 50 a second.

## One tick

`stepPlay` (`src/steps/play.ts`) does this for every tick:

1. **Look and decide.** Every fifth tick, and at once when something happens, each player looks at the field and picks an intent.
2. **Move.** `tickPlay` (`src/referee/play.ts`) moves fielders, runners, and the ball by those intents.
3. **Rule.** Catches, tags, forces, and touched bags are settled where they happen, each with an event.
4. **Is it over?** Yes after the third out, when the ball left play, or when the ball is held and no runner has anywhere to go for ten ticks. A play that runs for 30 seconds is stopped, with a `stopped` event. That should never happen.

## The ball

`battedPath` (`src/physics/ball.ts`) works out the whole path at contact, with drag, lift, wind, temperature, bounces, and walls. Throws, pickoffs and loose balls have a path of their own. With Rapier it moves them like a hit (`src/physics/movedThrow.ts`): a throw leaves the hand with backspin, as fast and as high as it takes to get to the target in the time the fielder needs in still air, and then drag, wind, the ground and the walls have their way with it. A throw that comes across a runner bounces off him (`src/physics/struckRunner.ts`): his body is made of the capsules that a tag is measured against, moving as fast as he does. `touchRunner` looks every tick whether the ball crosses one of them, and Rapier works out the bounce. The ball stays live (`struck` in the events), he is out only if he gets in its way on purpose, which nobody here does, and it is the thrower's error if somebody gets a base for it. He doesn't feel the blow yet. Before he throws, a fielder looks along the line (`laneFor` in `src/referee/play.ts`). With a runner in it he throws half a metre to the side, and if that isn't enough he first steps aside, for 0.4 seconds at most. That leaves about one throw in 1,100 that hits somebody, or once in 30 games. Any tick can be read from the path, so a skipped game and a watched one see the same ball.

### When the launch has spin

In the app, Rapier moves the ball. `movedPath` hands `physics.flyBall` the speed and spin off the bat and gets the ball's place back after every step. The rules stay here: where the ball came down, whether it is fair, and how it left play. `ballpark.ts` describes the baseball and the ground for [`@blipit/physics`](../../physics/README.md): the same air as below, and the same measured bounce and grip. Everything there is to strike is in `things`, in the shapes of `solid.ts` ([what a ball can hit](#what-a-ball-can-hit)).

Out of play, `movedPath` lets the ball fly on until it strikes seats, a roof, the big screen, the dark wall or a dugout, or until 2 seconds after its first touch out there. A fair ball that comes to rest on top of a wall is dead, for two bases.

The pitcher's mound is a hill of its own, ten inches high, as [mound.ts](../src/physics/mound.ts) describes it and the app draws it. A ground ball back to the middle hops off its front, and a slow one can stay lying on it. Heights in a path are counted from the flat field, so a ball that lies on the mound is as high as the mound is there.

A ball hit back at the pitcher finds him where his follow-through left him ([comebacker.ts](../src/physics/comebacker.ts)). After 0.2 s, as measured on balls hit back at softball pitchers, his glove starts to move, faster and faster. If it gets to the ball before the ball passes him, the ball goes into the glove like any other. If not, it can strike his body and come off it. A ball off him is still in flight, so whoever catches it before it lands has an out. A player who gets the runner after it came off him shares the out with him, as the scoring rules say. He needs half a second before he can go after it himself. In 110 test games his glove had such a ball 0.35 times a game, and it struck him 0.19 times, mostly on a foot or a shin. In batting practice nobody stands there.

First, second and third stand there as solid blocks, as high and as wide as the drawn ones. A ball that strikes one is fair, wherever it goes from there, and has bounced. Fielders see it coming off the base only once it has. The bounce and grip of a base are estimates.

The masks of the catcher and the plate umpire are in the way of a ball that goes straight back, where [heads.ts](../src/physics/heads.ts) puts them. They are gone 0.4 seconds after contact, because by then both have moved. Batting practice has neither of them. The ball is foul either way. The path lists what it struck in `strikes`, with the tick, so that whoever draws the play can show the mask being hit.

Compared with the formulas below, a ball in the air lands within a meter. On the ground it differs: Rapier lets a hard ground ball slide until it grips, so the hardest ones stop well before the fence. Fielders expect that: `forecastBall` lets a ball slide and slow down before it rolls.

Most balls are fielded soon, so a path first ends 3 seconds after the ball came down and is marked `goesOn`. `stepPlay` works out the whole path when a play lasts that long. It is the same path, only longer. In a game that nobody watches a throw ends 0.1 seconds past its target, because it is nearly always caught there. It keeps how it left the hand (`leftHand`), and `wholeThrow` works out the rest if it got by.

Without `flyBall`, in unit fixtures and comparisons, the formulas move the ball: `spinningPath` takes the measured ball centre from `launch.origin` and subtracts the 36.8 mm radius once. Path heights measure clearance under the ball. Zero means ground contact. The top of a wall uses the same clearance, while a side impact occurs one radius before the centre reaches the wall. Gravity, wind relative to the ball, drag and lift act every 10 ms. Pitches and batted balls use the same air density from temperature and the same [spin-dependent lift curve](https://baseball.physics.illinois.edu/lift.pdf). Lift acts along the cross product of the spin vector and the air-relative velocity. The spin parameter stops at 0.6, the high end of the measured range.

The drag coefficient starts near the [Statcast four-seam baseline](https://baseballsavant.mlb.com/drag-dashboard). Its rise toward lower speed approximates the [transition in airflow around a baseball](https://baseball.physics.illinois.edu/TrackingTechnologiesBaseball.pdf). The model interpolates from 0.34 at 40 m/s to 0.446 at 18 m/s. This slope is a calibration parameter. The model holds spin constant in free flight and assumes dry air at sea level.

`environmentImpact` finds the first ground or wall contact along each step. Any remaining fraction of the step uses the new velocity and spin. The first landing ends the chance to catch the ball in the air. A fair ball clearing a wall after it has bounced earns two bases. Old launches and bunts keep their original flight model and share the field boundary.

### Park geometry

The app still uses the standard park. For geometry tests, `weather.park.fence` gives triples of spray degrees, distance and height in metres. Supply at least two points in strictly increasing order from −45° at the left pole to +45° at the right pole. Keep every radius beyond second base plus 0.4 m and heights positive. `validPark(park)` checks the entire profile, including finite dimensions, nonnegative track width and surface parameters. Invalid input falls back to the standard park as a whole.

Use `fenceDistance(degrees, park)` for the fair wall and `boundaryAt([x, z], park)` for signed room, top height and the outward unit normal. At angle θ the fair wall is at `[distance × sin(θ), −distance × cos(θ)]`. Distance and height interpolate linearly in degrees. Room is radial in fair territory, positive inside. A shared vertex takes its normal from the segment to its left. The warning track extends inward by `warningTrackWidth` using the same room measurement. Ball paths, rebounds, defensive positions, wall leaps and robbery checks use this boundary.

Between each pole and the first corner of the side wall, the wall is as high as the fence. In front of a dugout the boundary is its rail, 1.7 m closer to the field, and the wall beside it moves out to that over 2.5 m.

### A park that describes itself

`weather.park.layout` says what is built around the field: the low wall on each side, the dugouts, the poles, the net, the bullpens, the dark wall and its hill, the big screen, the stands, and what they are made of. The two sides can differ. `ParkLayout` in `src/contract/park.ts` has every measure, in metres and in degrees from center field.

- A part that a park leaves out is as in the usual park, `USUAL_LAYOUT` in `src/physics/usualPark.ts`. A part that it sets to `null` isn't there.
- `validLayout` checks all of it. One measure that can't be built turns down the whole park, and the usual one is used.
- No other file has a measure of its own. Add a new one to `ParkLayout` and `USUAL_LAYOUT`, never to `parkThings.ts`.
- The two side walls end at the same distance behind the plate, and a half circle joins them there.
- Weather goes the same way: what makes a surface wet or icy changes the surfaces that `materialsOf` returns.

`parkLayout.integration.test.ts` builds a park whose sides, wall, net and stands all differ from the usual one, and plays balls against it.

### What a ball can hit

`parkThings(park)` (`src/physics/parkThings.ts`) lists every solid thing in the park: walls, poles, dugouts, nets, bullpens, the hill and the dark wall behind center field, the stands and the big screen. It is plain numbers, always in the same order. `kind` says what was hit, and the rules decide what that means. The ground isn't in the list.

A foul pole and its screen are fair. A ball that strikes them above the wall has left play there: a home run on the fly, two bases after a bounce. It moves on for up to four seconds if it comes back to the field, so that it can be shown. Lower down, it is a ball off the wall (`movedPath.ts`).

- **The same park as in the picture.** `parkLine` follows the foot of the wall around the field, and everything stands so many metres along it and behind it, as in the 3D package's `ballpark/layout.ts`. The two packages can't import each other. Change both together: `packages/broadcast/src/regressions/parkAsHit.integration.test.ts` looks around the park and compares what is drawn with what is hit.
- **Straight pieces.** Curves are cut into boxes and blocks, within 4 cm where players play and more loosely in the stands. Every shape costs time for every ball, so add few.
- **The net** is a thin box that takes nearly all of a ball's speed, and the ball drops. It never moves here. A net that bulges is only a picture.
- **Estimates.** The padding is the park's own `wall` surface, 0.38 of the speed unless the park says otherwise. No measurement of a baseball against steel, concrete, chain link or netting was found, so those numbers are set beside it.

In a park with a fence of its own and no `layout.sides`, the low foul rails stretch from their 27 m post to the corresponding pole. The wall beside the infield and the backstop keep their places. Overhangs and several walls on one ray can't be described. Parks of their own remain engine fixtures until the scene draws them: the 3D package still has the usual park's measures in its own files.

## The players

A runner can wait off the bag for a grounder to be fielded, then break or retreat. A force and a return after a catch still come first. At second with zero or two outs, a hitter wants to beat the ball to third by a clear margin. With one out a fly can score the runner from third, so a fast hitter will count the fifth of a second it takes to apply a tag. A hitter already running hard for third counts that time with any number of outs. A quick relay can still make the runner turn back. A blocked base still stops the attempt. For an incoming relay to a named fielder, a runner looks for a catch on the visible projection before the ball lands. Count only the ordinary standing reach at the receiver’s current position, once ready. A skidding or unavailable fielder gets no early credit. The runner cannot see a future catch, miss or deflection. Throws straight to a bag retain the usual estimate. An outfielder's turn builds up over a 28 m chase. The runner and the defender use the same estimate. The minimum time to release a throw is unchanged.

Brains are in `src/brains`. They get a view of the field (`view.ts`) with no dice in it, and nothing that a player couldn't see, such as that a throw is about to go wrong. `readPlay` works out what all of them read from it: who gets to the ball, who covers which bag, who backs up, who takes a relay.

At each decision, `readPlay` gives the defense and runners one estimate. `forecastBall` in `src/physics/track.ts` measures motion over the last 100 ms. A third observation supplies vertical curvature. Its projection follows the current horizontal direction with gravity, drag and estimated lift. It uses the park surfaces for predicted hops, approximating rolling spin from displacement after the first bounce. A throw starts with its intended target. New observations correct the estimate, including sideways drift, unexpected hops and throws that miss their targets.

This is an approximation of [continuous tracking in the outfield](https://pubmed.ncbi.nlm.nih.gov/7725104/). The engine measures movement in field coordinates. It does not model eyes or individual sight lines here. Reaction time, acceleration and route all affect coverage, as in [MLB’s Jump metric](https://www.mlb.com/glossary/statcast/jump). The existing first step delay and movement ratings still apply. A player can commit to a dive before the read changes.

`src/brains/tracking.test.ts` compares decisions with identical observed positions and different future paths, including caroms, relays and baserunning. In the seed 3002 fixture, roll 31, the right fielder dives and misses on repeat runs. With a runner at first in the seed 3001 fixture, roll 153, the runner starts to commit to second and then chooses to retreat just before the ball drops. Explicit historical comparisons retain the old path reader.

- **Fielders** (`field.ts`) can go, cover, throw, hold, dive, or leap. The one with the ball weighs each runner: the chance of an out, and what that out is worth.
- **Runners** (`run.ts`) can advance, hold, or retreat. They compare their own time to the next bag with the ball's, and ask for more or less room depending on the bag and the outs. They tag up, freeze on line drives, and run on contact with two out.

Choices that aren't routine, such as a dive, tagging up, or trying for an extra base, become a `chose` event with the reason and the chance the player saw. A throw home counts as one too.

Ratings become speeds, reaction times, and chances of a mistake in `src/people`.

### Sliding and diving in the field

On a dive order, a fielder already moving fast along the approach can lead with a knee. A lateral dive gets one final push. The player then coasts along that line, even when the ball takes an unexpected hop. On landing, `src/physics/dives.ts` applies friction from the surface under the player. A miss leaves the ball in play while the player slides past. Wetness, dirt, grass and synthetic turf change stopping distance. The wall limits travel.

The moving glove is the same as for a throw, see [the glove](#the-glove). A diving fielder can miss, tip the ball or get it into the pocket. On an airborne pocket catch the play stays live until the glove hits the ground, 2 to 9 ticks later. Runners may tag up at first touch. If the landing jars the ball loose, its new path starts there and the defense still has to recover it. Otherwise the out is recorded when control is secure. A glancing tip still in the air can be caught by a teammate. The first glove fixes fair or foul and starts the tag-up clock. A save during the deflection keeps that ruling and the runners who have already retouched. A ball scooped after a bounce remains a ground ball.

The `skid` on a fielding event names the movement and gives absolute ticks for throwing from the knees and standing up. Short throws can leave from the knees at a lower height (0.84 m), with less speed and more scatter. The fielder stands for longer throws. Timing, grip and release parameters are tuning estimates. The game saves the outstanding catch and motion as plain data. `src/referee/dives.test.ts` covers a save between glove contact and control.

### The glove

`src/physics/pocket.ts` describes the gloves: eight panels of leather around a palm that gives. The catcher's mitt is rounder, with thick, soft padding. The first baseman's is a long scoop with thin padding. Everybody else has a fielder's glove. Size, depth and padding are values of the kind.

How far the hand is from the ball's line comes from the player and the chance. Rapier then moves the ball into the leather until the hand has closed. A better fielder closes it more firmly (`firm`, in newtons) and starts earlier (`late`), 0.03 s after the touch for an average one. A ball behind the edge of the leather by then, or still on its way in, is held, unless it is on its way out faster than the fingers can stop it. So a hard throw jumps out of a weak or late hand and a soft one doesn't. A ball that isn't held leaves as Rapier says. `yarn tsx scripts/physics/glove-map.ts` draws what each glove holds.

Flies and line drives go into the same glove (`receiveFly`). The hand is farther from the ball's line on the run, and when the ball is there in less than 0.7 s, which also makes the hand close later. Nearly 1 in 100 comes out on an easy catch and 6 in 100 on a hard run. It stays in the air for the next glove. Ground balls that get away are still a matter of chance. A question takes about 4 ms and a game asks some 50, so a skipped game takes about 0.2 s longer.

A ball that the hand doesn't hold is followed until it is clear of the leather (`outOfGlove`). Its loose path starts at that moment and place, and until then nobody else can take it. Half of them are free within 0.04 s of the touch, nearly all within 0.15 s. With tracks on, the `misplayed` event has the way there as `glove`: where the ball and the middle of the palm are at each moment, and which way the glove looks. A glove right in front of a wall is held back by it. If the ball gets to the wall before it is clear of the leather, it is loose there and comes off the wall. Saves keep the event without `glove`, as they do with tracks.

### Room for everyone

Nobody goes through anybody. `physics/giveWay.ts` keeps players out of each other's way, and `physics/bump.ts` works out what happens when that fails.

- **The runner has the base path.** Whoever covers a base stands beside it, on the inner edge (`coverSpot`), as first basemen do on film. A fielder without a play on the ball waits at the edge of the path until the runner is by, unless he is surely across in time. Mates who stand still are walked around.
- **Whoever covers first steps on it.** On his way there with the ball he doesn't reach for the batter if his foot is on the base first (`stepsOnFirst` in `src/referee/timing.ts`).
- **Nobody cuts across a runner at second.** A middle infielder who comes to cover it from the outfield side waits on that side until a runner within 14 m of the base is past (`coversAt`), and throws go to him there.
- **The fielder who plays the ball has his way to it.** Runners step around him (`sidestep`), at most 0.9 m off their line, and are back on it for the base. A teammate makes room as well.
- **Whoever still touches somebody is pushed.** Rapier shares the blow out by their weight: a hard core that nothing gets into, and a soft layer around it that gives. That is `jostle` of the `BatPhysics` port. Without it nobody pushes anybody.
- **A push of 1.5 m/s makes somebody stagger, one of 4 m/s knocks him down.** The event `fell` says who, by whom, how hard and which way he was pushed, and when he is up again. These two numbers, 0.3 s to recover and 2.2 s until he is up are guesses from watching games.

In 60 games, players shared a spot about 78 times a game before. Now about one time in two games somebody touches somebody else, and somebody goes down in about 3 plays in 100 games. The rules about it, obstruction and interference between runners and fielders, are not called yet. `scripts/physics/crowding.ts` counts again.

### What weight does

`quicknessOf` (`src/physics/quickness.ts`) says how well a player gets his own weight going, stops it and turns it. It is 1 for the average player, 1.15 for the lightest generated ones and 0.84 for the heaviest, and 1 for anybody without a weight. It goes into every start, stop, rounded base and pickoff return, on both sides, and into what the runners and fielders expect of each other. Top speed is still the speed rating's alone. Two men who both reach 8.2 m/s, 69 and 109 kg, are 1.8 m apart after 2.7 s.

Slides and bumps go by the weight itself. 300 games with and without quickness score the same within chance: 4.53 and 4.39 runs, .257 and .253.

### How players stop and turn

Everybody loses 9 m/s every second at most (`BRAKE` in `src/physics/move.ts`, with its source), times his quickness, and less on a wet field. So a full sprint ends after about 4 m, and a bend that is too tight can't be run flat out: `moveToward` slows him to what the bend allows. `fielderTime` counts the time for coming round, or for stopping and coming back, and is within 0.4 s of what the movement then takes. The fielder who goes for the ball says by which tick he means to have it (`by`), and slows down only as far as that leaves him time, so he takes a rolling ball on the run.

A throw to a running teammate, such as a relay man, goes to where he will stand once he has stopped (`stopsAt`).

Up to engine 29 fielders stopped more than twice as hard. 160 games with each score the same within chance: 4.47 and 4.56 runs a team, .252 in both. Triples went from 0.11 to 0.17 a team and game (majors about 0.14).

Whoever needs 4 m to stop has to see others earlier. `giveWay` looks farther ahead at somebody who comes the other way, takes a teammate who is about to stop to be where he will stand (`stopsAt`), and never sends a fielder over a runner's path to get beside a base. Crashes that put players on the ground came to 3 in 130 games, against 8 before.

## Mistakes

A fielder can drop a ball or throw it away. A dive or a leap can come up empty, which is `missed` and never an error. Every mistake carries the effort of the chance: `routine`, `running`, `dive`, or `leap`.

## The ruling

`ruleOnPlay` (`src/referee/ruling.ts`) looks back once the play is over and decides what the official scorer would: hit, error, fielder's choice, or sacrifice, which runs count, which are earned, and who batted them in. Only a mistake on a routine chance can be an error, and only when it cost something.

The game then stands at `dead`, with the ruling in `game.phase.ruling`. The next step puts it on the scoreboard and emits it in the `playOver` event.

At the end of the game, `src/book/index.ts` awards a [hold](https://www.mlb.com/glossary/standard-stats/hold) to a reliever who entered in a save situation, recorded an out and handed over the lead to another pitcher. A later loss leaves the hold intact. The book records one decision per pitcher, so a personal win or loss takes priority. The [league stats](../../league/docs/teams-and-stats.md#pitching-lines-saves-and-holds) count holds separately.

## Steals

The chance shown to a manager is a formula (`stealChance` in `src/steps/forecast.ts`): the pitch, the release, and the throw against the runner's lead and speed. The computer goes by the same number. It doesn't follow by itself when running, throwing, or tagging changes: `steals.integration.test.ts` runs the real race many times and fails when the two drift apart.

## Slides and close plays

`physics/slide.ts` follows the leading hand or shoe through the approach, contact, loss of grip and a possible reach back. The base is the one that a ball bounces off: `physics/bases.ts` has all four as solid parts, and Rapier says when the hand or shoe touches one. Where the base paths meet is the outside corner of first and third, not their middle. A defender's shoe is held against the same base. A runner can slide past second without advancing toward third. A force depends on whether the runner arrived before the defender touched the bag with control. A later tag can still get the runner while the hand or shoe is off the bag.

`physics/tag.ts` sweeps the glove relative to the runner. When a defender begins to tag, the glove follows a travel budget sampled from Rapier shoulder and elbow joints. Standing and sliding use different curves. The starting tick and the previous glove position carry across saves. Sixteen capsules cover the runner from helmet to shoes in a reference pose for running, leading off or sliding headfirst, feet first or around the tag. `runnerBody` gives them as solid parts. The glove is the one that the fielder wears, shut around the ball: a hull with the fingers away from the shoulder and the palm towards where it is going, or away from its owner once it is there (`shut` in `physics/pocket.ts`). A bounds check rejects distant limbs, and Rapier's `meet` finds when and where the glove first touches one of the others. Without `meet`, a ball-shaped glove is swept against each limb by itself; both find the same tags 97 times in 100. The 17-inch plate is projected into the approach plane. Grip, braking, surface friction and umpire sight lines are approximations. `referee/judgeBase.ts` preserves the measured contact times even when the umpire gets a very close play wrong.

## Tracks

With `setup.tracks` on, `playOver.track` has everyone's place every five ticks, in centimetres, for a picture. Leave it off for games that nobody watches. During a slide, `track.slides` also records the leading limb at each change. `contact`, `lost` and `retouch` are fractional ticks. `track.calls` keeps the decision and any recorded glove position. Neither the simulation nor the save loader needs a broadcast track.

## Rules without a play

`src/referee/rules.ts` has the rules that need no movement: the count, the dropped third strike, the infield fly, and when an inning or a game ends. `scenes.test.ts` next to it sets up single plays by hand, which is the quickest way to test a ruling.
