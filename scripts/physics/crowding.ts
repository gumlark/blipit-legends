/**
 * Who stands in the same place as somebody else, and how two people come together.
 * From the Legends root: yarn tsx scripts/physics/crowding.ts 10 3001
 * Arguments are games and first seed. It looks at every tick of every play.
 */
import { advance, createGame, keepUp, startRunning } from "@blipit/engine";
import { TEAM_KINDS, testSetup } from "@blipit/engine/testing";
import { log } from "node:console";

import { BAG_AT, onPath, slidePoint, TICKS } from "../../packages/engine/src/physics";
import { loadGamePhysics } from "../../src/features/gameplay/engineAdapter/physics";

/** Metres between the middles of two people who touch. */
const TOUCHING = 0.44;
const [games = 10, first = 3001] = process.argv.slice(2).map(Number);
const main = async () => {
  const physics = await loadGamePhysics();
  type One = { id: string; who: string; x: number; z: number; pace: number; slides: boolean };
  const kinds = new Map<
    string,
    { pairs: number; ticks: number; deepest: number; closing: number[]; samples: string[] }
  >();
  let plays = 0;
  for (let n = 0; n < games; n++) {
    const seed = first + n;
    let running = startRunning(createGame(testSetup(seed, { spread: TEAM_KINDS.generated })));
    let meets = new Map<
      string,
      { kind: string; ticks: number; least: number; closing: number; from: number }
    >();
    let last = new Map<string, One>();
    let index = 0;
    const close = () => {
      for (const [pair, m] of meets) {
        const k = kinds.get(m.kind) ?? { pairs: 0, ticks: 0, deepest: 0, closing: [], samples: [] };
        k.pairs++;
        k.ticks += m.ticks;
        k.deepest = Math.max(k.deepest, TOUCHING - m.least);
        k.closing.push(m.closing);
        if (k.samples.length < 5)
          k.samples.push(
            `${seed}:${index}@${m.from} ${pair} ${m.ticks}t ${m.closing.toFixed(1)}m/s`,
          );
        kinds.set(m.kind, k);
      }
      meets = new Map();
      last = new Map();
    };
    while (running.game.phase.at !== "final") {
      const step = advance(running.game, { until: "tick", physics });
      running = keepUp(running, step);
      const { phase } = running.game;
      const play = phase.at === "live" ? phase.play : undefined;
      if (!play || play.tick === 0) {
        if (last.size) close();
        if (play) {
          plays++;
          index++;
        }
        if (!play) continue;
      }
      const people: One[] = [
        ...play.fielders.map((f) => ({
          id: f.id,
          who: `F`,
          x: f.x,
          z: f.z,
          pace: Math.hypot(f.vx, f.vz),
          slides: !!f.skid || !!f.lunge,
        })),
        ...play.runners
          .filter((r) => r.done === null)
          .map((r) => {
            const [x, z] = r.slide ? slidePoint(r.slide) : onPath(r.along);
            return { id: r.id, who: `R`, x, z, pace: Math.abs(r.pace), slides: !!r.slide };
          }),
      ];
      for (let i = 0; i < people.length; i++)
        for (let j = i + 1; j < people.length; j++) {
          const [a, b] = [people[i]!, people[j]!];
          const far = Math.hypot(a.x - b.x, a.z - b.z);
          if (far >= TOUCHING) continue;
          const pair = `${a.id}/${b.id}`;
          const [a0, b0] = [last.get(a.id), last.get(b.id)];
          const v =
            a0 && b0 ? Math.hypot(a.x - a0.x - b.x + b0.x, a.z - a0.z - b.z + b0.z) * TICKS : 0;
          const known = meets.get(pair);
          if (known) {
            known.ticks++;
            known.least = Math.min(known.least, far);
            continue;
          }
          const bag = Object.entries(BAG_AT).find(
            ([, at]) => Math.hypot(at[0] - b.x, at[1] - b.z) < 1.2,
          )?.[0];
          const state = (p: One) => (p.slides ? "down" : p.pace > 1 ? "runs" : "stands");
          const kind = `${a.who}${b.who} ${bag ? `bag${bag}` : "open"} ${state(a)}/${state(b)}`;
          meets.set(pair, { kind, ticks: 1, least: far, closing: v, from: play.tick });
        }
      last = new Map(people.map((p) => [p.id, p]));
    }
    close();
  }
  log(`${games} games, ${plays} plays`);
  for (const [kind, k] of [...kinds].sort((a, b) => b[1].pairs - a[1].pairs)) {
    const c = k.closing.sort((a, b) => a - b);
    log(
      `${kind}: ${(k.pairs / games).toFixed(2)} a game, ${(k.ticks / k.pairs / TICKS).toFixed(2)} s each, deepest ${(k.deepest * 100).toFixed(0)} cm, closing ${c[c.length >> 1]!.toFixed(1)} m/s (most ${c.at(-1)!.toFixed(1)})`,
    );
    log(`    ${k.samples.join("; ")}`);
  }
};
void main();
