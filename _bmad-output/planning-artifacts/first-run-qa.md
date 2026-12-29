# First game and league QA

[BMAD Epic 25](epics.md#epic-25-a-first-game-and-a-season-players-can-trust) holds the acceptance criteria. [Sprint status](../implementation-artifacts/sprint-status.yaml) tracks priority and completion. This is the execution and test plan for the blipit.net desktop Chrome report. The proposed checks below still need to run.

## Evidence from the first pass

- **Worked in the sample.** One desktop Chrome pass found no blocker in team or league creation, launching Manager, saving and reloading an exhibition, finishing 6–3 on Instant, opening live stats or playing the first highlight. Save on an empty team correctly listed four fixes. The score is specific to that sample.
- **Observed friction.** Role, pace, baseball context, the two settings menus, the effect of advancing a season and team requirements were hard to predict. Initial loading took roughly ten seconds with a brief black canvas. No trace established the cause. TV and Radio switched after the play and retained state. Check whether the wait and cancellation are clear.
- **Open evidence.** Audio fidelity, mobile, accessibility and a complete season were outside this pass. Keep the follow-up league QA separate. See the [league and staging ledger](league-and-staging-qa.md) for later sessions, build evidence and owners. Verify lower-end performance and recovery beyond the single successful reload.
- **Preserve the device.** Settings were restored. QA League, Testville QA Comets and generated teams remain on the device. Do not clean, export or alter these records for testing. Use disposable profiles and synthetic data. While league QA is underway, leave the owner's browser and desktop free.

## Who owns what

| Workstream               | Stories     | Owner and boundary                                                                         | First handoff                                                                                          |
| ------------------------ | ----------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| A. Getting started       | 25.1–25.4   | Sally owns the entry flow. Amelia owns editor and league changes. Mary runs the study.     | Agree on terms with C and D, then test the integrated flow.                                            |
| B. Playback              | 25.5–25.6   | Playback lead owns timing and the loading layer. Controls lead owns the pending switch.    | Establish the current TV baseline and agree on a visible-frame signal with both renderer leads.        |
| C. Data safety           | 25.7–25.8   | Paige owns guidance. Winston owns the team file design and migration review.               | Confirm installed recovery options before changing copy. Design separately from implementation.        |
| D. Manager and retention | 25.9–25.10  | Buck owns decision accuracy. John owns the experiments.                                    | Give A a decision example. Use observed play before proposing new features.                            |
| E. Release QA            | 25.11–25.13 | Release QA coordinates Amelia's exhibition automation, league QA and the device reviewers. | Capture baselines now. Reuse each feature's focused tests and run the journeys on the assembled build. |

**Production scope (P1).** Prioritize comprehension, useful loading feedback, continuity and tests of existing behavior. These affect whether someone can start, manage and finish a game without losing their place. Start A–D independently and run E alongside them. Withhold an affected change if it loses progress, skips a fixture, gives a wrong score, traps input or leaves an unusable picture without recovery. A single successful session does not certify a release. The report alone establishes no release blocker.

**Next (P2).** Design 25.8 now if capacity allows. Individual transfers need compatibility and rollback evidence before rollout. Let the measured bottleneck in 25.5 decide whether prewarming earns a separate optimization. Keep the global settings redesign in 23.9.

**Later (P3).** Validate 25.10 with players before funding a build. No retention experiment, renderer replacement or new import format is required to ship clearer instructions.

Amelia implements approved changes. Winston reviews P1 work and any persistence contract before implementation. The E2E specialist owns browser runs and official screenshots. Keep test fixtures deterministic and inspect changed snapshots. This plan requests no changes to rules, random draws, save or replay formats, database schemas or deployment. Update help alongside changed instructions. Revisit the rulebook and baseball rules delta only if rules change.

## First-time player session

Use a clean profile. Ask a first-time player to do the following without naming the controls. Ask what they expect before each consequential action.

1. Watch without making decisions, choose how quickly to play, then find help with a count. Start another game managing the home side. Explain a choice and what actually happened.
2. Create a club, recover from missing fields and save. Find where a full backup would start and where to change broadcast speed. Stop before any restore.
3. Predict what happens when advancing a managed season. Find the next opponent and play or continue that fixture. Switch between TV and Radio during a play and cancel a second request.
4. Find a finished game's stats and a highlight. Ask what would bring them back.

For each task record independent success, assisted success or failure, the player's prediction and a short observation. Count prompts. Use no identifying details. Require a correct explanation and independent completion of each core task before closing 25.4. Retest any revised step. One session gives qualitative evidence only.

## First visible TV frame

1. Time from Play or selecting TV to the first visible live game image. Record browser, hardware, build, actual backend, viewport, drawing size, quality, cache state, network and power mode. Use the original Lakewood at Riverside exhibition, Watch, Day, Realistic, Auto camera, seed text `37`. Keep the same inputs on every path.
2. Separate navigation, game and save setup, code and asset fetch, device initialization, stadium and player preparation, shader warm-up, UI ready, loading layer removal, first live draw and first visible pixels. Record the longest exposed black interval. A ready flag, rehearsal or submitted frame alone cannot prove visibility. Correlate a trace with a short filmstrip. Distinguish deliberate fades and pregame from blank loading.
3. On desktop Chrome and a lower-end device, run at least five cold and five warm launches per build. Compare raw samples, medians and worst waits. Include a Radio control, slow network, resume, failed asset and retry. If the gap is intermittent, retain a trace and the reproduction rate. Keep progress truthful and announce stage changes once. Require no exposed blank interval on the delayed-draw fixture and no early result, audio duplication or lost input. Use 15.6 for the existing desktop progress target.
4. Test staged feedback first. Consider prewarming only if a measured stage dominates. Compare the same runs, transferred bytes, memory and responsiveness. Reject speculative TV downloads for Radio or a regression on constrained devices.

**Renderer handoff.** [Three.js #633](https://github.com/gumlark/blipit-legends/pull/633) and [Kiss3d #635](https://github.com/gumlark/blipit-legends/pull/635) own their respective initialization, scene, device loss and fallback. Share timing names and evidence with the camera reviewer. Keep current WebGL 2, native WebGPU and fallback measurements distinct. Record the exact commit for each. No second renderer, comparison page or competing render loop in this workstream. Retain the full live-game checks through the final out for both pilots before previews, and remove temporary trial tools afterward.

## Switching views

Extend `broadcast-watch.spec.ts` and `broadcast-voices.spec.ts` with the following cases. Reuse the existing queue. Verify the possible fullscreen gap in a browser before treating it as a defect.

| Starting condition                     | Action                                                                        | Expected result                                                                                                             |
| -------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| TV, Radio with field, Radio audio only | Switch from TV to each Radio view and back during a pitch, then between plays | Pending during play, immediate at a safe boundary. No early result or skipped play.                                         |
| Pending while paused or replaying      | Close More, use fullscreen, cancel, change target, resume                     | Status and cancellation remain reachable. Cancel removes the request. The last valid choice applies once. No forced resume. |
| Slow or failed TV load                 | Switch back to Radio, retry, then start another game                          | A usable return path and predictable focus. No stale request follows the new game.                                          |

Compare game ID, inning and half, score, balls, strikes, outs, runners, play log, pause state and audio against a control at the same boundary. While paused there is no advancement. After resume allow the actual play's single result. Check focus, one audible call and one visible caption. Coordinate shared controls with #629, accessibility with #637, drawing size with #638 and offline retry with #634. Leave settings and renderer internals to their owners.

## Team transfer design

Global Settings already has a whole-profile recovery route. Teams intentionally lacks individual file transfer. Reconcile [portable progress](../../docs/portable-progress.md) and [LG-17 through LG-21](league-module/prd.md#saving-backup-and-moving-between-devices) before changing either. Keep the full backup and verified profile switch with 19.13. Record the team design here under 25.8 and implement it once under 19.14.

- **Scope.** Propose a typed Legends team envelope with format version, integrity check, roster, local player references, ratings and appearance. Omit saves, history, settings, credentials and analytics IDs. Set byte, record and field limits. Validate type, version, values, roster rules and every reference before any write. A checksum alone cannot validate content.
- **Import.** Show a summary and conflicts before confirmation. An identical import is a no-op. Offer cancel or add as a copy for conflicts. Generate fresh IDs with the storage helpers and remap every roster link. Stage, verify and commit as one operation with rollback on failure. Never mutate a team used by a save or season.
- **Compatibility.** Read known older formats into a separate current representation, validate again and retain the original file. Reject unsupported or newer versions with actionable guidance. Do not change the profile pointer for a team import. Any future database change needs its own reviewed version bump and migration tests.
- **Proof.** Round-trip a generated and a hand-built club offline across two disposable profiles. Compare normalized fields and references. Test a repeated import, name and ID collisions, wrong app or file kind, truncation, corrupt or oversized data, invalid ratings, missing players, cancellation, quota exhaustion, an interrupted write and concurrent tabs. Compare existing saves and league records before and after success and failure. Resume a prior save to the same result. Keep `no-file-transfer.spec.ts` green until a separately approved importer narrows only the team case.

## Player experiments

| Hypothesis                            | Smallest player test                                                   | Decision evidence                                              |
| ------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| A season storyline gives context      | Compare the existing summary with a short title-race recap.            | Can players explain why the next fixture matters?              |
| Milestones make stats meaningful      | Compare a real stat line with one annotated achievement.               | Can players find and explain the achievement without a prompt? |
| Progression motivates another session | Prototype a next-season goal without adding rewards or changing saves. | Do players voluntarily continue or return, and why?            |
| Highlights are hard to discover       | Ask players to find a key play, then test a more visible entry.        | Compare unaided success, time and wrong turns.                 |

Recruit new and returning players, agree on the success measure before testing and keep a comparison with the existing experience. Advance a hypothesis only when the need recurs and the prototype improves that measure without confusing game results. Record contrary evidence and stop inconclusive proposals. A stated intention alone cannot establish retention.

## Exhibition and recovery

For 25.11, use a clean disposable profile and log build, teams, seed, mode, pace and decisions. Extend the editor and league fixtures already in the suite. Start a Watch exhibition, switch both ways and reload a mid-count save. Resume without losing a pitch or duplicating a stat. Repeat as Manager, including a substitution and a decision. Finish on Instant and on a normal pace. Reconcile runs and outs against live stats, the box score and the first highlight. Reopen the result. Repeat with a cold offline start, a warmed cache and a simulated write failure. Check that recovery identifies the last good save and never silently replaces it. Start with `e2e/tests/reload-game.spec.ts`, `broadcast-offline.spec.ts` and `device-full.spec.ts`.

## Device and accessibility matrix

Record [reviewer scorecards](qa-scorecard.md) by story. Follow the [sustained-play procedure](mobile-performance.md) for heat, frame pacing and resource checks. See the [3.x review map](3x-review.md) for shared staging checks.

Record each cell as passed, failed or untested. All cells below require fresh evidence. Attach the exact build, device, browser, result, artifacts and a named owner for each failure. A screenshot cannot establish speech quality or battery impact.

- Keyboard and assistive technology. Desktop Chromium and WebKit, touch phone and tablet. Tab both ways, Escape, focus return, visible labels, errors, announcements, no keyboard trap. Run axe, measure text and control contrast, then listen with NVDA and VoiceOver.
- Display. Test 320 and 390 px portrait, 568 × 320 landscape, desktop and 200% text. Verify reflow, safe areas, 44 px controls, captions, reduced motion and focus visibility.
- Sound. Listen to the actual recording pack and device speech at 1× across pitch, interruption, replay, mute, pause, background, mode switch, interruption recovery and offline fallback. Compare speaker and caption, listen for cutoffs and overlaps.
- Performance. On a lower-end phone and a desktop, record cold and warm first visible frames, frame-time distribution, quality shifts and recovery after orientation changes and loss of graphics. Separate emulated and hardware runs.
- Continuity. Cross-check both exhibition and [complete season](league-and-staging-qa.md#complete-league-season) data after reload, cancellation, offline use and storage pressure. Keep synthetic profiles isolated.

The later [QA ledger](league-and-staging-qa.md) extends this plan with 24.7 and 25.14–25.40. Build identification and trustworthy outcomes come first. Investigate visual reports now, then scope the fixes from evidence. Leave the experimental renderer selection independent.
