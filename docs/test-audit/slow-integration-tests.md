# The 97 slow integration test files

What makes each slow, what the fix is, and how far it is. In the round of [#942](https://github.com/gumlark/blipit-legends/pull/942), on 2026-12-30, all integration tests took 16,833 seconds of GitHub's time and the longest of nine parts almost 13 minutes. These 97 files took 13,662 of those seconds.

**Aim:** no file over 60 seconds on GitHub and about 4,000 seconds in all, so that the longest part takes about 3 minutes.

**Why they are slow:** Playing a game takes a second or two, up to four with the physics. Filming all of it for the 3D picture takes about 20, and on GitHub two to three times that. Most of these files film whole games to look at a few plays.

## The four fixes

| Fix              | Files | What it means                                                                                                                                                                                                                                     |
| ---------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saved plays      |    60 | The test starts from the few plays it needs, saved by `yarn plays:save` and compared with the engine by one test ([#959](https://github.com/gumlark/blipit-legends/pull/959), `src/test/plays/saved`). The first one went from 21 seconds to 0.3. |
| Joined           |     8 | Another test films the same games. Its checks move there, and the file goes.                                                                                                                                                                      |
| Whole game stays |    15 | Searching many plays for something nobody has thought of is the test. One game rather than three, filmed once.                                                                                                                                    |
| Other            |    14 | Not about single plays: seasons, old databases, engine rates, batting practice, the release script.                                                                                                                                               |

## How to go on

1. Work on the branch `claude/integration-tests-quicker` (#959), which goes to `master` after [#951](https://github.com/gumlark/blipit-legends/pull/951).
2. Take an open file. Measure it first, because #951 already made some quicker.
3. Apply its fix. Never a longer wait or a looser limit.
4. Break the code it guards, once per file at least, and see the test fail. Name every check you drop and what covers it.
5. Change its state here and in the pull request's description.
6. At the end take all times from GitHub into `scripts/integration-estimates.json`, and deal the parts out anew.

A file that is gone has its checks in unit tests, or in the file that its fix names.

## 3D movement: 31 files, 4,366 seconds

- `packages/broadcast/src/timeline/arms.integration.test.ts`, 387 s. **Saved plays**, open. Keep one left-handed and one right-handed saved pinch hitter. Check each movement and each join between movements once, not every player in every play.
- `packages/broadcast/src/timeline/celebration/celebration.integration.test.ts`, 362 s. **Saved plays**, open. Save about twelve plays: solo homer, grand slam, plain win, four kinds of walk-off. Check the quicker paces on two of them.
- `packages/broadcast/src/timeline/keepApart.integration.test.ts`, 276 s. **Whole game stays**, open. Unit: the way round somebody, on hand-made paths. Integration: two games, comparing only pairs whose ways cross.
- `packages/broadcast/src/timeline/warmups.integration.test.ts`, 250 s. **Saved plays**, open. Film only breaks and plays after strikeouts, in two games. Clear the film store in the last test, or it compares a film with itself.
- `packages/broadcast/src/timeline/smoothness.integration.test.ts`, 244 s. **Saved plays**, open. Unit: steady run, leaning, one way round. Integration: saved stretches, looking only around joins between movements and without umpires and bench.
- `packages/broadcast/src/timeline/limbs.integration.test.ts`, 224 s. **Saved plays**, open. Film once and use six to eight saved runs. Leave knee width at speed to regressions/running.test.ts.
- `packages/broadcast/src/timeline/catches.integration.test.ts`, 223 s. **Saved plays**, open. Save about 25 rare plays: dive, leap, wall, missed dive, tag-up, wild throw, homer with runners, two outs. Film only those.
- `packages/broadcast/src/timeline/fieldReady.integration.test.ts`, 177 s. **Joined**, open. Share one film with facing. One game for each quicker pace is enough.
- `packages/broadcast/src/timeline/scoring.integration.test.ts`, 172 s. **Saved plays**, open. Save runs home and nine winning hits, shared with celebration. Quicker paces on two of them.
- `packages/broadcast/src/timeline/fieldCalls.integration.test.ts`, 165 s. **Saved plays**, done in #951, the file is gone. Hand-make short scripts: a pop-up between two fielders, a steal, a slow ball. Keep one saved play as a check.
- `packages/broadcast/src/timeline/footing.integration.test.ts`, 163 s. **Saved plays**, open. Use six to eight saved plays covering each kind of walk and turn. Try quicker paces only on hurried walks.
- `packages/broadcast/src/timeline/catcherSigns.integration.test.ts`, 162 s. **Saved plays**, open. Unit: choosing the sign. Integration: three saved pitches: runner on second, a shaken-off sign, a plain one.
- `packages/broadcast/src/timeline/greatPlay.integration.test.ts`, 144 s. **Whole game stays**, open. Unit: marking great plays on saved outs, and the wording on hand-made requests. Integration: one game for how often it happens.
- `packages/broadcast/src/timeline/buildScript.integration.test.ts`, 139 s. **Whole game stays**, open. Unit: pacing, seats and showing the outcome once, on saved plays. Integration: the per-play checks, over one film shared with facing, fieldReady and equipment.
- `packages/broadcast/src/timeline/facing.integration.test.ts`, 126 s. **Joined**, open. Share one film with fieldReady. One game for each quicker pace is enough.
- `packages/broadcast/src/timeline/slides.integration.test.ts`, 122 s. **Saved plays**, open. Unit: the slide movements and which slide is chosen. Integration: saved steals and slides, one of each kind.
- `packages/broadcast/src/timeline/equipment.integration.test.ts`, 96 s. **Joined**, open. Run it over buildScript's shared film. Look only when ball or bat changes hands, not four times a second.
- `packages/broadcast/src/timeline/groundsCrew.integration.test.ts`, 91 s. **Saved plays**, open. Unit: plan, mats, tools and care of the ground. Integration: only the breaks between innings, in two parks.
- `packages/broadcast/src/timeline/helmetOff.integration.test.ts`, 90 s. **Saved plays**, done in #951, the file is gone. Save the plays and their next ones. Put it in one file with capOff, which plays seed 4 too.
- `packages/broadcast/src/timeline/dives.integration.test.ts`, 77 s. **Saved plays**, open. Unit: the dive movements by themselves. Integration: three saved dives, one missed.
- `packages/broadcast/src/timeline/crowdBefore.integration.test.ts`, 75 s. **Saved plays**, done in #951, the file is gone. Unit: the tension and looks tables. Move the no-spoilers check to buildScript's shared film, which already holds reactions back until the outcome.
- `packages/broadcast/src/timeline/umpireMask.integration.test.ts`, 73 s. **Saved plays**, done in #951. Use four saved pairs, shared with maskOff, and look every 0.05 seconds.
- `packages/broadcast/src/timeline/pinchHitter.integration.test.ts`, 70 s. **Saved plays**, open. Save five ends of half innings and use arranged states. Check passing people here or in regressions/pinchHitterDugout.test.ts, not both.
- `packages/broadcast/src/timeline/benchCalls.integration.test.ts`, 68 s. **Saved plays**, done in #951, the file is gone. Hand-make short scripts with a few cues, as highFly in flightSpan.test.ts does, and test the added shouts.
- `packages/broadcast/src/timeline/capOff.integration.test.ts`, 65 s. **Saved plays**, done in #951. Unit: the rule for when caps stay on. Integration: the real fall, on a saved play and its next one, shared with helmetOff.
- `packages/scene3d/src/timeline/poseBlend.integration.test.ts`, 65 s. **Other**, open. Work out the body once per step, and test movements that start or end in the same pose once.
- `packages/broadcast/src/timeline/pinchRunner.integration.test.ts`, 62 s. **Saved plays**, partly done in #951: each change is drawn once for all its tests, which halved it. Use one saved state with runners on each base, left and right-handed: six changes. Quicker paces on two of them.
- `packages/broadcast/src/timeline/maskOff.integration.test.ts`, 54 s. **Saved plays**, open. Unit: where the mask goes. Integration: the real fall, on two saved plays with their next ones.
- `packages/broadcast/src/timeline/moods.integration.test.ts`, 51 s. **Saved plays**, done in #951, the file is gone. Call the face rule on small hand-made scripts: strikeout, double and home run, each with the play before.
- `packages/broadcast/src/timeline/mixUp.integration.test.ts`, 47 s. **Saved plays**, open. Unit: the hand on the chest. Integration: four saved mix-ups and one saved dropped ball.
- `packages/broadcast/src/timeline/watching.integration.test.ts`, 46 s. **Saved plays**, done in #959. Use three saved home runs, a single and a double. regressions/cameras.test.ts films the same seed.

## Fixed 3D faults: 37 files, 5,341 seconds

- `packages/broadcast/src/regressions/onTheirFeet.integration.test.ts`, 392 s. **Whole game stays**, done in #970: it took in elbowRoom, and touching keeps its own file so the two run side by side. Since #970: film its other games only for plays that matter.
- `packages/broadcast/src/regressions/touching.integration.test.ts`, 155 s. **Whole game stays**, done in #951: it draws only the plays it looks at, in games 6 and 37.
- `packages/broadcast/src/regressions/dust.integration.test.ts`, 140 s. **Saved plays**, open. The two tests of balls landing in the net: made-up plays, unit. Film only plays with a slide, dive or run.
- `packages/broadcast/src/regressions/elbowRoom.integration.test.ts`, 107 s. **Joined**, done in #951, the file is gone. Join onTheirFeet.test.ts, which has the same games and films and also measures stepping off the bag.
- `packages/broadcast/src/regressions/fieldwork.integration.test.ts`, 388 s. **Saved plays**, done in #970. Saved plays for double-play turns and outs without a throw. Film one whole game once for the checks that search every movement. Drop the stepped turn if pivots has it.
- `packages/broadcast/src/regressions/comingAndGoing.integration.test.ts`, 375 s. **Saved plays**, done in #970. Film the whole game once, at the usual speed. At the other speeds only the breaks between innings.
- `packages/broadcast/src/regressions/sameStory.integration.test.ts`, 322 s. **Whole game stays**, open. One whole game, without the pitches that no check looks at: no contact, no runner, no loose ball.
- `packages/broadcast/src/regressions/backOnBag.integration.test.ts`, 316 s. **Saved plays**, done in #970. Saved plays in which a runner reaches a bag while a fielder there gets the ball, some from each kind of game.
- `packages/broadcast/src/regressions/pinchHitterDugout.integration.test.ts`, 270 s. **Saved plays**, done in #970. Saved pinch hitters with the plays before them. All of them at the usual speed, a few at the quicker one.
- `packages/broadcast/src/regressions/grip.integration.test.ts`, 231 s. **Saved plays**, changed in #961, still to be proven by breaking the code. Share film 42. Take the drops from saved recordings, the same ones as jumpsOut.
- `packages/broadcast/src/regressions/cameras.integration.test.ts`, 211 s. **Saved plays**, open. Film only home runs and dugout plays with the play before. Take in cameraWork.test.ts's turning limits, which are the same.
- `packages/broadcast/src/regressions/gloveHand.integration.test.ts`, 192 s. **Saved plays**, changed in #961, still to be proven by breaking the code. Two games with left-handers are enough. At the faster speeds take every third play. Take in stuck's cast test.
- `packages/broadcast/src/regressions/twins.integration.test.ts`, 182 s. **Saved plays**, changed in #961, still to be proven by breaking the code. Check one play per half inning and each change of player, without what came before.
- `packages/broadcast/src/regressions/ownBody.integration.test.ts`, 145 s. **Whole game stays**, open. Film every third play of both games, as long as each kind still has its moments. Take in ownBat.
- `packages/broadcast/src/regressions/blocked.integration.test.ts`, 137 s. **Joined**, done in #951, the file is gone. Move it into telecast.test.ts, which films the same two games and already visits every close-up.
- `packages/broadcast/src/regressions/throwing.integration.test.ts`, 132 s. **Saved plays**, open. Share film 42. Check every third delivery, but every rare throw.
- `packages/broadcast/src/regressions/telecast.integration.test.ts`, 121 s. **Whole game stays**, done in #970. Be the one camera file for films 11 and 42: take in blocked and the hits of reported.
- `packages/broadcast/src/regressions/running.integration.test.ts`, 115 s. **Saved plays**, open. Share film 42 with arms. From the other games build only plays with a run.
- `packages/broadcast/src/regressions/waiting.integration.test.ts`, 113 s. **Saved plays**, open. Share film 42, or build only every fifth play with the one before it.
- `packages/broadcast/src/regressions/hands.integration.test.ts`, 107 s. **Saved plays**, open. Share film 42. Build plays of game 88 only until there are enough grounders. Check wrists in every third picture.
- `packages/broadcast/src/regressions/reported.integration.test.ts`, 100 s. **Saved plays**, done in #951, the file is gone. Walks: timeline/walk.test.ts has them, add the fast speed there. Hits: telecast.test.ts, which films game 11.
- `packages/broadcast/src/regressions/habits.integration.test.ts`, 99 s. **Saved plays**, open. Film only plays with a tired pitcher from the extra games. Be the one place for the dugout seats test.
- `packages/broadcast/src/regressions/slideIntoTheBase.integration.test.ts`, 97 s. **Saved plays**, changed in #961, still to be proven by breaking the code. Build only plays with a recorded slide, each after the play before it.
- `packages/broadcast/src/regressions/tags.integration.test.ts`, 96 s. **Saved plays**, open. Build only each steal with the play before it. timeline/slides.test.ts also checks where the glove touches.
- `packages/broadcast/src/regressions/ballSpin.integration.test.ts`, 83 s. **Saved plays**, open. Rolling test: a made-up ball, unit. The others share film 42 and look at its first 120 plays.
- `packages/broadcast/src/regressions/sidesteps.integration.test.ts`, 79 s. **Saved plays**, open. Build only batted balls, each after the play before it. Share films 42 and 7.
- `packages/broadcast/src/regressions/stuck.integration.test.ts`, 77 s. **Saved plays**, open. The last two tests: a made-up play, unit. The cast test joins gloveHand.test.ts, which builds the same people.
- `packages/broadcast/src/regressions/ownBat.integration.test.ts`, 70 s. **Joined**, done in #951, the file is gone. Move it into ownBody.test.ts: same films, same models, same way of picking moments.
- `packages/broadcast/src/regressions/clipping.integration.test.ts`, 65 s. **Saved plays**, open. Share film 42. Look at the ball only while it flies or rolls, on every third play.
- `packages/broadcast/src/regressions/helmets.integration.test.ts`, 61 s. **Saved plays**, open. Switch hitter test is a unit test. For the rest, build only plays where the hitter or runners change.
- `packages/broadcast/src/regressions/inTheGlove.integration.test.ts`, 57 s. **Saved plays**, partly done in #951: a file for each of its two games. Put it beside catchHeight.test.ts and share game 15, which both play. Build only plays with a catch.
- `packages/broadcast/src/regressions/arms.integration.test.ts`, 56 s. **Saved plays**, open. Share film 42 with running.test.ts. Look at every bat drop, but at every third run only.
- `packages/broadcast/src/regressions/shortChase.integration.test.ts`, 55 s. **Saved plays**, open. Stop after two chases of each kind, or save those plays as recordings.
- `packages/broadcast/src/regressions/recordedPitches.integration.test.ts`, 54 s. **Saved plays**, open. Use game 3 once for both. From other games build only the rare pitches it looks for.
- `packages/broadcast/src/regressions/pitching.integration.test.ts`, 48 s. **Saved plays**, open. Share film 42. Leave the chest's direction to timeline/facing.test.ts if its limits are as strict.
- `packages/broadcast/src/regressions/glove.integration.test.ts`, 47 s. **Saved plays**, open. Build plays one by one and stop as soon as each kind of glove has its eight.
- `packages/broadcast/src/regressions/struckBodies.integration.test.ts`, 46 s. **Saved plays**, open. Build only the pitches it measures, and stop when each kind has seven.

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

- `src/features/gameplay/engineAdapter/majors.integration.test.ts`, 211 s. **Other**, open. Run only when engine or physics changes; spread games over several workers.
- `packages/engine/src/steps/pitching.integration.test.ts`, 103 s. **Other**, open. Keep single-pitch call, swing and check rules as unit. Move rate tests to pitching.integration.test.ts, building the shared sample in beforeAll.
- `packages/engine/src/testing/games.integration.test.ts`, 90 s. **Other**, open. Rename to games.integration.test.ts. Play each seed once and share it between rule and rate checks; keep save and reopen tests.

## The app, seasons and scripts: 10 files, 907 seconds

- `src/__tests__/release.hotfix.integration.test.ts`, 75 s. **Other**, open. Rule tests stay unit. Move repository tests to release.hotfix.integration.test.ts; build the starting repository once and copy it for each test.
- `src/test/safetyNet/oldDatabase.2026-12-24-release.integration.test.ts`, 69 s. **Other**, done in #972. Two days are really played, so every team plays; the real engine begins each later game with both teams, and made-up games finish the league.
- `src/features/practice/utils/staysInBox.integration.test.ts`, 60 s. **Other**, open. Use a few hitters of different sizes per side instead of all nine; battingRound already checks the box briefly.
- `src/features/practice/utils/battingRound.integration.test.ts`, 59 s. **Other**, open. Timing, one-swing, waiting and swipe rules use a fake practice game; jumps, hit quality and landing sounds stay integration with one shared game.
- `src/recover/restoreSeason.integration.test.ts`, 57 s. **Other**, done in #972. The rest of the day is really played after the restore, then made-up games finish the season; what the engine is given for each game is compared too.
- `src/recover/olderFiles.integration.test.ts`, 50 s. **Other**, done in #972. Every recording is still restored and compared in full; only the oldest and the newest layout are read from the new database a second and third time.
- `src/features/league/storage/seasonOverlap.realGames.integration.test.ts`, 189 s. **Other**, done in #962. Rerun only the replay comparisons with real games, not the lock, abandon or two-tab cases. Run when engine or season code changes.
- `src/test/seasons/sameSeason.realGames.integration.test.ts`, 175 s. **Other**, done in #962. Own group. Use the shorter sprint season with playoffs, and lower the stat line count to match.
- `src/test/seasons/managedSeason.integration.test.ts`, 103 s. **Other**, done in #962. Own group. Try fewer really played days (6 to 4) and a later takeover, keeping every current check passing.
- `src/features/leagues/pages/SeasonHomePage/playoffs.integration.test.tsx`, 70 s. **Other**, done in #962. Mock runEngineGameSim with playMadeUpGame; keep one real-game final. Add a batting line to the made-up game if the MVP card needs it.
