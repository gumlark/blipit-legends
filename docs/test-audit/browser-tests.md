# The browser tests, one by one

Audit by Claude with six helpers, Dec 30, 2026 (ET), at master 589258867. Nothing was changed. The full list, one entry per test with its reason and fix, is in [browser-tests-list.md](browser-tests-list.md). They are fixed in one pull request, [#959](https://github.com/gumlark/blipit-legends/pull/959), in the order of the steps below, after [#951](https://github.com/gumlark/blipit-legends/pull/951).

**Outcome:** 798 browser tests. 299 stay, 188 join another browser test, 91 move down to quick tests and 220 can go because something else already catches the same fault. The pages (without 3D) would take about 75 minutes of test time per pull request instead of 283.

## Why there are so many

- **Every test runs on several devices.** On a pull request the 578 tests outside 3D run 1,598 times, on up to four devices. For most, the answer is the same on all of them. One Chrome and one Safari is enough unless the size of the screen matters.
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
