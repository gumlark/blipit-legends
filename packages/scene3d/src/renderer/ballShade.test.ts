import type { Camera, WebGLProgramParametersWithUniforms, WebGLRenderer } from "three";
import { Color, Group, MeshStandardMaterial, Scene, ShaderLib, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";

import { BALL_RADIUS } from "../field/geometry";
import { createFineShadow, lightRound, nearBall } from "./ballShade";
import { applySurface } from "./characters/characterMaterial";
import { shadowPlayer } from "./scene/contactSources";

const at = () => nearBall.heldBall.value.toArray();
const [game, spare] = [{}, {}];
const HELD = {
  at: [1, 2, 3],
  gloved: 1,
  metres: 20,
  inPicture: true,
  size: 0.05,
} as const;
const OTHER = { ...HELD, at: [40, 1, 50] } as const;

describe("the shade of a ball that somebody holds", () => {
  afterEach(() => {
    lightRound(game, null);
    lightRound(spare, null);
  });

  it("goes with the ball and ends when it is let go", () => {
    lightRound(game, HELD);
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
    lightRound(game, null);
    expect(at()[3]).toBe(0);
  });

  it("stays when another ball, which nobody holds, is drawn after it", () => {
    lightRound(game, HELD);
    lightRound(spare, null);
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
  });

  it("is that of the nearest ball in the picture while relievers hold others", () => {
    lightRound(game, HELD);
    lightRound(spare, { ...OTHER, metres: 70 });
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
    lightRound(spare, { ...OTHER, metres: 5, inPicture: false });
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
    lightRound(spare, { ...OTHER, metres: 5 });
    expect(at().slice(0, 3)).toEqual(OTHER.at);
    lightRound(spare, null);
    expect(at()).toEqual([1, 2, 3, BALL_RADIUS]);
  });

  it("tells the grass whether it rolls fast, and forgets it with the ball", () => {
    const rests = () => nearBall.ballRests.value;
    lightRound(game, { ...HELD, spin: 3 });
    expect(rests()).toBe(1);
    lightRound(game, { ...HELD, spin: 30 });
    expect(rests()).toBeGreaterThan(0.2);
    expect(rests()).toBeLessThan(0.8);
    lightRound(game, { ...HELD, spin: 90 });
    expect(rests()).toBe(0);
    lightRound(game, null);
    expect(rests()).toBe(1);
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
    expect(shader.uniforms).toMatchObject(nearBall);
    expect(shader.fragmentShader).toContain("#define RE_Direct RE_Direct_Behind");
    expect(shader.fragmentShader).toContain("besideBall( - vViewPosition, normal )");
    // Three calls the lamps after this, so they go through it.
    expect(shader.fragmentShader.indexOf("RE_Direct_Behind")).toBeLessThan(
      shader.fragmentShader.indexOf("#include <lights_fragment_begin>"),
    );
  });
});

describe("the fine shadow round a ball", () => {
  const drawn: { casters: string[]; lens: Camera }[] = [];
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    clear: () => {},
    render: (stage: Scene, lens: Camera) =>
      drawn.push({ casters: stage.children.map(({ name }) => name), lens }),
  } as unknown as WebGLRenderer;
  const toSun = new Vector3(0.6, 0.8, 0);
  const leather = new Color(0.4, 0.2, 0.1);

  /** Somebody whose joints are all in one place. */
  const somebody = (name: string, x: number): Group => {
    const root = new Group();
    Object.assign(root, {
      name,
      userData: { lining: { glove: leather, skin: new Color(1, 1, 1) } },
    });
    root.position.x = x;
    shadowPlayer(root, { joint: (_, out) => out.set(x, 1, 0) });
    return root;
  };
  const setup = () => {
    const scene = new Scene();
    scene.add(somebody("near", 0.2), somebody("beside", 0.6), somebody("far", 5), new Group());
    const shadow = createFineShadow(scene, { toSun, direct: 1 });
    const frame = () => {
      drawn.length = 0;
      scene.onBeforeRender(
        renderer,
        scene,
        null as never,
        null as never,
        null as never,
        null as never,
      );
      return drawn;
    };
    return { scene, shadow, frame };
  };
  const ball = { ...HELD, at: [0, 1, 0] } as const;
  const inUse = () => nearBall.fineLamp.value.w;

  afterEach(() => lightRound(game, null));

  it("is of everybody close to the ball, seen from the lamp, in the color of the glove", () => {
    const { shadow, frame, scene } = setup();
    // Everybody is drawn once behind the loading screen, so that the shaders are there in time.
    expect(frame().flatMap(({ casters }) => casters)).toEqual(["near", "beside", "far"]);
    expect(inUse()).toBe(0);
    lightRound(game, ball);
    const [{ casters, lens }, ...more] = frame();
    expect(more).toHaveLength(0);
    expect(casters).toEqual(["near", "beside"]);
    // They stay where they are in the park.
    expect(scene.children).toHaveLength(4);
    expect(scene.children.every(({ parent }) => parent === scene)).toBe(true);
    expect(lens.position.clone().normalize().y).toBeGreaterThan(0.8);
    expect(inUse()).toBe(1);
    expect(nearBall.lining.value.getHex()).toBe(leather.getHex());
    // The ball is in the middle of the map.
    const middle = new Vector3(0, 1, 0).applyMatrix4(nearBall.fineMatrix.value);
    expect(middle.x).toBeCloseTo(0.5);
    expect(middle.y).toBeCloseTo(0.5);
    // A shadow falls away from the lamp, so what is nearer to it is less deep.
    const before = new Vector3(0, 1, 0).addScaledVector(toSun, 0.1);
    expect(before.applyMatrix4(nearBall.fineMatrix.value).z).toBeLessThan(middle.z);
    shadow.dispose();
    expect(inUse()).toBe(0);
  });

  it.each([
    ["nobody is close", { at: [0, 1, 20] }],
    ["the ball is out of the picture", { inPicture: false }],
    ["it is too small in the picture", { size: 0.004 }],
  ] as const)("costs nothing when %s", (_, change) => {
    const { shadow, frame } = setup();
    lightRound(game, ball);
    frame();
    lightRound(game, { ...ball, ...change });
    expect(frame()).toHaveLength(0);
    expect(inUse()).toBe(0);
    shadow.dispose();
  });
});
