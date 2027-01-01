import { Bone, Group, Mesh, MeshStandardMaterial, NoBlending, Scene, Vector3 } from "three";
import { expect, it } from "vitest";

import { MouthProps } from "../characters/habits/MouthProps";
import { CrewGear } from "../scene/CrewGear";
import { nativeMovement } from "./moving";

it.each(["low", "medium", "high", "ultra"] as const)(
  "reserves motion alpha for opaque props in a finished picture at %s",
  (quality) => {
    const moving = nativeMovement(quality);
    const scene = new Scene();
    const head = new Bone();
    const mouth = new MouthProps("batter", new Group(), head, new Vector3(), moving);
    const crew = new CrewGear(scene, moving);
    try {
      const materials: MeshStandardMaterial[] = [];
      const collect = (item: unknown) => {
        if (item instanceof Mesh && item.material instanceof MeshStandardMaterial)
          materials.push(item.material);
      };
      scene.traverse(collect);
      head.traverse(collect);
      // The gum and hose move independently of the camera. Droplets use real transparency.
      const opaque = materials.filter((material) => !material.transparent);
      expect(opaque).toHaveLength(2);
      for (const material of opaque) {
        expect(material.opacity).toBe(quality === "low" ? 1 : 0);
        if (quality !== "low") expect(material.blending).toBe(NoBlending);
      }
      expect(materials.find((material) => material.transparent)?.opacity).toBe(0.38);
      const chalk = moving(new MeshStandardMaterial({ transparent: true, opacity: 0.6 }));
      expect(chalk.opacity).toBe(0.6);
      expect(chalk.blending).not.toBe(NoBlending);
      chalk.dispose();
    } finally {
      mouth.dispose();
      crew.dispose();
    }
  },
);
