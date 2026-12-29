import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { fenceDistance } from "@blipit/scene3d/field/geometry";
import { handPoint, sampleRoot, turnBy } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { stageAfter } from "../timeline/stage";
import { type Touch, touchesIn } from "./touching.testHelper";

const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
/** Every so many plays of a game are looked at, besides its home runs and its last play. */
const EVERY = 25;

/**
 * Naftali: "I just want to make sure we don't have the clipping and things that shouldn't happen in
 * the live 3d picture". Whole games as users see them, with everybody in the picture.
 */
const touches: Touch[] = [];
let parties = 0;
/** Outfielders nearer to the fence than an arm at their side, and how many got close to it. */
const againstFence: string[] = [];
let atFence = 0;
const whipsRound: string[] = [];
const doublesBack: string[] = [];

/** Metres in front of the fence, less than nothing behind it. */
const toFence = ([x, z]: GroundPoint): number => {
  const angle = Math.atan2(x, -z);
  return Math.abs(angle) < Math.PI / 4 ? fenceDistance(angle) - Math.hypot(x, z) : Infinity;
};

const besideHand: string[] = [];
const oneSpot: string[] = [];

const watchFence = ({ actors, event, duration, ball }: PlayScript): void => {
  const out = actors.filter(({ role }) => /^[LCR]F$/.test(role));
  for (const track of out) {
    for (const [i, leg] of ball.entries()) {
      const before = ball[i - 1];
      if (leg.kind !== "flight" || before?.kind !== "held" || before.by !== track.role) continue;
      const off = Math.min(
        ...(["glove", "throwing"] as const).map((hand) =>
          Math.hypot(...handPoint(track, leg.t0, hand).map((v, n) => v - leg.from[n])),
        ),
      );
      if (off > 0.15) besideHand.push(`#${event.seq} ${track.role}: ${off.toFixed(2)} m`);
      const next = ball[i + 1];
      if (next?.kind !== "flight") continue;
      // And it doesn't make up for that in its first moments.
      const [begins, goesOn] = [leg, next].map(
        ({ from, to, t0, t1 }) => Math.hypot(to[0] - from[0], to[2] - from[2]) / (t1 - t0),
      );
      if (Math.abs(begins - goesOn) > 4 && leg.t1 - leg.t0 < 0.1)
        besideHand.push(
          `#${event.seq} ${track.role}: ${begins.toFixed(1)}, ${goesOn.toFixed(1)} m/s`,
        );
    }
    for (const mate of out) {
      if (mate.role <= track.role) continue;
      const [a, b] = [track, mate].map((one) => sampleRoot(one, duration - 0.1).at);
      const apart = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (apart < 0.8)
        oneSpot.push(`#${event.seq} ${track.role}+${mate.role}: ${apart.toFixed(2)} m`);
    }
  }
  for (const { role, path } of actors) {
    if (!/^[LCR]F$/.test(role)) continue;
    const near = path.filter(({ t }) => t < duration).map(({ at }) => toFence(at));
    const nearest = Math.min(...near);
    if (nearest < 3) atFence += 1;
    if (nearest < 0.6) againstFence.push(`#${event.seq} ${role}: ${nearest.toFixed(2)} m`);
  }
};

const watchTurns = ({ actors, event, duration, revealAt }: PlayScript): void => {
  for (const track of actors) {
    if (track.team === null || /^(bench|pen)_/.test(track.role)) continue;
    const until = Math.min(duration, track.visible[1]);
    let last = sampleRoot(track, Math.max(revealAt, track.visible[0])).yaw;
    let turned = -1;
    for (let t = Math.max(revealAt, track.visible[0]) + 1 / 30; t < until; t += 1 / 30) {
      const { yaw } = sampleRoot(track, t);
      const by = Math.abs(turnBy(0, yaw - last, 1)) * (180 / Math.PI);
      // Back the way he came within a moment, and both at a walk or faster. The pitcher does go
      // to his catcher and back.
      const [a, b, c] = [t - 0.3, t, t + 0.3].map((at) => sampleRoot(track, at).at);
      const [x, z, u, v] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
      const paces = Math.hypot(x, z) * Math.hypot(u, v);
      if (
        track.role.startsWith("mate_") &&
        t > turned + 1 &&
        t - 0.3 > revealAt &&
        paces > 0.09 &&
        x * u + z * v < -0.5 * paces
      ) {
        doublesBack.push(`#${event.seq} ${track.role} at ${t.toFixed(1)}`);
        turned = t;
      }
      if (by > 25)
        whipsRound.push(`#${event.seq} ${track.role} at ${t.toFixed(1)}: ${by.toFixed(0)}°`);
      last = yaw;
    }
  }
};

beforeAll(async () => {
  const engine = await loadGameEngine();
  // The sixth game ends with a hit that brings the whole team out.
  for (const seed of [6, 37].map((n) => n + OTHER_GAMES)) {
    const game = startEngineGame(seed, {}, engine);
    const all: PlayEvent[] = [];
    while (!game.view().gameOver) {
      game.pitch();
      all.push(...game.events().filter(({ seq }) => seq > (all.at(-1)?.seq ?? 0)));
    }
    for (const [i, event] of all.entries()) {
      const party =
        ("result" in event && event.result === "homerun") ||
        ("endsGame" in event && event.endsGame === true);
      if (i === 0) continue;
      const look = { pacing: "realistic", movement: currentMovement } as const;
      if ("outcome" in event && event.outcome === "in_play")
        // With the warm-ups of a new half inning in it, which move people about before the pitch.
        watchFence(
          buildPlayScript(event, {
            stage: stageAfter(buildPlayScript(all[i - 1], { stage: null, ...look })),
            ...look,
          }),
        );
      if (!party && i % EVERY !== 0) continue;
      await takeTurn();
      const stage = stageAfter(buildPlayScript(all[i - 1], { stage: null, ...look }));
      const script = buildPlayScript(event, { stage, ...look });
      touches.push(...touchesIn(script, 1 / 10));
      if (!party) continue;
      parties += 1;
      watchTurns(script);
    }
  }
}, 300_000);

const told = (some: Touch[]): string[] =>
  some.map(
    ({ seq, at, who, motions, deepest, seconds }) =>
      `#${seq} at ${at.toFixed(1)}: ${who}, ${motions}, ${(deepest * 100).toFixed(0)} cm for ${seconds.toFixed(1)} s`,
  );
const sum = (some: Touch[]): number => some.reduce((all, { seconds }) => all + seconds, 0);

it("nobody runs into the outfield fence, not even after a home run", () => {
  expect(parties).toBeGreaterThan(3);
  expect(told(touches.filter(({ kind }) => kind === "fence"))).toEqual([]);
});

it("outfielders stop in front of the fence when they go after a ball", () => {
  expect(atFence).toBeGreaterThan(3);
  expect(againstFence).toEqual([]);
});

it("the ball leaves an outfielder's hand near the fence, not the air beside him", () => {
  expect(besideHand).toEqual([]);
});

it("two outfielders after the same ball don't end up in each other", () => {
  expect(oneSpot).toEqual([]);
});

it("nobody walks to and fro in the handshakes after a win", () => {
  expect(doublesBack).toEqual([]);
});

it("nobody whips round while making room for the others", () => {
  expect(whipsRound).toEqual([]);
});

it("nobody's foot sinks into a base or into the ground", () => {
  const sunk = touches.filter(({ kind }) => kind === "base" || kind === "ground");
  expect(told(sunk.filter(({ motions }) => motions.endsWith("foot")))).toEqual([]);
});

it("neighbors on a bench don't sit with their arms in each other", () => {
  const sitting = touches.filter(({ motions }) => /^sit_\w+\+sit_/.test(motions));
  expect(told(sitting.filter(({ seconds, deepest }) => seconds > 1 && deepest > 0.05))).toEqual([]);
});

it("teammates celebrate round each other, not through each other", () => {
  // Arms may brush; a body that goes through another one shows.
  const through = touches.filter(
    ({ kind, who, motions, deepest }) =>
      kind === "people" && /mate/.test(who) && /hips|trunk|thigh/.test(motions) && deepest > 0.05,
  );
  expect(sum(through), told(through).join("\n")).toBeLessThan(2);
});
