import { Vector3 } from "three";
import { expect, it, vi } from "vitest";

import { BALL_RADIUS } from "../../field/geometry";
import { HEIGHT, pitch, setUp } from "./ZoneView.testHelper";

it("lies over the finished picture and never shows in the park itself", () => {
  const { group, renderer, seen, draw } = setUp();
  expect(group.visible).toBe(false);
  draw(null, null);
  draw(2.2, null);
  expect(seen).toEqual([
    { visible: true, trail: false, autoClear: false },
    { visible: true, trail: true, autoClear: false },
  ]);
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
  expect(group.visible).toBe(false);
  expect(renderer.autoClear).toBe(true);
});

it("puts the mark where the ball crossed, at the size of a ball", () => {
  const { box, trail, camera, draw } = setUp();
  draw(pitch.cross, "ball");
  const [x, y, z] = pitch.at(pitch.cross);
  expect(box.material.uniforms.ball.value.toArray()).toEqual([x, y, BALL_RADIUS]);
  expect(box.material.uniforms.verdict.value).toBe(2);
  const { metre } = box.material.uniforms;
  const top = new Vector3(x, y + BALL_RADIUS, z).project(camera).y;
  const bottom = new Vector3(x, y - BALL_RADIUS, z).project(camera).y;
  expect((2 * BALL_RADIUS * metre.value) / (((top - bottom) / 2) * HEIGHT)).toBeCloseTo(1, 1);

  // The trail's last point is that same place.
  const { position } = trail.geometry.attributes;
  const last = position.count - 1;
  expect(position.getX(last)).toBeCloseTo(x, 5);
  expect(position.getY(last)).toBeCloseTo(y, 5);
  expect(position.getZ(last)).toBeCloseTo(z, 5);
  expect(trail.material.uniforms.head.value).toBe(1);
  draw(pitch.cross, "strike");
  expect(box.material.uniforms.verdict.value).toBe(1);
});

it("works a pitch out once, not on every frame", () => {
  const { trail, draw } = setUp();
  draw(2.1, null);
  const { version } = trail.geometry.attributes.position as unknown as { version: number };
  draw(2.3, null);
  expect(trail.geometry.attributes.position).toMatchObject({ version });
});

it("frees what it holds", () => {
  const { scene, view, box, trail } = setUp();
  const freed = vi.fn();
  for (const mesh of [box, trail]) {
    mesh.geometry.addEventListener("dispose", freed);
    mesh.material.addEventListener("dispose", freed);
  }
  view.dispose();
  expect(freed).toHaveBeenCalledTimes(4);
  expect(scene.children).toHaveLength(0);
});
