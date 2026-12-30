import { flyInto } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { FielderNow, FieldSpot, Weather } from "../contract";
import { diceFor } from "../random";
import { ballAt, thrownPath, TICKS } from "./ball";
import type { BatPhysics, HeldGlove, MetBall, Vector } from "./batPhysics";
import { diveContact } from "./dives";
import { gloveContact, receiveFly, receiveThrow } from "./glove";
import { dot } from "./impact";
import { fenceDistance } from "./park";
import { closedAfter, closingOf, type Glove, gloveAt, GLOVES, READY } from "./pocket";
let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadPhysics();
});
const still = { x: 0, y: 0, z: 0 };
const fast = { ...still, z: 34 };
const receiver = {
  id: "first",
  spot: "1B",
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  speed: 7,
  arm: 32,
  busyUntil: 0,
  ran: 0,
  lunge: null,
} as const;
describe("receiving a throw with the game's Rapier sweep", () => {
  it("holds a central throw and leaves a ball outside the web untouched", () => {
    expect(gloveContact(physics, fast, still, 0, 0).kind).toBe("held");
    expect(gloveContact(physics, fast, still, 0.13, 0).kind).toBe("missed");
    expect(gloveContact(physics, fast, still, 0, 0.18).kind).toBe("missed");
  });
  it("changes the direction of glancing blows on either edge and the fingertips", () => {
    const graze = (across: number, high: number) => {
      const impact = gloveContact(physics, fast, still, across, high);
      if (impact.kind !== "deflected") throw Error("expected deflection");
      expect(dot(impact.exit, impact.exit)).toBeLessThan(dot(fast, fast));
      return impact.exit;
    };
    expect(graze(0.107, 0).x).toBeLessThan(0);
    expect(graze(-0.107, 0).x).toBeGreaterThan(0);
    expect(graze(0, 0.15).y).toBeLessThan(0);
    expect(graze(0, -0.15).y).toBeGreaterThan(0);
  });
  it("distinguishes an incoming rocket from a toss into the same part of the pocket", () => {
    expect(gloveContact(physics, { ...fast, z: 40 }, still, 0.08, 0).kind).toBe("deflected");
    expect(gloveContact(physics, { ...fast, z: 20 }, still, 0.08, 0).kind).toBe("held");
  });
  it("keeps the throw above ground at the bag and records the real low bounce on a dirt throw", () => {
    const path = (height: number) =>
      thrownPath([0, -30], [0, 0], 30, 0, 17, { targetHeight: height });
    const clean = path(1.2),
      low = path(-0.55);
    expect(ballAt(clean, 17 + TICKS).height).toBeCloseTo(1.2, 2);
    expect(clean.lands).toBeGreaterThan(TICKS);
    expect(low.lands).toBeLessThan(TICKS);
    expect(low.arrives).toBe(TICKS);
    expect(ballAt(low, 17 + low.lands).height).toBe(0);
    expect(ballAt(low, 17 + low.lands + 2).height).toBeGreaterThan(0);
    for (const p of [low, clean])
      expect(p.points.every(([t, , ,], i) => !i || t > p.points[i - 1]![0])).toBe(true);
  });
  it("ties glove placement to the receiver, the hop and the pitch seed", () => {
    const apply = (height: number, drop: number) => {
      const path = thrownPath([0, -30], [0, 0], 30, 0, 0, { targetHeight: height });
      return Array.from({ length: 500 }, (_, seed) =>
        receiveThrow(physics, path, TICKS, receiver, 1, drop, diceFor(seed, 1)),
      ).filter((r) => r.kind !== "held");
    };
    const skilled = apply(-0.45, 0.007),
      struggling = apply(-0.45, 0.05);
    expect(struggling).toEqual(apply(-0.45, 0.05));
    expect(struggling.length).toBeGreaterThan(skilled.length);
    expect(struggling.length).toBeGreaterThan(apply(1.2, 0.05).length);
    expect(struggling.some((r) => r.kind === "deflected" && r.path.points.length > 2)).toBe(true);
  });
});

describe("a ball that Rapier moves into the glove", () => {
  /** Stands in for Rapier: the ball ends up at `position`, seen from the glove. */
  const glove = (position: Vector | null, velocity = still) => {
    const asked: MetBall[] = [];
    const flyInto: BatPhysics["flyInto"] = (_, met) => {
      asked.push(met);
      return position && { position, velocity, spin: still, seen: velocity };
    };
    return { asked, physics: { ...physics, flyInto } };
  };

  it("comes at the palm along its own line, wherever it flies and the hand moves", () => {
    const { asked, physics } = glove(still);
    const hand = { x: 3, y: 0, z: -4 };
    gloveContact(physics, { x: 20, y: -9, z: 8 }, hand, 0.03, -0.02);
    const [{ position, velocity }] = asked as [MetBall];
    expect([position.x, position.y]).toEqual([-0.03, 0.02]);
    expect(velocity.z).toBeCloseTo(Math.hypot(17, 9, 12));
    expect([velocity.x, velocity.y]).toEqual([0, 0]);
  });

  it("is held behind the edge of the leather, and nowhere else", () => {
    const at = (x: number, y: number, z: number) =>
      gloveContact(glove({ x, y, z }).physics, fast, still, 0, 0).kind;
    expect(at(0, 0, 0)).toBe("held");
    expect(at(0.05, 0.08, -0.05)).toBe("held");
    expect(at(0, 0, -0.12)).toBe("deflected");
    expect(at(0.11, 0, 0.02)).toBe("deflected");
    expect(gloveContact(glove(null).physics, fast, still, 0, 0).kind).toBe("missed");
  });

  it("is held on its way in, but not on its way out again", () => {
    const at = (z: number, away: number) =>
      gloveContact(glove({ x: 0, y: 0, z }, { ...still, z: away }).physics, fast, still, 0, 0).kind;
    expect(at(-0.13, 6)).toBe("held");
    expect(at(-0.13, -1)).toBe("deflected");
    expect(at(-0.3, 6)).toBe("deflected");
  });

  it("just lies in the hand when it hardly moves", () => {
    const { asked, physics } = glove(null);
    expect(gloveContact(physics, { ...still, z: 0.3 }, still, 0, 0).kind).toBe("held");
    expect(asked).toHaveLength(0);
  });

  it("leaves a moving glove with the speed that the hand adds", () => {
    const hand = { x: 2, y: 0, z: 1 };
    const incoming = { x: -28, y: 0, z: 1 };
    const { physics } = glove({ x: 0.2, y: 0, z: 0 }, { x: 0, y: 6, z: 10 });
    const contact = gloveContact(physics, incoming, hand, 0.1, 0);
    if (contact.kind !== "deflected") throw Error("expected deflection");
    expect(contact.exit.x).toBeCloseTo(-8);
    expect(contact.exit.y).toBeCloseTo(6);
    expect(contact.exit.z).toBeCloseTo(1);
  });
});

describe("the hand that closes", () => {
  const caught = (speed: number, pouch: number, after = 0, fingers = READY) => {
    let waited = 0;
    const flyInto: BatPhysics["flyInto"] = (_, __, ___, seconds) => {
      waited = seconds;
      return {
        position: still,
        velocity: { ...still, z: speed },
        spin: still,
        seen: { ...still, z: speed - pouch },
      };
    };
    const { kind } = gloveContact({ ...physics, flyInto }, fast, still, 0, 0, { fingers });
    expect(waited).toBeGreaterThan(after);
    return kind;
  };

  it("holds a ball that rests in it, however fast the hand is pushed back", () => {
    expect(caught(4, 4)).toBe("held");
    expect(caught(-9, 0)).toBe("deflected");
  });

  it("needs strength for a ball that pushes out hard", () => {
    expect(caught(-4, 0, 0, { firm: 90, late: 0 })).toBe("held");
    expect(caught(-4, 0, 0, { firm: 40, late: 0 })).toBe("deflected");
  });

  it("gives a ball more time to get out when it is weak or late", () => {
    expect(closedAfter({ firm: 40, late: 0 })).toBeGreaterThan(closedAfter(READY));
    expect(closedAfter({ ...READY, late: 0.02 })).toBeCloseTo(closedAfter(READY) + 0.02);
  });

  it("is firmer and earlier for a better fielder with the same luck", () => {
    const [good, poor] = [closingOf(0.6, 1), closingOf(1.4, 1)];
    expect(good.firm).toBeGreaterThan(poor.firm);
    expect(good.late).toBeLessThan(poor.late);
    expect(closingOf(1, 0)).toEqual(READY);
  });
});

describe("the kinds of glove", () => {
  it("gives the catcher and the first baseman mitts of their own", () => {
    expect(gloveAt("C")).toBe(GLOVES.catcher);
    expect(gloveAt("1B")).toBe(GLOVES.first);
    for (const spot of ["P", "2B", "SS", "3B", "LF", "CF", "RF"] as const)
      expect(gloveAt(spot)).toBe(GLOVES.fielder);
  });

  it("keeps to the lengths that the rules allow", () => {
    const inch = 0.0254;
    for (const { across, along, deep } of [GLOVES.fielder, GLOVES.first]) {
      expect(2 * along).toBeLessThanOrEqual(13 * inch);
      expect(deep).toBeGreaterThan(0.075);
      expect(across).toBeLessThan(along);
    }
    const { across, along } = GLOVES.catcher;
    expect(Math.PI * (across + along)).toBeLessThanOrEqual(38 * inch);
  });
});

describe("whose glove and hand it is", () => {
  const path = thrownPath([0, -30], [0, 0], 30, 0, 0, { targetHeight: 1.2 });
  /** What a receiver or a diving fielder asks of Rapier. */
  const asks = (ask: (physics: BatPhysics) => unknown) => {
    let asked: { held: HeldGlove; after: number } | undefined;
    ask({
      ...physics,
      flyInto: (_, __, held, after) => {
        asked = { held, after };
        return null;
      },
    });
    return asked!;
  };
  const receives = (spot: FieldSpot, drop = 0.0245) =>
    asks((port) => receiveThrow(port, path, TICKS, { ...receiver, spot }, 1, drop, diceFor(3, 1)));
  const dives = (spot: FieldSpot, difficulty = 1) => {
    const fielder = { ...receiver, spot, lunge: { kind: "dive", how: "dive", until: 60 } as const };
    return asks((port) =>
      diveContact(port, fielder, path, TICKS / 2, 1.5, difficulty, diceFor(3, 1)),
    );
  };

  it.each([
    ["C", "catcher"],
    ["1B", "first"],
    ["SS", "fielder"],
    ["CF", "fielder"],
  ] as const)("gives %s the %s glove for a throw and for a dive", (spot, kind) => {
    expect(receives(spot).held).toBe(GLOVES[kind].held);
    expect(dives(spot).held).toBe(GLOVES[kind].held);
  });

  it("closes a better fielder's hand sooner, on a throw and in a dive", () => {
    expect(receives("SS", 0.012).after).toBeLessThan(receives("SS", 0.045).after);
    expect(dives("SS", 0.6).after).toBeLessThan(dives("SS", 1.4).after);
  });
});

describe("an ordinary catch of a batted ball", () => {
  /** How far the hand is aside on average, and when it closes, over many catches. */
  const catches = (ticks: number, how: { running: boolean; careless: number }) => {
    const path = thrownPath([0, -30], [0, 0], 30, 0, 0, { targetHeight: 1.2 });
    let [aside, closes] = [0, 0];
    for (let seed = 0; seed < 300; seed++) {
      const flyInto: BatPhysics["flyInto"] = (_, { position }, __, after) => {
        aside += Math.hypot(position.x, position.y) / 300;
        closes += after / 300;
        return null;
      };
      receiveFly({ ...physics, flyInto }, path, ticks, receiver, how, diceFor(seed, 1));
    }
    return { aside, closes };
  };
  const easy = catches(45, { running: false, careless: 1 });

  it("is harder on the run", () => {
    expect(catches(45, { running: true, careless: 1 }).aside).toBeGreaterThan(1.3 * easy.aside);
  });

  it("is harder when the ball is there at once: the hand is farther off and closes later", () => {
    const hard = catches(12, { running: false, careless: 1 });
    expect(hard.aside).toBeGreaterThan(1.2 * easy.aside);
    expect(hard.closes).toBeGreaterThan(easy.closes + 0.005);
  });

  it("comes in slower for a hand that goes with it, and is blown about once it is out", () => {
    const path = thrownPath([0, -30], [0, 0], 30, 0, 0, { targetHeight: 1.2 });
    const how = { running: true, careless: 1 };
    const taken = (vz: number, wind: number) => {
      let speed = 0;
      const flyInto: BatPhysics["flyInto"] = (_, { position, velocity }) => {
        speed = velocity.z;
        const jumping = { x: 0, y: 5, z: -2 };
        return { position, velocity: jumping, spin: still, seen: jumping };
      };
      const f = { ...receiver, vz };
      const weather = { wind: [wind, 0], celsius: 22 } as const;
      const out = receiveFly({ ...physics, flyInto }, path, 45, f, how, diceFor(1, 1), weather);
      if (out.kind !== "deflected") throw Error("Expected it to jump out");
      return { speed, x: ballAt(out.path, 45 + out.path.lands).x };
    };
    expect(taken(6, 0).speed).toBeLessThan(taken(0, 0).speed - 4);
    expect(taken(0, 8).x).toBeGreaterThan(taken(0, 0).x + 0.02);
  });

  it("is easier for a better fielder", () => {
    const good = catches(45, { running: false, careless: 0.6 });
    expect(good.aside).toBeLessThan(0.7 * easy.aside);
    expect(good.closes).toBeLessThan(easy.closes);
  });
});

describe("in Rapier", () => {
  beforeAll(() => R.init());

  it("doesn't hold a ball on its way out of a glove that it has turned", () => {
    let last: ReturnType<typeof flyInto> = null;
    const real: BatPhysics = { ...physics, flyInto: (...asked) => (last = flyInto(R, ...asked)) };
    const fingers = closingOf(2, 4);
    const { kind } = gloveContact(real, { ...still, z: 47 }, still, 0.06, 0.01, { fingers });
    // Still flying the way it came, but the opening no longer faces there.
    expect(last!.velocity.z).toBeGreaterThan(0);
    expect(last!.seen.z).toBeLessThan(0);
    expect(last!.position.z).toBeLessThan(-GLOVES.fielder.deep);
    expect(kind).toBe("deflected");
  });

  describe("a ball that it doesn't hold", () => {
    const real = (): BatPhysics => ({ ...physics, flyInto: (...asked) => flyInto(R, ...asked) });
    const path = thrownPath([0, -30], [0, 0], 34, 0, 0, { targetHeight: 1.2 });
    const drops = (weather?: Weather, by: FielderNow = receiver, on = path, ticks = 45.4) =>
      Array.from({ length: 60 }, (_, seed) =>
        receiveFly(
          real(),
          on,
          ticks,
          by,
          { running: true, careless: 2 },
          diceFor(seed, 1),
          weather,
        ),
      ).flatMap((out) => (out.kind === "deflected" ? [out] : []));

    it("is on its own from where and when it leaves the leather", () => {
      const all = drops();
      expect(all.length).toBeGreaterThan(5);
      for (const { path: loose, glove } of all) {
        const [first, last] = [glove![0]!, glove![glove!.length - 1]!];
        const at = ballAt(path, 45.4);
        expect(first.tick).toBe(45.4);
        expect(first.ball[0]).toBeCloseTo(at.x, 2);
        expect(first.ball[1]).toBeCloseTo(at.height, 2);
        expect(first.ball[2]).toBeCloseTo(at.z, 2);
        expect(loose.startTick).toBe(last.tick);
        expect(loose.points[0]!.slice(1)).toEqual(last.ball);
        expect(last.tick - first.tick).toBeLessThan(0.2 * TICKS);
        // The glove looks at where the ball comes from.
        const from = ballAt(path, 40);
        expect((from.z - at.z) * first.opens[2]).toBeGreaterThan(0);
        // Clear of palm and fingers, so nothing is in its way anymore.
        const off = [0, 1, 2].map((n) => last.ball[n]! - last.palm[n]!) as [number, number, number];
        const deep = off[0] * last.opens[0] + off[1] * last.opens[1] + off[2] * last.opens[2];
        const beside = Math.sqrt(Math.max(0, off[0] ** 2 + off[1] ** 2 + off[2] ** 2 - deep ** 2));
        expect(Math.abs(deep) > 0.1 || beside > 0.09).toBe(true);
      }
    });

    it("goes along with a hand on the run", () => {
      const palmMoves = (by: FielderNow) => {
        const { glove } = drops(undefined, by)[0]!;
        const [first, last] = [glove![0]!, glove![glove!.length - 1]!];
        return (last.palm[0] - first.palm[0]) / ((last.tick - first.tick) / TICKS);
      };
      expect(palmMoves({ ...receiver, vx: 6 })).toBeGreaterThan(palmMoves(receiver) + 3);
    });

    it("doesn't take the hand into the wall", () => {
      const wall = fenceDistance(0);
      const toWall = thrownPath([0, -wall + 30], [0, -wall + 0.15], 34, 0, 0, {
        targetHeight: 1.2,
      });
      const all = drops(undefined, { ...receiver, z: -wall + 0.6 }, toWall);
      expect(all.length).toBeGreaterThan(5);
      const seen = all.flatMap(({ glove }) => glove ?? []);
      expect(seen.length).toBeGreaterThan(all.length);
      for (const { palm } of seen) expect(palm[2]).toBeGreaterThan(-wall + 0.055);
    });

    it.each([15, 25, 34])("stays in front of the wall at %i m/s", (speed) => {
      const wall = fenceDistance(0);
      let dropped = 0;
      for (const front of [0.15, 0.5]) {
        const toWall = thrownPath([0, -wall + 30], [0, -wall + front], speed, 0, 0, {
          targetHeight: 1.2,
        });
        const all = drops(undefined, { ...receiver, z: -wall + 0.8 }, toWall, toWall.arrives);
        dropped += all.length;
        for (const { path: loose, glove } of all) {
          for (const { ball } of glove ?? []) expect(ball[2]).toBeGreaterThan(-wall + 0.03);
          for (const [, , , z] of loose.points) expect(z).toBeGreaterThan(-wall - 0.001);
        }
      }
      expect(dropped).toBeGreaterThan(0);
    });
  });

  it.each([3, 10, 20, 34, 47])("a better hand holds all that a poorer one does, at %i m/s", (z) => {
    const real: BatPhysics = { ...physics, flyInto: (...asked) => flyInto(R, ...asked) };
    const spots = [-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12];
    const holds = (careless: number, glove: Glove) =>
      spots.flatMap((x) =>
        spots.map((y) => {
          const fingers = closingOf(careless, 1);
          const { kind } = gloveContact(real, { ...still, z }, still, x, y, { glove, fingers });
          return kind === "held";
        }),
      );
    for (const glove of Object.values(GLOVES)) {
      const [good, poor] = [holds(0.4, glove), holds(2, glove)];
      expect(poor.filter((held, i) => held && !good[i])).toEqual([]);
      expect(good.filter(Boolean).length).toBeGreaterThan(15);
    }
  });
});
