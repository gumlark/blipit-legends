# Baseball realism review

## Evidence

The reference build is Legends master `40d6f30aa`. This engineering self-check includes the [motion review](realism-motion.md) and [simulation review](realism-simulation.md). The source footage was used for observation only.

[MLB's full 2024 World Series Game 1 on YouTube](https://www.youtube.com/watch?v=gMm3EODDb6w) and its [walk-off highlight](https://www.youtube.com/watch?v=jrDacPNWBGA) identify the play. The timecodes below refer to the [90-second MLB.com cut](https://www.mlb.com/video/freddie-freeman-hits-a-grand-slam-1-to-right-field-chris-taylor-scores-to). The available Chrome connection did not expose YouTube playback. Reviewed the first 17 seconds of MLB's clip with video and sound, including a closer look from 4.25 to 5.75 seconds. The slate accounts for the initial delay.

| Time        | Observed                                                                                                                                          | Legends comparison                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 3.33–5.25 s | The centre-field camera holds the pitcher, hitter and catcher together through release and contact. The stride is planted before the high finish. | Check pitch timing relative to contact, allowing different deliveries. In review-1, event 3 the centre-field view starts at 6.7 s and stays through the 10.9 s result.               |
| 5.25–8.33 s | A sharp crack precedes the crowd surge. The hitter and pitcher turn to watch. The camera changes to right field.                                  | Keep the plate view through contact and allow the audience to see the ball before the result. The stadium sound mix and voice transition in Legends need a real-time listening pass. |
| 10–15 s     | The crowd fills the view, then the runner rounds first. Crowd sound carries between calls.                                                        | Keep play, reaction and runner shots distinct. One exceptional walk-off cannot establish how often to use them.                                                                      |

## A chased fly that looks like a short hop

The booth can say “He's really moving!” on a chase whether the ball lands or stays up. We do not have the original user's game. The following are analogous plays. A scan of 110 games through `startNewEngineGame` found 1,382 outfield catches. Three came within 5.5 cm of the ground in the original picture. No airborne outfield catch in this sample was delayed by the animation's grounder adjustment.

| Seed | Event | Outs before | Fielder | Catch after contact | Projected landing | Engine clearance |
| ---- | ----- | ----------- | ------- | ------------------- | ----------------- | ---------------- |
| 10   | 69    | 1           | LF      | 3.40 s              | 3.41 s            | 3 mm             |
| 40   | 63    | 2           | LF      | 4.10 s              | 4.11 s            | 51 mm            |
| 73   | 166   | 2           | CF      | 4.30 s              | 4.31 s            | 24 mm            |

The engine integrates the batted path at 100 Hz and evaluates the live play at 50 Hz. In its path a height of zero is ground contact. The scene needs the height of the centre of a ball with a 36.8 mm radius. Previously the renderer clamped the recorded value to that radius, which put two catches directly against the turf. Convert the clearance to centre height and end the flight at the recorded catch tick. A real short hop still has a point at zero clearance followed by a rebound. The test checks the glove handoff and the continuation of the unfielded path.

From `packages/broadcast` run `yarn vitest run src/timeline/outfieldContact.test.ts src/regressions/firstBase.test.ts src/timeline/catches.test.ts src/timeline/foulBall.test.ts src/timeline/battedBall.test.ts --maxWorkers=1`. All three clearance regressions failed before the conversion. All 30 tests passed afterwards. These are timing and geometry assertions. A 3 mm gap cannot be resolved in every wide camera view.

## Remaining evaluation

A phone-sized 3D session at normal speed reached inning one and one decision before the software rendering run was stopped for resource use. The motion review uses controlled camera times. No physical phone frame rate, complete managed 3D game, full day and night broadcast, crowd variety, equipment fit across every build or exact user replay was verified. Keep those checks separate from statistical calibration. A replacement collision library still needs to reproduce the same agreed contacts across browsers, headless simulation and save recovery.
