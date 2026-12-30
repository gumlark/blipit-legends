import { CanvasTexture, type Texture } from "three";

import type { Face } from "../assets";
import type { Identity } from "../identity";
import people from "../people.json";
import { browsOf } from "./brows";
import { needsPaint, paintFace, type PaintJob, type Pixels, smoothNormals } from "./facePaint";
import { type Sideburn, sideburnOf } from "./sideburn";

type Maps = Pick<Face, "color" | "normal">;
interface Finished extends Maps {
  sideburn: Sideburn | null;
}
interface Painted extends Finished {
  /** Only one that was painted here is thrown away here. */
  ownNormal: boolean;
  wearers: number;
}

/** Faces that nobody wears right now, kept for whoever comes back on in the next inning. */
const IDLE = 6;

const pixelsOf = (texture: Texture): Pixels | null => {
  const image = texture.image as HTMLImageElement | null;
  if (!image) return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = image.width;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0);
  return { size: image.width, data: context.getImageData(0, 0, image.width, image.width).data };
};

const textureLike = (original: Texture, { size, data }: Pixels): Texture => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  const paper = context.createImageData(size, size);
  paper.data.set(data);
  context.putImageData(paper, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = original.colorSpace;
  texture.anisotropy = original.anisotropy;
  return texture;
};

interface Bald {
  color: Pixels | undefined;
  normal: Pixels | undefined;
}
const paint = (face: Maps, job: PaintJob, bald: Bald): Finished | null => {
  const photo = pixelsOf(face.color);
  if (!photo) return null;
  const painted = paintFace(photo, { ...job, bald: bald.color });
  const flattens =
    job.features.hair || job.features.hairColor || (job.features.beard && job.bearded);
  const bumps = flattens ? pixelsOf(face.normal) : null;
  return {
    color: textureLike(face.color, painted),
    sideburn: job.features.beard ? sideburnOf(painted, photo, job.features.hair) : null,
    normal: bumps ? textureLike(face.normal, smoothNormals(bumps, job, bald.normal)) : face.normal,
  };
};

/** The pictures of faces with somebody's own beard, hair or eyes, shared by everyone alike. */
export class PaintedFaces {
  private readonly known = new Map<string, Painted>();

  private bald: Bald | undefined;

  /** `skin` is a bald man's, for where hair is taken off somebody's photograph. */
  constructor(private readonly skin: Maps) {}

  /** The photograph itself for those who changed nothing about it. */
  wear(face: Maps, { face: name, features, tint, hair }: Identity): Finished & { release(): void } {
    if (!features || !needsPaint(features)) return { ...face, sideburn: null, release: () => {} };
    // Sizes only move the skin, so a slider that is dragged paints nothing.
    const { beard, hair: style, brows, beardColor, hairColor: dye, browColor, eyeColor } = features;
    const key = JSON.stringify([name, tint, beard, style, brows, beardColor, dye, browColor, eyeColor]); // prettier-ignore
    let painted = this.known.get(key);
    if (!painted) {
      const { bearded } = people.find((one) => one.face === name)!;
      const hairColor = `#${hair.toString(16).padStart(6, "0")}`;
      this.bald ??= {
        color: pixelsOf(this.skin.color) ?? undefined,
        normal: pixelsOf(this.skin.normal) ?? undefined,
      };
      const job = { features, bearded, brows: browsOf(name), tint, hairColor };
      const maps = paint(face, job, this.bald);
      if (!maps) return { ...face, sideburn: null, release: () => {} };
      painted = { ...maps, ownNormal: maps.normal !== face.normal, wearers: 0 };
    }
    const mine = painted;
    mine.wearers++;
    // The last one worn is the last to go.
    this.known.delete(key);
    this.known.set(key, mine);
    let worn = true;
    return {
      color: mine.color,
      normal: mine.normal,
      sideburn: mine.sideburn,
      release: () => {
        if (!worn) return;
        worn = false;
        mine.wearers--;
        this.tidy();
      },
    };
  }

  private tidy(): void {
    const idle = [...this.known].filter(([, { wearers }]) => wearers === 0);
    for (const [key, painted] of idle.slice(0, Math.max(0, idle.length - IDLE))) {
      this.known.delete(key);
      this.drop(painted);
    }
  }

  private drop({ color, normal, ownNormal }: Painted): void {
    color.dispose();
    if (ownNormal) normal.dispose();
  }

  dispose(): void {
    for (const painted of this.known.values()) this.drop(painted);
    this.known.clear();
  }
}
