import { BALL_RADIUS, type Vec3 } from "@blipit/scene3d/field/geometry";
import { REST_SKELETON, solvePose } from "@blipit/scene3d/motion";
import { publicFile } from "@blipit/scene3d/publicFiles";
import { loadCharacterLibrary } from "@blipit/scene3d/renderer/characters";
import { loadCharacterAssets } from "@blipit/scene3d/renderer/characters/assets";
import { sampleBallHold } from "@blipit/scene3d/timeline/ballHold";
import { sampleActor, sampleBall, toLocal } from "@blipit/scene3d/timeline/sampling";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { SkinnedMesh } from "three";
import { Ray, Texture, TextureLoader, Triangle, Vector3 } from "three";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { type Stage, stageAfter } from "../timeline/stage";
import { label } from "./games.testHelper";

const FILES = publicFile("broadcast/characters");
const FULL = { quality: "high", baseUrl: "/" } as const;
/** Metres of leather that may sink into the ball, and of air that may show around it. */
const SUNK = 0.005;
const LOOSE = 0.02;
/** Ways out from the middle of the ball, evenly spread. */
const WAYS = Array.from({ length: 160 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 160;
  return new Vector3(Math.cos(i * 2.4), 0, Math.sin(i * 2.4))
    .multiplyScalar(Math.sqrt(1 - y * y))
    .setY(y);
});

const gloves = [
  ["pitcher", "P", "glove"],
  ["catcher", "C", "mitt"],
  ["shortstop", "SS", "glove"],
  ["first baseman", "1B", "first"],
] as const;
const game: PlayScript[] = [];
const hold = (script: PlayScript, role: (typeof gloves)[number][1]) => {
  const held = script.ball.find((s) => s.kind === "held" && s.by === role && s.hand === "glove");
  return held &&
    Math.min(held.t1, script.duration) - held.t0 >= 0.3 &&
    script.actors.some((a) => a.role === role)
    ? held
    : undefined;
};
beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.join(FILES, url.split("/broadcast/characters/")[1]));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  // Preserve the stage between plays, retaining only the first eight usable holds per role.
  const counts = gloves.map(() => 0);
  for (const seed of [42, 43]) {
    let stage: Stage | null = null;
    for (const event of playGame(seed).events) {
      const script = buildPlayScript(event, { stage, pacing: "realistic" });
      stage = stageAfter(script);
      let keep = false;
      gloves.forEach(([, role], i) => {
        if (counts[i] < 8 && hold(script, role)) {
          counts[i]++;
          keep = true;
        }
      });
      if (keep) game.push(script);
      if (counts.every((n) => n === 8)) return;
    }
  }
}, 300_000);
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Reported: the ball seems to glitch through the glove, on the pitcher and the catcher. */
it.each(gloves)(
  "holds the ball in the pocket: %s",
  async (_, role, part) => {
    const [library, assets] = [await loadCharacterLibrary(FULL), await loadCharacterAssets(FULL)];
    const parts = assets.levels.get("near")!;
    const gaps: { gap: number; name: string }[] = [];
    /** How well the way that the light comes in fits the gap in the leather, and whether any comes in deep down. */
    const comesIn: number[] = [];
    const deep: boolean[] = [];
    for (const script of game) {
      const held = hold(script, role);
      const track = script.actors.find((a) => a.role === role);
      if (!held || !track || gaps.length === 8) continue;
      const character = library.create({
        id: role,
        kind: "player",
        look: { primary: "#14305e", secondary: "#c8102e", home: true, abbreviation: "HOM" },
        jerseyName: "",
        jerseyNumber: "1",
        head: part === "mitt" ? "mask" : "cap",
        glove: part === "glove" ? "field" : part,
        throws: track.throws,
        catcherGear: part === "mitt",
      });
      character.setDistance(1);
      const t = (held.t0 + Math.min(held.t1, script.duration)) / 2;
      const { root, scale, pose } = sampleActor(track, t);
      character.applyPose(solvePose(pose, REST_SKELETON));
      character.object.updateMatrixWorld(true);
      const ball = new Vector3(...toLocal(root, scale, sampleBall(script, t)!));
      // The cap comes last so it can be lifted. Catchers wear guards after the mitt instead.
      const kit = character.object.children.find(
        (child) => (child as SkinnedMesh).geometry?.hasAttribute("decal") && child.visible,
      ) as SkinnedMesh;
      const after = part === "mitt" ? ["chest_protector", "shin_guard", "shin_guard"] : ["cap"];
      const count = (name: string) => parts.get(name)!.index.length;
      const end = kit.geometry.index!.count - after.reduce((sum, name) => sum + count(name), 0);
      let nearest = Infinity;
      const corner = (i: number) =>
        kit.getVertexPosition(kit.geometry.index!.getX(i), new Vector3());
      const [triangle, point] = [new Triangle(), new Vector3()];
      for (let i = end - count(part); i < end; i += 3) {
        triangle.set(corner(i), corner(i + 1), corner(i + 2));
        nearest = Math.min(nearest, triangle.closestPointToPoint(ball, point).distanceTo(ball));
      }
      // The light on the ball is worked out from where the glove opens, so that must be true of the leather.
      const { opens } = sampleBallHold(script, script.ball, t)!;
      const past = sampleBall(script, t)!.map((v, i) => v + opens[i]) as unknown as Vec3;
      const out = new Vector3(...toLocal(root, scale, past)).sub(ball).normalize();
      const free = new Vector3();
      for (const way of WAYS) {
        const ray = new Ray(ball, way);
        let isFree = true;
        for (let i = end - count(part); i < end && isFree; i += 3)
          isFree = !ray.intersectTriangle(corner(i), corner(i + 1), corner(i + 2), false, point);
        if (isFree) free.add(way);
        if (way.dot(out) < -0.5) deep.push(isFree);
      }
      comesIn.push(free.normalize().dot(out));
      gaps.push({ gap: nearest * scale - BALL_RADIUS, name: label(script, role, t) });
      character.dispose();
    }
    library.dispose();
    expect(gaps.length).toBeGreaterThan(role === "SS" || role === "1B" ? 0 : 7);
    // Within about 40 degrees, where the whole glove goes from open to shut.
    expect(Math.min(...comesIn)).toBeGreaterThan(0.75);
    expect(deep.filter(Boolean).length / deep.length).toBeLessThan(0.1);
    expect(gaps.filter(({ gap }) => gap < -SUNK || gap > LOOSE)).toEqual([]);
  },
  300_000,
);
