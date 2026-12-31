# The browser tests, one by one

The [original inventory](browser-tests-list.md) was made on Dec 30, 2026 at master 589258867.

**Original estimate** 798 browser tests. 299 stay, 188 join another browser test, 91 move down to quick tests and 220 can go because something else already catches the same fault. The pages (without 3D) would take about 75 minutes of test time per pull request instead of 283.

## Follow-up to #959

The numbers below refer to the original [browser inventory](browser-tests-list.md). Its recommendations describe the old suite, including generated cases. The estimates are historical. #966 consolidated the first two rounds and reported 443 non-3D runs per pull request. #974 changed the audio behavior and the meaning of several older cases.

### Checks moved or combined in #977

| Cases                                 | Where the behavior is checked                                                                                                                                                                                                                                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 10, 321                               | useWakeLock retries a denied request on a tap. DecisionPanel verifies delivery of both hidden-tab notification payloads.                                                                                                                                                                                 |
| 51, 58, 60                            | SubstitutionPanel filters players who left. BroadcastOverlay checks remaining seconds while hidden or replaying, then resumes.                                                                                                                                                                           |
| 65, 67, 68, 70, 71, 73, 75, 77–81, 83 | managerIn3D compares each alternate answer with the plain panel at the same engine state, including the dispatch, following questions, eight log lines and decision log. Each of the seven questions still gets a browser comparison with the complete button list.                                      |
| 171                                   | VoicePackSection offers Download but no Wi-Fi wait when the device cannot report the connection type.                                                                                                                                                                                                    |
| 558, 564                              | The router tests the old address. The app checks the two-strike link, the mobile help page checks the rendered heading and both choices.                                                                                                                                                                 |
| 594, 598                              | The notice integration connects game state to the update banner before a break, during a decision and after it. The browser keeps service-worker updates and reloads.                                                                                                                                    |
| 693–695                               | ExhibitionSetupPage checks the default, eligibility and a non-default selection. Keep 695 for the starter's identity once play begins.                                                                                                                                                                   |
| 730                                   | TeamColors checks both warnings, their removal and keyboard focus on reset.                                                                                                                                                                                                                              |
| 37, 42, 45, 57, 63                    | The dock and Classic panel expose the same substitution and tuning controls. The engine rejects legacy shifts and takes a steal after another hitter changes. Spectators see the Simulation heading and only simulation controls. Stale alert taps are ignored, current taps produce a steal in the log. |
| 164                                   | VoicePackSection stops, reports a missing file and retries on New Game. Voice pack tests also abort a transfer after one completed file and verify only the unfinished file is fetched again.                                                                                                            |
| 338                                   | PlayerStatFields checks the estimate and slider. The editor and real store check the cap, save a fielding rating of 31 and read it back.                                                                                                                                                                 |
| 505                                   | The shared no-transfer assertion checks the two saves views, career stats, team list, editor, roster and player. Injecting file fields, download links, import and export actions and a paste box failed the respective suites.                                                                          |

### Browser coverage kept after review

| Cases                                                | Why keep a browser                                                                                                                                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1                                                    | #976 owns the sound menu and AppShell traversal.                                                                                                                                                                                                             |
| 8, 9, 11, 35                                         | Closing the TV visit on a view change, screen locks across modes, phone layout and the live help frame depend on browser state.                                                                                                                              |
| 13–17, 38, 46–50, 59                                 | The remaining cases observe result order, view changes, keyboard and dialog interaction, the real playback clock or Media Session on a locked phone.                                                                                                         |
| 113, 148                                             | Verify interrupted service-worker requests and computed contrast after saving two real teams.                                                                                                                                                                |
| 150, 151, 153, 154, 156, 157, 159–163, 165–168, 170  | Keep playback across screens and backgrounding, recovery from worker faults, cached file request order, and silence after failures. #974 replaced device fallback with silence. The Wi-Fi case checks actual requests on either side of a connection change. |
| 174, 176–178, 180, 182, 184, 187, 196, 197, 218, 219 | Check background media playback, the first pitch after skipping introductions, floating windows, viewport fit, accessibility and touch or keyboard input.                                                                                                    |
| 312, 406, 436, 440, 442                              | Real persistence after leaving a full device, recovery of hidden teams, schedule navigation, team exclusion across leagues and the path from a 28-game wizard through Home into play.                                                                        |
| 541, 561, 578, 634, 666                              | Keyboard ownership in the preview, the name of a player with no stats (a missed fault in #966), starting over after a finished save, browser history and schedule progress.                                                                                  |

## Why there are so many

- **Every test runs on several devices.** On a pull request the 578 tests outside 3D run 1,598 times, on up to four devices. For most, the answer is the same on all of them. One Chrome and one Safari are enough unless the size of the screen matters.
- **The same start over and over.** Most start a new game by hand through the setup page before they check one small thing.
- **Browser tests check what quick tests already check,** such as which buttons are shown or what the text says.

## What stays

Real taps, drags and keyboard, what fits on a phone, saving and coming back, two tabs, offline and updates, Safari, sound, 3D that draws, Manager Mode's real buttons, and a few whole games.

## Plan in small steps

| Step | What                                                                                                                               | Test minutes per pull request |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Now  |                                                                                                                                    | 283                           |
| 1    | Mend the tests that fail by chance; remove the ones that prove nothing (645, 677)                                                  | 283                           |
| 2    | One Chrome and one Safari per test, more only where size matters                                                                   | about 195                     |
| 3    | Remove what is covered elsewhere, one pull request per area                                                                        | about 150                     |
| 4    | Join tests that share a start                                                                                                      | about 115                     |
| 5    | Write the lower tests, then move 54 tests down                                                                                     | about 90                      |
| 6    | Start from a saved game or season instead of playing up to it; no 3D drawing in the team editor's tests                            | about 75                      |
| 7    | 3D: 220 tests become 76, 233 minutes become about 100. The 32 most important ones, about 17 minutes, could become a required check | plus 17 if required           |

Waiting time: the slowest part takes 13.6 minutes today (the middle of 33 rounds), and one round uses 107 machine minutes on 11 machines. After step 6, five machines would do, with about 30 machine minutes and 6 to 8 minutes for the slowest part. These are estimates from measured times. Steps 4 and 6 are the least certain.

**Required checks:** steps 1 to 6 change none, because the required names only collect the parts. Step 7 would add a required check, which the owner would have to set.

**For the owner to decide:**

- Whether the Pixel 5 and the iPhone 15 Pro Max still run on master (79 minutes each time). No test needs them: their screens are nearly the same size as the other two phones. Running them on master was the owner's choice.
- Whether the 32 3D tests become required.
- Whether the studio voices stay. They are offered only where recordings are missing, and 17 tests guard them.

## A rule for every test that goes

I broke the code on purpose for 9 of the tests marked as covered elsewhere. The quick tests noticed 7 times. Twice they didn't: the close button of the substitution window and "Update save" were tested alone, but not their connection to the game. Both now need a small test first.

So about one in five may hide such a gap. **Before a browser test goes, break the code it guards and see a lower test fail. If none does, write that one first.** 133 entries are marked "partly" and 3 "guess" in the list; those need it most.

## Failing by chance

51 of 54 rounds had at least one test that failed and then passed. The worst:

| Test                                     | Failed by chance | Likely cause                                                             |
| ---------------------------------------- | ---------------- | ------------------------------------------------------------------------ |
| Dragging a hitter on a slow device (299) | 20 of 108        | The processor is slowed six times while 3D is drawing                    |
| Live volume controls stay one set (1)    | 19 of 238        | Safari needs about a minute for it, the limit is 90 seconds. Moves down  |
| Database upgrades (301 to 306)           | 54 of 1,428      | The test rewrites the databases while the home page still opens them     |
| Moving players by hand (298, 300)        | 25 of 476        | A key or drag comes before the list has measured itself, with 3D drawing |
| Skipped games without a worker (457)     | 14 of 35         | About four whole games in 30 seconds                                     |
| A whole game to the end (680)            | 10 of 49         | Takes 144 seconds, limits of 160 and 180                                 |

The causes come from reading the code and weren't reproduced. None should be mended with a longer limit.

## Gaps that no test covers

- No test presses the "Bunt" button with which a manager orders a bunt, in Classic or 3D. Only the answer to the question about a bunt is pressed.
- No test drags a player with a finger, only with a mouse.
- No test picks another starting pitcher than the first.
- Leagues never run in Safari.
- The 3D tests run only in Chrome, though lost graphics and background sound were reported on iPhones.
- Moving progress to the new address is never tested in Safari.

## How it was measured

Seconds are the middle values from 795 job logs of Dec 30 (ET). "By chance" means that it failed and passed on the same files. The judgments come from reading each test and the test that covers it. Only the 9 above were tried.
