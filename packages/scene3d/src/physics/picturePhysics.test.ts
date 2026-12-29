import RAPIER from "@dimforge/rapier3d-compat";
import { Group, Vector3 } from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { sampleMotion, solvePose } from "../motion";
import { REST_SKELETON } from "../motion/skeleton";
import { FALLS, headFallAt, outward } from "../renderer/characters/features/hairFall";
import { type Chains, curtain, HAIR_BONES, HairSwing } from "../renderer/characters/features/hairSwing"; // prettier-ignore
import { CharacterRig } from "../renderer/characters/rig";
import { bringPhysics } from "./loadRapier";
import { PicturePhysics } from "./picturePhysics";
import type { Rapier } from "./rapier";

const SWAY = { air: 1.3, rub: 10, bend: 110, shape: [240, 40], sags: 1.1, lifts: 1.5 } as const;
const LONG: Chains = curtain({ from: FALLS, to: 1.52, out: 0.008 }, SWAY, (a, y, out) =>
  outward(a, y, headFallAt(a, y) + out),
);
const BEARD: Chains = { ...LONG, ahead: true, chains: LONG.chains.slice(1, 3) };
const FRAME = 1 / 60;

class Person {
  readonly rig = new CharacterRig();
  readonly object = new Group().add(this.rig.root);
  readonly swing: HairSwing;
  constructor(physics: PicturePhysics, chains = LONG) {
    this.swing = new HairSwing(chains, this.rig.skeleton, this.object, null, physics);
    this.pose("stand", 0);
  }
  pose(motion: "stand" | "run", time: number) {
    this.rig.apply(solvePose(sampleMotion(motion, time, { side: "R", style: 0.5 }), REST_SKELETON));
  }
  /** The ends of all links as seen from the head, in the order of the chains. */
  ends(): Vector3[] {
    this.object.updateMatrixWorld(true);
    const [head, ...bones] = this.swing.skeleton.bones.map((bone) =>
      new Vector3().setFromMatrixPosition(bone.matrixWorld),
    );
    return bones.slice(HAIR_BONES.length - 1).map((at) => at.sub(head));
  }
  /** The end of the lock in the middle of the back. */
  tip = () => this.ends()[2 * 4 + 3];
}

describe("the physics of the picture", () => {
  let physics: PicturePhysics;
  let made: number;
  let freed: number;
  beforeAll(() => RAPIER.init());
  beforeEach(() => {
    [made, freed] = [0, 0];
    // Every world that is made has to be freed again, or a long game would run out of memory.
    class World extends RAPIER.World {
      constructor(gravity: { x: number; y: number; z: number }) {
        super(gravity);
        made++;
      }
      override free() {
        freed++;
        super.free();
      }
    }
    physics = new PicturePhysics(Infinity);
    physics.use({ ...RAPIER, World });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const show = (time: number, ...people: Person[]) => {
    for (const { swing } of people) swing.update({ time, pace: 0 });
    return physics.move(time);
  };
  const run = (person: Person, from: number, to: number, speed: (time: number) => number) => {
    for (let i = Math.round(from * 60); i < Math.round(to * 60); i++) {
      person.object.position.z += speed(i / 60) * FRAME;
      person.pose(speed(i / 60) > 3 ? "run" : "stand", i / 60);
      show(i / 60, person);
    }
  };

  it("lets hair hang still on somebody who stands, and says that nothing moves", () => {
    const person = new Person(physics);
    show(0, person);
    const before = person.tip();
    let moves = true;
    for (let i = 1; i < 240; i++) moves = show(i / 60, person);
    expect(moves).toBe(false);
    expect(person.tip().distanceTo(before)).toBeLessThan(0.02);
    expect(before.y).toBeLessThan(0);
  });

  it("trails behind a runner, and comes down when he stops", () => {
    const person = new Person(physics);
    run(person, 0, 1, () => 0);
    const still = person.tip().z;
    run(person, 1, 2.5, () => 6.5);
    expect(person.tip().z).toBeLessThan(still - 0.04);
    run(person, 2.5, 5, () => 0);
    expect(person.tip().z).toBeCloseTo(still, 1);
  });

  it("opens on somebody who runs with hair that trails already", () => {
    const person = new Person(physics);
    run(person, 0, 0.05, () => 6.5);
    const early = person.tip().z;
    run(person, 0.05, 1, () => 6.5);
    const still = new Person(physics);
    show(1, still);
    expect(early).toBeLessThan(still.tip().z - 0.03);
  });

  it("swings on when a head that turned stops", () => {
    const person = new Person(physics);
    const turned = (i: number) => {
      person.object.rotation.y = Math.min(i / 60, 0.3) * 8;
      show(i / 60, person);
      return person.tip();
    };
    for (let i = 0; i < 18; i++) turned(i);
    const stopped = turned(18);
    let furthest = 0;
    for (let i = 19; i < 40; i++) furthest = Math.max(furthest, turned(i).distanceTo(stopped));
    expect(furthest).toBeGreaterThan(0.02);
  });

  it.each([60, -60, 170])(
    "hangs calmly on a head that turns on and on, %i degrees a second",
    (fast) => {
      const person = new Person(physics);
      let before = new Vector3();
      let furthest = 0;
      for (let i = 0; i < (400 / Math.abs(fast)) * 60; i++) {
        person.object.rotation.y = ((fast * i) / 60) * (Math.PI / 180);
        show(i / 60, person);
        const tip = person.object.worldToLocal(
          person.tip().add(new Vector3().setFromMatrixPosition(person.swing.skeleton.bones[0].matrixWorld)), // prettier-ignore
        );
        // It starts to turn at once, which hair takes a while to get used to.
        if (i > 60) furthest = Math.max(furthest, tip.distanceTo(before));
        before = tip;
      }
      expect(furthest).toBeLessThan(0.01);
    },
  );

  it("never folds up or stretches, whatever the head does", () => {
    const person = new Person(physics);
    let time = 0;
    let sharpest = 0;
    const steps = [FRAME, FRAME, 0.05, 1 / 144, 0.1, 0.3, 0, 2, FRAME, -1, FRAME];
    for (let i = 0; i < 400; i++) {
      time += i < 330 ? FRAME : steps[i % steps.length];
      const { object } = person;
      object.position.set(Math.sin(time * 5) * 0.9, 0, Math.cos(time * 3) * 1.5);
      object.rotation.set(Math.sin(time * 4) * 0.5, Math.sin(time * 6) * 2, 0);
      show(time, person);
      const ends = person.ends();
      LONG.chains.forEach(({ links }, c) => {
        for (let k = 2; k < links.length; k++) {
          const [a, b, d] = [links[k - 2], links[k - 1], links[k]].map((at) => new Vector3(...at));
          const over = ends[c * 4 + k - 2];
          const runs = ends[c * 4 + k - 1].clone().sub(over);
          expect(runs.length()).toBeCloseTo(b.distanceTo(d), 3);
          if (k < 3) continue;
          const above = over.clone().sub(ends[c * 4 + k - 3]);
          const rest = b.clone().sub(a).angleTo(d.clone().sub(b));
          // Right after a jump in time it doesn't move by physics yet.
          if (i > 4 && i < 330) sharpest = Math.max(sharpest, runs.angleTo(above) - rest);
        }
      });
    }
    // 24 degrees to any side is 34 across a corner, and joints give a little.
    expect(sharpest).toBeLessThan((60 * Math.PI) / 180);
  });

  it("blows with the wind, in gusts that a replay shows again", () => {
    const play = (mph: number) => {
      const person = new Person(physics);
      physics.setWind(mph, [1, 0]);
      const seen: number[] = [];
      for (let i = 0; i < 90; i++) {
        show(i / 60, person);
        seen.push(person.tip().x);
      }
      physics.leave(person.swing);
      return seen;
    };
    const calm = play(0);
    const windy = play(18);
    expect(windy.at(-1)! - calm.at(-1)!).toBeGreaterThan(0.02);
    expect(play(18)).toEqual(windy);
  });

  it("moves beards too, and everybody in one world", () => {
    const people = [new Person(physics), new Person(physics, BEARD), new Person(physics)];
    people.forEach(({ object }, i) => object.position.set(i * 3, 0, 0));
    for (let i = 0; i < 30; i++) show(i / 60, ...people);
    // One at the start, one for each of them to settle in, and the one they share.
    expect(made - freed).toBe(1);
    const alone = new PicturePhysics(Infinity);
    alone.use(RAPIER);
    const other = new Person(alone);
    for (let i = 0; i < 30; i++) {
      other.swing.update({ time: i / 60, pace: 0 });
      alone.move(i / 60);
    }
    expect(people[0].tip().distanceTo(other.tip())).toBeLessThan(1e-3);
  });

  it("frees its worlds once nobody is seen any more", () => {
    const person = new Person(physics);
    for (let i = 0; i < 10; i++) show(i / 60, person);
    expect(made - freed).toBe(1);
    show(0.2);
    expect(made - freed).toBe(0);
    for (let i = 0; i < 10; i++) show(1 + i / 60, person);
    person.swing.hang({ time: 1.2, pace: 0 });
    show(1.2);
    for (let i = 0; i < 10; i++) show(2 + i / 60, person);
    physics.dispose();
    expect(made - freed).toBe(0);
    expect(physics.ready).toBe(false);
  });

  it("stands still while a game is paused, and for a second look at one moment", () => {
    const person = new Person(physics);
    run(person, 0, 0.5, () => 5);
    const before = person.ends();
    for (let i = 0; i < 5; i++) show(29 / 60, person);
    expect(person.ends()).toEqual(before);
    run(person, 0.5, 0.6, () => 5);
    expect(made - freed).toBe(1);
  });

  it("shows somebody whom only the second camera sees", () => {
    const both = new Person(physics);
    const late = new Person(physics);
    late.object.position.set(3, 0, 0);
    for (let i = 0; i < 60; i++) {
      late.object.rotation.y = i / 10;
      show(i / 60, both);
      show(i / 60, both, late);
    }
    expect(late.tip().distanceTo(both.tip())).toBeGreaterThan(0.01);
    expect(made - freed).toBe(2);
    physics.dispose();
    expect(made - freed).toBe(0);
  });

  it.each(["step", "createRigidBody"] as const)("goes on without, if %s breaks", (name) => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const person = new Person(physics);
    run(person, 0, 0.5, () => 5);
    vi.spyOn(RAPIER.World.prototype, name).mockImplementation(() => {
      throw new Error("unreachable");
    });
    run(person, 0.5, 0.6, () => 5);
    const other = new Person(physics);
    show(0.6, person, other);
    show(0.6 + FRAME, person, other);
    expect(physics.ready).toBe(false);
    expect(warned).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
    run(person, 0.7, 1.2, () => 5);
    expect(person.tip().y).toBeLessThan(0);
    expect(person.tip().toArray().every(Number.isFinite)).toBe(true);
    physics.dispose();
  });

  it("lets go of somebody on a device that is too slow, without a jump", () => {
    const slow = new PicturePhysics(1);
    slow.use(RAPIER);
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (clock += 2));
    const people = [new Person(slow), new Person(slow)];
    let before: Vector3[] = [];
    for (let i = 0; i < 240; i++) {
      people.forEach(({ object, swing }) => {
        object.position.z = i / 12;
        swing.update({ time: i / 60, pace: 5 });
      });
      slow.move(i / 60);
      const now = people.map((person) => person.tip());
      if (i > 4) now.forEach((at, k) => expect(at.distanceTo(before[k])).toBeLessThan(0.03));
      before = now;
    }
    expect(slow.ready).toBe(true);
    expect(people.map(({ swing }) => slow.hasRoom(swing))).toEqual([false, false]);
  });

  it("tries somebody again some time after a slow spell", () => {
    const tried = new PicturePhysics(3);
    tried.use(RAPIER);
    let [clock, took] = [0, 0.1];
    vi.spyOn(performance, "now").mockImplementation(() => (clock += took));
    const person = new Person(tried);
    const asked = vi.spyOn(tried, "ask");
    const play = (from: number, to: number) => {
      asked.mockClear();
      for (let i = from * 60; i < to * 60; i++) {
        person.swing.update({ time: i / 60, pace: 0 });
        tried.move(i / 60);
      }
      return asked.mock.calls.length;
    };
    expect(play(0, 2)).toBeGreaterThan(110);
    took = 12;
    play(2, 4);
    took = 0.1;
    expect(play(4, 5)).toBe(0);
    play(5, 40);
    expect(play(40, 41)).toBe(60);
  });

  it("keeps everybody else's time when somebody comes back into view", () => {
    const alone = new PicturePhysics(Infinity);
    alone.use(RAPIER);
    const [runner, back, other] = [new Person(physics), new Person(physics), new Person(alone)];
    let before = new Vector3();
    for (let i = 0; i < 90; i++) {
      for (const { object } of [runner, back, other]) {
        object.position.z = i / 20;
        object.rotation.y = Math.sin(i / 12) / 2;
      }
      // Out of view for a fifth of a second.
      show(i / 60, ...(i > 60 && i < 73 ? [runner] : [runner, back]));
      other.swing.update({ time: i / 60, pace: 6 });
      alone.move(i / 60);
      if (i < 4) continue;
      expect(runner.tip().distanceTo(other.tip())).toBeLessThan(0.002);
      if (i > 72) expect(back.tip().distanceTo(before)).toBeLessThan(0.03);
      before = back.tip();
    }
    expect(back.tip().distanceTo(runner.tip())).toBeLessThan(0.05);
  });

  it("lets nobody in beyond its budget when Rapier arrives, and one a picture", () => {
    const late = new PicturePhysics(3);
    const people = Array.from({ length: 12 }, () => new Person(late));
    vi.spyOn(performance, "now").mockReturnValue(0);
    const asked = vi.spyOn(late, "ask");
    const joined = (i: number) => {
      asked.mockClear();
      for (const { swing } of people) swing.update({ time: i / 60, pace: 0 });
      late.move(i / 60);
      return asked.mock.calls.length;
    };
    for (let i = 0; i < 30; i++) joined(i);
    late.use(RAPIER);
    // Twenty links each, at 0.04 ms: room for three.
    expect([30, 31, 32, 33].map(joined)).toEqual([0, 1, 2, 3]);
    expect(joined(34)).toBeLessThanOrEqual(4);
  });

  it("clears up after a second camera that stopped", () => {
    const [both, late] = [new Person(physics), new Person(physics)];
    for (let i = 0; i < 60; i++) {
      show(i / 60, both);
      if (i < 20) show(i / 60, both, late);
    }
    expect(made - freed).toBe(1);
  });

  it("leaves starting Rapier to what the game's engine starts it with", async () => {
    let started = 0;
    const init = async () => {
      started++;
      await RAPIER.init();
    };
    vi.resetModules();
    vi.doMock("@dimforge/rapier3d-compat", () => ({ default: { ...RAPIER, init } }));
    const { bringPhysics: bring } = await import("./loadRapier");
    const { loadPhysics } = await import("@gumlark/blipit-physics");
    const usePhysics = vi.fn();
    await Promise.all([
      bring({ usePhysics } as never),
      bring({ usePhysics } as never),
      loadPhysics(),
    ]);
    expect(usePhysics).toHaveBeenCalledTimes(2);
    // A start of its own could replace the engine's.
    expect(started).toBe(0);
    vi.doUnmock("@dimforge/rapier3d-compat");
    vi.resetModules();
  });

  it("settles one at a time after a cut", () => {
    const people = [0, 1, 2].map(() => new Person(physics));
    show(0, ...people);
    const start = made;
    for (let i = 1; i < 4; i++) {
      show(i / 60, ...people);
      // And the world that they share from the third picture on.
      expect(made - start).toBe(i + (i > 1 ? 1 : 0));
    }
  });

  it("does as before until Rapier is here", async () => {
    const late = new PicturePhysics(Infinity);
    const person = new Person(late);
    const plain = new Person(late);
    const step = (i: number) => {
      person.object.position.z = i / 12;
      person.swing.update({ time: i / 60, pace: 0 });
      return late.move(i / 60);
    };
    for (let i = 0; i < 30; i++) expect(step(i)).toBe(false);
    const before = person.tip();
    await bringPhysics({ usePhysics: (rapier: Rapier) => late.use(rapier) } as never);
    expect(late.ready).toBe(true);
    step(30);
    // No jump when it takes over.
    expect(person.tip().distanceTo(before)).toBeLessThan(0.02);
    expect(plain.tip().y).toBeLessThan(0);
  });

  it("does without if Rapier can't be had", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const usePhysics = () => {
      throw new Error("no WebAssembly");
    };
    await bringPhysics({ usePhysics } as never);
    expect(warned).toHaveBeenCalledOnce();
  });
});
