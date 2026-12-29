import { createIdentity } from "@blipit/scene3d/renderer/characters/identity";
import { handPoint } from "@blipit/scene3d/timeline/sampling";
import type { Mesh, MeshStandardMaterial } from "three";
import { PerspectiveCamera, Scene } from "three";
import { expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "../../timeline/buildScript";
import { battingSide } from "../../timeline/cast";
import { LooseBats } from "./LooseBats";
import { personId } from "./rosters";

const CAMERA = new PerspectiveCamera();

it.each(["L", "R"] as const)(
  "a dropped bat falls from the hand that had the knob, batting %s",
  (side) => {
    const drops = playGame(42)
      .events.filter((e) => e.kind === "pitch" && battingSide(e.before, e.batterId) === side)
      .map((event) => buildPlayScript(event, { stage: null, pacing: "realistic" }))
      .filter((script) => {
        const until = script.actors.find((a) => a.role === "batter")?.equipment.batUntil;
        return until !== undefined && until < script.duration;
      })
      .slice(0, 4);
    expect(drops.length).toBeGreaterThan(1);
    for (const script of drops) {
      const batter = script.actors.find((a) => a.role === "batter")!;
      const dropped = batter.equipment.batUntil!;
      const scene = new Scene();
      const bat = new LooseBats(scene);
      bat.update(script, dropped, CAMERA);
      const { x, y, z } = scene.children[0].position;
      // The knob end is in the left hand of a right-handed hitter, whichever hand they throw with.
      const knob = side === "L" ? "r" : "l";
      const hand = (knob === "r") === (batter.throws === "R") ? "throwing" : "glove";
      const at = handPoint(batter, dropped, hand);
      expect(Math.hypot(x - at[0], y - at[1], z - at[2])).toBeLessThan(0.05);
      bat.dispose();
      expect(scene.children).toHaveLength(0);
    }
  },
);

it("a dropped bat keeps the color it had in the hitter's hands", () => {
  const scene = new Scene();
  const bat = new LooseBats(scene);
  const colors = new Set<number>();
  for (const event of playGame(42).events.filter((e) => e.kind === "pitch")) {
    const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
    const batter = script.actors.find((a) => a.role === "batter")!;
    const dropped = batter.equipment.batUntil;
    if (dropped === undefined || dropped >= script.duration) continue;
    bat.update(script, dropped, CAMERA);
    const id = personId(event.before, batter.team!, batter.playerId!);
    const { material } = scene.children[0] as Mesh<never, MeshStandardMaterial>;
    expect(material.color.getHex()).toBe(createIdentity({ id, kind: "player" }).bat);
    colors.add(material.color.getHex());
  }
  expect(colors.size).toBeGreaterThan(2);
  bat.dispose();
});

it("a bat on the ground is still there when the next play begins, until the picture changes", () => {
  const [first, next] = playGame(42)
    .events.filter((e) => e.kind === "pitch")
    .map((event) => buildPlayScript(event, { stage: null, pacing: "realistic" }))
    .flatMap((script, i, all) => {
      const until = script.actors.find((a) => a.role === "batter")?.equipment.batUntil;
      return until !== undefined && until < script.duration && all[i + 1]
        ? [[script, all[i + 1]] as const]
        : [];
    })[0];
  const scene = new Scene();
  const bat = new LooseBats(scene);
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 200);
  const look = (x: number, y: number, z: number): void => {
    camera.position.set(x, y, z);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
  };
  look(0, 3, 12);
  bat.update(first, first.duration, camera);
  const [mesh] = scene.children;
  expect(mesh.visible).toBe(true);
  const lies = mesh.position.clone();
  bat.update(next, 0, camera);
  expect(mesh.visible).toBe(true);
  expect(mesh.position.distanceTo(lies)).toBe(0);
  look(0, 5, -40);
  bat.update(next, 0.1, camera);
  expect(mesh.visible).toBe(false);
  look(0, 3, 12);
  bat.update(next, 0.2, camera);
  expect(mesh.visible).toBe(false);
  bat.dispose();
});
