import { Color, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { STATIONS } from "../cameras/stations";
import { battingHelmet, benchTowel, mitt, mittYaw, towel } from "./dugoutGear";
import { DUGOUT, dugoutCentre, offsetPoint } from "./layout";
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
  it("leaves the shelf visible below the helmet lining and recesses the back", () => {
    const mesh = new MeshBuilder();
    battingHelmet(mesh, [0, 0, 0], 0, "#182232");
    const geometry = mesh.build();
    const helmet = new Mesh(geometry, new MeshBasicMaterial());
    const into = (y: number) =>
      new Raycaster(new Vector3(0, y, 1), new Vector3(0, 0, -1)).intersectObject(helmet);
    expect(into(0.02)).toHaveLength(0);
    expect(into(0.08)[0]!.point.z).toBeLessThan(-0.09);
    expect(geometry.index!.count / 3).toBeLessThanOrEqual(258);
    geometry.dispose();
    helmet.material.dispose();
  });

  it("curves the heel of the glove around both sides of the wrist", () => {
    const mesh = new MeshBuilder();
    mitt(mesh, [0, 0, 0], 0);
    const geometry = mesh.build();
    const glove = new Mesh(geometry, new MeshBasicMaterial());
    const heel = (x: number) =>
      new Raycaster(new Vector3(x, 0.032, 1), new Vector3(0, 0, -1)).intersectObject(glove)[0]!;
    const centre = heel(0).point.z;
    for (const side of [-1, 1]) {
      const edge = heel(side * 0.06);
      expect(centre - edge.point.z).toBeGreaterThan(0.015);
      expect(side * edge.normal!.x).toBeGreaterThan(0.45);
    }
    expect(geometry.index!.count / 3).toBeLessThanOrEqual(296);
    geometry.dispose();
    glove.material.dispose();
  });

  it.each([0, 1] as const)("shows the pocket from across the field in dugout %i", (team) => {
    const shelf = offsetPoint(dugoutCentre(team), DUGOUT.back - 0.16);
    const camera = new Vector3().fromArray(team === 0 ? STATIONS.low_first : STATIONS.low_third);
    const origin = [shelf[0], 1.49, shelf[1]] as const;
    const base = new Vector3(...origin);
    for (const turn of [0, 0.5, 1]) {
      const mesh = new MeshBuilder();
      mitt(mesh, origin, mittYaw(origin, turn));
      const geometry = mesh.build();
      const glove = new Mesh(geometry, new MeshBasicMaterial());
      const fromField = (height: number) => {
        const target = base.clone().add(new Vector3(0, height, 0));
        const direction = target.sub(camera).normalize();
        return new Raycaster(camera, direction).intersectObject(glove)[0]!;
      };
      const heel = fromField(0.03);
      const pocket = fromField(0.076);
      expect(pocket.distance - heel.distance).toBeGreaterThan(0.075);
      expect(pocket.face!.normal.dot(camera.clone().sub(base).normalize())).toBeGreaterThan(0);
      geometry.dispose();
      glove.material.dispose();
    }
  });

  it("leaves openings beside the web and separates the thumb from the curled fingers", () => {
    const mesh = new MeshBuilder();
    mitt(mesh, [0, 0, 0], 0);
    const geometry = mesh.build();
    const glove = new Mesh(geometry, new MeshBasicMaterial());
    const at = (x: number, y: number) =>
      new Raycaster(new Vector3(x, y, 1), new Vector3(0, 0, -1)).intersectObject(glove)[0];
    // Across the sloping web from the index finger to the thumb.
    expect(at(0.008, 0.132)).toBeDefined();
    expect(at(0.035, 0.116)).toBeUndefined();
    expect(at(0.049, 0.108)).toBeDefined();
    expect(at(0.064, 0.1)).toBeUndefined();
    expect(at(0.102, 0.09)).toBeDefined();
    expect(at(-0.105, 0.11)!.point.z - at(-0.049, 0.16)!.point.z).toBeGreaterThan(0.04);
    geometry.dispose();
    glove.material.dispose();
  });

  it("varies the leather while keeping the creases darker and the glove on the shelf", () => {
    const hides = new Set<string>();
    for (const tone of [0.1, 0.5, 0.9]) {
      const mesh = new MeshBuilder();
      mitt(mesh, [0, 0, 0], 0, tone);
      const geometry = mesh.build();
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      expect(min.y).toBeCloseTo(0, 5);
      expect(max.x - min.x).toBeGreaterThan(0.24);
      expect(max.y).toBeLessThan(0.2);
      const glove = new Mesh(geometry, new MeshBasicMaterial());
      const colorAt = (height: number) => {
        const ray = new Raycaster(new Vector3(0, height, 1), new Vector3(0, 0, -1));
        const hit = ray.intersectObject(glove)[0]!;
        return new Color().fromBufferAttribute(geometry.getAttribute("color"), hit.face!.a);
      };
      const hide = colorAt(0.02);
      hides.add(hide.getHexString());
      expect(colorAt(0.076).r).toBeLessThan(hide.r);
      geometry.dispose();
      glove.material.dispose();
    }
    expect(hides.size).toBe(3);
  });

  it("rounds the towel lip and keeps the coil visible above the recessed cloth", () => {
    const mesh = new MeshBuilder();
    towel(mesh, [0, 0, 0], 0, "#305655");
    const geometry = mesh.build();
    const p = geometry.getAttribute("position");
    const lip = new Set<string>();
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getZ(i) - 0.12) < 1e-6 && Math.hypot(p.getX(i), p.getY(i) - 0.064) > 0.06)
        lip.add([p.getX(i), p.getY(i)].map((x) => Math.round(x * 10000)).join("/"));
    }
    expect(lip.size).toBeGreaterThanOrEqual(16);
    // Look along the roll. A ray through the seam should hit it in front of the cloth.
    const roll = new Mesh(geometry, new MeshBasicMaterial());
    const hits = new Raycaster(new Vector3(0.041, 0.064, 1), new Vector3(0, 0, -1)).intersectObject(
      roll,
    );
    expect(hits[0]!.point.z - hits.at(-1)!.point.z).toBeGreaterThan(0.001);
    roll.material.dispose();
    expect(geometry.index!.count / 3).toBeLessThanOrEqual(168);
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
