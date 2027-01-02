# How a pitch works

## Pickoffs

New app games enable `rules.pickoffs`. Existing games without the flag continue under their original rules. Before a delivery the pitcher can react to the lead runner. Each move emits `pickoff` followed by an optional out and `playOver`. Use the event number to distinguish attempts with the same pitch number. The race starts with the first move and runs at 50 ticks per second. A miss has a recovery time. Only an advance on the misplay draws an error.

A direct return tagged before reaching the bag is a pickoff. A steal sign alone does not count as a move toward the next base under [Rule 9.07(h)](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=134). This race models direct returns, including a possible advance after recovering from a dive on a missed throw.

The [disengagement limit](https://www.mlb.com/glossary/rules/pitch-timer) follows the plate appearance across saves and pitching changes. A runner advance resets it. After two moves, a further attempt on which everyone returns safely awards each runner one base. The engine has no pre-delivery timing or illegal-motion observations for independent timer or traditional balk calls.

## Delivery

> Part of [`@blipit/engine`](../README.md). What happens after contact is in [How a play works](play.md).

A pitch moves through phases (`Phase` in `src/contract/game.ts`). A game can be saved and stopped at each of them.

```mermaid
flowchart LR
  between["between<br/>managers decide"] --> set["set<br/>pitcher chooses"]
  set --> delivery["delivery<br/>pitch is thrown"]
  delivery --> flight["flight<br/>batter chooses"]
  flight --> plate["plate<br/>call or contact"]
  plate -- "in play, a steal,<br/>or it got away" --> live["live<br/>see: a play"]
  plate -- "nothing else to play" --> dead["dead<br/>ruled"]
  live --> dead
  dead --> between
  dead -- "game over" --> final
  between -- "intentional walk" --> dead
```

The steps are in `src/steps/pitch.ts` and `src/steps/advance.ts`.

## 1. The pitcher chooses

`pitcherBrain` (`src/brains/plate.ts`) picks a kind and a target. There are seven kinds: fastball (the four-seam one), sinker, cutter, slider, curveball, changeup, and splitter. It goes by:

- **What this pitcher throws.** `arsenalOf` (`src/people/arsenal.ts`) gives each one three to six kinds and how much they lean on each. It follows from the player's name alone, so it stays the same in every game and season and nobody stores it. A player who gets another name throws other pitches. The id won't do, because the teams that come with the app get new ids on every device, and so does an imported copy.
- **The count.** Behind in the count means more fastballs in the zone. Ahead means more pitches to chase, just off the zone.
- **Which hand** each of them uses. A same-side batter sees more sinkers and sliders, an opposite-side one more changeups and splitters.
- **Velocity.** Hard throwers use the fastball more.
- **What this batter has seen.** A pitch that just got a swing and a miss is likelier to come back. Otherwise the pitcher changes the kind, the side, and the height.

## 2. The ball is thrown

`throwPitch` (`src/physics/pitch.ts`) turns the plan into a flight: speed, time to the plate, and two spots.

- `spot` is where it truly crosses. Control decides how far that is from the target.
- `seen` is where the batter thinks it will cross. Movement makes the two differ more, and a batter with good contact reads it better.

For physical pitches the hitter sees the ball at release and again at 75 and 150 ms. `projectPitch` in `src/physics/pitchRead.ts` fits a quadratic to the three observed positions. The result supplies the estimated clock (`readTime`) for both a human prompt and the computer batter. A later look can refine the computer batter’s aim until 225 ms after release or 150 ms before the predicted contact, whichever comes first. The manual swing keeps its chosen aim and time. Physical contact and the umpire use the original trajectory.

Once the computer hitter commits, the last look moves the multiplier on the location error 18% toward the typical value of one. The pitch factor then accounts for how easy it is to follow. The hitter keeps most of the advantage of a good read. Splitters retain their original drop, initial uncertainty and timing error without a second location penalty. The weight is a modeling choice. See the [controlled contact comparison](../../../docs/closer-to-the-majors.md#isolating-the-late-read).

The observation windows approximate [early trajectory recognition](https://www.sciencedirect.com/science/article/abs/pii/S1469029217306775) and [the time needed for a batting response](https://pmc.ncbi.nlm.nih.gov/articles/PMC4743964/). The 75 ms spacing is a modeling choice. Individual hitters still differ in their location and timing errors. Old saved deliveries without `readTime` retain their original clock.

Each kind has its own row in the tables at the top of the file: how fast it is, how much higher it looks than it ends up (a sinker is beaten into the ground for that reason), how hard it is to read, and how hard to time.

The current pitcher also tires during a long half inning. After 18 deliveries, each additional pitch costs 1.4 percentage points of freshness, up to 28. Use the larger of this loss and the loss for the whole outing, so the same pitches aren't counted twice. A break clears the short-term cost. A new arm starts both counts at zero. A save without `thisHalf` starts the short count from its next delivery. The pitch in flight stays as thrown.

Each pitcher gets one bounded change in velocity, movement and control for the day, keyed by the seed and pitcher ID. It doesn't change the roster. Extra spin changes the physical trajectory. The hitter's initial uncertainty still depends on the pitcher's own deception, without adding the spin change a second time. Control cuts down location scatter, with diminishing returns for the best arms. Once through the order, hitters recognize a release a little better. [MLB describes the decline across trips](https://www.mlb.com/glossary/miscellaneous/third-time-through-the-order-penalty). The model attributes part of it to familiarity, a design assumption. The gain stops at two previous turns in which the batter saw this arm deliver a pitch. A no-pitch walk doesn't count. `facedOnPitches` is optional on old saves, starts empty on resume if absent and clears on a change of pitcher. A pinch hitter starts without a bonus.

A computer hitter swinging for power takes a path three degrees steeper until two strikes. The simplified swing aims 0.024 zone units below the read before checking for contact. The steeper bat path also moves the point of best contact up the launch angle curve by three degrees. At the same contact point the hitter drives a low fly harder and tops a ground ball more weakly. A protect sign takes priority. A player choosing the swing keeps control of the angle.

A tired pitcher is worse. The number of pitches thrown (stamina sets when that begins to tell) counts together with how rested the pitcher started the day (`condition` in the team sheet, which a league sets).

## 3. The batter swings or takes

`batterBrain` sees only `seen`, the count, and the manager's sign, never `spot`. It decides whether to swing, where to aim, and when. The team's strategy (`TEMPER`) and the batter's contact shift how far off the zone they chase. The timing comes from `guessArrival`.

## 4. Miss, foul, or contact

The historical calculation in `swingAt` (`src/physics/swing.ts`) compares where and when the bat came through with where and when the ball was:

- Too far off: a miss. Off by a little less: a foul.
- Otherwise the ball leaves the bat with a speed, an angle, and a direction. Over the ball drives it down, under it lifts it. Early is pulled, late goes the other way. Power adds speed, and so does a faster pitch, by about 0.18 for each unit when it is hit flush. The team's strategy (`STYLE`) trades contact for speed: Power hits the most home runs and strikes out the most, and no strategy wins more than another.

**There is no roll for a hit or an out.** The fielders decide that. A ball hit high into foul ground is played too, because someone may catch it. Bunts are simpler: `buntAt` rolls whether it is missed, fouled, or put down.

### Moving bat

In the next release, the app uses Rapier for full swings. It loads the shared solver once, outside the engine, and passes the same synchronous `BatPhysics` port on every `advance`, including after reopening a game. The port stays outside snapshots. Replays use recorded launches and pitches. Resumed play uses the current engine from the next unsimulated step. Unit fixtures and historical comparisons may omit the port.

1. The pitcher chooses and misses a target as before. `pitchAtPlate` solves the release velocity, spin and flight to that spot. A taken pitch is judged using the ball's position over the centre of the plate, with the configured umpire's usual error.
2. The computer commits to a swing using the original `seen` estimate. It then gets a later, still imperfect reading (`tracked`) of the location. A human's answer supplies its own aim and time. Bat geometry uses only this aim, the swing time, the batter and the approach. Earlier saved pitches may lack a later reading.
3. `planBat` turns a rigid bat through a short arc about a point near the knob. The barrel tilt depends on pitch height. A right-handed and a left-handed swing mirror each other. The grip is outside the three overlapping capsule sections for handle, taper and barrel. The shared solver sweeps each against a sphere moving on the tangent to the pitch at the plate. Only the first confirmed, closing contact imparts an impulse. An unresolved tangent by itself earns no contact. Bunts still use `buntAt`.
4. Rapier works out the blow. `freeBat` in `physics/impact.ts` describes the bat at the moment of the touch: its mass, balance and inertia, and its wood with the bounce of the spot that is struck. The port's `strike` places it and the ball there and steps them for a few 50,000ths of a second. Recoil, bounce, friction and spin come out of that. Nothing holds the bat, because a blow is over before the hands can push back. `rebound`, the same free bat as a formula, answers when a port has no `strike`. It takes every push as straight across the bat and every direction of slip alike. Off the side of the wood the two agree within 0.2 m/s and 0.6 degrees up for nine hits in ten, and Rapier gives a little more sidespin. Off the round tip, where the push is slanted, only Rapier is right (`scripts/physics/bat-blow.ts`). Moving away from the centre of mass changes the bat's effective mass. Striking away from the sweet spot also loses energy to vibration. Slip includes incoming spin, and friction limits the tangential impulse. Power changes bat speed once, before impact. The same impulses determine the launch and spin. The angle, speed and spray still drive the existing rules, including a chance to catch a pop-up in foul ground. `origin` gives the ball's centre at impact and `after` gives seconds relative to the nominal arrival. `launch.bat` records the pivot, axis, angular velocity, contact point, surface velocity and outward normal in the field's coordinate system. `flight.position` and `flight.velocity` are sampled at the nominal contact time `arrives`. The later time `crosses` gives the centre-plane crossing for an unstruck pitch. Positive spin about x gives a pitch travelling toward the catcher topspin and a ball flying toward centre field backspin. On a dead foul the same launch measurements appear on `call.deflection`. There is no live `contact` event in this case.

#### Inputs and limits

- The measured wood bat W in [Nathan et al., tables 1–2 and equations 1–3](https://baseball.physics.illinois.edu/ComparativeBatStudy.pdf) is 0.86 m and 0.88 kg. Its centre of mass is 0.58 m from the knob and inertia there is 0.346 − 0.88 × 0.58² = 0.049968 kg·m². With the study's 0.452 normal restitution and a 145 g ball, a square collision at the sweet spot between a 32 m/s bat and 38 m/s pitch returns about 46 m/s. The axial inertia estimate uses the 23.1 mm radius of gyration in [Sawicki et al., table I](https://baseball.physics.illinois.edu/AJP-Nov03.pdf). The 36.8 mm ball radius matches Legends' field.
- The tangential restitution of 0.30 and slip limit of 0.15 are from [Nathan et al.'s high-speed impact tests](https://baseball.physics.illinois.edu/ProcediaEngineering34Spin.pdf). The [free-bat equations](https://baseball.physics.illinois.edu/ObliqueCollisionsWSU-AJP.pdf) account for rotation and recoil. Extending the planar model to all slip directions is an approximation, especially at the rounded end of the bat.
- [Statcast bat tracking](https://www.mlb.com/news/what-you-need-to-know-about-statcast-bat-tracking) places the reference speed of 72 mph six inches from the tip. MLB reports a mean [attack angle](https://www.mlb.com/glossary/statcast/attack-angle) of 10° and [swing path tilt](https://www.mlb.com/glossary/statcast/swing-path-tilt) near 32°. The model uses a fixed axis during the short encounter. The whole swing and grip forces are outside that interval.
- The barrel profile, off-centre vibration width, reach, aim bias and tracking error are model parameters. The vibration curve approximates the near-peak curvature of the comparative study's figure 1. Its 13 cm half-width is a calibration choice. A late read starts with 54% of the initial error. The severity of the first misread (`stillWrong`) now controls only 18% of the multiplier. Batters track sinkers more closely than sliders. They aim 8 mm below center, with less control of the barrel's direction when reaching beyond the zone. The extra variation depends on their aim, even when the pitch actually lands elsewhere. Along the bat it is 1.3 times as much as up and down. The bat of the computer's average hitter goes 69.2 mph, less than the 72 of the reference above, because a ball that is met this well would leave too hard otherwise. A person who swings aims and times it alone, so their bat keeps the 72. These values let the measured ball and bat radii stand without inflating contact surfaces. The heading spread and per-rating changes are calibration choices. Keep testing them against full seasons, both hands and matched pitches.

#### A swing somebody shapes

A person's answer may add `shape: { loft }`, from -10 to 5 degrees (`src/physics/swingShape.ts`). It is added to the attack angle of the bat, so the ball leaves lower after a chop and higher after an uppercut. It costs a little contact: an uppercut fouls off and misses somewhat more, a chop hits fewer balls hard. Timing, height and side stay the player's own. The answer is refused outside those limits and rounded to a hundredth of a degree, so that a saved game plays out the same. The `swing` event of a shaped swing carries `bat`, where the bat was and how it turned, for a miss too, so that the picture can show the swing that was really simulated. The computer never shapes a swing, and games without a shape are the same to the last digit.

#### How two swings by the same hitter differ

The computer's read and timing already vary by pitch. For a fixed answer, `planBat` also samples four physical inputs before testing for contact. The game seed, pitch number and a different key for each input select the same draws when a saved pitch resumes. The replay reads the recorded bat and ball instead of sampling again.

- At average contact, the standard deviations of the inputs are 1.6 m/s for sweet-spot speed, 4° for the angle of the forward tangent, 3.25° for barrel tilt and 9° for turn about the swing axis. Limit each normal draw to three standard deviations. The actual attack angle depends on the tangent, tilt, turn and time of contact.
- Each point of contact skill reduces the spread by 0.9% of its baseline. Protecting the plate multiplies it by 0.7, a contact approach by 0.9 and a computer power approach by 1.22 and a manual power approach by 1.1. Power adds 0.9 m/s at the sweet spot for the computer and 1.3 m/s for manual swings. Only the computer pays the extra spread for reaching. These are game assumptions. Power changes the mean by 0.18 m/s a point. The existing `battingRatings` applies fatigue to base ratings once. A fully tired, average-stamina batter with five turns loses seven contact and five power. A matched test checks that all three swept sections have exactly the geometry and velocities of a fresh batter with those lower ratings.
- For a field reference, use the [three June 2025 Savant downloads](../../../docs/realism-pitch.md). Keep regular-season rows with numeric `bat_speed` of at least 60 mph, `attack_angle`, `swing_path_tilt` and a zone from 1 through 9. Group by batter and zone and keep groups with at least three swings. For 2,056 swings in 558 groups, divide the summed squared deviations from each group's mean by 2,056 − 558 and take the square root. The pooled spread was 3.61 mph for speed, 8.99° for attack and 3.37° for path tilt. Counts, pitches and timing also varied within each group.
- Hold the swing fixed at 0.4 s and centre aim, balanced approach, zero power, no strikes. Use `diceFor(seed, 61)` for seeds 1–4096 and measure the sweet-spot velocity at the intended time. Tilt is the angle between the rotation axis and vertical. Both hands give the same spread. This is a repeatability check on one swing, with less attack variation than the observed sample.

| Contact rating | Bat speed SD (mph) | Attack SD | Path tilt SD |
| -------------: | -----------------: | --------: | -----------: |
|            −20 |               4.28 |     6.85° |        3.83° |
|              0 |               3.63 |     5.82° |        3.25° |
|            +20 |               2.98 |     4.79° |        2.67° |

#### Measurements on December 26, 2026

The local simulation used the physics branch based on `4932e282b` and the working shared Rapier adapter. This snapshot included pitch release and bat variation and the correction for clearance beneath the ball. It preceded weather on fielding throws. Each column is an independent `SeasonTally` over the same seeds 3001 through 3250. The first uses `testSetup(seed, { spread: 8 })` and the second uses `TEAM_KINDS.generated` as the spread. Each received the initialized port via `tally.play(setup, physics)`. The reference ranges are the engine's [regular-season checks](../src/testing/majors.ts). The operator supplied no custom fence or weather.

| Measure                  | Reference range | Average teams | Generated teams |
| ------------------------ | --------------: | ------------: | --------------: |
| Exit speed (mph)         |           87–90 |         88.56 |           88.60 |
| Ground balls             |      42.5–47.5% |        45.84% |          45.58% |
| Strikeouts               |        21–23.5% |        20.09% |          20.01% |
| Walks                    |        8.2–9.5% |         9.09% |           9.01% |
| Batting average          |       .236–.252 |          .233 |            .229 |
| Average on balls in play |       .282–.300 |          .262 |            .259 |
| Singles per team         |         5.0–5.9 |         4.874 |           4.588 |
| Triples per team         |         .08–.22 |          .038 |            .052 |
| Home runs per team       |       1.05–1.25 |         1.284 |           1.192 |
| Runs per team            |         4.2–4.8 |         4.290 |           3.978 |

All 195,726 capsule queries returned a hit or miss. Hits in play, triples and strikeouts remain below the reference ranges. These samples do not replace full season checks. Recheck them after fielding and surface changes.

For both hands the direct collision check took a 42 m/s middle fastball at 0.4 s, paired `diceFor(42, i)` for `i` from 1 to 1000, and the first away player's ratings in `testSetup(8)`. The pitcher threw from the batter's side. Changing only power from −20 to 0 to 20 produced mean exit speeds of 41.07, 45.23 and 49.39 m/s. Every one of the 1,000 swings per hand producing a launch at all three settings was monotonic. Repeating with vertical aims −0.08 and +0.17 at the original power gave 3,942 measured launches. Each produced the expected opposing backspin or topspin sign. The largest distance between recorded ball centre and surface point plus radius along the normal was 0.143 mm. Seeds 43, 101, 208 and 384 produced identical final game situations and box scores for uninterrupted play and reopening after every pitch.

## 5. The call

On a pitch that wasn't swung at, `umpireSeesStrike` (`src/physics/umpire.ts`) calls what the umpire sees. Close pitches can be called wrong. `setup.umpires.plate` says how often, and which way the mistakes lean; without it, the umpire is average. The `call` event says whether the call was `correct`.

A taken pitch can also hit the batter. Any other pitch that isn't fouled off or put in play can get past the catcher (`getsAway`), except ball four.

## A pitch in the dirt

`hopOf` (`src/physics/block.ts`) finds a pitch that bounces before the mitt can take it. `picksHop` says how often the catcher still picks it: a hop right at the mitt or a long one is easier than one in between, and one far to the side is hard. If he doesn't, and a runner or a third strike makes it matter, he goes down on both knees and `blockPitch` hands the ball to Rapier with the kneeling catcher in its way (`blockingCatcher` in `src/physics/bodies.ts`, mitt and mask included). It drops off the mitt or the chest protector, jumps off a shin guard, or gets by him. The `blocked` event has the ball's way from the front of the plate, what it struck, and how far to the side he went. The play then goes on from there: a ball at his knees is his after 0.45 s, for any other he has to get up first. What gets away after a bounce is a wild pitch. Without Rapier, `getsAway` decides as before.

How often he picks one is a **guess**, since nobody publishes it. What comes of it was held to the majors: over 80 games there were 4.4 blocks a game, and wild pitches and passed balls together 0.83 for the two teams, where the majors have about 0.68.

## A ball off a helmet, a mask or a face

`strikesHead` (`src/physics/headgear.ts`) takes the ball's place, speed and spin, for example after a foul tip. It says whose helmet, mask or face the ball strikes first, how fast it came and how it leaves. Rapier does the work in `flyBall` of [`@blipit/physics`](../../physics/README.md), which the caller hands in. A batted ball doesn't need it: the masks of the catcher and the umpire are in its own way (see [play.md](play.md)). **No game asks it yet for a pitch.** What a touch means stays with the referee.

- **Shapes** (`headgearPoints.ts`) are hulls made from the drawn models by `headgearShapes.integration.test.ts` in `packages/broadcast`. That test also lets a ball fly at both from 200 sides: for 9 in 10 the two agree within 6 mm, for all within 2 cm. After a change to a model, run it with `-u`. All players share one usual face, and ears and the peak of a cap are left out.
- **Bounce and grip** (`HEADGEAR_SURFACES`) are guesses, each with the range that seems possible. No published measurement was found.
- **Where heads are** (`heads.ts`) is one place for each job, the median over 475 drawn pitches of two games. A catcher who reaches for a pitch goes down with a low one. When the bat touches the ball he stays in his crouch, as he is drawn. Heads don't follow a player's movement yet.

A first count, made on December 29, 2026 and not tuned to anything: 40 games between the computer's test teams, seeds 1 to 40, had 11,708 pitches and 6 foul balls that would strike a mask, 5 in 10,000. Balls that only brush the bat were left out, and there was no mitt in the way. A study of 648 major league games is said to have found 17.5 in 10,000, but that number comes from a search summary and is **unchecked**.

## A ball off the pitcher or the catcher

`pitcherBody` and `catcherBody` (`src/physics/bodies.ts`) give both below their heads as things that a ball can strike: trunk, upper arms, forearms, thighs, shins and feet, each a capsule, and a trunk a few. `kind` is "body" where somebody is bare, "cloth" where he wears something and "gear" for a catcher's chest protector and shin guards. Their heads are in `headgearAtPitch`. A batted ball asks for the pitcher's ([play.md](play.md)), and no game asks for the crouching catcher's yet. Gloves and bare hands are left out: whether somebody catches the ball is for the fielding to say first.

- **Where they are** is one place each, the median over the drawn pitches of three games. The pitcher is as he stands 0.4 s after the pitch got to the plate, which holds from about 0.3 to 0.6 s. He stands up to 0.1 m further left or right from pitch to pitch. The catcher is in his crouch, where he stays within 2 cm for every pitch that the bat touches.
- **Size.** `struckBodies.integration.test.ts` in `packages/broadcast` looks at the drawn people from home plate. A ball finds them at about nine in ten places where they are drawn, and at most one place in ten is air. The body gets taller with a player, but not wider.
- **Several at once.** A ball often touches an arm and the leg behind it together. Its speed is final only when nothing touches it any more.
- **Bounce and grip** (`BODY_SURFACES`) are guesses, each with the range that seems possible. No published measurement was found.

## Where the numbers are

Tables and constants sit at the top of the file that uses them. They are tuned against major league rates, so change them together with `src/testing/majors.integration.test.ts`, `src/steps/pitching.integration.test.ts`, `src/steps/pitchers.integration.test.ts`, and the season check in `src/testing/majors.ts`.
