import { describe, expect, it } from "vitest";

import { battingHelmet, benchTowel, mitt, towel } from "./dugoutGear";
import { MeshBuilder } from "./meshBuilder";

describe("gear behind the batter", () => {
  it("faces the cloth up over the bench and out toward the field below the fold", () => {
    const mesh = new MeshBuilder();
    benchTowel(mesh, [0, 0, 0], 0, "#387489");
    const geometry = mesh.build();
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    let across = 0,
      hanging = 0;
    for (let i = 0; i < position.count; i++) {
      if (position.getZ(i) < 0) {
        expect(normal.getY(i)).toBeGreaterThan(0.85);
        across++;
      }
      if (position.getY(i) < -0.05) {
        expect(normal.getZ(i)).toBeGreaterThan(0.7);
        hanging++;
      }
    }
    expect(across).toBeGreaterThan(0);
    expect(hanging).toBeGreaterThan(0);
    geometry.dispose();
  });
  it.each([0, Math.PI / 2, Math.PI])("points the bill toward the field at yaw %f", (yaw) => {
    const mesh = new MeshBuilder();
    battingHelmet(mesh, [0, 1.49, 0], yaw, "#e76216");
    const geometry = mesh.build();
    const p = geometry.getAttribute("position");
    const front = Array.from(
      { length: p.count },
      (_, i) => p.getX(i) * Math.sin(yaw) + p.getZ(i) * Math.cos(yaw),
    );
    expect(Math.max(...front)).toBeGreaterThan(0.18);
    expect(Math.min(...front)).toBeGreaterThan(-0.16);
    // Only the ear guards touch the shelf. The opening is clear under the bill.
    const low = front.filter((_, i) => p.getY(i) < 1.51);
    expect(low.length).toBeGreaterThan(0);
    expect(Math.max(...low)).toBeLessThan(0.06);
    geometry.dispose();
  });
  it("blends the shell around the crown while keeping the bill and liner separate", () => {
    const mesh = new MeshBuilder();
    battingHelmet(mesh, [1, 2, 3], 0.67, "#dc550c");
    const geometry = mesh.build();
    const p = geometry.getAttribute("position");
    const n = geometry.getAttribute("normal");
    const ring = new Map<string, number[]>();
    for (let i = 0; i < p.count; i++) {
      const normal = [n.getX(i), n.getY(i), n.getZ(i)];
      expect(Math.hypot(...normal)).toBeCloseTo(1);
      if (Math.abs(p.getY(i) - 2.16) > 1e-5) continue;
      const key = [p.getX(i), p.getZ(i)].map((x) => x.toFixed(5)).join("/");
      const previous = ring.get(key);
      if (previous) normal.forEach((v, j) => expect(v).toBeCloseTo(previous[j]!, 5));
      ring.set(key, normal);
      expect((p.getX(i) - 1) * normal[0]! + (p.getZ(i) - 3) * normal[2]!).toBeGreaterThan(0);
    }
    expect(ring.size).toBeGreaterThan(8);
    geometry.dispose();
  });
  it("fits the shelf, leaving room for the next item in the same painted batch", () => {
    const mesh = new MeshBuilder();
    mitt(mesh, [0, 0, 0], 0.45);
    towel(mesh, [0, 0, 0], 0, "#305655");
    battingHelmet(mesh, [0, 0, 0], -0.35, "#e76216");
    const geometry = mesh.build();
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(min.y).toBeCloseTo(0);
    expect(max.y).toBeLessThan(0.31);
    expect(Math.max(-min.x, max.x)).toBeLessThan(0.17);
    expect(geometry.index!.count / 3).toBeLessThan(900);
    geometry.dispose();
  });
});
