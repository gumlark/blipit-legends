import type { Mesh } from "three";
import { NoColorSpace, SRGBColorSpace, Texture, TextureLoader } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import type { QualityLevel } from "../types";
import { withCrown } from "./features/crown";
import { BALD_FACE } from "./features/facePaint";
import { LENDERS, lendHead, TOPLESS, withinPhoto } from "./features/lentHead";
import { easeHips } from "./hips";
import people from "./people.json";
import { sewTogether } from "./sewing";

export type Level = "near" | "mid" | "far";

/** One modeled piece at one level of detail, unpacked to plain arrays in metres. */
export interface PartGeometry {
  count: number;
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  skinIndex: Uint8Array;
  skinWeight: Float32Array;
  zone: Uint8Array;
  index: Uint16Array;
  /** Offsets at full strength, by shape name. */
  shapes: ReadonlyMap<string, Float32Array>;
}

export type PartSet = ReadonlyMap<string, PartGeometry>;

export interface CharacterTextures {
  kitNormal: Texture;
  kitMask: Texture;
  cloth: Texture;
  clothNormal: Texture;
  arm: Texture;
  armNormal: Texture;
  beards: Texture;
  leagueMark: Texture;
  /** A bald man's face, for the skin under hair that somebody else had in their photograph. */
  baldSkin: Texture;
  baldNormal: Texture;
}

/** One photographed person: a head at every level, and its textures. */
export interface Face {
  heads: ReadonlyMap<Level, PartGeometry>;
  /** To wear other hair on, where the head has none under its own. */
  cropped?: ReadonlyMap<Level, PartGeometry>;
  color: Texture;
  normal: Texture;
}

export interface CharacterAssets {
  levels: ReadonlyMap<Level, PartSet>;
  /** Those that have arrived. */
  faces: ReadonlyMap<string, Face>;
  /** Fetches more faces, one after another so that they never hold up the game. */
  fetchFaces(names: readonly string[]): Promise<void>;
  textures: CharacterTextures;
}

const LEVELS: readonly Level[] = ["near", "mid", "far"];

interface Readable {
  count: number;
  itemSize: number;
  getComponent(index: number, component: number): number;
}

const unpack = (attribute: Readable, scale = 1): Float32Array => {
  const { count, itemSize } = attribute;
  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < itemSize; k++) {
      out[i * itemSize + k] = attribute.getComponent(i, k) * scale;
    }
  }
  return out;
};

export const readPart = (mesh: Mesh): PartGeometry => {
  const { attributes, morphAttributes, index } = mesh.geometry;
  // Coordinates are stored as signed 16-bit fractions; the node scale restores metres.
  const scale = mesh.scale.x;
  const shapes = new Map<string, Float32Array>();
  const names = Object.entries(mesh.morphTargetDictionary ?? {});
  for (const [name, i] of names) {
    shapes.set(name, unpack(morphAttributes.position![i] as unknown as Readable, scale));
  }
  return {
    count: attributes.position.count,
    position: unpack(attributes.position, scale),
    normal: unpack(attributes.normal),
    uv: unpack(attributes.uv),
    skinIndex: Uint8Array.from(unpack(attributes.skinIndex)),
    skinWeight: unpack(attributes.skinWeight),
    zone: Uint8Array.from(unpack(attributes._zone)),
    index: Uint16Array.from(index!.array),
    shapes,
  };
};

/** The back of some necks was saved facing inward, which leaves a dark patch above the collar. */
const faceOutward = (heads: Face["heads"]): Face["heads"] => {
  for (const { count, position, normal } of heads.values())
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [0, 1, 2].map((k) => position[i * 3 + k]);
      if (y > NAPE.below || z > NAPE.middle) continue;
      if (normal[i * 3] * x + normal[i * 3 + 2] * (z - NAPE.middle) > 0) continue;
      for (let k = 0; k < 3; k++) normal[i * 3 + k] *= -1;
    }
  return heads;
};
/** Metres from the ground and the middle of the body. */
const NAPE = { below: 1.6, middle: 0.03 };

const fetchBytes = async (url: string, signal?: AbortSignal): Promise<ArrayBuffer> => {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return response.arrayBuffer();
};

const loadLevel = async (url: string, signal?: AbortSignal): Promise<PartSet> => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(await fetchBytes(url, signal), "");
  const parts = new Map<string, PartGeometry>();
  gltf.scene.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    parts.set(mesh.name, easeHips(mesh.name, readPart(mesh)));
    mesh.geometry.dispose();
  });
  return parts;
};

/** Twenty-odd full-size faces would fill a phone's graphics memory; half the size takes a quarter. */
const halve = (texture: Texture): void => {
  const image = texture.image as HTMLImageElement;
  const canvas = document.createElement("canvas");
  canvas.width = image.width / 2;
  canvas.height = image.height / 2;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  texture.image = canvas;
};

const loadTexture = async (url: string, photo = false, small = false): Promise<Texture> => {
  const texture = await new TextureLoader().loadAsync(url);
  if (small) halve(texture);
  texture.colorSpace = photo ? SRGBColorSpace : NoColorSpace;
  texture.anisotropy = photo ? 8 : 4;
  return texture;
};

const TEXTURES: Record<keyof CharacterTextures, string> = {
  kitNormal: "kit-normal",
  kitMask: "kit-mask",
  cloth: "cloth",
  clothNormal: "cloth-normal",
  arm: "arm",
  beards: "beards",
  armNormal: "arm-normal",
  leagueMark: "league-mark",
  baldSkin: `faces/${BALD_FACE}`,
  baldNormal: `faces/${BALD_FACE}-normal`,
};
/** Without these, skin under shaved hair is only plainer, so nobody has to go without a 3D game. */
const SPARE: ReadonlySet<string> = new Set(["baldSkin", "baldNormal"]);
/** Those that hold colors; the others hold measurements. */
const COLORED: ReadonlySet<string> = new Set(["leagueMark", "baldSkin"]);
/** Clothes and hats, then shoes, gloves and protective gear, then each catcher's mask: separate builds. */
const MODELS = ["people", "equipment", "classic", "hockey"];
/** Both masks call their parts the same, and a team may have a catcher in each. */
const RENAMED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  hockey: { catcher_helmet: "hockey_shell", mask: "hockey_cage" },
};

const disposeArrived = (results: readonly PromiseSettledResult<Texture>[]): void =>
  results.forEach((r) => r.status === "fulfilled" && r.value.dispose());

export const disposeAssets = ({ textures, faces }: CharacterAssets): void => {
  Object.values(textures).forEach((texture) => texture.dispose());
  for (const { color, normal } of faces.values()) {
    color.dispose();
    normal.dispose();
  }
};

export const loadCharacterAssets = async (options: {
  quality: QualityLevel;
  baseUrl: string;
  /** Faces to have ready; all of them when left out. */
  faces?: readonly string[];
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}): Promise<CharacterAssets> => {
  const { quality, baseUrl, onProgress, signal } = options;
  const first = [...new Set(options.faces ?? people.map(({ face }) => face))];
  const root = `${baseUrl.replace(/\/$/, "")}/broadcast/characters`;
  const names = Object.keys(TEXTURES) as (keyof CharacterTextures)[];
  const total = LEVELS.length * MODELS.length + names.length + first.length * 3 + first.filter((name) => LENDERS[name]).length; // prettier-ignore
  let done = 0;
  let opening = true;
  const track = async <T>(work: Promise<T>): Promise<T> => {
    const result = await work;
    signal?.throwIfAborted();
    // Faces that come later are nobody's progress: a report would bring the loading screen back.
    if (opening) onProgress?.(++done / total);
    return result;
  };
  const loading: Promise<Texture>[] = [];
  const faces = new Map<string, Face>();
  const small = quality === "low" || quality === "medium";
  const texture = (name: string, photo = false) => {
    const face = name.startsWith("faces/");
    const work = track(
      loadTexture(`${root}/${name}.webp`, photo, small && (face || name.startsWith("cloth"))),
    );
    loading.push(work);
    return work;
  };
  const model = (name: string) => track(loadLevel(`${root}/${name}.glb`, signal));

  const loadFace = async (name: string): Promise<void> => {
    const maps = [texture(`faces/${name}`, true), texture(`faces/${name}-normal`)];
    try {
      const headsOf = async (who: string) =>
        faceOutward((await model(`faces/${who}`)) as Face["heads"]);
      const lender = LENDERS[name];
      const [heads, lent, color, normal] = await Promise.all([
        headsOf(name),
        lender ? headsOf(lender) : undefined,
        ...maps,
      ] as const);
      const fitted = lent && lendHead(heads, lent);
      const cropped = fitted && name === TOPLESS ? withinPhoto(fitted) : fitted;
      const whole = new Map([...heads].map(([level, head]) => [level, withCrown(head, level)]));
      const worn = cropped && name === TOPLESS ? cropped : whole;
      faces.set(name, { heads: worn, cropped, color, normal });
    } catch (error) {
      void Promise.allSettled(maps).then(disposeArrived);
      throw error;
    }
  };
  /** On their way, so that nobody's face is fetched twice. */
  const underWay = new Map<string, Promise<void>>();
  const faceNamed = (name: string): Promise<void> => {
    if (faces.has(name)) return Promise.resolve();
    let work = underWay.get(name);
    if (!work) {
      work = loadFace(name).finally(() => underWay.delete(name));
      underWay.set(name, work);
    }
    return work;
  };
  const missed = (name: string) => (error: unknown) => {
    signal?.throwIfAborted();
    // eslint-disable-next-line no-console
    console.warn(`[broadcast] the face ${name} did not load:`, error);
  };
  const shared = (name: keyof CharacterTextures): Promise<Texture> => {
    const work = texture(TEXTURES[name], COLORED.has(name));
    if (!SPARE.has(name)) return work;
    return work.catch((error: unknown) => {
      missed(BALD_FACE)(error);
      return new Texture();
    });
  };
  /** One that fails must not keep the others away. */
  const fetchFaces = async (names: readonly string[]): Promise<void> => {
    for (const name of names) await faceNamed(name).catch(missed(name));
  };
  const loadParts = async (level: Level): Promise<[Level, PartSet]> => {
    const sets = await Promise.all(MODELS.map((name) => model(`${name}-${level}`)));
    const parts = sets.flatMap((set, i) =>
      [...set].map(([part, shape]) => [RENAMED[MODELS[i]]?.[part] ?? part, shape] as const),
    );
    return [level, sewTogether(new Map(parts))];
  };

  try {
    const [sets, maps] = await Promise.all([
      Promise.all(LEVELS.map(loadParts)),
      Promise.all(names.map(shared)),
      Promise.all(first.map((name) => faceNamed(name).catch(missed(name)))),
    ]);
    if (!faces.size) throw new Error("No faces could be loaded");
    opening = false;
    onProgress?.(1);
    return {
      levels: new Map(sets),
      faces,
      fetchFaces,
      textures: Object.fromEntries(names.map((name, i) => [name, maps[i]])) as Record<
        keyof CharacterTextures,
        Texture
      >,
    };
  } catch (error) {
    // A failed or abandoned load must not strand the textures that did arrive.
    void Promise.allSettled(loading).then(disposeArrived);
    throw error;
  }
};
