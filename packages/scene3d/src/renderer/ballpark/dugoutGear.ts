import { HOME, yawToward } from "../../field/geometry";
import type { MeshBuilder, Point } from "./meshBuilder";

// Assets behind the batter share the park's single painted mesh. Local +z faces the field.
const local = ([x, y, z]: Point, yaw: number) => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return (right: number, up: number, front: number): Point => [
    x + c * right + s * front,
    y + up,
    z + c * front - s * right,
  ];
};

// Occlusion on the shelf under each piece, also visible without shadow maps.
export function shelfContact(mesh: MeshBuilder, base: Point, radius: number) {
  const at = local(base, 0);
  const point = (i: number) =>
    at(radius * Math.cos((i * Math.PI) / 6), 0.002, radius * Math.sin((i * Math.PI) / 6));
  for (let i = 0; i < 12; i += 2)
    mesh.quad(at(0, 0.002, 0), point(i + 2), point(i + 1), point(i), "#817d73");
}

export function benchTowel(mesh: MeshBuilder, base: Point, yaw: number, trim: string) {
  const at = local(base, yaw);
  const fold = (i: number, t: number) =>
    at(
      i * 0.036,
      0.014 - 0.236 * t + 0.007 * Math.sin(i),
      0.046 + 0.011 * Math.cos(i * 2) + 0.015 * t,
    );
  for (let i = -4; i < 4; i++) {
    mesh.quad(
      at(i * 0.036, 0, -0.036),
      fold(i, 0),
      fold(i + 1, 0),
      at((i + 1) * 0.036, 0, -0.036),
      "#e6e4de",
    );
    for (const [a, b, c] of [
      [0, 0.78, "#dcdad4"],
      [0.78, 0.88, trim],
      [0.88, 1, "#dcdad4"],
    ] as const)
      mesh.quad(fold(i, b), fold(i + 1, b), fold(i + 1, a), fold(i, a), c);
  }
}

const LINER = "#181a20";
const SIDES = 16;

export function battingHelmet(mesh: MeshBuilder, base: Point, yaw: number, shell: string) {
  const at = local(base, yaw);
  // Smooth only the shell, leaving the liner and bill with distinct edges.
  const rotate = local([0, 0, 0], yaw);
  const normal = (i: number, radius: number, rise: number) => {
    const a = (i * 2 * Math.PI) / SIDES;
    return rotate((radius * Math.sin(a)) / 0.111, rise / 0.095, (radius * Math.cos(a)) / 0.126);
  };
  // Cut away the face beneath the bill, leaving a low flap over each ear.
  const rim = (i: number) => {
    const a = (i * 2 * Math.PI) / SIDES;
    const y = [0.116, 0.112, 0.101, 0.009, 0, 0.036, 0.046, 0.044, 0.042][Math.min(i, SIDES - i)]!;
    return at(Math.sin(a) * 0.106, y, Math.cos(a) * 0.119);
  };
  const ring = (i: number, radius: number, y: number) => {
    const a = (i * 2 * Math.PI) / SIDES;
    return at(Math.sin(a) * 0.111 * radius, y, Math.cos(a) * 0.126 * radius);
  };
  for (let i = 0; i < SIDES; i++) {
    const a = rim(i),
      b = rim(i + 1);
    let c = ring(i, 1, 0.127),
      d = ring(i + 1, 1, 0.127);
    let left = normal(i, 1, 0),
      right = normal(i + 1, 1, 0);
    mesh.quad(a, b, d, c, shell, undefined, [left, right, right, left]);
    mesh.quad(b, a, c, d, LINER);
    for (const [r, y] of [
      [0.93, 0.16],
      [0.72, 0.194],
      [0.4, 0.215],
    ] as const) {
      const e = ring(i, r, y),
        f = ring(i + 1, r, y);
      const rise = (y - 0.127) / 0.095;
      const nextLeft = normal(i, r, rise),
        nextRight = normal(i + 1, r, rise);
      mesh.quad(c, d, f, e, shell, undefined, [left, right, nextRight, nextLeft]);
      left = nextLeft;
      right = nextRight;
      c = e;
      d = f;
    }
  }
  // Join pairs of crown triangles, leaving room for the padded rim inside the opening.
  const top = at(0, 0.222, 0);
  const up: Point = [0, 1, 0];
  const crown = (i: number) => ring(i, 0.4, 0.215);
  const slope = (i: number) => normal(i, 0.4, (0.215 - 0.127) / 0.095);
  for (let i = 0; i < SIDES; i += 2) {
    mesh.quad(top, crown(i), crown(i + 1), crown(i + 2), shell, undefined, [
      up,
      slope(i),
      slope(i + 1),
      slope(i + 2),
    ]);
  }
  // Follow the ear guards and nape. Leave daylight below the back of the helmet.
  const pad = (i: number) => {
    const a = (i * 2 * Math.PI) / SIDES;
    return at(0.088 * Math.sin(a), 0.024 - 0.042 * Math.cos(a), 0.095 * Math.cos(a));
  };
  for (let i = SIDES / 4; i < (3 * SIDES) / 4; i++)
    mesh.quad(rim(i + 1), rim(i), pad(i), pad(i + 1), "#46464a");
  const bill = (i: number, edge: boolean, bottom: boolean) => {
    const t = i / 4;
    return at(
      t * 0.091,
      0.124 - 0.018 * t * t - (edge ? 0.012 : 0) - (bottom ? 0.009 : 0),
      edge ? 0.202 - 0.068 * t * t : 0.104 - 0.039 * t * t,
    );
  };
  for (let i = -4; i < 4; i++) {
    const l = bill(i, true, false),
      r = bill(i + 1, true, false);
    const a = bill(i, true, true),
      b = bill(i + 1, true, true);
    mesh.quad(l, r, bill(i + 1, false, false), bill(i, false, false), shell);
    mesh.quad(a, b, r, l, shell);
    mesh.quad(b, a, bill(i, false, true), bill(i + 1, false, true), LINER);
  }
  // Recessed ear vents.
  for (const side of [-1, 1]) {
    const p = (i: number) =>
      at(
        side * 0.109,
        0.055 + 0.018 * Math.cos((i * Math.PI) / 4),
        0.009 + side * 0.016 * Math.sin((i * Math.PI) / 4),
      );
    for (let i = 0; i < 8; i += 2)
      mesh.quad(at(side * 0.109, 0.055, 0.009), p(i), p(i + 1), p(i + 2), LINER);
  }
}

// Hide, worn edges, pocket and rawhide. The park chooses the hide once per cubby.
const HIDES = [
  ["#ae673e", "#c88956", "#80442b", "#4a291e"],
  ["#744031", "#995838", "#512d25", "#cb935e"],
  ["#c08650", "#daac71", "#93572e", "#572e20"],
] as const;

const between = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The low cameras look across home plate, oblique to the dugout wall. */
export const mittYaw = ([x, , z]: Point, turn: number) =>
  yawToward([x, z], HOME) + (turn - 0.5) * 0.8;

/** A glove resting on its heel, with its palm open towards the field. */
export function mitt(mesh: MeshBuilder, base: Point, yaw: number, tone = 0) {
  const at = local(base, yaw);
  const rotate = local([0, 0, 0], yaw);
  const [leather, edge, pocket, lace] = HIDES[Math.floor(tone * HIDES.length)] ?? HIDES[0];

  // The wrist lies flat. The rim rises towards the fingers, leaving the hollow visible
  // from the low cameras across the diamond, level with the shelf.
  const rim = (i: number) => {
    const a = (i * Math.PI) / 5;
    const x = Math.sin(a),
      z = Math.cos(a);
    return {
      base: at(0.074 * x, 0, 0.076 * z),
      heel: at(0.092 * x, 0.032, 0.1 * z),
      lip: at(0.094 * x, 0.083 - 0.039 * z - 0.009 * x, 0.094 * z),
      inside: at(0.068 * x, 0.077 - 0.032 * z - 0.006 * x, 0.071 * z - 0.015),
      low: rotate(x, -0.7, z),
      out: rotate(x, 0, z),
      high: rotate(x, 0.8, z + 0.35),
      inward: rotate(-x, 1, 0.6 - z),
    };
  };
  const hollow = at(-0.006, 0.081, -0.074);
  const rings = Array.from({ length: 11 }, (_, i) => rim(i));
  for (let i = 0; i < 10; i++) {
    const a = rings[i]!,
      b = rings[i + 1]!;
    mesh.quad(a.base, b.base, b.heel, a.heel, leather, undefined, [a.low, b.low, b.out, a.out]);
    mesh.quad(a.heel, b.heel, b.lip, a.lip, leather, undefined, [a.out, b.out, b.high, a.high]);
    mesh.quad(a.lip, b.lip, b.inside, a.inside, edge, undefined, [
      a.high,
      b.high,
      b.inward,
      a.inward,
    ]);
    if (i % 2 === 0) mesh.quad(hollow, a.inside, b.inside, rings[i + 2]!.inside, pocket);
    // Separate loops of rawhide over the padded heel, following its curve.
    if (i >= 2 && i < 8) continue;
    const loop = (u: number) => {
      const top = between(a.heel, b.heel, u);
      return {
        start: between(top, between(a.base, b.base, u), 0.32),
        raised: between(at(0, 0.032, 0), top, 1.04),
        end: between(top, between(a.lip, b.lip, u), 0.6),
      };
    };
    for (const t of [0.12, 0.62]) {
      const l = loop(t),
        r = loop(t + 0.14);
      mesh.quad(l.start, r.start, r.raised, l.raised, lace);
      mesh.quad(l.raised, r.raised, r.end, l.end, lace);
    }
  }

  // Six padded panels round each finger. Bend the knuckle back and curl the tip
  // towards the pocket. The same surface positions anchor the cross-lacing.
  const finger = (root: Point, tip: Point, radius: number) => {
    const dx = tip[0] - root[0],
      dy = tip[1] - root[1],
      dz = tip[2] - root[2];
    const side = Math.hypot(dx, dy);
    const point = (i: number, t: number, r = 1, cap = 0) => {
      const a = (i * Math.PI) / 3;
      const right = Math.sin(a),
        front = Math.cos(a);
      const slope = dz - 0.06 * (1 - 2 * t);
      const length = Math.hypot(side, slope);
      const x = (right * dy - (front * dx * slope) / length) / side;
      const y = (-right * dx - (front * dy * slope) / length) / side;
      const z = (front * side) / length;
      const size = radius * r;
      return {
        pos: at(
          root[0] + dx * t + x * size,
          root[1] + dy * t + y * size,
          root[2] + dz * t - 0.06 * t * (1 - t) + z * size,
        ),
        normal: rotate(
          x * r + (cap * dx) / length,
          y * r + (cap * dy) / length,
          z * r + (cap * slope) / length,
        ),
      };
    };
    const end = point(0, 1, 0, 1);
    for (let i = 0; i < 6; i++) {
      let a = point(i, 0, 1.12),
        b = point(i + 1, 0, 1.12);
      for (const [t, r, cap] of [
        [0.55, 1, 0],
        [0.86, 0.8, 0.45],
      ] as const) {
        const c = point(i + 1, t, r, cap),
          d = point(i, t, r, cap);
        mesh.quad(a.pos, b.pos, c.pos, d.pos, i === 1 ? pocket : leather, undefined, [
          a.normal,
          b.normal,
          c.normal,
          d.normal,
        ]);
        a = d;
        b = c;
      }
      if (i % 2 === 0) {
        const next = point(i + 2, 0.86, 0.8, 0.45);
        mesh.quad(end.pos, a.pos, b.pos, next.pos, edge, undefined, [
          end.normal,
          a.normal,
          b.normal,
          next.normal,
        ]);
      }
    }
    const start = point(0, 0, 1.12).pos;
    const knuckle = point(0, 0.55).pos;
    const nail = point(0, 0.86, 0.8).pos;
    return (t: number) =>
      t < 0.55 ? between(start, knuckle, t / 0.55) : between(knuckle, nail, (t - 0.55) / 0.31);
  };
  const pinky = finger([-0.072, 0.056, -0.015], [-0.118, 0.123, 0.045], 0.025);
  const ring = finger([-0.059, 0.079, -0.055], [-0.091, 0.161, -0.004], 0.024);
  const middle = finger([-0.023, 0.091, -0.079], [-0.05, 0.18, -0.034], 0.024);
  const index = finger([0.014, 0.09, -0.077], [-0.008, 0.177, -0.045], 0.025);
  const thumb = finger([0.072, 0.041, 0.018], [0.123, 0.139, 0.059], 0.032);

  const fingers = [pinky, ring, middle, index];
  for (let i = 1; i < fingers.length; i++) {
    const left = fingers[i - 1]!,
      right = fingers[i]!;
    mesh.quad(left(0.45), right(0.64), right(0.72), left(0.53), lace);
    mesh.quad(left(0.65), right(0.45), right(0.53), left(0.73), lace);
  }

  // An open I-web. Two slotted straps bridge the thumb and index, with a
  // narrower leather post and bindings where the straps turn over.
  const web = (u: number, v: number) => between(index(v), thumb(v), u);
  const strap = (left: number, right: number, low: number, high: number, color: string) =>
    mesh.quad(web(left, low), web(right, low), web(right, high), web(left, high), color);
  strap(0, 1, 0.23, 0.38, pocket);
  strap(0.41, 0.59, 0.38, 0.69, leather);
  strap(0, 1, 0.69, 0.82, leather);
  strap(0, 1, 0.82, 0.86, lace);
}

/** Rolled towels, with the cut ends towards the field. */
export function towel(mesh: MeshBuilder, base: Point, yaw: number, stripe: string) {
  const at = local(base, yaw);
  const rotate = local([0, 0, 0], yaw);
  const point = (a: number, z: number, r: number) =>
    at(Math.cos(a) * r, 0.064 + Math.sin(a) * r, z);
  const side = (i: number, z: number) => point((i * Math.PI) / 8, z, z === 0.12 ? 0.061 : 0.064);
  const normal = (i: number, front = 0) =>
    rotate(Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8), front);
  // Use the former core triangles around the silhouette. The recessed centre and
  // rounded lip catch light differently even when no equipment shadows are cast.
  const cloth = "#edeae1";
  const centre = at(0, 0.064, 0.114);
  const forward = rotate(0, 0, 1);
  for (let i = 0; i < 16; i++) {
    for (const [front, back, color] of [
      [0.12, 0.09, cloth],
      [0.09, 0.071, stripe],
      [0.071, -0.11, cloth],
    ] as const) {
      const lip = front === 0.12 ? 0.62 : 0;
      mesh.quad(
        side(i, front),
        side(i, back),
        side(i + 1, back),
        side(i + 1, front),
        color,
        undefined,
        [normal(i, lip), normal(i), normal(i + 1), normal(i + 1, lip)],
      );
    }
    mesh.quad(side(i, 0.12), side(i + 1, 0.12), centre, centre, cloth, undefined, [
      normal(i, 3),
      normal(i + 1, 3),
      forward,
      forward,
    ]);
  }
  // Keep the coil just above the end face, following its slope all the way out.
  const edge = (i: number, offset: number) => {
    const r = 0.002 + 0.00265 * i + offset;
    return point((i * Math.PI) / 7, 0.116 + r * (0.006 / 0.061), r);
  };
  for (let i = 0; i < 20; i++)
    mesh.quad(edge(i, 0), edge(i, 0.005), edge(i + 1, 0.005), edge(i + 1, 0), "#a29d91");
}
