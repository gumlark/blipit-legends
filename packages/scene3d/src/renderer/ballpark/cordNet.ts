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

import { BALL_RADIUS, type Vec3 } from "../../field/geometry";
import { between, NET_WIDE, NetSwing } from "../../physics/netSwing";
import type { Rapier } from "../../physics/rapier";
import type { BigNetTouch } from "../../timeline/types";
import {
  NET_HEIGHT,
  NET_OUT,
  NET_STILL,
  NET_STRETCHES,
  netFree,
  netPlaceOf,
  netPushed,
} from "./bigNet";
import { CORD_THICK, cordMaterial, cordMesh } from "./cords";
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
const PATCH = NET_WIDE;
const FINE = 0.1;
/** Half as wide as the round end of the pocket that the ball makes. */
const ROUND = 0.04;
/** The corners along one side of the fine piece. One is right at the ball, or the net would stop short of it. */
const fineLines = (from: number, ball: number, to: number): number[] => [
  ...(ball - ROUND > from ? stops(from, ball - ROUND, FINE) : ball > from ? [from] : []),
  ball,
  ...(ball + ROUND < to ? stops(ball + ROUND, to, FINE) : ball < to ? [to] : []),
];
/** Metres in which the fine piece takes over from the rest of the net. */
const BLEND = 0.8;

/** Metres to each side of the ball where every cord is a thread of its own, and in which they start. */
const THREADS = 1.4;
const STARTS = 0.4;
/** Closer to the ball than this a cord bends between two knots as well, into so many pieces. */
const BENDS = 0.13;
const PIECES = 8;
/** 1 where only the threads are drawn, 0 where only the picture of the net is. */
const threadsAt = (along: number, up: number): number =>
  near((THREADS - Math.max(Math.abs(along), Math.abs(up))) / STARTS);

/** How far the ball draws the net out with it. */
const TENT = 0.95;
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

/** Something drawn whose corners go with the net. */
interface Drawn {
  corners: Corner[];
  places: Float32Array;
  colors: Float32Array;
  moved(): void;
}

interface Fine {
  surfaces: Drawn[];
  meshes: Mesh[];
}

const near = (value: number): number => {
  const k = Math.min(1, Math.max(0, value));
  return k * k * (3 - 2 * k);
};
const shownAt = (along: number, up: number): number =>
  near((PATCH - Math.max(Math.abs(along), Math.abs(up))) / BLEND);

/** Milliseconds of a picture that go into working out a swing. */
const WORKS = 2.5;
/** Seconds that a swing on screen is worked out ahead, however long that takes. */
const SOON = 0.05;
/** Seconds from the touch until all of the net that moves has lit up. */
const LIGHTS = 0.03;

/** Metres that the net has to move to be lit up in full. */
const LIT = 0.25;

const light = ({ colors }: Drawn, i: number, lit: number, seen: number): void => {
  for (let n = 0; n < 4; n++)
    colors[4 * i + n] = (STILL[n]! + (MOVING[n]! - STILL[n]!) * lit) * (n === 3 ? seen : 1);
};

/** Metres from the middle of the ball to the middle of a cord that lies on it. */
const ON_BALL = BALL_RADIUS + CORD_THICK / 2;
/** Metres around the ball in which the net comes off it in a curve. */
const ROUNDS = 0.07;

/** Metres that a ball which slides down the net pushes it out beyond its knots, at most. */
const PUSHES = 0.45;

/** Lays the cords around the back of a ball that they hold. */
const wrap = ({ places, corners }: Drawn, [bx, by, bz]: Vec3, way: Vec3): void => {
  const close: { i: number; beside: number; out: number }[] = [];
  let [middle, least] = [0, Infinity];
  for (let i = 0; i < places.length / 3; i++) {
    const [x, y, z] = [places[3 * i]! - bx, places[3 * i + 1]! - by, places[3 * i + 2]! - bz];
    const out = x * way[0] + z * way[2];
    const beside = Math.hypot(x * way[2] - z * way[0], y);
    if (beside > 3 * (ROUNDS + PUSHES / 2) || Math.abs(out) > 2 * PUSHES) continue;
    close.push({ i, beside, out });
    if (beside < least) [middle, least] = [out, beside];
  }
  // The ball is right in the net while that holds it, and away from it once it has let go.
  // A ball between the knots pushes the net out farther than they are.
  const more = middle < -PUSHES ? 0 : Math.max(0, -middle);
  const push = middle < -PUSHES ? 0 : ON_BALL * near(1 - Math.max(0, middle) / ON_BALL) + more;
  const wide = ROUNDS + more / 2;
  for (const { i, beside, out } of close) {
    if (corners[i]!.still[1] === NET_HEIGHT) continue;
    const curve = out + push * Math.exp(-((beside / wide) ** 2));
    const back = beside < ON_BALL ? Math.sqrt(ON_BALL ** 2 - beside ** 2) : -Infinity;
    const moves = Math.max(curve, push > 0 ? back : -Infinity) - out;
    places[3 * i]! += way[0] * moves;
    places[3 * i + 2]! += way[2] * moves;
  }
};

/** Hangs what is drawn on the knots of a swing, with smooth curves between them. */
const weave = (net: NetSwing, all: readonly Drawn[], { at, way }: BigNetTouch) => {
  const { us, ys, falls } = net;
  const hung = all.map((drawn) => {
    const [knots, shares]: [number[], number[]] = [[], []];
    for (const { along, up } of drawn.corners)
      for (const [row, high] of between(ys, at[1] + up))
        for (const [i, wide] of between(us, net.u + along)) {
          knots.push(3 * (row * us.length + i));
          shares.push(high * wide);
        }
    return { drawn, knots: Uint32Array.from(knots), shares: Float32Array.from(shares) };
  });
  const moved = new Float32Array(3 * us.length * ys.length);
  /** Knots that each corner hangs on. */
  const each = 16;
  return {
    seconds: net.seconds,
    show: (since: number): void => {
      net.knots(since, moved);
      const ball = falls(since);
      for (const { drawn, knots, shares } of hung) {
        drawn.corners.forEach(({ still, shown }, i) => {
          let [x, y, z] = [0, 0, 0];
          for (let k = i * each; k < (i + 1) * each; k++) {
            const [knot, share] = [knots[k]!, shares[k]!];
            x += moved[knot]! * share;
            y += moved[knot + 1]! * share;
            z += moved[knot + 2]! * share;
          }
          drawn.places.set([still[0] + x, still[1] + y, still[2] + z], 3 * i);
          light(drawn, i, near(Math.hypot(x, y, z) / LIT), shown);
        });
        wrap(drawn, ball, way);
      }
    },
  };
};

/** The points of the cords around the ball, and the cords through them: every one that the net has there. */
const threadsAround = (u: number, up: number, [foot, top]: readonly [number, number]) => {
  // In the picture of the net a cord begins at every whole square.
  const cordsIn = (from: number, to: number): number[] => {
    const [first, last] = [Math.ceil(from / SQUARE), Math.floor(to / SQUARE)];
    return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * SQUARE);
  };
  const [us, ys] = [cordsIn(u - THREADS, u + THREADS), cordsIn(Math.max(foot, up - THREADS), Math.min(top, up + THREADS))]; // prettier-ignore
  const points: [number, number][] = [];
  const add = (one: number, y: number): number => points.push([one, y]) - 1;
  const knots = ys.map((y) => us.map((one) => add(one, y)));
  /** A cord through its knots, in smaller pieces close to the ball. */
  const cordOf = (through: readonly number[], place: (k: number) => [number, number]): number[] =>
    through.flatMap((knot, i) => {
      if (i === through.length - 1) return [knot];
      const pieces = Array.from({ length: PIECES - 1 }, (_, n) => place(i + (n + 1) / PIECES));
      const isClose = pieces.some(([one, y]) => Math.hypot(one - u, y - up) < BENDS);
      return [knot, ...(isClose ? pieces.map(([one, y]) => add(one, y)) : [])];
    });
  const rows = [
    ...knots.map((row, n) => cordOf(row, (k) => [us[0]! + k * SQUARE, ys[n]!])),
    ...us.map((one, n) => cordOf(knots.map((row) => row[n]!), (k) => [one, ys[0]! + k * SQUARE])), // prettier-ignore
  ];
  return { points, rows };
};

/** The big net, which gives way where a ball flies into it. */
export const createCordNet = (detail: "threads" | "sheet" = "threads") => {
  const texture = cordTexture();
  const material = sheer(texture, "#ffffff", 1);
  material.vertexColors = true;
  material.roughness = 1;
  const cord = detail === "threads" ? cordMaterial() : null;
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
  // Three's shader compiler visits hidden meshes too. Give it the real cord attributes and
  // material before the first foul ball, without building a patch or drawing any threads.
  const sample = cord && cordMesh(0, [], cord).mesh;
  if (sample) {
    sample.visible = false;
    rest.add(sample);
  }
  const places = whole.position.array;

  let fine: Fine | null = null;
  let shown: BigNetTouch | null = null;

  let rapier: Rapier | null = null;
  /** The swing that Rapier works out for the play on screen. */
  let swing: { net: NetSwing; of: BigNetTouch } | null = null;
  /** The same on the net that is drawn. Null if it came too late, and the formula draws it. */
  let woven: ReturnType<typeof weave> | null = null;

  const hangStill = (): void => {
    if (!fine) return;
    for (const mesh of fine.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    fine = null;
    for (let i = 0; i < whole.color.count; i++) whole.color.setW(i, STILL[3]);
    whole.color.needsUpdate = true;
  };

  const start = ({ at }: BigNetTouch): void => {
    const { u, foot } = netPlaceOf(at);
    const us = fineLines(u - PATCH, u, u + PATCH);
    const ys = fineLines(Math.max(foot, at[1] - PATCH), at[1], Math.min(NET_HEIGHT, at[1] + PATCH));
    const [low, high] = [ys[0]!, ys[ys.length - 1]!];
    // The foot and the rope are ends of the net: the fine piece and the threads reach them.
    const toEnd = (up: number): number =>
      (low === foot && up < 0) || (high === NET_HEIGHT && up > 0) ? 0 : up;
    const cornerAt = (one: number, y: number, shown: (along: number, up: number) => number) => {
      const [along, up] = [one - u, y - at[1]];
      const away = Math.hypot(along, up);
      const [x, z] = offsetPoint(one, NET_OUT + looseAt(one, y));
      const around = Math.atan2(up, along);
      return {
        along,
        up,
        away,
        // Round where the ball is, and straight from there on, like a sheet pulled at one point.
        tent: Math.exp(-(Math.hypot(away, 0.12) - 0.12) / TENT),
        held: netFree(y, foot),
        still: [x, y, z],
        fold: Math.sin(around * FOLDS + Math.sin(around * 2) * 1.5) * near(away / 0.5),
        shown: shown(along, toEnd(up)),
      } satisfies Corner;
    };

    const sheet = sheets([{ us, ys }]);
    const picture = new Mesh(sheet.geometry, material);
    // Only fade the sheet where the renderer can expand the separate cord
    // vertices into thread-width strips. Both pictures follow the same knots.
    const showSheet = cord
      ? (along: number, up: number) => shownAt(along, up) * (1 - threadsAt(along, up))
      : shownAt;
    const surfaces: Drawn[] = [
      {
        corners: ys.flatMap((y) => us.map((one) => cornerAt(one, y, showSheet))),
        places: sheet.position.array as Float32Array,
        colors: sheet.color.array as Float32Array,
        moved: () => {
          sheet.position.needsUpdate = sheet.color.needsUpdate = true;
          sheet.geometry.computeVertexNormals();
        },
      },
    ];
    const meshes: Mesh[] = [picture];
    if (cord) {
      const threads = threadsAround(u, at[1], [low, high]);
      const woven = cordMesh(threads.points.length, threads.rows, cord);
      meshes.push(woven.mesh);
      surfaces.push({
        ...woven,
        corners: threads.points.map(([one, y]) => cornerAt(one, y, threadsAt)),
      });
    }
    for (const mesh of meshes) {
      mesh.renderOrder = 5;
      // It moves out of the box that was worked out for it hanging still.
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    fine = { surfaces, meshes };
    for (let i = 0; i < whole.color.count; i++) {
      const flat = Math.hypot(places[3 * i]! - at[0], places[3 * i + 2]! - at[2]);
      const y = places[3 * i + 1]!;
      whole.color.setW(i, STILL[3] * (1 - shownAt(flat, toEnd(y - at[1]))));
    }
    whole.color.needsUpdate = true;
  };

  /** Works on the swing, from the moment that the play is known until it is done. */
  const prepare = (touch: BigNetTouch, since: number): void => {
    const { velocity } = touch;
    if (!rapier || !velocity) return;
    try {
      if (swing?.of !== touch) {
        swing?.net.dispose();
        swing = { net: new NetSwing(rapier, { ...touch, velocity }), of: touch };
      }
      swing.net.work(WORKS, shown === touch ? since + SOON : 0);
    } catch (error) {
      console.warn("[broadcast] The net does without physics:", error);
      rapier = swing = null;
    }
  };

  /** Where everything is by the formula. */
  const pushByFormula = ({ way, speed }: BigNetTouch, since: number, drawn: Drawn) => {
    const calms = 1 - since / NET_STILL;
    drawn.corners.forEach(({ along, up, away, tent, held, still, fold, shown: seen }, i) => {
      const pushed = netPushed(speed, since - away / RUNS) * tent * held;
      const size = Math.abs(pushed);
      const out = pushed + fold * size * 0.13;
      const gathered = away > 1e-6 ? (-GATHERS * size * near(away / 0.4)) / away : 0;
      // Along the net is a quarter turn from the way out of it.
      const across = along * gathered;
      drawn.places.set([still[0] + way[0] * out - way[2] * across, still[1] + up * gathered, still[2] + way[2] * out + way[0] * across], 3 * i); // prettier-ignore
      light(drawn, i, near(since / LIGHTS) * calms * Math.exp(-((away / 2) ** 2)), seen);
    });
  };

  const push = (touch: BigNetTouch | null, since: number): void => {
    // Once the formula draws a play, the swing would come too late.
    if (touch && (shown !== touch || woven)) prepare(touch, since);
    const lasts = shown === touch && woven ? woven.seconds : NET_STILL;
    if (!touch || since <= 0 || since >= lasts) {
      if (shown) hangStill();
      shown = null;
      return;
    }
    if (shown !== touch) {
      hangStill();
      start(touch);
      shown = touch;
      const ready = swing?.of === touch && swing.net.ready ? swing.net : null;
      woven = ready && weave(ready, fine!.surfaces, touch);
      touch.falls = ready?.falls;
      touch.known = ready?.known;
      touch.turns = ready?.turns;
    }
    const all = fine!.surfaces;
    if (woven) woven.show(since);
    else for (const drawn of all) pushByFormula(touch, since, drawn);
    for (const drawn of all) drawn.moved();
  };

  return {
    group,
    push,
    usePhysics: (started: Rapier) => {
      rapier = started;
    },
    dispose: () => {
      swing?.net.dispose();
      hangStill();
      whole.geometry.dispose();
      material.dispose();
      sample?.geometry.dispose();
      cord?.material.dispose();
      texture.dispose();
    },
  };
};
