import type { WebGLProgramParametersWithUniforms } from "three";
import { MeshStandardMaterial, ShaderLib } from "three";
import { afterEach, describe, expect, it } from "vitest";

import { BALL_RADIUS } from "../field/geometry";
import { heldBall, shadeHand } from "./ballShade";
import { applySurface } from "./characters/characterMaterial";

const at = () => heldBall.heldBall.value.toArray();
const [game, spare] = [{}, {}];
const HELD = { at: [1, 2, 3], share: 1, metres: 20, inPicture: true } as const;
const OTHER = { ...HELD, at: [40, 1, 50] } as const;

describe("the shade of a ball that somebody holds", () => {
  afterEach(() => {
    shadeHand(game, null);
    shadeHand(spare, null);
  });

  it("goes with the ball and ends when it is let go", () => {
    shadeHand(game, HELD);
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
    shadeHand(game, null);
    expect(at()[3]).toBe(0);
  });

  it("stays when another ball, which nobody holds, is drawn after it", () => {
    shadeHand(game, HELD);
    shadeHand(spare, null);
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
  });

  it("is that of the nearest ball in the picture while relievers hold others", () => {
    shadeHand(game, HELD);
    shadeHand(spare, { ...OTHER, metres: 70 });
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
    shadeHand(spare, { ...OTHER, metres: 5, inPicture: false });
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
    shadeHand(spare, { ...OTHER, metres: 5 });
    expect(at().slice(0, 3)).toEqual(OTHER.at);
    shadeHand(spare, null);
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
  });

  it("falls on leather and skin, in the sun and out of it", () => {
    const material = new MeshStandardMaterial();
    const own = { head: "", light: "", color: "", rough: "1.0", metal: "0.0", bumps: "vec3 mapN" };
    applySurface(material, { name: "test", uniforms: {}, ...own });
    const { vertexShader, fragmentShader } = ShaderLib.physical;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    material.onBeforeCompile(
      shader as unknown as WebGLProgramParametersWithUniforms,
      null as never,
    );
    expect(shader.uniforms).toMatchObject(heldBall);
    expect(shader.fragmentShader).toContain("#define RE_Direct RE_Direct_Behind");
    expect(shader.fragmentShader).toContain("besideBall( - vViewPosition, normal )");
    // Three calls the lamps after this, so they go through it.
    expect(shader.fragmentShader.indexOf("RE_Direct_Behind")).toBeLessThan(
      shader.fragmentShader.indexOf("#include <lights_fragment_begin>"),
    );
  });
});
