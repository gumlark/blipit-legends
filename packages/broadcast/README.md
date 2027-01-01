# `@blipit/broadcast`

For the experimental batting drill the pitch timeline takes the bat intervals from the practice answer. It transforms the moving pivot, axis and spin into the hitter’s frame at the measured hit or scheduled miss. Normal broadcasts carry no drill samples.

The broadcast layer for BlipIt Legends: timeline scripts, director, announcers, stadium audio, UI overlays, and regression coverage for presenting a simulated game in 3D.

Raising binoculars in a seat frames one broadcast picture with two overlapping lenses. The score and controls stay above the rim. The lenses fit above the measured top of the seat picker, including when it sits over only part of an embedded stage.

On a game-ending hit with an out on the bases, the booth finishes the tag and winner calls together. The organist remembers at least six selections across inning breaks. Hook slides and pop-up slides mark the hip like other feet-first slides.

On a standing double with a slide at the target of the outfielder’s throw, the director shows the lead runner through the touch before cutting back to the batter. A close call or a sliding batter keeps its own coverage.

On a force at first, the booth uses the fielders credited with that out. When one fielder made it alone, Walt can call the dive or say “Out at first.” A throw from the knees still gets a throwing call without claiming the fielder stood up.

The booth reads the same Ink dialogue on Windows and Unix. The parser accepts CRLF and LF before it strips comments, so a checkout can use either line ending.

App routes and gameplay state still live in `src/`; this package reads authoritative game events and renders/presents them.

If the shared game display cannot load, the game waits and offers a retry. If the browser remembers
the failed download, reconnect and reload the page. A saved legacy speed is carried into broadcast
settings before changes made on the setup screen are saved.

When the field temporarily presents Radio over a saved seat or player view, a Radio booth mute or
unmute is remembered separately from that view's automatic silence. Returning to the saved view
preserves its sound and announcer choices. Older settings need no reset.

Fielders use their recorded throwing hand for their glove and movements, independently of their batting side. Without one, they throw from their batting side; switch hitters default to right.

A batted path measures clearance above the grass. The scene positions the ball by its centre. At a catch, the recorded contact tick fixes when the ball reaches the glove. On stationary stretches at first, the trailing shoe meets the infield edge of the bag for either throwing hand.

## WebGPU trial (15.13)

WebGL 2 is the default. Any build includes the option to try WebGPU. The game loads the renderer when selected, and the optional offline TV download includes it. On a secure origin, open Picture quality and choose Renderer → Try WebGPU (beta) for Exhibition TV or batting practice. The beta may stutter or fail to start even on devices that support WebGPU. The game tries WebGL 2 automatically if WebGPU fails. This works on any device whose browser can run the scene. Reopen Picture quality after loading to see the renderer in use and actual resolution. Choose WebGL 2 or reload to undo the selection. The automated tests can also request a trial at startup with the session key `blipit.webgpu` set to `1`. Seat, Eyes and league games use WebGL 2. Radio needs neither renderer.

Turn on **Show FPS** in Picture quality, or in **Pause → Picture, sound and captions** during batting practice. The counter shows the active renderer, average FPS and the longest interval between draws in each sample. For example, a reading of **85 ms max** means the game went 85 milliseconds between two draws. It updates about once a second during play. It counts frames drawn by the game, including the 30 FPS limit for manual Low in TV. It cannot tell when the display presents each frame. Keep the camera, quality and resolution the same for comparisons. A WebGPU fallback changes the label to WebGL 2. The counter defaults to off. Only the preference is saved in `localStorage`, as `broadcastSettings.showFps` in the existing JSON object on each site.

If the WebGPU picture keeps skipping, the game offers **Switch to WebGL 2** and **Keep WebGPU** once for that scene. The suggestion uses active draws after warm-up and ignores pauses and hidden tabs. Repeated foreground freezes count. Either choice returns keyboard focus to the playing area. The [renderer reports](../../docs/broadcast/analytics.md) distinguish a selection, a working picture and recovery. The choice remains with the player. The separate Teams and batter selection previews use WebGL 2.

The game keeps its director or practice round. The scene loader replaces a failed surface and stays on WebGL 2 for that mounted stage. A live canvas marked `data-webgpu-frame="complete"` has passed device, validation, draw and queue checks. Inspect the actual picture separately. Readiness alone also covers fallback.

## Practice

`src/features/practice` draws live pitches without the director. It gives `BroadcastScene.render` a `view`
of its own, says with `helpHitter` how near the pitch is, and puts the cage and the screen on the field with
`setUpPractice`. `fillBasket` draws the balls beside the pitcher and in the bucket of the coach who brings more. A page that does this keeps its own clock.

## Caption size and motion

In Settings, **Captions and voices** lets you preview Standard or Larger captions. The Radio
field keeps its space for calls. Long calls scroll with touch or the keyboard. Audio-only
Radio also enlarges the transcript, including the last call held between speakers.

**Motion** follows the device by default. Reduce uses the same presentation
path as the device preference, including steady cameras, fewer transitions and the Radio
field without animated movement. Both choices live in `broadcastSettings` on this device.
They leave the game's speed, replay choices and sound controls alone.

## Settings and the camera menu

The gear opens a short first page: one level for all sound, speed, announcers, and rows that say what is set and lead to a second page (`settingsPages` in `components/SettingsPanel`). A new setting goes on one of those pages. The first page must fit a phone without scrolling. `sound` and `soundOff` lie on top of the volume of each channel, so read a level with `effectiveVolume`, never from `volumes` alone.

The main menu uses the same `SettingsPanel` with `menu` set, `picture={null}` and no live voice.
It reads and updates the same preferences through `useBroadcastSettings`. Speed, announcer selection
and game shortcuts stay in the game. Automatic shows the measured level and pixel count only when
a scene is running.

The parts of such a panel are in `components/panel`: the heading with its ways back and out, rows (`SelectField`, `SwitchField`, `VolumeField`, `SegmentField`, `ChoiceField`, `PageList`), the card itself and `usePages`, which keeps the focus right between pages. They know nothing about baseball or the broadcast. Batting practice builds its pause menu from them, with the picture and sound rows of `components/settingsFields.tsx` and `QualityField`. Add a new kind of row there, not in one of the panels.

**Camera** has where the picture is taken from: the TV cameras, a seat, or somebody's eyes. The three ways stay on top at one place, and only what is below them changes. It has buttons, so that arrow keys never change a running game. Radio has no picture, and no Camera button.

On a stage up to 640 px wide both open as a sheet at the bottom of the screen (`components/useSheet.ts`), at most three quarters of its height, so that the play stays in view. Escape goes one page back, then closes.

## What is in it

| Folder            | Purpose                                           |
| ----------------- | ------------------------------------------------- |
| `src/timeline`    | Build and sample play scripts from game events    |
| `src/director`    | Clock/queue orchestration and replay decisions    |
| `src/booth`       | Announcer writing, recorded lines, speech engines |
| `src/audio`       | Crowd, effects, organ, mixer                      |
| `src/components`  | Broadcast UI components and settings UI           |
| `src/hooks`       | React hooks binding scene/audio/director          |
| `src/regressions` | End-to-end broadcast behavior regression tests    |

## Jim's commentary in Radio and TV

Walt leads the broadcast. Jim can comment on the starters and a complete batting order,
react at a break, or offer a thought before the sign-off. A short clock keeps the essential
calls first. The writer uses only the score on air and checks for a recording in recorded mode.

To resume voice work, start with the scripts in `src/booth/writer/phrases`. Each row has six new lines.

| When        | Where to look                                                                           |
| ----------- | --------------------------------------------------------------------------------------- |
| Before play | `opening.ts` welcome replies and `pregame.ts` starter and lineup replies                |
| During play | `breaks.ts` scoreless, quiet and tied breaks, pitching change, pinch hitter and stretch |
| After play  | `breaks.ts` comeback, one-run final, shutout, starting pitcher and two farewells        |

When no recordings are available, Classic keeps the play log and releases the next pitch.
TV and Radio keep caption timing while waiting for recordings or a downloaded studio pack.
None of these views automatically reads the play log or captions with the browser's voice.

Walt and Jim can talk about the thermos in extra innings or a cracked voice after a home run.
In recorded mode the booth needs every reply before it starts an exchange. Mark new occasional
lines as `rare` so they stay out of the starter. The starter has a 5 MB limit. The full set of
originals, including the starter and both lists, has a 45 MB limit. Alternate takes have a
separate 36 MB limit.

In Classic, the pitch waits for the voices. Allow at least 18 pitches without a play after a
conversation before starting another between pitches. Short comments on the game can still
come sooner. The 3D broadcast keeps its three-pitch gap.

Check [the recording guide](https://github.com/gumlark/blipit-core/tree/03b5161d5c4f67b1e2ff431513208e741d8e263f/packages/voices/recorded/baseball) before making takes.
The manifest counts installed performances. A writer test with a simulated recording only checks
selection and timing. Run `src/booth/writer/analysis.test.ts` for both styles, then check real
playback with the installed pack, an older pack and a cold offline start. Let a live pitch
interrupt a reply and check that speech and captions agree when switching views.

## Rules

- Never decide gameplay outcomes; only present what the engine already decided.
- Keep deterministic behavior across pause/seek/replay.
- Keep imports explicit and bounded; no hidden randomness.

The uniform preview offers a face-zoom toggle when enabled for a single-player editor. Its turn
controls remain available in either view. An optional equipment action appears only when the 3D
preview is ready; changing the held item preserves the chosen zoom. Both controls sit outside the
picture so they do not obscure the face. The drawing and retry control remain the fallback when 3D
cannot load.

## What became of a manager's decision

In a managed game, `CallResult` sits under the scorebug and says how the last steal or intentional walk decision turned out. It reads the game state that waits for the picture, so it never gives a play away.

## Outs called as they are made

The phone matchup follows the scorebug through a change of sides. While the third out is on
screen, both show the departing players with the last play included in their totals. Pausing or
replaying that play holds both displays together.

The booth has its say at the `result` cue, when the last umpire has made his call. Some plays are
told in parts instead, each as it happens:

- `caught`: a fly ball is caught and a runner is still on his way. The runner follows at `result`.
- `first_out`, then `second_out`: a ground ball with fewer than two outs. Each cue comes as the ball
  reaches the glove, and the rest follows at `result`.

The first out sounds the same whether or not a second follows. `first_out` is cued on both
(`timeline/outCalls.ts`), its words are chosen without looking at the outcome
(`booth/writer/outs.ts`), and the time that the contact call gets leaves these cues out. Keep it that
way, or the call gives the play away. First outs have to be short: the second is about 1.4 seconds
later. When it comes sooner than 1.2 seconds, one call at `second_out` tells of both. At the fastest
speed everything is told at `result`.

A line in `booth/writer/phrases/outs.ts` that has no recording is never picked while the recorded
announcers are on. Once its clip is in the manifest it is used without another change.

Fans can wear replicas of any player's jersey. When the park opens, `Shirts.fanShirts` supplies each roster's surnames and numbers using the same assignments as the players on the field. A road uniform change leaves fan merchandise in the original club colors.

## Slides and possession

A touch and a retouch can fall between two recorded ticks. The solver has
already stopped the hand or shoe at the bag when it writes the next sample.
Keep that position from the fractional touch. On a loss of contact the limb
keeps moving. If a runner takes off after a slide and dives back to the same
bag, preserve the first slide and the turn as well as the final tag.

When a pitcher takes a toss on the run and forces the batter at first in the same stride, the glove receives the ball at the fielding tick. The pitcher keeps running until the fractional contact tick, then slows beyond the bag. The engine owns both times and the call.

A slide in the engine track specifies the motion and positions of the leading hand or foot. `timeline/baserunning.ts` lines up the animated pose with those points. Recorded steals and returns use the same clock. On a double, keep the hand or shoe at the recorded position through the tag attempt. An overslide can leave a gap before the runner reaches back.

When collisions follow one another, keep each fielder on the recorded path
until their own recovery. A short gap can leave too little room to ease
into the second impact. Follow the recording through that gap so the
second approach cannot move the first recovery when replayed.

The engine puts whoever covers a bag on the middle of it, where the runner goes too. `timeline/outOfTheWay.ts` lets a fielder without a throw to take end the same run beside it. Only what happens before a catch can move anybody before that catch. A first baseman holds a runner at the bag, hops off it with the pitch, and `setOffFrom` in `timeline/followTrack.ts` joins him to the engine's track from there.

Nobody throws to a base out of a crouch: `throwTo` has the thrower up (`upBy` in `timeline/actorDraft.ts`) by the release, and a catcher who gets up to toss the ball back does it only once on his feet. Mostly he stays down for that: `lobsWith` (`timeline/lob.ts`) gives each catcher his own habit, a knee or the crouch, and has him up more often with a runner on. The shares follow a small count of real games. A first baseman comes round to the throw over the last strides (`comesRound` in `timeline/followTrack.ts`), and from close by steps over to the bag sideways. He does the same for a throw that will get away from him (`expects` in `timeline/trackPlay.ts`), so his way to the bag gives nothing away. An infielder who takes the ball to a bag himself is told so with `keepsBall`, so he comes up square instead of setting up for a throw.

Games and batting practice load the optional swing table when the 3D picture opens. Pitching practice skips the table because the batter always takes the pitch, even when visible. The table stays out of the required code check for radio and TV. A missing table leaves the recorded motion available, including when the rest of the picture is cached offline. Only full swings with a measured bat can use that table. The opt-in drill always follows its own moving bat, even after a game loads the table. The engine still sets bat direction, speed and contact.

A pitch leaves the hand as the engine says it did. `releaseOf` (`timeline/pitchRelease.ts`) turns the recorded release point, velocity and spin into a `ReachConstraint` with `carries`: the arm swings round the shoulder, has exactly the ball's velocity as the two part, and goes on from there. The hand is turned up to 50 degrees so that the ball rolls off the fingers round the axis it spins on, and `stridesFor` has the pitcher go farther down the mound for a ball let go farther out. A recording without a release velocity keeps the plain reach.

Every glove opens to where the ball comes from. `openGloves` (`timeline/openGloves.ts`) works out once per catch how the arm has to turn for that (`ReachConstraint.opens`): the elbow round the line from shoulder to wrist, then the forearm, then the wrist, within what an arm can do (`openingTo` in scene3d's `motion/reach.ts`). `ScriptDraft.finish` calls it for the game ball and for warm-up balls, when nobody moves any more. A glove that its movement brings to the ball gets a reach without a target, which only opens it. `regressions/pocket.integration.test.ts` measures the angle over a whole game: most catches come out at about 15 degrees, the pitcher's catch of the ball tossed back at about 50.

The engine lets every glove take a ball up to 2.4 m high, which is more than the arms of most players get to. `comesDown` (`timeline/comesDown.ts`), right after that, has such a ball fly on for up to 0.05 s until it is down in the glove. A line drive doesn't come down soon enough, so he jumps for it (`takesWith` in `timeline/trackPlay.ts`). Where the arm falls short to the side, the feet come that much closer as the glove goes out (`closesIn` in `timeline/actorDraft.ts`), but not for what a high fly still comes down by itself. Whoever has little time for a few steps to a ball on the ground bends as he gets there: `pursue` (`timeline/fielding.ts`) leaves out up to 0.25 s of the start of the pickup, so that he runs on for that long, and `regressions/shortChase.integration.test.ts` checks that his feet don't hang in the air. `regressions/inTheGlove.integration.test.ts` measures every catch of two games. In 12 games all but five catches ended within 6 cm of the ball. Those five were 8 to 57 cm off, such as a hard liner that left no time for a step.

A ball that jumps out goes through the drawn glove the way the engine recorded it (`offTheGlove`, `timeline/offTheGlove.ts`). The arm brings the pocket to the engine's place and turns it as the ball does. Where an arm can't get there, the ball meets the leather that is drawn, goes on as fast and in the direction that the engine has, and comes back to its recorded way over half a second, without a sudden turn in the air. While the ball is in the leather the arm turns on from how it was open at the touch (`turnsOn` in `openGloves.ts`), because half way between two very different ways to turn an arm the glove looks somewhere else. Most drops come out within 25 degrees of the recorded opening; an outfielder who reaches far aside can be 40 off. A first baseman who drops a throw gets down to it instead of stretching, because the engine has him right at the bag.

Under a pop fly the catcher throws off his mask (`throwOffMask` in `timeline/maskOff.ts`), unless there is no time for it, and so he does when he runs after a pitch that got by him with somebody on. `ActorTrack.headgear` says when he takes it, when he lets go and where to, where it lies and when it is on again. The next play finds it there: `fetchGear` has him pick it up on his way back. Between two halves, and at Brisk and Fast, it is simply back on after the cut.

Now and then a runner loses his helmet at full speed (`loseHelmet` in `timeline/helmetOff.ts`), mostly on triples and doubles. A few players wear a loose one, for good. It is seeded by the player and the play, only happens to somebody who stays on a bag, and he goes back for it before the next pitch.

Caps come off too (`loseCap` in `timeline/capOff.ts`): a fielder's at full speed on a long run or in a dive, and that of the few pitchers who throw so hard, unless the pitch comes within seven seconds, too soon for a slow phone to work out the fall. About one a game. The scripts only say when it comes off, and where a hand throws it to: Rapier works out the fall (see the 3D package), and `timeline/looseGear.ts` has its owner fetch it from wherever it came to rest. `BroadcastScene` hands in the same Rapier that plays the game; without it everything stays on. In a quiet moment pitchers and fielders also take their cap off to wipe their forehead (`cap_wipe`, `wipeForehead` in `timeline/waiting.ts`): one person in a play at most, since somebody without his cap is a second model.

A pitch that hits the batter stops on the clothes he wears and stays on them for `STAYS_ON` (`timeline/atBatEnd.ts`): a real one is gone between two pictures. `timeline/plunk.ts` finds the spot.

A foul tip can strike the catcher's or the umpire's mask. The engine says so in the `strikes` of the ball's path, and `feelStrikes` (`timeline/struckMask.ts`) throws that head back at that moment, with the sound of it. The umpire clears his head before he signals the foul. A catcher who is already after the ball doesn't stop for it.

A pitch in the dirt that the engine says was `blocked` belongs to the play from the front of the plate on. `goDown` (`timeline/block.ts`) has the catcher on his knees (`catcher_block`) the moment the ball strikes him, as far to the side as the engine put him, with a sound for each thing it strikes. If it lies at his knees, he puts the mitt on it where he is; otherwise he gets up and goes after it.

### Sounds that follow the blow

Every bat, glove, bounce, wall and hit on a player sounds the way the two things met. `withTouches` (`timeline/touches.ts`) works that out once, as the script is written, from the ball's own way and spin and from the bat that the engine measured: speed straight in, speed along the surface, and on a bat how far off its best spot and how fast the ball left it. So a replay, a save and batting practice sound the same, and nothing more is stored. `blowOf` (`audio/effects/blow.ts`) turns those into how hard, how brushed and how far off it was, with ranges from three whole games. The recipes take from the full sound by that. A hard, square blow and a usual landing are the sound itself, unchanged, and no blow is louder than it. `prepareSounds` makes a play's sounds before they are heard, so nothing is computed at the crack.

Every pitcher has his own way of throwing, for good (`formOf` in `timeline/pitchingForm.ts`): how high his arm slot is, how high the knee comes up, whether he turns his back, kicks a straight leg or takes his hands over his head, where his hands wait (belt, chest or chin), and how far the throw carries him. The slot is the engine's `armSlot`, so the arm is where the ball leaves from. The rest is seeded by the player's ID. Never take any of it from the pitch: that would tell the viewer what is coming. One in four pitches from the stretch with nobody on, too.

A fielder has the ball in front of him when it gets to him. One that comes back off the wall or a base (`comesBack` in `timeline/trackPlay.ts`) is taken facing the wall, and he uses the time until the throw to turn round (`turnsBack`); from the infield side he faces home. `regressions/eyesOnTheBall.integration.test.ts` measures both for the outfielders of a whole game.

When a ball in the air comes down between two fielders who both came for it, and neither touched it, `timeline/mixUp.ts` has them sort it out after the play: a shrug from the one who left it, and a hand on the chest from the one who picked it up. They first make room for each other's hands and turn so that the camera behind home plate sees both. It takes the place of the hitter's close-up, and is left out at Brisk and Fast, after an error, and on the last play of a half inning.

Nobody goes through anybody or anything: `regressions/touching.testHelper.ts` measures bodies as they are drawn against each other, the ball, the bat, the ground, the bases and the fence, and `regressions/touching.integration.test.ts` runs it over the home runs, the last play and a sample of the other plays of two games. Whoever adds people or places to a play can print what `touchesIn(script)` finds. In celebrations `celebration/elbowRoom.ts` leads people round each other; it knows who stands at the dugout rail from `ON_THEIR_FEET` in `bench.ts`.

A ball between the knees and the shoulders is taken in front of the chest (`field_catch_chest`), a higher one over the head, and `field_catch_run` gets the height of the ball so the arm goes there. Whoever catches on the run takes the glove along instead of leaving it where the ball was (`carried` in the scene's `sampling.ts`). `catchHeight.integration.test.ts` measures both over whole games.

On a tipped fly, the first glove touch lets runners leave. Wait for control before showing an out, even when a teammate makes the catch. If the ball comes free on landing, follow its recorded path to the next pickup. The `recorded*.integration.test.ts` files of the timeline check the replay in both directions, including the joints that place the glove on screen.

## The grounds crew at work

`timeline/groundsRoutes.ts` holds three fixed plans, each on a clock of its own: getting the field ready before a game (drag, water, chalk), dragging round the corners in an ordinary break, and dragging as far as second base in the seventh-inning stretch. `timeline/groundsCrew.ts` puts a plan in the script that opens the next half, or in the warm-up before a game.

- They set off a few seconds into a break, when the sides have mostly changed over, and never make anybody wait. The last of them is gone before the pitcher comes set. Where a break is too short for that, they stay in and the dirt is simply raked. The same goes for every break at Brisk and Fast.
- Runners step around a fielder who plays the ball in their way, and people who run into each other go down, just where the game's engine had them (`timeline/collide.ts`). It eases both from the drawn way onto the engine's at no more than 1.5 m/s extra. On a foul ball nobody is shown falling, because its runners stay where they are.
- Players and umpires have the way. The hose and the cart step aside (`keepApart` with `movable`). Whoever pulls a mat has more to keep clear: `timeline/clearMats.ts` looks for the cheapest way round everybody for him, the ropes and the mat at once, and tries setting off a little sooner or later if that is easier. It runs as a break begins, so keep it quick.
- Before a game the dirt starts without any chalk. Two carts lay the foul lines toward home and a third the runner's lane. For each batter's box somebody lays a stencil down, walks round it with a can of chalk and lifts it off. The catcher's box is done before anybody tunes in, because the stencils would overlap. The plate umpire waits on the grass until both batter's boxes are done.
- `plateDirt` says when home plate is due: before every half inning after the first, and during one once four batters or a run have been over it, before the next hitter's first pitch. It reads the lines of the play-by-play, so a reopened game agrees. `timeline/brushPlate.ts` then sends the plate umpire round to the front of it. He brushes it with his back to the field and is at his post again long before the pitch, so it never holds up the game. The catcher keeps the ball until he is out of the way, and nobody warms up over him. `script.brushed` says when the brush is at work, and the drawing takes the dirt off by it. Where waits are cut short he does it out of sight. Often the picture goes to him.
- Chalk is only ever where somebody has laid it: `groundCare.ts` works it out from where the cart or the person is, and `groundsCrew.integration.test.ts` checks that it is within an arm's length of the hand. Don't switch a whole line on at once.
- Everybody goes through the dugout steps in turn. Check the times in `loosenUp.test.ts` when a job gets longer.
- `onMat` in the same file says whether somebody stands on a mat; `groundsCrew.integration.test.ts` checks a whole game with it.
- `timeline/groundCare.ts` works out what the dirt looks like from the inning, the outs and the plan alone. A reopened game and a replay get the same field, with nothing saved.
- The crew has roles `crew_0` to `crew_9` and no team. Other jobs, such as pulling a tarp, can be further plans of the same kind.

## 3D resolution

In **Settings → Picture quality**, **Graphics quality** controls detail such as shadows and spectators. **3D resolution** changes the width and height drawn for that preset. It leaves the score, captions and controls at the same size. Try 75% or 50% to draw fewer pixels. At 100%, the picture starts at the selected preset’s pixel dimensions. Those can differ from the screen’s native resolution. Automatic quality can still reduce resolution if frames slow down.

For the sharpest picture, choose Ultra (not offered on iPhone and iPad) and Up to 125%. The extra detail stops at three pixels per CSS pixel, the device limit or a 3840 × 2160 pixel budget. An already larger preset keeps its normal size. While open, the panel checks the actual drawing buffer once a second. It reports a reduction by Automatic separately from a device or boost limit, even when the displayed dimensions stay the same. The preference stays on this device and applies between games.

## Opening the picture

`LoadingPicture` holds the place of the picture from the moment TV is chosen until the game has been drawn. `BroadcastGate` shows it while the code downloads, `BroadcastStage` from then on, in the same size, so nothing on the page moves. `src/loading.ts` has the points on the bar and the words that go with them; each is read out once.

- `data-ready="true"` on the stage means that the scene is open and the clock may run. `data-picture="live"` means that the game can be seen.
- The scene opens only when the graphics card has finished the rehearsal picture (`graphicsDone` in `@blipit/scene3d`). Drawing by itself only hands the work over.
- Until the picture has all its files, the stadium sound fetches nothing but the crowd's hum (`holdClips`). Radio never waits.
- Phones take the graphics away from pages in the background. `useLastingScene` starts the picture again on return, once. Until then a game that plays on unseen goes on as sound; any other waits. Graphics lost in plain view still end in Classic.

## TV drawing rate

The director keeps its normal clock. With Low selected manually, fixed and directed TV cameras aim for 30 pictures per second. Between pictures, the loop collects elapsed time for camera motion and the stadium clock. The first picture of a play, cast loading, setting changes and resize events can draw earlier. Auto keeps its existing adaptive resolution and live drawing rate.

A paused TV picture can stay on screen once the cast and lens have settled. A new camera, a changed play or time, changes in the park, a restored context, returning to the page or resuming play refresh it. Free camera, seats, player viewpoints, clips and Picture-in-Picture keep their own continuous updates.

`src/hooks/useBroadcastLoop.test.ts` drives ten simulated seconds at 60, 90 and 120 Hz. An uninterrupted manual Low shot submits the opening picture and 300 more at each refresh rate. These tests count render calls. Battery use, heat, frame delivery and ball visibility need checks on physical devices.

## Validation

```bash
cd packages/broadcast
yarn typecheck
yarn test
```
