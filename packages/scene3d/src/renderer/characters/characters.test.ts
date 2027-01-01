import type { JerseyStripes } from "@blipit/league";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Quaternion,
  Texture,
  TextureLoader,
  Vector3,
} from "three";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import rest from "../../motion/skeletonRest.json";
import { BONES, type SolvedPose } from "../../motion/types";
import type { CharacterSpec } from "../types";
import { loadCharacterLibrary } from ".";
import { alongArm } from "./alongArm";
import { DECAL_RECTS, decalAt } from "./assemble";
import { loadCharacterAssets } from "./assets";
import { chooseLevel } from "./character";
import { createDecals, DECAL_TILES, decalInks } from "./decals";
import { BALD_FACE } from "./features/facePaint";
import { createIdentity } from "./identity";
import { contrasting, createOutfit, letterColor, trimmingOf } from "./outfit";
import people from "./people.json";
import { CharacterRig, MIRRORED_BONES, RIG_BONES } from "./rig";

/** Loading is checked on made-up files, so nobody has to be built from them. */
vi.mock("./character", async (original) => {
  const real = await original<typeof import("./character")>();
  return { ...real, createCharacter: () => ({ dispose: () => {} }) };
});
/** Stitching and reshaping real heads and hips have checks of their own. */
vi.mock("./sewing", () => ({ sewTogether: <T>(parts: T) => parts }));
vi.mock("./hips", () => ({ easeHips: <T>(_name: string, part: T) => part }));
vi.mock("./features/crown", () => ({ withCrown: <T>(head: T) => head }));
vi.mock("./features/lentHead", async (original) => ({
  ...(await original<typeof import("./features/lentHead")>()),
  lendHead: <T>(heads: T) => heads,
  withinPhoto: <T>(heads: T) => heads,
}));
/** Every model file holds one small box, called a jersey. */
vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    setMeshoptDecoder() {
      return this;
    }
    async parseAsync() {
      const geometry = new BoxGeometry(0.2, 0.2, 0.2);
      const { count } = geometry.attributes.position!;
      for (const [name, size] of [
        ["skinIndex", 4],
        ["skinWeight", 4],
        ["_zone", 1],
      ] as const)
        geometry.setAttribute(name, new Float32BufferAttribute(count * size, size));
      const mesh = new Mesh(geometry);
      mesh.name = "jersey";
      return { scene: new Group().add(mesh) };
    }
  },
}));

const FOLDER = path.resolve("public/broadcast/characters");

const player: CharacterSpec = {
  id: "player-1",
  kind: "player",
  look: { primary: "#14305e", secondary: "#c8102e", home: true, abbreviation: "HAW" },
  jerseyName: "Rivera",
  jerseyNumber: "27",
  head: "cap",
  glove: "none",
  throws: "R",
  catcherGear: false,
};
const catcher: CharacterSpec = { ...player, head: "mask", glove: "mitt", catcherGear: true };

const pose = (turns: Partial<Record<string, Quaternion>> = {}): SolvedPose =>
  ({
    pelvisPosition: rest.bones.pelvis.position,
    rotations: Object.fromEntries(
      BONES.map((name) => [name, (turns[name] ?? new Quaternion()).toArray()]),
    ),
  }) as unknown as SolvedPose;

const serveFiles = () => {
  vi.stubGlobal("fetch", async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => {
    const image = Object.assign(new Image(), { width: 1024, height: 1024 });
    return new Texture(image);
  });
};
beforeAll(serveFiles);
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("shipped models", () => {
  it.each(people)("have a model and both pictures of $face", ({ face }) => {
    const { size } = statSync(path.join(FOLDER, "faces", `${face}.glb`));
    expect(size).toBeGreaterThan(40 * 1024);
    for (const [name, side] of [
      [face, 1024],
      [`${face}-normal`, 512],
    ] as const) {
      const picture = readFileSync(path.join(FOLDER, "faces", `${name}.webp`));
      expect(picture.toString("latin1", 0, 16)).toMatch(/^RIFF.{4}WEBPVP8 $/s);
      // Width and height of a lossy WebP.
      expect([picture.readUInt16LE(26), picture.readUInt16LE(28)]).toEqual([side, side]);
    }
  });

  it("have no pictures of anybody who is not listed", () => {
    const shipped = readdirSync(path.join(FOLDER, "faces")).map((file) => file.split(".")[0]);
    const listed = people.flatMap(({ face }) => [face, `${face}-normal`]);
    expect([...new Set(shipped)].sort()).toEqual(listed.sort());
  });

  it("stay small, face by face", () => {
    for (const { face } of people) {
      const files = [`${face}.glb`, `${face}.webp`, `${face}-normal.webp`];
      const bytes = files.reduce((n, f) => n + statSync(path.join(FOLDER, "faces", f)).size, 0);
      expect(bytes, face).toBeLessThan(190 * 1024);
    }
  });

  it("stay within the download budget", () => {
    const files = readdirSync(FOLDER, { recursive: true, encoding: "utf8" });
    const total = files.reduce((n, f) => n + statSync(path.join(FOLDER, f)).size, 0);
    expect(total).toBeLessThan(7.5 * 1024 * 1024);
  });
});

describe("identity", () => {
  const many = Array.from({ length: 200 }, (_, i) =>
    createIdentity({ id: `p${i}`, kind: "player" }),
  );

  it("never changes for one person and varies across a league", () => {
    expect(createIdentity(player)).toEqual(createIdentity({ ...player }));
    expect(new Set(many.map((m) => JSON.stringify(m))).size).toBeGreaterThan(190);
    expect(new Set(many.map((m) => m.skin)).size).toBeGreaterThanOrEqual(6);
    expect(new Set(many.map((m) => m.face)).size).toBeGreaterThanOrEqual(18);
  });

  it("gives umpires and coaches older faces than players", () => {
    const veterans = new Set(people.filter((p) => p.veteran).map((p) => p.face));
    expect(many.some((m) => veterans.has(m.face))).toBe(false);
    for (let i = 0; i < 20; i++) {
      expect(veterans.has(createIdentity({ id: `u${i}`, kind: "umpire" }).face)).toBe(true);
    }
  });

  it("takes size and build from the spec", () => {
    const physique = { height: 1.08, heavy: 0.4, lean: 0, power: 0.3 };
    const { scale, shapes, face } = createIdentity({ ...player, physique });
    expect(scale).toBe(1.08);
    expect(shapes).toEqual({ heavy: 0.4, lean: 0, power: 0.3 });
    expect(face).toBe(createIdentity(player).face);
  });

  it("does not touch Math.random", () => {
    const random = vi.spyOn(Math, "random");
    createIdentity(player);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });
});

describe("outfit", () => {
  const wearing = (spec: CharacterSpec) =>
    createOutfit(spec, createIdentity(spec)).kit.map((p) => p.part);

  it("dresses each role", () => {
    expect(wearing(player)).toContain("cap");
    expect(wearing({ ...player, head: "helmet" })).toContain("helmet");
    expect(wearing(catcher)).toEqual(
      expect.arrayContaining(["catcher_helmet", "mask", "mitt", "chest_protector", "shin_guard"]),
    );
  });

  it("puts the glove on the hand that does not throw, and hides that hand", () => {
    for (const throws of ["L", "R"] as const) {
      const spec: CharacterSpec = { ...player, glove: "field", throws };
      const { kit, skin } = createOutfit(spec, createIdentity(spec));
      const right = throws === "L";
      expect(!!kit.find((p) => p.part === "glove")!.mirrored).toBe(right);
      const hands = skin.filter((p) => p.part === "hand");
      expect(hands.map((p) => !!p.mirrored)).toEqual([!right]);
    }
  });

  it("colors home, road and umpire uniforms from the spec", () => {
    const base = (spec: CharacterSpec) => createOutfit(spec, createIdentity(spec)).paints;
    const road = base({ ...player, look: { ...player.look!, home: false } });
    expect(base(player).cap.base).toBe(0x14305e);
    expect(base(player).jersey.base).not.toBe(road.jersey.base);
    const umpire: CharacterSpec = { ...player, kind: "umpire", look: null };
    expect(base(umpire).jersey.base).toBe(0x1c2230);
    expect(createOutfit(umpire, createIdentity(umpire)).trimming).toEqual([0, 1, 0]);
  });

  it("gives the grounds crew plain work clothes in the club's color, home and road alike", () => {
    for (const home of [true, false]) {
      const crew: CharacterSpec = { ...player, kind: "crew", look: { ...player.look!, home } };
      const { paints, trimming } = createOutfit(crew, createIdentity(crew));
      expect(paints.jersey.base).toBe(paints.cap.base);
      expect(paints.pants.base).not.toBe(0xffffff);
      expect(paints.pants.trim).toBe(paints.pants.base);
      expect(trimming).toEqual([0, 0, 0]);
    }
  });

  it("falls back when a color cannot be read or would not stand out", () => {
    const spec = { ...player, look: { ...player.look!, primary: "teal" } };
    expect(createOutfit(spec, createIdentity(spec)).paints.cap.base).toBe(0x1f3a68);
    expect(contrasting(0xffffff, 0xfefefe)).not.toBe(0xfefefe);
    expect(contrasting(0xffffff, 0x14305e)).toBe(0x14305e);
    const gray = 0x9ea2a7;
    expect(letterColor(gray, 0xffffff, 0x14305e), "pale club on road gray").toBe(0x14305e);
    expect(letterColor(0xffffff, 0xc8102e, 0x14305e), "keeps its first color").toBe(0xc8102e);
    expect(letterColor(gray, 0xa0a0a0, 0xb0b0b0), "two grays").toBe(0x17181b);
  });
});

describe("club styles", () => {
  const clubs = Array.from({ length: 60 }, (_, i) => ({
    ...player.look!,
    primary: `#${(i * 40503 + 4096).toString(16).padStart(6, "0")}`,
  }));

  it("gives every club one style, with pinstripes only at home", () => {
    const home = clubs.map((look) => trimmingOf(look));
    expect(home).toEqual(clubs.map((look) => trimmingOf({ ...look })));
    expect(new Set(home.map(String)).size, "styles in use").toBe(4);
    clubs.forEach((look, i) => {
      const road = trimmingOf({ ...look, home: false });
      expect(road[2]).toBe(0);
      if (!home[i][2]) expect(road).toEqual(home[i]);
    });
  });

  it("wears the stripes its user picked, and none if they want none", () => {
    const wearing = (stripes: JerseyStripes, home = true) =>
      trimmingOf({
        ...player.look!,
        home,
        logo: { id: "ct_a", name: "Hawks", jersey: { stripes } },
      });
    expect(wearing("front")).toEqual([1, 0, 0]);
    expect(wearing("frontAndSleeves")).toEqual([1, 1, 0]);
    expect(wearing("pinstripes")).toEqual([0, 0, 1]);
    expect(wearing("pinstripes", false)).toEqual(wearing("sleeves"));
    expect(wearing("none")).toEqual([0, 0, 0]);
  });

  it("borders letters in a color that stands out from the letter's jersey", () => {
    for (const look of clubs) {
      const outfit = createOutfit({ ...player, look }, createIdentity(player));
      const [border, ink] = decalInks(outfit).map((c) => c.getHex());
      expect(ink).toBe(outfit.paints.jersey.trim);
      expect(border).not.toBe(ink);
    }
  });
});

describe("lettering", () => {
  it("writes other alphabets in capitals too", () => {
    const written: string[] = [];
    const g = new Proxy({} as Record<string, unknown>, {
      get: (own, name: string) =>
        own[name] ?? ((text: string) => void (name === "fillText" && written.push(text))),
    });
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(g as unknown as null);
    createDecals({ ...player, jerseyName: "Иванов" }, 256);
    getContext.mockRestore();
    expect(written).toEqual(["ИВАНОВ"]);
  });

  const read = (name: "back" | "chest", u: number) => {
    const [x, , w] = DECAL_RECTS[Object.keys(DECAL_TILES).indexOf(name)];
    return x + (u + 0.5) * w;
  };

  it("reads left to right from the front and from behind", () => {
    // The figure's left is +x: on the viewer's right from the front, on their left from behind.
    const [left] = decalAt("jersey", 0.1, 1.32, 0.1);
    const [right] = decalAt("jersey", -0.1, 1.32, 0.1);
    expect(read("chest", left)).toBeGreaterThan(read("chest", right));
    expect(read("back", left)).toBeLessThan(read("back", right));
  });

  it("never sweeps across a sleeve where front meets back", () => {
    for (const x of [-0.35, 0.35]) {
      const front = decalAt("jersey", x, 1.4, 0.001)[0];
      const back = decalAt("jersey", x, 1.4, -0.001)[0];
      expect(Math.sign(front)).toBe(Math.sign(back));
      expect(Math.min(Math.abs(front), Math.abs(back))).toBeGreaterThan(0.5);
    }
  });

  it("leaves everything else blank", () => {
    expect(Math.abs(decalAt("pants", 0, 1, 0)[0])).toBeGreaterThan(0.5);
    expect(decalAt("cap", 0, 1.8, -0.05)[1]).toBeGreaterThan(0.5);
    expect(decalAt("cap", 0, 1.806, 0.15).slice(0, 2)).toEqual([0, 0]);
  });
});

describe("sleeves", () => {
  it("measures along the arm and ignores the flank below it", () => {
    const [shoulder, elbow] = [rest.bones.upperarm_l.position, rest.bones.lowerarm_l.position];
    expect(alongArm(elbow[0], elbow[1], elbow[2])).toBeCloseTo(1, 5);
    const middle = shoulder.map((s, k) => (s + elbow[k]) / 2);
    expect(alongArm(middle[0], middle[1], middle[2])).toBeCloseTo(0.5, 5);
    expect(alongArm(-middle[0], middle[1], middle[2])).toBeCloseTo(0.5, 5);
    expect(alongArm(0, 1.3, 0.1)).toBe(-1);
    expect(alongArm(0.19, 1.1, 0.02)).toBe(-1);
  });
});

describe("rig", () => {
  const X = new Vector3(1, 0, 0);

  it("pairs left and right bones", () => {
    MIRRORED_BONES.forEach((other, i) => expect(MIRRORED_BONES[other]).toBe(i));
    expect(RIG_BONES[MIRRORED_BONES[RIG_BONES.indexOf("hand_l")]]).toBe("hand_r");
  });

  it("bends knees at half angle and closes the fingers as far as the pose asks", () => {
    const rig = new CharacterRig();
    const bend = new Quaternion().setFromAxisAngle(X, 1.6);
    rig.apply(pose({ calf_l: bend, fingers_l: bend }));
    const angle = (name: string) =>
      2 * Math.acos(Math.min(1, Math.abs(rig.bone(name).quaternion.w)));
    expect(angle("knee_l")).toBeCloseTo(0.8, 4);
    expect(angle("knee_r")).toBeCloseTo(0, 4);
    expect(angle("index_2_l")).toBeGreaterThan(0.5);
    expect(angle("index_2_r")).toBeCloseTo(0, 4);
    expect(() => rig.bone("tail")).toThrow(/tail/);
    rig.dispose();
  });

  it("leaves a limb's own roll out of the hip helper", () => {
    const rig = new CharacterRig();
    const a = rest.bones.thigh_l.position;
    const b = rest.bones.calf_l.position;
    const axis = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    rig.apply(pose({ thigh_l: new Quaternion().setFromAxisAngle(axis, 0.7) }));
    expect(Math.abs(rig.bone("hip_l").quaternion.w)).toBeCloseTo(1, 5);
    rig.dispose();
  });
});

describe("levels of detail", () => {
  it("coarsens with distance and holds near a boundary", () => {
    expect(chooseLevel(5, null, "high")).toBe("near");
    expect(chooseLevel(20, "near", "high")).toBe("mid");
    expect(chooseLevel(80, "mid", "high")).toBe("far");
    expect(chooseLevel(10.5, "near", "high")).toBe("near");
    expect(chooseLevel(10.5, "mid", "high")).toBe("mid");
    // Phones get moving faces too, in the tightest shots only.
    expect(chooseLevel(3, null, "low")).toBe("near");
    expect(chooseLevel(6, null, "low")).toBe("mid");
  });
});

describe("loading", () => {
  afterEach(serveFiles);

  it("brings the close-up models, whose faces move, to phones too and reports progress", async () => {
    const seen: number[] = [];
    const low = await loadCharacterAssets({
      quality: "low",
      baseUrl: "/app/",
      onProgress: (f) => seen.push(f),
    });
    expect([...low.levels.keys()]).toEqual(["near", "mid", "far"]);
    expect(seen.at(-1)).toBe(1);
  });

  it("fetches this game's faces first, the bench later, and finds stand-ins meanwhile", async () => {
    const fetched = vi.spyOn(globalThis, "fetch");
    const everyone = Array.from({ length: 14 }, (_, i) => `Harbor:p${i}`);
    const onProgress = vi.fn();
    const some = await loadCharacterLibrary({
      quality: "high",
      baseUrl: "/",
      onProgress,
      rosters: [{ everyone, playing: everyone.slice(0, 2) }],
    });
    const faces = () =>
      new Set(fetched.mock.calls.map(([url]) => String(url)).filter((url) => /faces/.test(url)));
    expect(faces().size).toBeLessThanOrEqual(8);
    expect(onProgress).toHaveBeenLastCalledWith(1);
    onProgress.mockClear();
    expect(() => some.create({ ...player, id: everyone[13] }).dispose()).not.toThrow();
    await vi.waitFor(() => expect(faces().size).toBe(14 + 5));
    // The loading screen would come back over a running game.
    expect(onProgress).not.toHaveBeenCalled();
    some.dispose();
    fetched.mockRestore();
  });

  it("fetches only the faces asked for when there is no game", async () => {
    const fetched = vi.spyOn(globalThis, "fetch");
    const { face } = createIdentity(player);
    const some = await loadCharacterLibrary({ quality: "medium", baseUrl: "/", faces: [face] });
    const faces = fetched.mock.calls.map(([url]) => String(url)).filter((u) => /faces/.test(u));
    expect(faces.length).toBeGreaterThan(0);
    expect(faces.every((url) => url.includes(`/${face}`))).toBe(true);
    expect(some.create(player).outdated).toBeUndefined();
    some.dispose();
    fetched.mockRestore();
  });

  it("gives people who came in too early their own face once it is there", async () => {
    const everyone = Array.from({ length: 14 }, (_, i) => `Harbor:p${i}`);
    const some = await loadCharacterLibrary({
      quality: "high",
      baseUrl: "/",
      rosters: [{ everyone, playing: everyone.slice(0, 2) }],
    });
    const late = some.create({ ...player, id: everyone[13] });
    expect(late.outdated?.()).toBe(false);
    await vi.waitFor(() => expect(late.outdated?.()).toBe(true));
    expect(some.create({ ...player, id: everyone[13] }).outdated).toBeUndefined();
    some.dispose();
  });

  it("carries on when one face is missing, and fetches none of them twice", async () => {
    const serve = globalThis.fetch;
    const asked: string[] = [];
    let lost = "";
    vi.stubGlobal("fetch", async (url: string) => {
      const name = /faces\/(.+)\.glb/.exec(String(url))?.[1];
      if (name) asked.push(name);
      if (name) lost ||= name;
      return name === lost && name ? { ok: false, status: 404 } : serve(url);
    });
    const onProgress = vi.fn();
    const assets = await loadCharacterAssets({
      quality: "high",
      baseUrl: "/",
      faces: people.slice(0, 3).map(({ face }) => face),
      onProgress,
    });
    expect(onProgress).toHaveBeenLastCalledWith(1);
    expect(assets.faces.size).toBe(2);
    const more = people.slice(3, 6).map(({ face }) => face);
    await Promise.all([assets.fetchFaces(more), assets.fetchFaces(more)]);
    expect(assets.faces.size).toBe(5);
    expect(new Set(asked).size).toBe(asked.length);
  });

  it("halves the face textures on phones, and only there", async () => {
    const context = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
    const widths = async (quality: "medium" | "high") => {
      const { faces, textures } = await loadCharacterAssets({ quality, baseUrl: "/" });
      const width = (t: Texture) => (t.image as { width: number }).width;
      return [width([...faces.values()][0].color), width(textures.kitMask)];
    };
    expect(await widths("medium")).toEqual([512, 1024]);
    expect(await widths("high")).toEqual([1024, 1024]);
    canvas.mockRestore();
  });

  it("reports a missing file", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 404 }));
    await expect(loadCharacterLibrary({ quality: "low", baseUrl: "/" })).rejects.toThrow(/404/);
  });
});

describe("a bald man's photograph that doesn't arrive", () => {
  it("keeps nobody else away", async () => {
    const load = vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async (url) => {
      if (url.includes(BALD_FACE)) throw new Error("offline");
      return new Texture();
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const loaded = await loadCharacterAssets({
      quality: "high",
      baseUrl: "/",
      faces: ["male-adult-01"],
    });
    expect([...loaded.faces.keys()]).toEqual(["male-adult-01"]);
    expect(loaded.textures.baldSkin.image).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    load.mockImplementation(async () => new Texture());
  });
});
