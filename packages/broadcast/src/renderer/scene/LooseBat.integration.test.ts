import { createIdentity } from "@blipit/scene3d/renderer/characters/identity";
import { handPoint } from "@blipit/scene3d/timeline/sampling";
import type { Mesh, MeshStandardMaterial } from "three";
import { Scene } from "three";
import { expect, it } from "vitest";

import { handPitch, handState } from "../../testing/handPlays.testHelper";
import { buildPlayScript } from "../../timeline/buildScript";
import { battingSide } from "../../timeline/cast";
import type { PlayScript } from "../../timeline/playScript";
import { LooseBat } from "./LooseBat";
import { personId } from "./rosters";

/** Hitters who let go of the bat: one after the other, from the top of the order. */
const drops = (["single", "walk", "double", "single", "fly_out", "walk"] as const).map(
  (result, batter) => {
    const before = handState({ batterIndex: [batter, 0] });
    return buildPlayScript(handPitch({ before, result }), { stage: null, pacing: "realistic" });
  },
);
const hitterOf = ({ actors }: PlayScript) => actors.find(({ role }) => role === "batter")!;

it.each(["L", "R"] as const)(
  "a dropped bat falls from the hand that had the knob, batting %s",
  (side) => {
    const own = drops.filter(
      (script) => battingSide(script.event.before, hitterOf(script).playerId!) === side,
    );
    expect(own.length).toBeGreaterThan(1);
    for (const script of own) {
      const batter = hitterOf(script);
      const dropped = batter.equipment.batUntil!;
      const scene = new Scene();
      const bat = new LooseBat(scene);
      bat.update(script, dropped);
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
  const bat = new LooseBat(scene);
  const colors = new Set<number>();
  for (const script of drops) {
    const { event } = script;
    const batter = hitterOf(script);
    const dropped = batter.equipment.batUntil!;
    bat.update(script, dropped);
    const id = personId(event.before, batter.team!, batter.playerId!);
    const { material } = scene.children[0] as Mesh<never, MeshStandardMaterial>;
    expect(material.color.getHex()).toBe(createIdentity({ id, kind: "player" }).bat);
    colors.add(material.color.getHex());
  }
  expect(colors.size).toBeGreaterThan(2);
  bat.dispose();
});
