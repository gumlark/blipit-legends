# Legends QA scorecard

Use this [BMAD review procedure](3x-review.md#staging-checks) for [25.4](epics.md#story-254-observe-a-new-players-first-game) and [25.11–25.13](epics.md#story-2511-protect-a-complete-exhibition-and-its-saves). Use the [first-run guide](first-run-qa.md), [league and staging ledger](league-and-staging-qa.md) and [device procedure](mobile-performance.md) to select tasks. Reference each result by story and tested revision. Put workflow state in the [sprint tracker](../implementation-artifacts/sprint-status.yaml) and link evidence from the [current handoff](../../docs/legends-3x-handoff.md).

Use one card for every reviewer on a specific revision. An agent gives a **simulated review** based on observed evidence. Feedback from a real participant stays in a separate report, in their words and with permission. A persona is never a substitute for a real accessibility or device test.

## Copy this card

| Field                                  | Entry                                                                |
| -------------------------------------- | -------------------------------------------------------------------- |
| Reviewer and role                      |                                                                      |
| Evidence source                        | Agent simulation / real participant / engineering test               |
| Revision, build, deployment            |                                                                      |
| Device, browser, viewport and controls |                                                                      |
| Start state and mode                   | New / upgraded / restored, online or offline, camera, pace and sound |
| Assigned task and reproduction         | Public fixture or seed, inning and time, expected result             |
| Outcome                                | Actual result and evidence link, with private data removed           |

Score each row independently. Enter a whole number from 1 to 10 with one observable reason, **Unverified** for missing evidence or **N/A** with a reason for an inapplicable category. Pick two role-specific questions from the table below before starting.

| Category                     | What the reviewer judges                                                   | Score / 10 | Evidence or reason          |
| ---------------------------- | -------------------------------------------------------------------------- | ---------- | --------------------------- |
| Learning and clarity         | Can I tell what is happening and what the choices mean?                    |            |                             |
| Controls and feedback        | Can I act in time and see or hear the outcome once?                        |            |                             |
| Accessibility                | Can I complete the task with my assigned controls and senses?              |            |                             |
| Baseball and game state      | Do the rules, actions, calls, score and records agree?                     |            |                             |
| Presentation                 | Can I follow the decisive moment through the selected medium?              |            |                             |
| Pacing and interruptions     | Is there room to follow each play and transition, including after a break? |            |                             |
| Responsiveness and endurance | Do input, frames, audio and power use hold up for the assigned duration?   |            |                             |
| Reliability and recovery     | Do progress, settings and decisions survive leaving and reopening?         |            |                             |
| Role check A                 |                                                                            |            |                             |
| Role check B                 |                                                                            |            |                             |
| **Overall**                  | Mean of scored categories, rounded to one decimal                          | **— / 10** | **— scored / — applicable** |

- **Simulated review** — Write a brief first-person account of one strength, one specific difficulty and its effect on your game. Identify the most important improvement. Anchor it to the tested moment. If nothing failed, say what remained untested. Never invent a play, a device observation or a quote.
- **Issues and retest** — Record the most serious finding, severity, owner, evidence, proposed regression and retest result on the new revision. Keep prior findings visible.

## Consistent scoring

| Score | Interpretation                                                |
| ----- | ------------------------------------------------------------- |
| 1–2   | Cannot finish or cannot trust the result                      |
| 3–4   | Frequent failures or significant barriers                     |
| 5–6   | Finishes with workarounds or repeated friction                |
| 7–8   | Completes independently with noticeable or minor friction     |
| 9–10  | Clear and reliable. Reserve 10 for a repeat and an edge case. |

Each scored row counts equally. For example, 6, 8 and 9 give 7.7/10, provisional if other applicable checks remain. Exclude N/A and unverified rows from the denominator. Mark incomplete cards provisional. A card with no evidence is unscored. Do not replace a missing score with a zero or a pass.

## Reviewer assignments

Use the [game reviewers](../../.agents/skills/blipit-game-review/references/reviewers.md) where available. Additional perspectives are assignments for QA, not claims that people have participated. One person can take multiple roles on separate cards.

| Role                               | Role check A                                                  | Role check B                                               |
| ---------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- |
| First-time player                  | Find the first game without help                              | Explain a manager choice before selecting it               |
| Returning player                   | Resume the right game among several                           | Recognize updates without losing settings                  |
| Baseball player and animator       | Footwork, equipment and body contact                          | Reactions, release and recovery timing                     |
| Baseball manager                   | Tactics from information available now                        | Eligibility and timely send or hold                        |
| Umpire                             | Tags, force plays and boundaries                              | Pitching changes and inning exceptions                     |
| Official scorer                    | Distinguish hits, errors and earned runs                      | Reconcile box score, substitutions and career totals       |
| MLB viewer and TV director         | Track every throw and receiver                                | Judge camera, graphics and live return                     |
| Radio listener and producer        | Reconstruct a half-inning by ear                              | Understand the score after a break or a late join          |
| Replay and graphics operator       | Check overlays, zoom and timing                               | Prevent spoilers and missed live pitches                   |
| Deaf or hard-of-hearing fan        | Follow the play with sound off                                | Receive manager and interruption notices                   |
| Blind fan                          | Reach and operate controls with a screen reader               | Hear state changes once, in order                          |
| Low-vision player                  | Read controls at 200% text                                    | Follow the ball against the crowd and sky                  |
| Limited-dexterity player           | Use keyboard, switch input or one hand                        | Act and recover focus before a decision expires            |
| Motion-sensitive viewer            | Use reduced motion through cuts and replays                   | Reorient after a replay or transition                      |
| Simulation player and commissioner | Schedule, tiebreaks and roster locks                          | Season rollover and playoff history                        |
| Offline commuter                   | Cold launch without a network                                 | Resume after PiP, a tab change or an interruption          |
| Device performance reviewer        | Measure a phone and 1× Chromebook over two innings            | Retest long sessions, heat and recovery from graphics loss |
| Save and upgrade engineer          | Restore a pending play or decision                            | Check stale writes, storage faults and update rollback     |
| Simulation and replay engineer     | Reproduce identical inputs within a revision                  | Compare watched, skipped and restored outcomes             |
| Privacy reviewer                   | Check consent and event payloads                              | Verify environment boundaries and private-data exclusion   |
| QA engineer                        | Reproduce failure paths and edge cases on supported platforms | Independently retest fixes and check for regressions       |

## Release summary

Show the category scores, each role's overall score and evidence coverage together. For a build-wide score, average completed cards within each assigned role first, then average those role means equally. Round once at the end. Keep human results separate from simulations. Show missing roles and withhold a final overall rating until all assigned roles are complete. Never use an average to clear a blocker. Apply the [game review severity rules](../../.agents/skills/blipit-game-review/SKILL.md) and list failures, including progress loss, incorrect outcomes and inaccessible controls, above the rating.
