import type { EventOf, Game, PlayerId } from "../contract";
import { jumpOff, onPath } from "../physics";
import { legSpeed, primaryLead, runningOf, runningTime } from "./play";
import { dice } from "./work";

export interface RunnerBreak {
  runner: PlayerId;
  from: 1 | 2 | 3;
  /** Runner centre in field metres. Zero is contact or plate arrival on a take or miss. */
  samples: [secondsFromContact: number, x: number, z: number][];
  /** Terminal velocity in metres per second. */
  velocity: [vx: number, vz: number];
  source: "tracked" | "projected";
}

/** Reuse the same pitch-keyed inputs as startPlay. A dead ball can end a
 * committed attempt without ever creating a live track. */
export const runnerBreakFor = (
  game: Game,
  going: EventOf<"going">,
  flight: number,
  physical: boolean,
  over: EventOf<"playOver">,
): RunnerBreak | undefined => {
  const { now, setup } = game;
  const { runner, pitchNo } = going;
  const { track } = over;
  // Never fill a hole in live evidence with a projected dead-ball break.
  if (!track && (track !== null || over.launch || over.steal || over.away || over.fieldedBy))
    return;
  if (
    !setup.tracks ||
    game.phase.at !== "set" ||
    pitchNo !== now.pitchNo ||
    over.pitchNo !== pitchNo ||
    runner !== now.going ||
    // Even a 2 s pitch and the earliest legal input to the jump model
    // fit in 3.5 s. Reject corrupt times before creating any samples.
    !(flight > 0 && flight <= 2)
  )
    return;
  const from = going.to === 2 ? 1 : going.to === 3 ? 2 : null;
  if (!from || now.bases[from - 1]?.id !== runner) return;
  const roll = dice(game);
  const speed = legSpeed(game, runner, physical, roll);
  const time = runningTime(flight, runner, roll);
  const lead = primaryLead(from, runningOf(game).lead);
  const { ran, pace } = jumpOff(time, speed);
  if (!(ran > 0)) return;
  const [x, z] = onPath(lead + ran);
  if (track) {
    const i = 2 * track.who.indexOf(runner);
    if (
      track.from !== 0 ||
      i < 0 ||
      track.rows[0]?.[i] !== Math.round(x * 100) ||
      track.rows[0]?.[i + 1] !== Math.round(z * 100)
    )
      return;
  }
  const [x0, z0] = onPath(lead);
  const samples: RunnerBreak["samples"] = [[-time, x0, z0]];
  // Split at release so both ends and the release itself are exact.
  for (const end of [-flight, 0]) {
    const start = samples[samples.length - 1]![0];
    const count = Math.ceil((end - start) / 0.04);
    for (let i = 1; i <= count; i++) {
      const t = i === count ? end : start + ((end - start) * i) / count;
      samples.push([t, ...onPath(lead + jumpOff(time + t, speed).ran)]);
    }
  }
  return {
    runner,
    from,
    samples,
    velocity: [((x - x0) * pace) / ran, ((z - z0) * pace) / ran],
    source: track ? "tracked" : "projected",
  };
};
