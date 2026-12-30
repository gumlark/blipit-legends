import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RepeatWrapping,
} from "three";

import type { BigNetTouch } from "../../timeline/types";
import { NET_HEIGHT, NET_OUT, NET_STILL, NET_STRETCHES, netPushed } from "./bigNet";
import { offsetPoint, stops } from "./layout";
import { sheer } from "./sheer";

/*
 * The net behind the plate as it hangs in big league parks: knotless cord 1.2 mm thick in squares of
 * 44 mm, in a dull field green, 95% of it open.
 * https://www.sportsfield.com/download/971/bssnucg/28038/bssnucg-ultra-cross-knotless-dyneema-netting-1-75-square-mesh-green.pdf
 */
const SQUARE = 0.044;
/** Points of the picture of one square, and how many of them the cord is wide. */
const POINTS = 64;
const CORD = 2;

/** One square of cord, to be repeated. From afar it turns into a thin haze by itself. */
const cordTexture = (): DataTexture => {
  const data = new Uint8Array(POINTS * POINTS * 4);
  for (let y = 0; y < POINTS; y++)
    for (let x = 0; x < POINTS; x++)
      data.set([255, 255, 255, x < CORD || y < CORD ? 255 : 0], (y * POINTS + x) * 4);
  const texture = new DataTexture(data, POINTS, POINTS);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 16;
  texture.needsUpdate = true;
  return texture;
};

/**
 * Color, and how much it covers, hanging still and where a ball has set it moving. Hanging still it
 * is hardly there, so that it spoils no view. More than 1 is for cord seen from afar, where it is
 * thinner than a point of the picture.
 */
const STILL = [0.012, 0.022, 0.015, 0.4] as const;
const MOVING = [0.13, 0.17, 0.14, 2.4] as const;

/** Metres that the loosely hung net strays from a flat sheet. */
const LOOSE = 0.035;
const looseAt = (u: number, y: number): number =>
  LOOSE * Math.sin(u * 1.9) * Math.sin(u * 0.53 + y * 0.35);

interface Sheet {
  geometry: BufferGeometry;
  position: BufferAttribute;
  color: BufferAttribute;
}

/** Sheets of net between the heights of each stretch. `us` and `ys` are the lines of their corners. */
const sheets = (all: readonly { us: readonly number[]; ys: readonly number[] }[]): Sheet => {
  const [places, uvs, index]: [number[], number[], number[]] = [[], [], []];
  for (const { us, ys } of all) {
    const first = places.length / 3;
    for (const y of ys)
      for (const u of us) {
        const [x, z] = offsetPoint(u, NET_OUT + looseAt(u, y));
        places.push(x, y, z);
        uvs.push(u / SQUARE, y / SQUARE);
      }
    for (let row = 0; row < ys.length - 1; row++)
      for (let i = 0; i < us.length - 1; i++) {
        const a = first + row * us.length + i;
        const b = a + us.length;
        index.push(a, a + 1, b + 1, a, b + 1, b);
      }
  }
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(places), 3);
  const color = new BufferAttribute(new Float32Array((places.length / 3) * 4), 4);
  for (let i = 0; i < color.count; i++) color.setXYZW(i, ...STILL);
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("color", color);
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, position, color };
};

/** Metres to each side of the ball that are drawn finely enough for folds, and the size of a piece. */
const PATCH = 3.2;
const FINE = 0.1;
/** Metres in which the fine piece takes over from the rest of the net. */
const BLEND = 0.8;

/** How far the ball draws the net out with it, and from its foot and its rope to where it is free. */
const TENT = 0.95;
const EDGE = 1.3;
/** Metres a second at which the push runs out through the net. */
const RUNS = 22;
/** Share of the push by which the net is gathered in toward the ball. */
const GATHERS = 0.2;
/** Folds that run out from the ball. */
const FOLDS = 9;

interface Corner {
  /** Metres from the ball, along the net and up. */
  along: number;
  up: number;
  away: number;
  /** Share of the ball's push that gets here. */
  tent: number;
  held: number;
  still: readonly [number, number, number];
  fold: number;
  /** 1 where only the fine piece is drawn, 0 where only the rest is. */
  shown: number;
}

const near = (value: number): number => {
  const k = Math.min(1, Math.max(0, value));
  return k * k * (3 - 2 * k);
};
const shownAt = (along: number, up: number): number =>
  near((PATCH - Math.max(Math.abs(along), Math.abs(up))) / BLEND);

/** The place along the wall of a spot on the net, and the foot of the net there. */
const placeOf = ([x, , z]: BigNetTouch["at"]): { u: number; foot: number } => {
  let best = { u: 0, foot: 0, away: Infinity };
  for (const { from, to, foot } of NET_STRETCHES)
    for (const u of stops(from, to, 0.05)) {
      const [px, pz] = offsetPoint(u, NET_OUT);
      const away = Math.hypot(px - x, pz - z);
      if (away < best.away) best = { u, foot, away };
    }
  return best;
};

/** The big net, which gives way where a ball flies into it. */
export const createCordNet = () => {
  const texture = cordTexture();
  const material = sheer(texture, "#ffffff", 1);
  material.vertexColors = true;
  material.roughness = 1;
  const whole = sheets(
    NET_STRETCHES.map(({ from, to, foot }) => ({
      us: stops(from, to, 0.6),
      ys: stops(foot, NET_HEIGHT, 0.6),
    })),
  );
  const rest = new Mesh(whole.geometry, material);
  rest.renderOrder = 5;
  const group = new Group();
  group.add(rest);
  const places = whole.position.array;

  let fine: { sheet: Sheet; mesh: Mesh; corners: Corner[] } | null = null;
  let shown: BigNetTouch | null = null;

  const hangStill = (): void => {
    if (!fine) return;
    fine.mesh.removeFromParent();
    fine.sheet.geometry.dispose();
    fine = null;
    for (let i = 0; i < whole.color.count; i++) whole.color.setW(i, STILL[3]);
    whole.color.needsUpdate = true;
  };

  const start = ({ at }: BigNetTouch): void => {
    const { u, foot } = placeOf(at);
    const us = stops(u - PATCH, u + PATCH, FINE);
    const ys = stops(Math.max(foot, at[1] - PATCH), Math.min(NET_HEIGHT, at[1] + PATCH), FINE);
    const sheet = sheets([{ us, ys }]);
    const corners = ys.flatMap((y) =>
      us.map((one, i): Corner => {
        const n = (ys.indexOf(y) * us.length + i) * 3;
        const [along, up] = [one - u, y - at[1]];
        const away = Math.hypot(along, up);
        // Round where the ball is, and straight from there on, like a sheet pulled at one point.
        const tent = Math.exp(-(Math.hypot(away, 0.12) - 0.12) / TENT);
        const around = Math.atan2(up, along);
        return {
          along,
          up,
          away,
          tent,
          held: Math.min(1, Math.max(0, Math.min(NET_HEIGHT - y, y - foot) / EDGE)),
          still: [0, 1, 2].map((k) => sheet.position.array[n + k]!) as [number, number, number],
          fold: Math.sin(around * FOLDS + Math.sin(around * 2) * 1.5) * near(away / 0.5),
          shown: shownAt(along, up),
        };
      }),
    );
    // The foot and the rope are ends of the net: the fine piece reaches them.
    const [low, high] = [ys[0]!, ys[ys.length - 1]!];
    for (const corner of corners)
      corner.shown = shownAt(corner.along, low === foot && corner.up < 0 ? 0 : high === NET_HEIGHT && corner.up > 0 ? 0 : corner.up); // prettier-ignore
    const mesh = new Mesh(sheet.geometry, material);
    mesh.renderOrder = 5;
    // It moves out of the box that was worked out for it hanging still.
    mesh.frustumCulled = false;
    group.add(mesh);
    fine = { sheet, mesh, corners };
    for (let i = 0; i < whole.color.count; i++) {
      const flat = Math.hypot(places[3 * i]! - at[0], places[3 * i + 2]! - at[2]);
      const y = places[3 * i + 1]!;
      const up = low === foot && y < at[1] ? 0 : high === NET_HEIGHT && y > at[1] ? 0 : y - at[1];
      whole.color.setW(i, STILL[3] * (1 - shownAt(flat, up)));
    }
    whole.color.needsUpdate = true;
  };

  const push = (touch: BigNetTouch | null, since: number): void => {
    if (!touch || since <= 0 || since >= NET_STILL) {
      if (shown) hangStill();
      shown = null;
      return;
    }
    if (shown !== touch) {
      hangStill();
      start(touch);
      shown = touch;
    }
    const { sheet, corners } = fine!;
    const { way, speed } = touch;
    const calms = 1 - since / NET_STILL;
    corners.forEach(({ along, up, away, tent, held, still, fold, shown: seen }, i) => {
      const pushed = netPushed(speed, since - away / RUNS) * tent * held;
      const size = Math.abs(pushed);
      const out = pushed + fold * size * 0.13;
      const gathered = away > 1e-6 ? (-GATHERS * size * near(away / 0.4)) / away : 0;
      // Along the net is a quarter turn from the way out of it.
      const across = along * gathered;
      sheet.position.setXYZ(i, still[0] + way[0] * out - way[2] * across, still[1] + up * gathered, still[2] + way[2] * out + way[0] * across); // prettier-ignore
      const lit = near(Math.min(1, since / 0.03)) * calms * Math.exp(-((away / 2) ** 2));
      const [r, g, b, covers] = STILL.map((v, n) => v + (MOVING[n]! - v) * lit) as [number, number, number, number]; // prettier-ignore
      sheet.color.setXYZW(i, r, g, b, covers * seen);
    });
    sheet.position.needsUpdate = sheet.color.needsUpdate = true;
    sheet.geometry.computeVertexNormals();
  };

  return {
    group,
    push,
    dispose: () => {
      hangStill();
      whole.geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
};
