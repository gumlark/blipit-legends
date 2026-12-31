import { sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { filmPlays } from "./filmPlays.testHelper";

const kindOf = (event: PlayEvent): string => {
  if (event.kind === "steal") return `steal ${event.moves.map(({ to }) => to).join()}`;
  if (event.kind !== "pitch") return event.kind;
  const how = event.outcome === "in_play" ? event.result : event.outcome;
  return `${how}${event.endsHalf ? " ends the half" : ""}`;
};

it("never lets a bat or the ball appear or vanish in the plays of two games", async () => {
  const problems: string[] = [];
  const seen = new Set<string>();
  let bats = 0;
  for (const seed of [11, 42]) {
    await takeTurn();
    const { events } = playGame(seed);
    // The first play of each kind, and the pitch after it, where things are handed on.
    const picked = new Set<number>();
    events.forEach((event, i) => {
      if (seen.has(kindOf(event))) return;
      seen.add(kindOf(event));
      picked.add(i).add(i + 1);
    });
    for (const script of filmPlays(events, (_, i) => picked.has(i))) {
      const note = (text: string, t: number) =>
        problems.push(`${seed}#${script.event.seq} ${text} at ${t.toFixed(2)}`);
      // Looked at only where either can change hands: a new flight or holder, a new movement.
      const balls = script.ball.flatMap(({ t0 }) => [t0 - 1e-4, t0, t0 + 0.05]);
      for (const t of [...balls, script.duration])
        if (t >= 0 && !sampleBall(script, t)) note("no ball", t);
      const batter = script.actors.find((a) => a.role === "batter");
      if (!batter) continue;
      const [from, to] = batter.visible;
      const changes = [from, batter.equipment.batUntil ?? from, ...batter.segments.map((s) => s.t0)]
        .flatMap((t) => [t - 0.01, t, t + 0.1])
        .filter((t) => t >= Math.max(0, from) && t <= to && t < script.duration)
        .sort((a, b) => a - b);
      let hadBat = true;
      for (const t of changes) {
        const { hasBat, pose } = sampleActor(batter, t);
        if (hasBat) bats += 1;
        if (hasBat && !pose.batDir) note("empty hands", t);
        if (hasBat && !hadBat) note("bat from nowhere", t);
        hadBat = hasBat;
      }
    }
  }
  expect(seen.size).toBeGreaterThan(20);
  expect(bats).toBeGreaterThan(100);
  expect(problems.slice(0, 12)).toEqual([]);
}, 120_000);
