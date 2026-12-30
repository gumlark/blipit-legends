/**
 * What each kind of glove holds, spot by spot: `yarn tsx scripts/physics/glove-map.ts`. O is held, x
 * comes out or glances off, a dot is not touched. The fielder's glove is compared with the rule that
 * stands in for Rapier.
 */
import type { BatPhysics } from "@blipit/engine";
import { log } from "node:console";

import { gloveContact } from "../../packages/engine/src/physics/glove";
import {
  type Closing,
  closingOf,
  type GloveKind,
  GLOVES,
  READY,
} from "../../packages/engine/src/physics/pocket";
import { loadGamePhysics } from "../../src/features/gameplay/engineAdapter/physics";

const MARK = { held: "O", deflected: "x", missed: "." } as const;
const still = { x: 0, y: 0, z: 0 };
const HANDS: Record<string, Closing> = {
  ready: READY,
  "weak and late": closingOf(2, 2),
};

const main = async () => {
  const rapier = await loadGamePhysics();
  const rule = { ...rapier, flyInto: undefined };
  let [asked, spent] = [0, 0];

  const map = (name: string, physics: BatPhysics, kind: GloveKind, fingers: Closing) => {
    for (const speed of [8, 20, 34, 47]) {
      const at = (x: number, y: number) => {
        const start = performance.now();
        const { kind: result } = gloveContact(physics, { ...still, z: speed }, still, x, y, {
          glove: GLOVES[kind],
          fingers,
        });
        spent += performance.now() - start;
        asked++;
        return MARK[result];
      };
      const across = Array.from({ length: 17 }, (_, i) => at(i * 0.01, 0)).join("");
      const along = Array.from({ length: 21 }, (_, i) => at(0, i * 0.01)).join("");
      let [held, all] = [0, 0];
      for (let x = -0.12; x <= 0.12; x += 0.015)
        for (let y = -0.15; y <= 0.15; y += 0.015) {
          held += Number(at(x, y) === "O");
          all++;
        }
      log(`${name.padEnd(24)} ${speed} m/s`.padEnd(32), across, along, `${held} of ${all}`);
    }
  };

  log("Every centimetre from the middle, across the palm and along the fingers");
  map("the old rule", rule, "fielder", READY);
  const spentOnRule = spent;
  [asked, spent] = [0, 0];
  for (const kind of Object.keys(GLOVES) as GloveKind[])
    for (const [hand, fingers] of Object.entries(HANDS))
      map(`${kind}, ${hand}`, rapier, kind, fingers);
  log(`${(spent / asked).toFixed(2)} ms each; the rule ${spentOnRule.toFixed(0)} ms in all`);
};
void main();
