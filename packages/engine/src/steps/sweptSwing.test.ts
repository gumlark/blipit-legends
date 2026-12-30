import { describe, expect, it } from "vitest";

import {
  advance,
  type BatPhysics,
  createGame,
  keepUp,
  openSaved,
  saveGame,
  seatKey,
  startRunning,
} from "../index";
import { testSetup } from "../testing/teams";
import { batterNow } from "./work";

describe("per-call contact physics", () => {
  it("routes full swings through the port and preserves historical comparisons", () => {
    const game = createGame(testSetup(8));
    let queries = 0;
    const physics: BatPhysics = {
      sweepSphereCapsule: () => {
        queries++;
        return { status: "miss" };
      },
    };
    const before = advance(game, { until: "half" });
    const simulated = advance(game, { until: "half", physics });
    expect(queries).toBeGreaterThan(0);
    const oldPitch = before.events.find((e) => e.type === "pitch")!.flight;
    expect(oldPitch).not.toHaveProperty("spin");
    expect(oldPitch).not.toHaveProperty("tracked");
    const pitch = simulated.events.find((e) => e.type === "pitch")!.flight;
    expect(pitch.position![2]).toBe(-0.5);
    expect(pitch.crossing![2]).toBe(-0.2159);
    expect(pitch.crosses).toBeGreaterThan(pitch.arrives);
    expect(Math.hypot(...pitch.releaseVelocity!)).toBeCloseTo(pitch.speed, 3);
    expect(Math.hypot(...pitch.velocity!)).toBeLessThan(pitch.speed);
    expect(Math.hypot(...pitch.spin!)).toBeGreaterThan(90);
    expect(
      simulated.events.filter((e) => e.type === "call").some((e) => e.call === "swingingStrike"),
    ).toBe(true);
    expect(advance(game, { until: "half" })).toEqual(before);
    expect(Object.keys(simulated).sort()).toEqual(["events", "game"]);
    const saved = saveGame(keepUp(startRunning(game), simulated));
    const resumed = openSaved(JSON.parse(JSON.stringify(saved)));
    if (!resumed.ok) throw new Error(resumed.why);
    expect(advance(resumed.running.game, { until: "half", physics })).toEqual(
      advance(simulated.game, { until: "half", physics }),
    );
  });

  const committed = () => {
    const first = advance(createGame(testSetup(45)), { until: "phase" }).game;
    const flight = {
      kind: "fastball",
      speed: 42,
      arrives: 0.4,
      spot: { x: 0, y: 0 },
      seen: { x: 0, y: 0 },
    } as const;
    const phase = {
      at: "plate",
      flight,
      swing: { swing: true, at: 0.4, aim: flight.seen },
      bunt: false,
    } as const;
    return { ...first, phase };
  };

  it("applies condition and prior turns once to the committed bat speed and path", () => {
    const swing = (condition: number, turns: number, contact = 0, power = 0, byHand = false) => {
      const game = committed();
      const by = { side: game.now.batting, role: "player", id: batterNow(game).id } as const;
      if (byHand) game.held = [seatKey(by)];
      const player = batterNow(game);
      player.condition = condition;
      player.ratings = { ...player.ratings, contact, power, stamina: 0 };
      game.now.teams[game.now.batting].turns[player.id] = turns;
      const poses: Parameters<BatPhysics["sweepSphereCapsule"]>[0]["capsule"][] = [];
      advance(game, {
        until: "phase",
        physics: {
          sweepSphereCapsule: ({ capsule }) => {
            poses.push(capsule);
            return { status: "miss" };
          },
        },
      });
      // The three sections of the bat, and each again for a ball that only brushes it.
      expect(poses).toHaveLength(6);
      const { x, y, z } = poses[0]!.angularVelocity;
      return { poses, rate: Math.hypot(x, y, z) };
    };
    const fresh = swing(1, 0);
    expect(swing(1, 3)).toEqual(fresh);
    expect(swing(0, 0)).toEqual(swing(1, 0, -4, -4));
    // Two turns beyond the rested allowance cost three contact and one power.
    const tired = swing(0, 5);
    expect(tired).toEqual(swing(1, 0, -7, -5));
    expect(tired.rate).toBeLessThan(fresh.rate);
    expect(tired.poses[0]!.pivot).not.toEqual(swing(1, 0, 0, -5).poses[0]!.pivot);
    // Somebody who swings by hand has the full speed of the majors, however well they aim.
    expect(swing(1, 0, 0, 0, true).rate / swing(1, 0, 0, 0).rate).toBeCloseTo(72 / 69.2, 1);
    expect(swing(1, 0, 0, 0, true).rate).toBeGreaterThan(swing(1, 0, 0, 0).rate * 1.03);
  });

  it("records a dead foul for replay without creating a live ball or counting an extra swing", () => {
    const game = committed();
    const physics: BatPhysics = {
      sweepSphereCapsule: () => ({
        status: "hit",
        time: 0.026,
        point: { x: 0, y: 0.73, z: -0.48 },
        normal: { x: Math.sqrt(0.91), y: 0, z: -0.3 },
        surfaceVelocity: { x: 0, y: 0, z: -32 },
      }),
    };
    const simulated = advance(game, { until: "phase", physics });
    expect(simulated.events.map((e) => e.type)).toEqual(["swing", "call"]);
    const foul = simulated.events.find((e) => e.type === "call")!;
    expect(foul.call).toBe("foul");
    expect(foul.deflection?.bat?.surfaceVelocity).toEqual([0, 0, -32]);
    expect(simulated.game.phase.at).toBe("dead");
    const baseline = advance(game, { until: "phase" });
    expect(baseline.events.find((e) => e.type === "call")).not.toHaveProperty("deflection");
  });

  it("offers human hitters only the projected clock and location", () => {
    const physics: BatPhysics = { sweepSphereCapsule: () => ({ status: "miss" }) };
    const setup = testSetup(28);
    const id = setup.teams[0].lineup[0]!.id;
    const orders = [{ do: "takeSeat", seat: { side: 0, role: "player", id } }] as const;
    const fresh = startRunning(createGame(setup));
    const held = keepUp(
      fresh,
      advance(fresh.game, { orders: [...orders], until: "pitch", physics }),
    );
    const { open, phase } = held.game;
    if (open?.kind !== "swing" || phase.at !== "flight") throw new Error("Missing swing prompt");
    const { flight } = phase;
    expect(open.context.arrives).toBe(flight.readTime);
    expect(open.context.arrives).not.toBe(flight.arrives);
    expect(open.context.seen).toEqual(flight.seen);
    expect(open.context).not.toHaveProperty("spot");
    expect(open.context).not.toHaveProperty("tracked");
    const saved = saveGame(held);
    const opened = openSaved(JSON.parse(JSON.stringify(saved)));
    if (!opened.ok) throw new Error(opened.why);
    expect(opened.running.game.open).toEqual(open);
    for (const bad of [{ readTime: "0.39" }, { readTime: 0 }, { tracked: { x: 4 } }]) {
      const snapshot = { ...saved.snapshot, phase: { ...phase, flight: { ...flight, ...bad } } };
      expect(openSaved({ ...saved, snapshot })).toEqual({ ok: false, why: "damaged" });
    }
  });

  it("matches at the plate after serializing a live pitch, without using a true location to steer", () => {
    const physics: BatPhysics = { sweepSphereCapsule: () => ({ status: "miss" }) };
    let running = startRunning(createGame(testSetup(28)));
    for (let i = 0; i < 100; i++) {
      const g = running.game;
      if (g.phase.at === "flight") {
        const { flight } = g.phase;
        const opened = openSaved(JSON.parse(JSON.stringify(saveGame(running))));
        if (!opened.ok) throw new Error(opened.why);
        const other = {
          ...g,
          phase: { ...g.phase, flight: { ...flight, arrives: 0.8, spot: { x: 3, y: -3 } } },
        };
        const result = advance(g, { until: "phase", physics }).game;
        if (result.phase.at !== "plate") throw new Error("Did not reach plate");
        if (result.phase.swing.swing === true) {
          expect(advance(opened.running.game, { until: "pitch", physics })).toEqual(
            advance(g, { until: "pitch", physics }),
          );
          const changed = advance(other, { until: "phase", physics }).game;
          if (changed.phase.at !== "plate") throw new Error("Missing second swing");
          expect(changed.phase.swing).toEqual(result.phase.swing);
          expect(result.phase.swing.aim).toEqual(flight.tracked);
          return;
        }
      }
      running = keepUp(running, advance(g, { until: "phase", physics }));
    }
    throw new Error("No full swing in the sample");
  });
});
