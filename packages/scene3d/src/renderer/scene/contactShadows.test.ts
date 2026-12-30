import { Group, Mesh, PerspectiveCamera, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { BALL_RADIUS, RUBBER } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import { REST_SKELETON, sampleMotion, solvePose } from "../../motion";
import { CharacterRig } from "../characters/rig";
import { BallView } from "./BallView";
import { createContactLayer } from "./contactShadows";
import { shadowBat, shadowPlayer } from "./contactSources";

const setup = (toLight?: Vector3) => {
  const scene = new Scene();
  const previous = vi.fn();
  scene.onBeforeRender = previous;
  const layer = createContactLayer(scene, toLight);
  scene.add(layer.mesh);
  const frame = () => {
    scene.updateMatrixWorld();
    Reflect.apply(scene.onBeforeRender, scene, []);
    const { geometry } = layer.mesh;
    const { position, strength } = geometry.attributes;
    return Array.from({ length: geometry.drawRange.count / 6 }, (_, i) => {
      const pts = [0, 1, 2, 3].map((j) => new Vector3().fromBufferAttribute(position, 4 * i + j));
      const centre = new Vector3().lerpVectors(pts[0], pts[2], 0.5);
      return { centre, power: strength.getX(4 * i), span: pts[0].distanceTo(pts[2]) };
    });
  };
  return { scene, layer, frame, previous };
};

describe("ground contact under moving objects", () => {
  it.each(["L", "R"] as const)(
    "uses the posed %s sliding hip and foot after root motion and scaling",
    (side) => {
      const { scene, layer, frame } = setup();
      const root = new Group();
      const rig = new CharacterRig();
      const pose = sampleMotion("field_slide", 0.62, { side });
      rig.apply(solvePose(pose, REST_SKELETON));
      root.add(rig.root);
      root.position.set(-12, 0, -33);
      root.rotation.y = 1.1;
      root.scale.setScalar(1.08);
      shadowPlayer(root, {
        joint: (bone, p) => p.setFromMatrixPosition(rig.bone(bone).matrixWorld),
      });
      scene.add(root);
      const patches = frame();
      expect(patches.length).toBeGreaterThanOrEqual(2);
      for (const name of ["pelvis", side === "R" ? "foot_r" : "foot_l"]) {
        const joint = rig.bone(name).getWorldPosition(new Vector3()).setY(0);
        expect(
          patches.some(({ centre, power }) => centre.distanceTo(joint) < 0.17 && power > 0.02),
        ).toBe(true);
      }
      // The motion carries the player several metres from the root.
      expect(
        patches.every(({ centre, power }) => centre.distanceTo(root.position) > 1.8 && power < 0.4),
      ).toBe(true);
      root.position.y = 0.5;
      expect(frame()).toHaveLength(0);
      root.position.y = 0;
      root.visible = false;
      expect(frame()).toHaveLength(0);
      rig.dispose();
      layer.dispose();
    },
  );

  it("follows the visible baseball on the mound and fades as it rises", () => {
    const { scene, layer, frame } = setup();
    const view = new BallView(scene);
    const camera = new PerspectiveCamera(45, 1);
    const [x, z] = RUBBER;
    const h = groundHeight(x, z);
    camera.position.set(x, 2, z + 1);
    const show = (height: number) => {
      const at = [x, h + BALL_RADIUS + height, z] as const;
      view.update(at, { time: 0, ball: [{ kind: "dead", t0: 0, t1: 1, at }] }, camera);
      return frame();
    };
    const patch = show(0)[0];
    expect(patch.centre.y).toBeCloseTo(h, 2);
    // Dark enough to close the gap that the shadow map leaves right under it.
    expect(patch.power).toBeGreaterThan(0.8);
    const ball = scene.children.find((o) => o.castShadow)!;
    expect(ball.receiveShadow).toBe(true);
    ball.rotation.x = Math.PI / 2;
    expect(frame()[0]).toEqual(patch);
    ball.rotation.x = Math.PI;
    expect(frame()[0]).toEqual(patch);
    expect(show(0.05)[0].power).toBeLessThan(patch.power);
    expect(show(1)).toHaveLength(0);
    camera.position.z += 120;
    const [distant, ...cast] = show(0);
    expect(cast).toHaveLength(1);
    expect(distant.span).toBeGreaterThan(patch.span);
    expect(distant.power).toBeCloseTo(patch.power);
    view.update(null, { time: 0, ball: [] }, camera);
    expect(frame()).toHaveLength(0);
    view.dispose();
    layer.dispose();
  });

  it("casts the shadow of a ball that is far away onto the ground, away from the light", () => {
    const { scene, layer, frame } = setup(new Vector3(0.6, 0.8, 0));
    const view = new BallView(scene);
    const camera = new PerspectiveCamera(45, 1);
    camera.position.set(0, 8, 0);
    const show = (height: number) => {
      const at = [10, BALL_RADIUS + height, -100] as const;
      view.update(at, { time: 0, ball: [{ kind: "dead", t0: 0, t1: 1, at }] }, camera);
      return frame().at(-1)!;
    };
    const [low, high] = [show(0), show(8)];
    // Lying on the ground, only the light's slant takes it from under the ball.
    expect(low.centre.x).toBeGreaterThan(9.5);
    expect(high.centre.x).toBeCloseTo(4, 0);
    expect(high.centre.y).toBeCloseTo(0, 2);
    expect(low.power).toBeGreaterThan(0.4);
    expect(high.power).toBeLessThan(low.power);
    expect(high.power).toBeGreaterThan(0.1);
    // One shadow is enough.
    const ball = scene.children.find((o) => o instanceof Mesh && o !== layer.mesh)!;
    expect(ball.castShadow).toBe(false);
    view.dispose();
    layer.dispose();
  });

  it("follows a grounded bat barrel, clears hidden props and restores the scene hook", () => {
    const { scene, layer, frame, previous } = setup();
    const bat = new Mesh();
    bat.position.set(2, 0.034, -2);
    bat.rotation.z = -Math.PI / 2;
    shadowBat(bat);
    scene.add(bat);
    const flat = frame();
    expect(flat).toHaveLength(1);
    expect(flat[0].span).toBeGreaterThan(0.78);
    expect(flat[0].centre.x).toBeCloseTo(2.35, 1);
    bat.rotation.z = 0;
    expect(frame()[0].span).toBeLessThan(0.3);
    bat.visible = false;
    expect(frame()).toHaveLength(0);
    expect(previous).toHaveBeenCalledTimes(3);
    expect(layer.mesh.material.depthWrite).toBe(false);
    layer.dispose();
    expect(scene.onBeforeRender).toBe(previous);
  });
});
