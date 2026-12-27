# What’s next after BlipIt Baseball Legends 3.0

**Active work covers balance research and live manager design.** The remaining proposals are on hold. Shipping baseball 3.0 and moving the root website are separate decisions. This page lists the proposed order and the evidence required to finish each item.

## What players get in 3.0

Read the [player guide](whats-new-3.0.md) for the changes to hitting, throws, tags and saved games. The [architecture](architecture.md#the-engine-plugged-in) explains where the simulation, pictures and saves meet. A working update on the same address does not prove a move across addresses.

| Priority  | Question                                                               | Evidence needed to close it                                                                    |
| --------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 3.0.x     | Are games too close and is scoring too low?                            | Independent full games with real team builds, plus matched baserunning and fielding replays.   |
| 3.0.x     | Do close plays look like the scorebook?                                | Timed comparisons of the ball, glove, foot, call and commentary on desktop and phones.         |
| 3.1       | Can an old installed shortcut safely lead to the new baseball address? | The device and recovery checks below, followed by separate owner approval for the site switch. |
| Later 3.x | Can the game stay responsive during long simulations?                  | Measured improvement on real devices and identical seeded results across save and reload.      |
| Later 3.x | How should different ballparks affect games?                           | Verified geometry and weather fixtures using the same surfaces for gameplay and the broadcast. |

## 3.0.x — scoring, movement and calls

1. **Follow the runner.** In the [1,000-game comparison](realism-game-balance.md#independent-checks-and-limits), average and generated teams scored 4.32 and 4.18 runs per team game against 4.48 in MLB. One-run games were 38.8% and 32.2% against 27.5%. The separate 1,000-game app check averaged 4.07 runs and missed five full-size targets, including too many double plays and too few triples and large wins. Compare first-to-third and second-to-home on singles by outs, runner speed, defensive arm and park. Record unnecessary holds, missed cutoff chances, force plays, errors and double plays. Split walks by pitcher, count and location. Keep team strength and start rotation in the report.
2. **Test one explanation at a time.** Compare identical seeds before and after, then use untouched seeds with measured players. Publish team-game and plate-appearance rates, confidence intervals and outliers. Require legal play, the same result when watched or skipped, and identical continuation after a save. Keep the existing statistical tests. Never change a score to fit a target.
3. **Match the replay to the ruling.** Revisit [the recorded plays](realism-body-rig.md#matched-plays) at full speed, then step through slow motion. Start with the catch just above the grass, a short hop, a deflected throw, a runner braking at second and a sliding fielder throwing from one knee. Compare the event clock to glove possession, ground contact, foot plant, release and call. Check varied builds on all nine positions, runners, pitchers and hitters. Review a complete inning with audio and captions on physical phones. Use the [review procedure](baseball-realism-review.md).
4. **Check the umpire’s view.** Separate the physical timing, the on-field call and what the camera shows. Collect challenged and unchallenged plays before tuning the [close-call model](realism-umpires.md). A physical miss must never become a controlled tag. Keep replay challenges and runner placement as a separate rules decision.

## Manager decisions between pitches

See [Live manager decisions](live-manager.md) for the proposed Manager panel, automatic questions, league and exhibition roles, saved-game recovery and accessibility checks. Keep calls available while watching the game on a phone or desktop, in fullscreen or in the page. Finish a play already in progress before accepting a new sign.

## 3.1 — installed shortcut and save handoff

**Today** the root and www still lead to baseball. A normal 3.0 update keeps the same address. A player may copy progress to the Legends address and check it. The [recovery code](portable-progress.md#installed-launch-in-31) for the future directory exists in Legends. The directory and automatic shortcut handoff remain disabled.

**Proposed launch behavior** for an existing installed icon once the switch is approved

| What the original address can verify                                                            | What the player should see                                                                                                                   |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| First launch with no local records, preferences or drafts                                       | Open Legends online. A normal visit to the directory still offers a sport choice.                                                            |
| Progress with no verified transfer, or a changed source since verification                      | Stay in recovery. Offer a copy, an independent `.blipit` backup and a way to keep playing on the original.                                   |
| Source matches the verified handoff and checks succeed                                          | Offer the new launch path. Explain how to recover if the destination was later cleared. The source cannot inspect another address’s storage. |
| Offline, blocked popup, unavailable lock, old marker, multiple profiles or interrupted transfer | Keep a safe local path. Never discard progress or treat a failed check as an empty profile.                                                  |

Rehearse only on protected staging with disposable data. Test installed iPhone Safari, Android Chrome and desktop Chrome, including a PWA installed before 2.2.0. Check fresh, exhibition-only, multiple leagues with games in progress, a pending decision, custom teams, settings and a second tab editing during copy. Test offline start, reconnect, canceled import, quota failure, duplicate transfer and clearing the destination. Verify the new installed icon itself can resume each game, answer a prompt, save and reopen offline. Document when a separate installation or file import is necessary.

The original must survive every path unless the player deliberately verifies the destination and separately confirms removal. A shortcut handoff never authorizes deletion. Keep a working recovery URL and a tested rollback to the original launcher. An installation metadata update cannot move browser storage. Keep the directory, manifest change, root routing and domain settings on hold until the owner reviews device evidence and explicitly approves the cutover.

## Later 3.x — performance and parks

- Follow the [worker and WASM plan](wasm-threading.md). Profile cold body preparation, live decision time and skipped games separately. Start with a single background worker for skipped games. Consider shared memory only after a measured benefit, deterministic replays, offline upgrades and responsive input on real devices.
- Model the fence as measured segments with heights, corners and fair boundaries. Keep park identity and geometry revisions in reproducible setups. Compare the same launch in two parks with reversed winds, temperature, glare and wet turf. Verify home runs, playable rebounds, ground-rule doubles and camera alignment. Use [controlled flights](realism-conditions.md) as a starting point.

## Existing drafts to reassess

Review each against current master before reusing code. Reproduce the reported issue before treating it as a release dependency.

- [#528](https://github.com/gumlark/blipit-legends/pull/528) covers booth calls and league controls. Check hit batters and outs at home with sound and captions. Confirm the intended meaning of “Swing away” at 3–0 before changing the hitter’s choice.
- [#490](https://github.com/gumlark/blipit-legends/pull/490) and [#516](https://github.com/gumlark/blipit-legends/pull/516) cover dugout transitions and catcher signs. Review them against the current player rig and the recorded pitch clock.
- [#545](https://github.com/gumlark/blipit-legends/pull/545) covers a potential local database change. Keep it independent of the address handoff. Require a separate recovery and rollback rehearsal.

For each proposed change, record the baseline commit, fixture or seed, what failed, the narrow fix and the matching retest. Include accessibility and protected staging evidence with each player-facing PR.
