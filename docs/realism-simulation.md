# Baseball simulation review

This covers the engine portion of a Game review on `40d6f30aa`, the base of `feature/baseball-realism`. **The scoring correction is a self-check.** I played one seeded game through the engine before inspecting the implementation, then ran 1,500 computer-managed games. I did not judge motion, commentary, browser timing, the Manager Mode interface or saved leagues here.

## Holds survive a later loss

**Medium, already present, high confidence.** In generated seed 1 the home manager called on `home-R4-2` with a 4–3 lead to start the fifth. He walked the first hitter, then recorded outs on pitches 156, 163 and 166. He handed off the same one-run lead. `home-R2-2` also left ahead. `home-R3-2` blew the lead in the seventh. At event 2,119, after pitch 384, the visitors won 13–9 in 11 innings. Both earlier relievers had no decision.

| [MLB hold definition](https://www.mlb.com/glossary/standard-stats/hold)                          | Legends                                                                                                                             |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Enter in a save situation, get an out and hand off a lead. A later loss does not erase the hold. | The game book and league stats both required the team to win. They now credit both eligible relievers in this situation.            |
| The lead can exceed three runs if the tying run is on base, batting or on deck.                  | With a four-run lead, two runners aboard qualify and one does not. The next reliever can lose on a walk-off without getting an out. |
| An inherited runner can leave a pitcher with both a loss and a hold.                             | The book displays one decision, with the loss taking priority. League stats count holds separately.                                 |

The [game scorer](../packages/engine/src/book/index.ts) and [league calculator](../packages/league/src/stats/saveHoldBS.ts) now distinguish preserving a lead from finishing a win. The [league stat rows](../packages/league/src/stats/pitcherGameStats.ts) still suppress holds for ties. Saved records were not rewritten. No draw, play event, standings calculation or storage format changed.

The regression failed first in the generated game and in two league examples. After the change I replayed generated seeds 1–100. The only differences were 12 previously empty decisions becoming holds in seeds 1, 30, 35, 39, 43, 87, 93 and 95. The serialized game, events and book with only pitcher decisions removed produced the same SHA-256 digest before and after (`d4099d09337af2aa97e74f34e2b4bf81e5bcb07f61d40b5316e52f0d3ac892e6`).

## How the games compare

The control game, `playGame(testSetup(42))`, ended 6–1 in 294 pitches. Both sides stole second in the first. With the bases loaded in the top of the fifth a walk, hit batter and walk forced home three runs on pitches 160, 164 and 171. That unusual sequence alone is weak evidence for changing the odds. The main sample had four instances of three consecutive bases-loaded walks or hit batters scoring runs. MLB had five.

The main sample used `TEAM_KINDS.generated`, seeds 1–1,500, default strategies, nine innings, the extra-inning runner, no held seats and no tracks. It yielded 114,981 plate appearances and 442,532 pitches. These are generated engine rosters, with opponents of similar strength and no previous workload. They are separate from the league adapter's scheduled games.

**The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".**

MLB figures below come from the [2026 play file](https://www.retrosheet.org/downloads/plays/2026plays.zip) and [column guide](https://www.retrosheet.org/downloads/plays.html), limited to `gametype=regular`. Those 2,429 games produced 183,849 plate appearances. Pitches use the file's `nump` field. Contact quality uses the 2026 MLB row on [Baseball Savant](https://baseballsavant.mlb.com/league?season=2026&view=statcast).

| Measure                                           |               Legends |              MLB 2026 |
| ------------------------------------------------- | --------------------: | --------------------: |
| Runs per team game                                |                  4.44 |                  4.48 |
| Average                                           |                  .245 |                  .244 |
| Pitches per plate appearance                      |                  3.85 |                  3.89 |
| Strikeouts / walks per 100 plate appearances      |            22.8 / 8.7 |            22.1 / 8.9 |
| Doubles / triples / homers per team game          |   1.80 / 0.095 / 1.18 |   1.54 / 0.138 / 1.15 |
| Average exit speed, mph                           |                  87.8 |                  88.8 |
| Batted balls at least 95 mph                      |                 34.6% |                 38.6% |
| Successful steals of second or third              |                 77.2% |                 77.3% |
| First to third or home on a single, second open   |   846 / 3,551 (23.8%) | 1,894 / 6,082 (31.1%) |
| Second to home on a single, third open            | 1,314 / 2,705 (48.6%) | 2,293 / 3,779 (60.7%) |
| Wild pitches / passed balls per team game         |         0.403 / 0.048 |         0.293 / 0.050 |
| Sacrifice bunts / intentional walks per team game |         0.058 / 0.068 |         0.140 / 0.112 |
| Starter pitches / innings per start               |           87.3 / 5.26 |           83.2 / 5.05 |
| Total pitchers per team game                      |                  4.26 |                  4.28 |
| One-run games / games decided by five or more     |         31.1% / 20.9% |         27.5% / 28.6% |
| Shutouts / extra innings                          |          9.4% / 11.8% |          12.4% / 8.6% |

For singles, count every eligible play and compare the identity of the runner before the play to third base or the scoring runners afterward. The MLB fields are `br1_pre`, `br2_pre`, `br3_pre`, `br3_post`, `run1` and `run2`. The engine contact sample uses the 75,286 completed turns with a launch and absolute spray angle at most 45 degrees, including bunts. Statcast's tracked batted balls use a different inclusion rule. Treat contact comparisons as approximate.

## Follow-up by impact

- **Medium, high confidence in the gap.** Runners advanced less often on singles. Split the sample by outs, fielder and runner speed before adjusting [runnerBrain and daylight](../packages/engine/src/brains/run.ts). Check throws home, tags, scoring and extra-base hits together. The same sample had too many doubles and fewer wide margins. Similar team strengths could help explain the margins.
- **Medium, high confidence in the count.** Managers called 263 bunts and used 1,677 pinch hitters. No pinch hitter bunted in the same plate appearance. The computer always orders a take at 3–0 and protection at 0–2. Check the [manager's](../packages/engine/src/brains/manager.ts) limited opportunities for bunts and intentional walks against comparable situations before expanding them.
- **Medium, documented rule difference.** In 42 cases a reliever entered and was replaced in the same half after fewer than three hitters. In seed 74, top eight, `home-R5-75` entered after pitch 230, allowed a double and a home run, then left at pitch 240 without an out. This is a lower bound because it excludes appearances spanning innings. See the [MLB minimum](https://www.mlb.com/glossary/rules/three-batter-minimum) and the [known rules differences](agent/baseball-rules-delta.md). Any change must cover human and computer moves together.
- **Low, medium confidence in the cause.** Compare low pitch locations, [catcher handling](../packages/engine/src/physics/pitch.ts) and [the wild pitch classification](../packages/engine/src/steps/pitch.ts) before changing loose-ball rates. Passed balls already track closely.

Across all 1,500 games, `problemsIn` reported no errors. No play stopped at the time limit, exceeded three outs, or credited a run on a third-out force. The checks also found no missing or duplicated participants after nonterminal plays. The results do not rule out rare cases or prove optimal tactics. No probabilities were adjusted.

## Regression checks

The checks passed on the local correction against `40d6f30aa`. These PowerShell commands reproduce the 25 game tests, 73 league stat tests, 13 app adapter tests and two synthetic league checks using one worker. The whole-game suite includes scripted manager decisions, save and reopen, pitch-by-pitch equivalence and tracked plays.

```powershell
yarn workspace @blipit/engine test --maxWorkers=1 --no-cache src/testing/games.integration.test.ts
yarn workspace @blipit/league test --maxWorkers=1 --no-cache src/stats
yarn vitest run --maxWorkers=1 --no-cache src/features/gameplay/engineAdapter/wholeGames.integration.test.ts src/features/gameplay/engineAdapter/headless.integration.test.ts src/test/safetyNet/recordedLeagues.integration.test.ts
```

The intentional hold rule change required regenerating [the synthetic league hashes](../src/test/safetyNet/recordedLeagues.txt). I compared all 200 rows. Only `stats=` changed in 66 of them. Teams, schedules, rest, standings and the full example league stayed identical. These examples generate fictional pitching logs, so the count differs from the replayed games above. Both packages passed TypeScript checks. The changed sources passed ESLint and Prettier.

## Reproduce the baserunning counts

From the repository root, use a workspace install and run this sample in a TypeScript script with `yarn tsx`. The game seeds below are numeric engine inputs. Entering the same text into an exhibition with different clubs will give different games.

```ts
import { playGame, problemsIn, TEAM_KINDS, testSetup } from "@blipit/engine/testing";

const sample = (seed: number) => playGame(testSetup(seed, { spread: TEAM_KINDS.generated }));
console.log(sample(1).book.teams[1].pitchers);
let first = 0,
  third = 0,
  second = 0,
  home = 0;
for (let seed = 1; seed <= 1500; seed++) {
  const { book, game, closed } = sample(seed);
  if (problemsIn(game, book).length) throw Error(String(seed));
  for (const half of closed) {
    let bases: (string | null)[] = [];
    for (const event of half.events) {
      if (event.type === "halfStart") bases = [null, event.runnerOnSecond, null];
      if (event.type !== "playOver") continue;
      const [one, two, three] = bases;
      const { batter, runs } = event.ruling;
      bases = event.ruling.bases.map((runner) => runner?.id ?? null);
      if (batter !== "single") continue;
      if (one && !two) {
        first++;
        if (bases[2] === one || runs.some((run) => run.id === one)) third++;
      }
      if (two && !three) {
        second++;
        if (runs.some((run) => run.id === two)) home++;
      }
    }
  }
}
console.log({ first, third, second, home });
```
