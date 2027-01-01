---
title: "Solid players after the first phone preview"
status: in progress
updated: 2027-01-01
---

# Solid players after the first phone preview

The owner tested [the first preview](https://github.com/gumlark/blipit-legends/commit/2a0c75c6b17f36ed7691534d05009ef8a17777ca) and asked to put that version on `next` first. [#860](https://github.com/gumlark/blipit-legends/pull/860) owns the integration fixes, engine revision 34, save format 2 and its checks. This follow-up targets `next` too. It starts with the review plan so that the reports survive that handoff.

## Starting point on January 1

Use [the #860 merge](https://github.com/gumlark/blipit-legends/commit/be07b88b8297741993461531fb22958e5195d7f4) on `next` with engine 34, save format 2 and [anatomy version 1](https://github.com/gumlark/blipit-legends/blob/be07b88b8297741993461531fb22958e5195d7f4/packages/league/src/teams/anatomy.json). Its tree matches `8bc055731`. All 46 review discussions closed. All 13 [main CI jobs](https://github.com/gumlark/blipit-legends/actions/runs/53081173009) passed. All 11 [browser test groups](https://github.com/gumlark/blipit-legends/actions/runs/53081173013) passed, but report assembly was cancelled when the PR closed. The [Chromium snapshot job](https://github.com/gumlark/blipit-legends/actions/runs/53081173196) passed. WebKit snapshot generation and follow-up validation were cancelled.

- [ ] Repeat the browser report and complete both visual checks on the integrated change. Review the output before sign-off.
- [ ] Keep Classic and Radio free of unnecessary full poses. Verify held-ball and hip placement, replays, calls and mid-play switches. At 390 × 844 the initial comparison on `97e7c0700` and `8427ca347` showed p95 frame intervals of 16.7 ms each. The diagram still requested 472 and 461 full poses respectively. Repeat on hardware. Keep [the full results and remaining checks](https://github.com/gumlark/blipit-legends/pull/1000) with this plan.

## What remains open

The follow-up PR carries the 16 current and 14 historical checklist entries in #860 and the 22 open checks in [the body plan at the audit](https://github.com/gumlark/blipit-legends/blob/e8379b5ad9f0a4f3f59ec481e676f93ea2e5cd6f/_bmad-output/planning-artifacts/one-physics-world/solid-players.md). Match each historical report to current evidence before closing it. Keep the original and refreshed controls distinct. The earlier target of master is historical. The owner decides when this work can leave `next`.

- [ ] Replay the owner's three third-pitch saves through the import path on the integrated build. Pin each play by its events, keep the double play as a control and record any divergence after the version change.
- [ ] Riverside 860/70. Follow Jordan Hayes's hook into third while Devon Carter finishes a double at second. Check the start of the descent, dirt sound, touch and recovery in live, replay and seat views on landscape and portrait screens. Keep the feet, knees, pants and shoes above the ground at near and far detail.
- [ ] Visitors 8/32. Show the first baseman getting up from the dive, reaching first for the unassisted out and clearing the pitcher. Check ground support, leg and arm clearance, speed of rising, the bag touch and the close-up. Verify the call with and without audio and compare an assisted throw on 8/221. Keep 8/32 and the earlier filmed dive distinct.
- [ ] Check the catcher's crouched receipt, transfer, release, force and target at the mound and second. Check pitchers as fielders. At every position follow the last visible trajectory until a turn restores sight. An unseen deflection alone must not change decisions. Recheck reaction to sound separately. Leave glare and blockers in 18.64.
- [ ] Recheck the glove pocket, arm twist, head, wrist, free hand, right knee and leg clearance through landing, including +850 to +883 ms on the reported dive. Revisit the arm across the face and smooth the follow-through. Test the turn, jump, fence catch, wall impact and outfield collision.
- [ ] Check the connected body under gravity and support, the ribcage and neck, hip hinge and chest relative to pelvis, joint limits, mass distribution and flesh over bones. Compare solved contacts with the final mesh and rig. Check the light and heavy builds too. Keep the pitching snap investigation in 18.57 and recheck the appeal sequence from #989 with #880.
- [ ] Recheck choppy phone close-ups with three or more players against a matched control. Measure the cost of foot placement and close-up work. Keep visibility, timing, recorded contacts and quality settings fixed.
- [ ] Reconcile the two local corrections for wall contact and foot sampling with the integrated build. Verify the full test split, lint, format, independent review and protected checks. No real-device or visual approval inferred from CI.

## Handoff and acceptance

1. The sync commit `d69f297a9` has the previous plan and the #860 merge as parents. Verify the owner’s synthetic plays by content and timing. Keep any changed outcomes visible.
2. Finish the physical contact, movement, calls and recovery work in Stories 18.47, 18.71 and 18.66. For each correction give a failing case, the measured effect, the passing case and any remaining difference. Keep isolated unit tests with typed mocks, integration tests with real collaborators, and browser coverage of player-facing behavior. Preserve sample sizes, limits and coverage.
3. Verify replay, saves, skipped-week timing, 10,000-game balance and the mobile checks in the body plan. Retain the separate paired reporting reservation. Compare the matching source revision and `next` baseline. Keep emulator observations separate from sustained hardware tests. Complete the independent reviews and deliver the measured comparison report with synchronized real, game and rig footage of running, braking and collisions for owner review. Keep other people's media out of the repository.
4. Resume [#880](https://github.com/gumlark/blipit-legends/pull/880) with the integrated shared body. Recheck fielding, throwing and the two rejected swings. Obtain approval for both new corner films before full training. Finish the actual gameplay swing in games and practice, including watched, skipped and replay parity. Repeat the phone checks together.
5. Story 27.21 follows the full 18.68. [#946](https://github.com/gumlark/blipit-legends/pull/946) received the verified merge SHA. Development may continue alongside #1000 and #880. Hold final calibration, reserved validation and merge until gameplay #880 lands on `next` and the owner gives clearance.
