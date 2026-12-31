# Slow integration tests

What makes each slow, what the fix is, and how far it is. In the round of [#942](https://github.com/gumlark/blipit-legends/pull/942), on 2026-12-30, all integration tests took 16,833 seconds of GitHub's time and the longest of nine parts almost 13 minutes. The original audit attributed 13,662 seconds to 97 files. The list below has 98 paths, including files since split or combined.

**Aim:** no file over 60 seconds on GitHub and about 4,000 seconds in all, so that the longest part takes about 3 minutes.

**Why they are slow:** Playing a game takes a second or two, up to four with the physics. Filming all of it for the 3D picture takes about 20, and on GitHub two to three times that. Most of these files film whole games to look at a few plays.

## The four fixes

| Fix              | Files | What it means                                                                                                                                                                                                                                     |
| ---------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saved plays      |    60 | The test starts from the few plays it needs, saved by `yarn plays:save` and compared with the engine by one test ([#959](https://github.com/gumlark/blipit-legends/pull/959), `src/test/plays/saved`). The first one went from 21 seconds to 0.3. |
| Joined           |     8 | Another test films the same games. Its checks move there, and the file goes.                                                                                                                                                                      |
| Whole game stays |    15 | Searching many plays for something nobody has thought of is the test. One game rather than three, filmed once.                                                                                                                                    |
| Other            |    14 | Not about single plays: seasons, old databases, engine rates, batting practice, the release script.                                                                                                                                               |

## Reading the audit

The times by each path are historical. The notes record which checks moved, which inputs are shared and which full samples remain intentional. [The last integration run for #959](https://github.com/gumlark/blipit-legends/actions/runs/52978576892) reports test execution without loading. Use full job timings for scheduling and keep enforcement ceilings separate.

When changing a suite, measure it, break the behavior it guards and verify the failure before restoring the code. Keep the original limits. Name the replacement for every check that moves.

## 3D movement: 31 files, 4,366 seconds

- `packages/broadcast/src/timeline/arms.integration.test.ts`, 387 s. **Saved plays**. Filtered arm movements in #958.
- `packages/broadcast/src/timeline/celebration/celebration.integration.test.ts`, 362 s. **Saved plays**. Film celebrations from the relevant outcomes in #958.
- `packages/broadcast/src/timeline/keepApart.integration.test.ts`, 276 s. **Whole game stays**. #958 covers complementary halves and every change of batter in four games.
- `packages/broadcast/src/timeline/warmups.integration.test.ts`, 250 s. **Saved plays**. Filtered warmups in #958.
- `packages/broadcast/src/timeline/smoothness.integration.test.ts`, 244 s. **Saved plays**. Recorded stretches at each pace and a separate unit suite in 08356cad3.
- `packages/broadcast/src/timeline/limbs.integration.test.ts`, 224 s. **Saved plays**. #958 films the relevant movements.
- `packages/broadcast/src/timeline/catches.integration.test.ts`, 223 s. **Saved plays**. Filtered catches and short setup steps in #958.
- `packages/broadcast/src/timeline/fieldReady.integration.test.ts`, 177 s. **Joined**. #958 combines field readiness and facing.
- `packages/broadcast/src/timeline/scoring.integration.test.ts`, 172 s. **Saved plays**. #958 films scoring plays.
- `packages/broadcast/src/timeline/fieldCalls.integration.test.ts`, 165 s. **Saved plays**, done in #951, the file is gone. Hand-make short scripts: a pop-up between two fielders, a steal, a slow ball. Keep one saved play as a check.
- `packages/broadcast/src/timeline/footing.integration.test.ts`, 163 s. **Saved plays**. #958 filters the plays before measuring footing.
- `packages/broadcast/src/timeline/catcherSigns.integration.test.ts`, 162 s. **Saved plays**. Separate sign rules and a small pitching sample in 08356cad3.
- `packages/broadcast/src/timeline/greatPlay.integration.test.ts`, 144 s. **Whole game stays**. Separate great-play rules and live frequency coverage in 08356cad3.
- `packages/broadcast/src/timeline/buildScript.integration.test.ts`, 139 s. **Whole game stays**. Retain the opening 40 plays and the engine checks. The opening is a continuity test.
- `packages/broadcast/src/timeline/facing.integration.test.ts`, 126 s. **Joined**. Combined with fieldReady in #958.
- `packages/broadcast/src/timeline/slides.integration.test.ts`, 122 s. **Saved plays**. Separate slide rules and selected movements in 08356cad3.
- `packages/broadcast/src/timeline/equipment.integration.test.ts`, 96 s. **Joined**. #958 filters before checking equipment.
- `packages/broadcast/src/timeline/groundsCrew.integration.test.ts`, 91 s. **Saved plays**. Retain the park-specific breaks and replay comparison from 08356cad3.
- `packages/broadcast/src/timeline/helmetOff.integration.test.ts`, 90 s. **Saved plays**, done in #951, the file is gone. Save the plays and their next ones. Put it in one file with capOff, which plays seed 4 too.
- `packages/broadcast/src/timeline/dives.integration.test.ts`, 77 s. **Saved plays**. Separate dive rules and a small integration sample in 08356cad3.
- `packages/broadcast/src/timeline/crowdBefore.integration.test.ts`, 75 s. **Saved plays**, done in #951, the file is gone. Unit: the tension and looks tables. Move the no-spoilers check to buildScript's shared film, which already holds reactions back until the outcome.
- `packages/broadcast/src/timeline/umpireMask.integration.test.ts`, 73 s. **Saved plays**, done in #951. Use four saved pairs, shared with maskOff, and look every 0.05 seconds.
- `packages/broadcast/src/timeline/pinchHitter.integration.test.ts`, 70 s. **Saved plays**. #958 filters pinch hitters. Dugout coverage also runs in #970.
- `packages/broadcast/src/timeline/benchCalls.integration.test.ts`, 68 s. **Saved plays**, done in #951, the file is gone. Hand-make short scripts with a few cues, as highFly in flightSpan.test.ts does, and test the added shouts.
- `packages/broadcast/src/timeline/capOff.integration.test.ts`, 65 s. **Saved plays**, done in #951. Unit: the rule for when caps stay on. Integration: the real fall, on a saved play and its next one, shared with helmetOff.
- `packages/scene3d/src/timeline/poseBlend.integration.test.ts`, 65 s. **Other**. #958 filters before checking blends.
- `packages/broadcast/src/timeline/pinchRunner.integration.test.ts`, 62 s. **Saved plays**. One rendering per change in #951 and filtered plays in #958.
- `packages/broadcast/src/timeline/maskOff.integration.test.ts`, 54 s. **Saved plays**. Keep the split mask rules and real fall from #959.
- `packages/broadcast/src/timeline/moods.integration.test.ts`, 51 s. **Saved plays**, done in #951, the file is gone. Call the face rule on small hand-made scripts: strikeout, double and home run, each with the play before.
- `packages/broadcast/src/timeline/mixUp.integration.test.ts`, 47 s. **Saved plays**. #958 takes the mix-up from a current engine game.
- `packages/broadcast/src/timeline/watching.integration.test.ts`, 46 s. **Saved plays**, done in #959. Use three saved home runs, a single and a double. regressions/cameras.test.ts films the same seed.

## Fixed 3D faults: 37 files, 5,341 seconds

- `packages/broadcast/src/regressions/onTheirFeet.integration.test.ts`, 392 s. **Whole game stays**, done in #970: it took in elbowRoom, and touching keeps its own file so the two run side by side. Since #970: film its other games only for plays that matter.
- `packages/broadcast/src/regressions/touching.integration.test.ts`, 155 s. **Whole game stays**, done in #951: it draws only the plays it looks at, in games 6 and 37.
- `packages/broadcast/src/regressions/dust.integration.test.ts`, 140 s. **Saved plays**. Retain the existing filter for pitches in play and other events. Checking the surface on every movement catches dust in the wrong place.
- `packages/broadcast/src/regressions/elbowRoom.integration.test.ts`, 107 s. **Joined**, done in #951, the file is gone. Join onTheirFeet.test.ts, which has the same games and films and also measures stepping off the bag.
- `packages/broadcast/src/regressions/fieldwork.integration.test.ts`, 388 s. **Saved plays**, done in #970. Saved plays for double-play turns and outs without a throw. Film one whole game once for the checks that search every movement. Drop the stepped turn if pivots has it.
- `packages/broadcast/src/regressions/comingAndGoing.integration.test.ts`, 375 s. **Saved plays**, done in #970. Film the whole game once, at the usual speed. At the other speeds only the breaks between innings.
- `packages/broadcast/src/regressions/sameStory.integration.test.ts`, 322 s. **Whole game stays**. Keep every log and event. Film live balls and moves with the preceding play.
- `packages/broadcast/src/regressions/backOnBag.integration.test.ts`, 316 s. **Saved plays**, done in #970. Saved plays in which a runner reaches a bag while a fielder there gets the ball, some from each kind of game.
- `packages/broadcast/src/regressions/pinchHitterDugout.integration.test.ts`, 270 s. **Saved plays**, done in #970. Saved pinch hitters with the plays before them. All of them at the usual speed, a few at the quicker one.
- `packages/broadcast/src/regressions/grip.integration.test.ts`, 231 s. **Saved plays**. #961 uses saved drops and caught a glove staying shut too long.
- `packages/broadcast/src/regressions/cameras.integration.test.ts`, 211 s. **Saved plays**. Reuse direction vectors and update the camera matrix once per frame. A prior snap happened only once in 290 plays, so the full sweep stays.
- `packages/broadcast/src/regressions/gloveHand.integration.test.ts`, 192 s. **Saved plays**. #961 filters faster games and caught all players throwing right-handed.
- `packages/broadcast/src/regressions/twins.integration.test.ts`, 182 s. **Saved plays**. #961 samples halves and player changes and caught duplicate faces.
- `packages/broadcast/src/regressions/ownBody.integration.test.ts`, 145 s. **Whole game stays**. Reuse both films and the loaded character parts across body and bat cases.
- `packages/broadcast/src/regressions/blocked.integration.test.ts`, 137 s. **Joined**, done in #951, the file is gone. Move it into telecast.test.ts, which films the same two games and already visits every close-up.
- `packages/broadcast/src/regressions/throwing.integration.test.ts`, 132 s. **Saved plays**. Reuse lean and peak measurements. Every delivery, throw and tag still counts.
- `packages/broadcast/src/regressions/telecast.integration.test.ts`, 121 s. **Whole game stays**, done in #970. Be the one camera file for films 11 and 42: take in blocked and the hits of reported.
- `packages/broadcast/src/regressions/running.integration.test.ts`, 115 s. **Saved plays**. #961 covers walks. Extra games now film singles or scoring moves with the previous play.
- `packages/broadcast/src/regressions/waiting.integration.test.ts`, 113 s. **Saved plays**. Select every fifth play before building the film and include its predecessor.
- `packages/broadcast/src/regressions/hands.integration.test.ts`, 107 s. **Saved plays**. Sample both hand positions together and reuse the pose when checking gaze.
- `packages/broadcast/src/regressions/reported.integration.test.ts`, 100 s. **Saved plays**, done in #951, the file is gone. Walks: timeline/walk.test.ts has them, add the fast speed there. Hits: telecast.test.ts, which films game 11.
- `packages/broadcast/src/regressions/habits.integration.test.ts`, 99 s. **Saved plays**. Filter extra games for tired pitchers before filming.
- `packages/broadcast/src/regressions/slideIntoTheBase.integration.test.ts`, 97 s. **Saved plays**. #961 films slides with the previous play and caught the wrong limb reaching the bag.
- `packages/broadcast/src/regressions/tags.integration.test.ts`, 96 s. **Saved plays**. Search for steals in the event stream. Film every steal and its predecessor, including both outcomes.
- `packages/broadcast/src/regressions/ballSpin.integration.test.ts`, 83 s. **Saved plays**. Retain the separate rolling rules and the first 120 plays for rotation.
- `packages/broadcast/src/regressions/sidesteps.integration.test.ts`, 79 s. **Saved plays**. Reuse the preceding position at each step and keep all the distinct chases.
- `packages/broadcast/src/regressions/stuck.integration.test.ts`, 77 s. **Saved plays**. Stream three games through the cast, preserving the preceding stage and both poses per play.
- `packages/broadcast/src/regressions/ownBat.integration.test.ts`, 70 s. **Joined**, done in #951, the file is gone. Move it into ownBody.test.ts: same films, same models, same way of picking moments.
- `packages/broadcast/src/regressions/clipping.integration.test.ts`, 65 s. **Saved plays**. Reuse the ball position at the same instant. Keep both bat contact and ground checks.
- `packages/broadcast/src/regressions/helmets.integration.test.ts`, 61 s. **Saved plays**. Retain the existing whoWearsOne event selection for both sides of the plate.
- `packages/broadcast/src/regressions/inTheGlove.integration.test.ts`, 57 s. **Saved plays**. #951 split the two games. Retain both samples to cover different catches.
- `packages/broadcast/src/regressions/arms.integration.test.ts`, 56 s. **Saved plays**. Retain one shared film for bat drops and running. Skipping two of every three runs would lose joint samples.
- `packages/broadcast/src/regressions/shortChase.integration.test.ts`, 55 s. **Saved plays**. Retain the existing fielded and misplayed ball filter. The checks distinguish first and loose balls.
- `packages/broadcast/src/regressions/recordedPitches.integration.test.ts`, 54 s. **Saved plays**. Reuse the first engine game for the altered hit-by-pitch cases.
- `packages/broadcast/src/regressions/pitching.integration.test.ts`, 48 s. **Saved plays**. Retain one shared game for chest and landing, plus both games for sign duration. Facing alone does not check the hand at release.
- `packages/broadcast/src/regressions/glove.integration.test.ts`, 47 s. **Saved plays**. Stream plays until each glove has eight usable holds or both games end. Keep the original minimum for every role.
- `packages/broadcast/src/regressions/struckBodies.integration.test.ts`, 46 s. **Saved plays**. #959 filters pitches before filming and reuses triangle calculations.

## The rest of the broadcast: 16 files, 2,644 seconds

- `packages/broadcast/src/booth/writer/promos.integration.test.ts`, 358 s. **No film**, done in #969. No film at all: the booth hears each game with the usual times of the picture (`booth/testing/pictureTimes.ts`), which onAir compares with real films.
- `packages/broadcast/src/booth/onAir.integration.test.ts`, 206 s. **Saved plays**, done in #969. It films only runs, substitutions and a sample of game 1, each after the play before it, and guards the usual times that the other announcers' tests count on.
- `packages/broadcast/src/booth/recorded/coverage.names.integration.test.ts`, 312 s. **No film**, done in #969, as promos. It now also plays with the scores left out of the recordings, which nothing did.
- `packages/broadcast/src/booth/recorded/coverage.wholeGames.integration.test.ts`, 308 s. **No film**, done in #969, as promos.
- `packages/broadcast/src/components/GraphicCard/clearOfBatter.integration.test.ts`, 259 s. **Whole game stays**, done in #969. One film for all six screens: the first inning, later hitters' first pitches until the fourth, then the first pitch of each half.
- `packages/broadcast/src/booth/writer/commercials.integration.test.ts`, 259 s. **No film**, done in #969, as promos. It keeps its own file.
- `packages/broadcast/src/renderer/cameras/clearView.integration.test.ts`, 213 s. **Whole game stays**, done in #973. The first inning, then only the plays that end something, for all screens. A camera is held only against the part of the building near it.
- `packages/broadcast/src/renderer/cameras/cameraWork.integration.test.ts`, 192 s. **Joined**, done in #951. Merge into regressions/cameras.test.ts: add its lost-ball check and foul-fan test there; drop its 60-play pan run.
- `packages/broadcast/src/director/replays.integration.test.ts`, 137 s. **Saved plays**, done in #969. Films only the outs on batted balls and whatever is big enough to be shown again. Dives come from saved plays.
- `packages/broadcast/src/booth/writer/closePitch.integration.test.ts`, 114 s. **Saved plays**, done in #951. "Every way" and "sentences to record" become unit with one hand-written pitch. Whole-game checks go to integration.
- `packages/broadcast/src/director/Director.integration.test.ts`, 104 s. **Saved plays**, done in #951. Only the introductions still use real plays.
- `packages/broadcast/src/renderer/eyes/eyes.integration.test.ts`, 86 s. **Saved plays**, done in #951. Move gesture, lens and hand-back tests to unit with one hand-made play; the rest is integration.
- `packages/broadcast/src/renderer/scene/comingDown.integration.test.ts`, 73 s. **Saved plays**, done in #951, the file is gone. First five tests stay unit. Move "whole games" to an integration file.
- `packages/broadcast/src/director/shown.integration.test.ts`, 66 s. **Whole game stays**, done in #973. Plays that end something, and one in eight of the others, at all three speeds.
- `packages/broadcast/src/renderer/cameras/plateZone.integration.test.ts`, 64 s. **Saved plays**, done in #973. Films only the pitches that are shown again, of one game, and the widest of two more.
- `packages/broadcast/src/renderer/zone/zoneShow.integration.test.ts`, 51 s. **Saved plays**, done in #973. One game: the close pitches, those nearest to an edge of the zone, and one in ten of the others.
- `packages/broadcast/src/renderer/characters/batSwing.integration.test.ts`, 48 s. **Saved plays**, done in #973. Twelve plays with every movement of the bat, and the ends of turns at bat.

## Engine: 3 files, 404 seconds

- `src/features/gameplay/engineAdapter/majors.integration.test.ts`, 211 s. **Other**. #968 plays 24 games across three leagues and compares ratings directly.
- `packages/engine/src/steps/pitching.integration.test.ts`, 103 s. **Other**. #968 separates pitcher effects and rotates the hitters in the fatigue check.
- `packages/engine/src/testing/games.integration.test.ts`, 90 s. **Other**. #968 separates strategy comparisons and retains two complete steered games.

## The app, seasons and scripts: 10 files, 907 seconds

- `src/__tests__/release.hotfix.integration.test.ts`, 75 s. **Other**. The repository template is already built once and copied per case. Rule tests are separate.
- `src/test/safetyNet/oldDatabase.2026-12-24-release.integration.test.ts`, 69 s. **Other**, done in #972. Two days are really played, so every team plays; the real engine begins each later game with both teams, and made-up games finish the league.
- `src/features/practice/utils/staysInBox.integration.test.ts`, 60 s. **Other**. Retain the full lineup on both sides. The suite took 27 s of test execution on #959 and reducing the lineup would lose body sizes.
- `src/features/practice/utils/battingRound.integration.test.ts`, 59 s. **Other**. Retain real practice transitions. The suite took 33 s of test execution on #959, including bat contact and sound.
- `src/recover/restoreSeason.integration.test.ts`, 57 s. **Other**, done in #972. The rest of the day is really played after the restore, then made-up games finish the season; what the engine is given for each game is compared too.
- `src/recover/olderFiles.integration.test.ts`, 50 s. **Other**, done in #972. Every recording is still restored and compared in full; only the oldest and the newest layout are read from the new database a second and third time.
- `src/features/league/storage/seasonOverlap.realGames.integration.test.ts`, 189 s. **Other**, done in #962. Rerun only the replay comparisons with real games, not the lock, abandon or two-tab cases. Run when engine or season code changes.
- `src/test/seasons/sameSeason.realGames.integration.test.ts`, 175 s. **Other**, done in #962. Own group. Use the shorter sprint season with playoffs, and lower the stat line count to match.
- `src/test/seasons/managedSeason.integration.test.ts`, 103 s. **Other**, done in #962. Own group. Try fewer really played days (6 to 4) and a later takeover, keeping every current check passing.
- `src/features/leagues/pages/SeasonHomePage/playoffs.integration.test.tsx`, 70 s. **Other**, done in #962. Mock runEngineGameSim with playMadeUpGame; keep one real-game final. Add a batting line to the made-up game if the MVP card needs it.
