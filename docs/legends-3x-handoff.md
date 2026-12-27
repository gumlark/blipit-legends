# Legends 3.x handoff

Start from the [3.0 player guide](whats-new-3.0.md) and [release plan](whats-next.md). GitHub release v3.0.0 and the public version files pointed to `dd6d68e` on December 27, 2026. The linked pull requests track subsequent work. Check the latest head and review threads before picking up a branch.

## Next release

Include #608 and #610 after their checks and reviews. Confirm both change notes on the release branch. Keep experiments separate.

## Performance and camera review

Use [the sustained-play plan](mobile-performance.md) for the Pixel heat report, Chromebook rendering, memory and WASM work. Compare whole frames with the recorded ball and runners. Check throw release, relay catch, tags, ball readability against the score, replay cuts and rotating a phone mid-throw. A wide shot must never suggest an attempt to advance that the simulation did not record.

## Player reports and verification

| Work                                                                             | Starting point                        | How to check                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Manager shifts](https://github.com/gumlark/blipit-legends/pull/608)             | `fix/retire-manager-shift`            | Open a pre-update save waiting on a shift. Expect normal alignment, the same count, no chime and a working next pitch. Repeat with other decisions and verify they survive.                                      |
| [Manager decisions](https://github.com/gumlark/blipit-legends/pull/609)          | `feature/live-manager-decisions`      | Read the design and state matrix. Test team ownership, manual calls between pitches, prompt priority, the clock and focus in every viewing mode before shipping.                                                 |
| [Outfield TV and commentary](https://github.com/gumlark/blipit-legends/pull/610) | `fix/show-outfield-return`            | Verify the pickup, release, runner touches and relay against the recorded clock. Preserve tight coverage on a close call. A weak grounder can leave the bat slightly upward and land in less than half a second. |
| Dugout close-ups                                                                 | Low quality, night, behind the hitter | Check the shelf from field level for square glove fingers, faceted helmets, rolled towels and lighting. Keep the painted geometry in one batch.                                                                  |
| Mobile PiP                                                                       | Android Chrome, two tabs              | Start video PiP, switch tabs, then expand. Compare with dismissal and returning manually. Verify exactly one game and no duplicate media stream. Distinguish desktop emulation from a phone.                     |
| Scoring                                                                          | `feature/mlb-balance-five-seasons`    | Compare matched league builds against five complete seasons. Investigate missing triples, extra double plays, close games and low scoring before tuning.                                                         |

For reproductions use only public fixtures in the repository. A seed alone cannot reconstruct a custom game without the same teams, order, starters, manager calls and engine version. Keep private reports local.

Check the individual PR for what has actually landed, then match the staging version and deployment commit before calling it available. The [installed shortcut plan](whats-next.md) remains separate from an update at the current address.
