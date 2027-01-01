# AGENTS.md — Copilot Coding Agent Instructions

This repository is `gumlark/blipit-legends`. All agent-routing guidance, custom agent descriptions, gotchas, and key file references live in the canonical sources below — this file is intentionally a thin pointer to avoid duplication.

| What you need                                                   | Where to look                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Agent routing (start here)**                                  | [`.github/agents/README.md`](.github/agents/README.md)                                |
| Which kind of test to write, and the rules for it               | [`docs/testing.md`](docs/testing.md)                                                  |
| bmad persistent facts for all agents                            | [`docs/project-context.md`](docs/project-context.md)                                  |
| Code conventions, global rules & critical notes                 | [`.github/copilot-instructions.md`](.github/copilot-instructions.md)                  |
| Gameplay realism (Buck ⚾)                                      | `.agents/skills/bmad-agent-baseball-manager/`                                         |
| Online sources for baseball rules, movement, audio and rates    | [Realism research](.agents/skills/blipit-realism-research/SKILL.md)                   |
| Baseball video, motion, joint physics and independent review    | [Baseball realism skills](docs/baseball-realism-review.md)                            |
| Rapier, the physics engine: how it works, traps, measurements   | [Rapier physics](.agents/skills/blipit-rapier-physics/SKILL.md)                       |
| Game reviewers (TV director, umpire, players, fans, developers) | `.agents/skills/blipit-game-review/references/reviewers.md`                           |
| Planning / baseball rules (John 📋)                             | `.agents/skills/bmad-agent-pm/` + `_bmad/custom/bmad-agent-pm.toml`                   |
| Engineering sign-off / architecture (Winston 🏗️)                | `.agents/skills/bmad-agent-architect/` + `_bmad/custom/bmad-agent-architect.toml`     |
| Story implementation / code review (Amelia 💻)                  | `.agents/skills/bmad-agent-dev/` + `_bmad/custom/bmad-agent-dev.toml`                 |
| UX design / personas (Sally 🎨)                                 | `.agents/skills/bmad-agent-ux-designer/` + `_bmad/custom/bmad-agent-ux-designer.toml` |
| E2E test execution (operational specialist)                     | [`.github/agents/e2e-test-runner.md`](.github/agents/e2e-test-runner.md)              |
| CI workflow (operational specialist)                            | [`.github/agents/ci-workflow.md`](.github/agents/ci-workflow.md)                      |
| Live production QA (operational specialist)                     | [`.github/agents/playwright-prod.md`](.github/agents/playwright-prod.md)              |
| PRD                                                             | [`_bmad-output/planning-artifacts/prd.md`](_bmad-output/planning-artifacts/prd.md)    |
| Baseball rules delta                                            | [`docs/agent/baseball-rules-delta.md`](docs/agent/baseball-rules-delta.md)            |
| PM knowledge map                                                | [`docs/agent/pm-agent-knowledge-map.md`](docs/agent/pm-agent-knowledge-map.md)        |
| Copilot surface notes (PR vs CLI vs cloud-agent)                | [`docs/copilot-bmad-review.md`](docs/copilot-bmad-review.md)                          |

## Small releases

Players get improvements in small steps, often, not in one large release. This holds for every agent, whatever tool it runs in.

- One topic per pull request, small enough to review in one sitting. Split a large story into pieces that each work on their own.
- Keep `master` fit to release at any time. Merge unfinished work only while players can't reach it: behind a switch that is off, or not connected to a screen yet. Say in the pull request what is still hidden, and take the switch out once the work is done.
- As soon as something useful to players is on staging and works there, offer the owner a release. Don't wait for the next piece. Before merging more, look at the notes in `.changes/`: if they fill more than one short screen, a release comes first.
- A batch exists to save checks, not to collect features. Merge it when its first pieces are ready, and leave out what isn't.
- Work that changes how saves are stored gets a release to itself where possible, because an older version can't be put back after it.

Agents offer a release and, when the owner wants it, prepare it. Only the owner decides that it goes live. Nobody is asked again after a release pull request is merged: it goes live once the checks have passed, which takes minutes when only the version and the notes changed since a tested commit. Merge nothing else from the start of Cut release until that merge. So starting Cut release, merging a release pull request, running the Release workflow or moving `production` needs the owner's yes for that very release.

A release is cut from `master` by the "Cut release" workflow on GitHub. Never raise the version in a feature pull request. The few cases for `yarn release` by hand are under "Versioning" in [`CONTRIBUTING.md`](CONTRIBUTING.md#versioning).

## New features come with reports

A feature that players can use ships with the reports that say whether they do. This holds for every agent and every feature, however small.

- Decide first what the owner will want to know: how many open it, how many get something out of it, where they stop, and whether it fails. Two or three reports are usually enough. Look at what [`docs/analytics.md`](docs/analytics.md) lists already, and add a detail to an existing report where that answers it.
- Send totals and fixed words only: never who, never a name, a seed or anything typed. The rules are at the top of that file.
- In the same pull request, list each report in `docs/analytics.md` (3D Broadcast: `docs/broadcast/analytics.md`), test that it is sent, and say in "Testing" which reports the feature has. If it needs none, say why.
- Name the chart that answers the question. Whoever looks after analytics adds it to the dashboard once the release is live and the first reports have arrived.

## Tests

This holds for every agent, so that the checks stay fast.

- Start with a unit test of one unit. Mock what it only uses: 3D, Rapier, whole games, the database, sound, and our own components, hooks, stores and services. Each of those has unit tests of its own. Quick calculations and fixed data stay real. Mocks are typed.
- A test that needs real parts is named `*.integration.test.ts`. Don't use the name to get past the guard. Draw 3D only in browser tests.
- Search for an existing test before you add one. Start from a saved play (`src/test/plays/saved`) instead of filming a whole game.
- Never add a longer wait or a looser limit.
- Break the code once and see the new test fail. All the rules: [`docs/testing.md`](docs/testing.md).

## Drafts and GitHub's checks

GitHub runs a limited number of jobs at once, shared by several repositories.

- Keep a pull request in draft until it is ready to merge. A draft runs lint, all unit tests, types and the build, but no integration tests at all, and no browser tests. So first run the integration tests your change can affect (`node scripts/integration-tests.mjs 1/1 --changed=origin/master`), browser tests and screenshots locally.
- A small piece that is meant for a batch (looks, screens, sounds, documents) points at the batch's branch from the start, so it has no round of its own. Test it locally and have it reviewed all the same.
- A change to the engine, saves, privacy or the service worker points at `master` and gets a full round of its own before it joins a batch. A fault there has to be easy to pin down.
- When a pull request joins a batch with others, turn it back into a draft. The batch runs every check. In its last round, start "3D Browser Tests" by hand on its branch as well, and merge once they have passed.
- Details: `docs/e2e-testing.md`, under "CI".

---

## Copilot Surface Notes

### Where real BMAD skills can execute

| Surface                                | Real BMAD skill execution?         | Notes                                                                                                                |
| -------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Copilot cloud agent** (coding agent) | ✅ Yes                             | Skills in `.agents/skills/` are available via the `skill` tool                                                       |
| **Copilot CLI**                        | ✅ Yes (when configured)           | Requires `COPILOT_CLI_PAT` secret with Copilot access                                                                |
| **Native GitHub PR review**            | ❌ No — instruction emulation only | Reads `.github/copilot-instructions.md` and `.github/instructions/bmad-review.instructions.md`; `EnableSkills=false` |

### Native GitHub PR review

Native GitHub pull-request code review does **not** reliably execute BMAD skills. It relies on:

- `.github/copilot-instructions.md` (BMAD emulation section at the top)
- `.github/instructions/bmad-review.instructions.md`

If reviewer logs show only `custom-instructions.json` and `EnableSkills=false`, that is **instruction emulation** — not real BMAD skill execution. Do not claim `bmad-code-review` or `bmad-party-mode` were invoked.

### Real BMAD skill directories

Both `bmad-code-review` and `bmad-party-mode` exist as real skill directories with `SKILL.md` files under `.agents/skills/`. These are consumed by Copilot cloud agent and Copilot CLI — not by native GitHub PR review.

The Game Dev Studio skills (`gds-*`) are installed next to them. `gds-code-review` is the same review as `bmad-code-review` with game wording, so run one of them, not both. `blipit-game-review` is this repo's own skill: it plays the game and judges it, which no code review does.

See [`docs/copilot-bmad-review.md`](docs/copilot-bmad-review.md) for log evidence that distinguishes real skill execution from instruction emulation.
