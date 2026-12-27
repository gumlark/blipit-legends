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
    mesh.quad(a, b, d, c, shell);
    mesh.quad(b, a, c, d, LINER);
    for (const [r, y] of [
      [0.93, 0.16],
      [0.72, 0.194],
      [0.4, 0.215],
      [0, 0.222],
    ] as const) {
      const e = ring(i, r, y),
        f = ring(i + 1, r, y);
      mesh.quad(c, d, f, e, shell);
      c = e;
      d = f;
    }
  }
  // The dark interior and bowed underside stay legible from field level.
  mesh.quad(
    at(-0.085, 0.01, -0.018),
    at(0.085, 0.01, -0.018),
    at(0.085, 0.126, -0.018),
    at(-0.085, 0.126, -0.018),
    LINER,
  );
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
  const leather = "#97532a",
    lace = "#492918";
  mesh.turned(
    base,
    [
      [0.067, 0],
      [0.103, 0.052],
      [0.082, 0.09],
      [0, 0.1],
    ],
    lace,
  );
  // Splayed fingers, web and a folded thumb around the pocket.
  for (let i = 0; i < 4; i++) {
    const x = 0.035 * i - 0.076;
    const height = 0.183 - 0.011 * (i - 2) ** 2;
    const tip = at(x * 1.32, height - 0.02, -0.042);
    mesh.beam(at(x, 0.039, 0.055), tip, 0.034, leather);
    mesh.turned(
      at(x * 1.32, height - 0.027, -0.042),
      [
        [0.019, 0],
        [0.017, 0.017],
        [0.01, 0.024],
        [0, 0.026],
      ],
      leather,
      6,
    );
    if (i < 3)
      mesh.beam(
        at(x * 1.3, height - 0.034, -0.011),
        at((x + 0.035) * 1.3, 0.149 - 0.011 * (i - 1) ** 2, -0.011),
        0.01,
        lace,
      );
  }
  mesh.beam(at(0.03, 0.126, -0.03), at(0.105, 0.097, 0.033), 0.046, lace);
  mesh.beam(at(0.097, 0.12, 0.019), at(0.056, 0.036, 0.083), 0.055, leather);
  mesh.beam(at(-0.064, 0.036, 0.08), at(0.044, 0.04, 0.094), 0.042, leather);
  mesh.beam(at(-0.03, 0.04, 0.107), at(0.008, 0.04, 0.111), 0.021, "#d6a35f");
}

/** Rolled towels, with the cut ends towards the field. */
export function towel(mesh: MeshBuilder, base: Point, yaw: number, stripe: string) {
  const at = local(base, yaw);
  const p = (i: number, z: number, r = 0.064) =>
    at(Math.cos((i * Math.PI) / 6) * r, 0.064 + Math.sin((i * Math.PI) / 6) * r, z);
  const cloth = "#edeae1";
  for (let i = 0; i < 12; i++) {
    for (const [front, back, color] of [
      [0.12, 0.09, cloth],
      [0.09, 0.071, stripe],
      [0.071, -0.11, cloth],
    ] as const)
      mesh.quad(p(i, front), p(i, back), p(i + 1, back), p(i + 1, front), color);
    mesh.quad(p(i, 0.12), p(i + 1, 0.12), p(i + 1, 0.12, 0.009), p(i, 0.12, 0.009), "#ccc9c1");
    mesh.quad(
      p(i, 0.12, 0.009),
      p(i + 1, 0.12, 0.009),
      at(0, 0.064, 0.118),
      at(0, 0.064, 0.118),
      "#978f85",
    );
  }
}
