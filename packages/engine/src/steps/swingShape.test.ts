import { describe, expect, it } from "vitest";

import {
  advance,
  type BatPhysics,
  createGame,
  type Game,
  openSaved,
  saveGame,
  startRunning,
  type SwingAnswer,
} from "../index";
import { testSetup } from "../testing/teams";
import { batterNow, batting } from "./work";

const misses: BatPhysics = { sweepSphereCapsule: () => ({ status: "miss" }) };
const FULL = { swing: true, at: 0.4, aim: { x: 0, y: 0 } } as const;

const atBat = (): Game => {
  const game = createGame(testSetup(45));
  const seat = { side: batting(game), role: "player", id: batterNow(game).id } as const;
  return advance(game, { orders: [{ do: "takeSeat", seat }], until: "phase" }).game;
};
/** Up to the question whether to swing, and then the answer. */
const answered = (value: unknown, physics: BatPhysics = misses) => {
  let game = atBat();
  while (game.open?.kind !== "swing") game = advance(game, { until: "phase", physics }).game;
  const answer = { question: game.open.id, by: "person", value } as never;
  return advance(game, { answer, until: "pitch", physics });
};
const swingOf = (value: SwingAnswer) => {
  const swing = answered(value).events.find((event) => event.type === "swing");
  if (swing?.type !== "swing") throw new Error("Nobody swung");
  return swing;
};

describe("a swing that somebody shaped", () => {
  it("records the bat, however far off the swing was, and never moves its time", () => {
    for (const at of [0.2, 0.4, 0.9])
      for (const loft of [-10, 0, 5]) {
        const { answer, bat } = swingOf({ ...FULL, at, shape: { loft } });
        expect(answer).toEqual({ ...FULL, at, shape: { loft } });
        const { direction, pivot, angularVelocity } = bat!;
        expect([...direction, ...pivot, ...angularVelocity].every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...direction)).toBeCloseTo(1, 3);
      }
  });

  it("climbs by as many degrees as asked, and turns as fast", () => {
    /** How steeply the barrel climbs is how far its axis leans. */
    const bats = [-10, 0, 5].map((loft) => swingOf({ ...FULL, shape: { loft } }).bat!);
    const [chop, level, uppercut] = bats.map(
      ({ direction: [a, b, c], angularVelocity: [x, y, z] }) => {
        const forward = [y * c - z * b, z * a - x * c, x * b - y * a] as const;
        return { climb: (Math.asin(forward[1] / Math.hypot(...forward)) * 180) / Math.PI, rate: Math.hypot(x, y, z) }; // prettier-ignore
      },
    );
    expect(uppercut!.climb - level!.climb).toBeGreaterThan(4);
    expect(level!.climb - chop!.climb).toBeGreaterThan(8);
    expect(chop!.rate).toBeCloseTo(level!.rate, 2);
    expect(uppercut!.rate).toBeCloseTo(level!.rate, 2);
  });

  it("is the usual swing at zero, and says nothing about the bat without a shape", () => {
    const seen: unknown[][] = [[], []];
    const [plain, zero] = [FULL, { ...FULL, shape: { loft: 0 } }].map((value, i) =>
      answered(value, {
        sweepSphereCapsule: (query) => {
          seen[i]!.push(query);
          return { status: "miss" };
        },
      }),
    );
    expect(seen[0]!.length).toBeGreaterThan(0);
    expect(seen[1]).toEqual(seen[0]);
    expect(swingOf(FULL).answer).toEqual(FULL);
    expect(swingOf(FULL)).not.toHaveProperty("bat");
    const others = ({ events }: typeof plain & object) =>
      events.filter(({ type }) => type !== "swing" && type !== "decided");
    expect(others(zero!)).toEqual(others(plain!));
  });

  it("keeps hundredths of a degree", () => {
    const { answer } = swingOf({ ...FULL, shape: { loft: 3.14159 } });
    expect(answer).toHaveProperty("shape.loft", 3.14);
  });

  it.each([null, {}, 5, { loft: 6 }, { loft: -11 }, { loft: NaN }, { loft: "5" }])(
    "refuses %j",
    (shape) => {
      const { events } = answered({ ...FULL, shape });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ type: "refused", reason: "notAnOption" });
    },
  );

  it("can be saved between the pitch and the bat, and a broken one can't be opened", () => {
    const reopened = (shape: unknown) => {
      const game = createGame(testSetup(45));
      const flight = { kind: "fastball", speed: 42, arrives: 0.4, spot: FULL.aim, seen: FULL.aim };
      game.phase = { at: "plate", flight, swing: { ...FULL, shape }, bunt: false } as never;
      return openSaved(JSON.parse(JSON.stringify(saveGame(startRunning(game))))).ok;
    };
    expect(reopened(undefined)).toBe(true);
    expect(reopened({ loft: 5 })).toBe(true);
    expect(reopened({ loft: 50 })).toBe(false);
  });
});
