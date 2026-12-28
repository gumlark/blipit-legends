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

export function mitt(mesh: MeshBuilder, base: Point, yaw: number) {
  const at = local(base, yaw);
  const leather = "#af6432",
    lace = "#643920";
  const rotate = local([0, 0, 0], yaw);
  // The heel swells around a recessed pocket. Smooth the leather around the wrist,
  // with a darker fold where the pocket turns back towards the fingers.
  const palm = (i: number, width: number, height: number, depth: number) => {
    const a = (i * Math.PI) / 5;
    const x = Math.sin(a),
      z = Math.cos(a);
    return at(x * width, height, 0.018 + z * depth);
  };
  const outward = (i: number, rise: number) =>
    rotate(Math.sin((i * Math.PI) / 5), rise, Math.cos((i * Math.PI) / 5));
  for (let i = 0; i < 10; i++) {
    const j = i + 1;
    const a = palm(i, 0.06, 0, 0.052),
      b = palm(j, 0.06, 0, 0.052);
    const c = palm(i, 0.087, 0.037, 0.084),
      d = palm(j, 0.087, 0.037, 0.084);
    const e = palm(i, 0.082, 0.088, 0.04),
      f = palm(j, 0.082, 0.088, 0.04);
    mesh.quad(a, b, d, c, leather, undefined, [
      outward(i, -0.85),
      outward(j, -0.85),
      outward(j, 0),
      outward(i, 0),
    ]);
    mesh.quad(c, d, f, e, "#995126", undefined, [
      outward(i, 0),
      outward(j, 0),
      outward(j, 1),
      outward(i, 1),
    ]);
    const fold = at(0, 0.075, 0);
    mesh.quad(e, f, fold, fold, lace);
  }
  const finger = (base: Point, tip: Point, radius: number) => {
    const dx = tip[0] - base[0],
      dy = tip[1] - base[1],
      dz = tip[2] - base[2];
    const side = Math.hypot(dx, dy),
      length = Math.hypot(side, dz);
    const axis: Point = [dx / length, dy / length, dz / length];
    const point = (i: number, t: number, r: number, cap: number) => {
      const a = (i * Math.PI) / 3;
      const right = Math.sin(a),
        front = Math.cos(a);
      const x = (right * dy - front * dx * axis[2]) / side;
      const y = (-right * dx - front * dy * axis[2]) / side;
      const z = (front * side) / length;
      const size = radius * r;
      return {
        pos: at(
          base[0] + dx * t + x * size,
          base[1] + dy * t + y * size,
          base[2] + dz * t + z * size,
        ),
        normal: rotate(x * r + cap * axis[0], y * r + cap * axis[1], z * r + cap * axis[2]),
      };
    };
    for (let i = 0; i < 6; i++) {
      let a = point(i, 0, 0.9, 0),
        b = point(i + 1, 0, 0.9, 0);
      for (const [t, r, cap] of [
        [0.75, 1, 0],
        [0.94, 0.76, 0.55],
        [1, 0, 1],
      ] as const) {
        const c = point(i + 1, t, r, cap),
          d = point(i, t, r, cap);
        mesh.quad(a.pos, b.pos, c.pos, d.pos, leather, undefined, [
          a.normal,
          b.normal,
          c.normal,
          d.normal,
        ]);
        a = d;
        b = c;
      }
    }
  };
  // Splayed fingers, web and a folded thumb around the pocket.
  for (let i = 0; i < 4; i++) {
    const x = 0.034 * i - 0.071;
    const height = 0.183 - 0.011 * (i - 2) ** 2;
    finger([x, 0.04, 0.06], [x * 1.26, height, -0.017], 0.023);
    const seam = x * 1.25;
    mesh.quad(
      at(seam - 0.014, height - 0.044, 0.027),
      at(seam + 0.013, height - 0.029, 0.027),
      at(seam + 0.012, height - 0.022, 0.027),
      at(seam - 0.015, height - 0.037, 0.027),
      lace,
    );
    if (i < 3)
      mesh.beam(
        at(x * 1.3, height - 0.034, 0.02),
        at((x + 0.034) * 1.3, 0.149 - 0.011 * (i - 1) ** 2, 0.02),
        0.01,
        lace,
      );
  }
  mesh.beam(at(0.03, 0.126, -0.03), at(0.105, 0.097, 0.033), 0.046, lace);
  finger([0.056, 0.036, 0.083], [0.106, 0.142, 0.018], 0.031);
  // A curved binding across the heel in place of a square bar.
  for (let i = -4; i < 4; i++) {
    const edge = (n: number, up: number) => {
      const a = (n * Math.PI) / 10;
      return at(
        0.088 * Math.sin(a),
        0.035 + 0.012 * Math.sin(a) ** 2 + up,
        0.018 + 0.086 * Math.cos(a),
      );
    };
    mesh.quad(edge(i, 0), edge(i + 1, 0), edge(i + 1, 0.009), edge(i, 0.009), "#e6aa62");
  }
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
