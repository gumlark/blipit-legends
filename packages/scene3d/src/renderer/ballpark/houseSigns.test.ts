import { HOUSE_SHAPE, HOUSE_SIGNS, type HouseSign } from "@gumlark/blipit-components/boards";
import type { CanvasTexture } from "three";
import {
  type BufferAttribute,
  Mesh,
  type MeshStandardMaterial,
  PerspectiveCamera,
  Texture,
  Vector3,
} from "three";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { fovFor, frameShot } from "../cameras/shots";
import { designFor } from "./design";
import { createFences } from "./fences";
import { MeshBuilder } from "./meshBuilder";
import { createSignSheet, SIGN_COLUMNS, SIGN_ROWS } from "./signs";

const home = { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" };

/** A canvas that draws nothing and passes on the calls a test is about. */
const context = (heard: Record<string, (...args: never[]) => unknown>) =>
  new Proxy({} as CanvasRenderingContext2D, {
    get: (_, name) => {
      if (name in heard) return heard[name as string];
      if (name === "measureText") return (text: string) => ({ width: text.length * 60 });
      if (name === "createLinearGradient") return () => ({ addColorStop: () => {} });
      return () => {};
    },
    set: () => true,
  });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const texture = new Texture() as CanvasTexture;
/** Every sign gets a strip of its own here, so that a corner tells which one it belongs to. */
const STRIPS = 20;
const sheet = {
  texture,
  count: 6,
  calm: [1, 3, 5],
  house: (sign: HouseSign) => 6 + HOUSE_SIGNS.indexOf(sign),
  rect: (i: number) => [0, i / STRIPS, 1, (i + 1) / STRIPS] as const,
};

interface Hung {
  /** One of the studio's, or the number of a sponsor. */
  sign: HouseSign | number;
  from: Vector3;
  to: Vector3;
  height: number;
}

/** A park's walls are built once; a half inning only turns the sign. */
const built = new Map<string, ReturnType<typeof createFences>>();
const fencesOf = (park: string) => {
  let fences = built.get(park);
  if (!fences) {
    fences = createFences(designFor(park, home), sheet, new MeshBuilder(), new MeshBuilder());
    built.set(park, fences);
  }
  return fences;
};
afterAll(() => built.forEach((fences) => fences.dispose()));

/** The boards that can be seen in a half inning. */
const boardsOf = (park: string, half = 0): Hung[] => {
  const fences = fencesOf(park);
  fences.turnSign(half);
  const found: Hung[] = [];
  fences.group.traverseVisible((child) => {
    if (!(child instanceof Mesh) || (child.material as MeshStandardMaterial).map !== texture)
      return;
    const { position, uv } = child.geometry.attributes as Record<string, BufferAttribute>;
    const corner = (i: number) => new Vector3().fromBufferAttribute(position!, i);
    // Four corners for each piece of a board: bottom left, bottom right, top right, top left.
    for (let i = 0; i < position!.count; i += 4) {
      if (uv!.getX(i) < 0.001) {
        const strip = Math.round(uv!.getY(i) * STRIPS);
        const [from, top] = [corner(i), corner(i + 3)];
        const sign = HOUSE_SIGNS[strip - sheet.count] ?? strip;
        found.push({ sign, from, to: from, height: top.y - from.y });
      }
      found.at(-1)!.to = corner(i + 1);
    }
  });
  return found;
};
const HALVES = Array.from({ length: 24 }, (_, half) => half);
const middle = ({ from, to }: Hung) => from.clone().add(to).divideScalar(2);
const own = (boards: Hung[]) => boards.filter(({ sign }) => typeof sign === "string");
/** The board that turns: the one nearest the plate's own line on the left of the picture. */
const plateBoard = (park: string, half: number) =>
  boardsOf(park, half).find((board) => {
    const { x, z } = middle(board);
    return z > 5 && x > 0 && x < 4;
  })!;

describe("the studio's own signs", () => {
  it("hang in the same places in every park", () => {
    const places = (park: string) =>
      own(boardsOf(park)).map((board) => [board.sign, ...middle(board).toArray()]);
    expect(places("another")).toEqual(places("one"));
  });

  it("are on the outfield wall and by a dugout", () => {
    const at = (sign: HouseSign) =>
      own(boardsOf("one"))
        .filter((board) => board.sign === sign)
        .map(middle)
        .sort((a, b) => a.x - b.x);
    const [left, right] = at("verticopolis");
    const [[gumlark], [ad], [side]] = [at("gumlark"), at("yourAd"), at("gumlarkSide")];
    for (const board of [left, right, gumlark, ad]) expect(board!.z).toBeLessThan(-60);
    // From left field to right field, with the offer clear of the corners.
    expect(left!.x).toBeLessThan(-20);
    expect(gumlark!.x).toBeGreaterThan(10);
    expect(ad!.x).toBeGreaterThan(gumlark!.x);
    expect(right!.x).toBeGreaterThan(ad!.x + 20);
    expect(side!.x).toBeGreaterThan(15);
    expect(side!.z).toBeGreaterThan(-60);
  });

  it("are drawn in the shape of their boards", () => {
    const seen = HALVES.flatMap((half) => own(boardsOf("one", half)));
    expect(new Set(seen.map(({ sign }) => sign)).size).toBe(HOUSE_SIGNS.length);
    for (const { sign, from, to, height } of seen)
      expect(HOUSE_SHAPE[sign as HouseSign] / (from.distanceTo(to) / height)).toBeCloseTo(1, 1);
  });

  it("leave no sponsor out while another hangs twice", () => {
    const boards = boardsOf("one").filter(({ sign }) => typeof sign === "number");
    const times = Array.from(
      { length: sheet.count },
      (_, i) => boards.filter(({ sign }) => sign === i).length,
    );
    expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(1);
  });

  it.each([false, true])("keeps the domain inside each branded cell (large %s)", (large) => {
    vi.stubGlobal("Path2D", class {});
    const text = vi.fn();
    const g = context({ fillText: text });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(g as never);
    const sheet = createSignSheet(designFor("one", home), large);
    const { width, height } = sheet.texture.image as HTMLCanvasElement;
    for (const sign of HOUSE_SIGNS) {
      const [u0, v0, u1, v1] = sheet.rect(sheet.house(sign));
      const inside = text.mock.calls
        .filter(
          ([label, x, y]) =>
            /^(gumlark|verticopolis)\.com$/.test(label) &&
            x / width > u0 &&
            x / width < u1 &&
            1 - y / height > v0 &&
            1 - y / height < v1,
        )
        .map(([label]) => label);
      const expected = sign.startsWith("gumlark")
        ? ["gumlark.com"]
        : sign.startsWith("verticopolis")
          ? ["verticopolis.com"]
          : [];
      expect(inside, sign).toEqual(expected);
    }
    sheet.texture.dispose();
  });

  it("are drawn where their boards look for them", () => {
    vi.stubGlobal("Path2D", class {});
    const cells: number[][] = [];
    const g = context({ rect: (...cell: number[]) => cells.push(cell) });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(g as never);
    const real = createSignSheet(designFor("one", home), false);
    const { width, height } = real.texture.image as HTMLCanvasElement;
    expect(cells).toHaveLength(HOUSE_SIGNS.length);
    HOUSE_SIGNS.forEach((sign, i) => {
      const [u0, v0, u1, v1] = real.rect(real.house(sign));
      const [x, y, w, h] = cells[i]!;
      expect(u0).toBeGreaterThan(x! / width);
      expect(u1).toBeLessThan((x! + w!) / width);
      expect(1 - v1).toBeGreaterThan(y! / height);
      expect(1 - v0).toBeLessThan((y! + h!) / height);
      expect(u1 - u0).toBeCloseTo(w! / width, 1);
    });
  });
});

describe("the board behind the plate", () => {
  it("hangs with even gaps between its neighbors", () => {
    const row = boardsOf("one")
      .filter((board) => middle(board).z > 5 && Math.abs(middle(board).x) < 10)
      .map(({ from, to }) => [from, to].sort((a, b) => a.x - b.x))
      .sort((a, b) => a[0]!.x - b[0]!.x);
    expect(row).toHaveLength(4);
    const gaps = row.slice(1).map(([left], i) => left!.distanceTo(row[i]![1]!));
    for (const gap of gaps) expect(gap).toBeCloseTo(0.2, 1);
  });

  it("is whole in the pitching camera's picture, also on an upright phone", () => {
    const { from, to, height } = plateBoard("one", 0);
    for (const [aspect, upright] of [
      [16 / 9, false],
      [390 / 844, true],
    ] as const) {
      const shot = frameShot("center_field", {
        subject: null,
        subjectYaw: 0,
        person: false,
        ball: null,
        ballLive: false,
        focus: null,
        battingTeam: 0,
        upright,
      });
      const [eye, target] = [new Vector3(...shot.position), new Vector3(...shot.target)];
      const camera = new PerspectiveCamera(fovFor(shot, eye.distanceTo(target), aspect), aspect);
      camera.position.copy(eye);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      for (const end of [from, to]) {
        const { x } = end
          .clone()
          .setY(end.y + height / 2)
          .project(camera);
        expect(Math.abs(x)).toBeLessThan(1);
      }
    }
  });

  it("changes every half inning, with Verticopolis the most often", () => {
    for (const park of ["one", "another", "third"]) {
      const signs = HALVES.map((half) => plateBoard(park, half).sign);
      signs.slice(1).forEach((sign, i) => expect(sign).not.toBe(signs[i]));
      const count = (sign: HouseSign | number) => signs.filter((other) => other === sign).length;
      const others = new Set(signs.filter((sign) => sign !== "verticopolisPlate"));
      expect(signs[0]).toBe("verticopolisPlate");
      expect([...others]).toEqual(expect.arrayContaining(["gumlarkPlate", "yourAdPlate"]));
      expect(others.size).toBeGreaterThan(2);
      for (const other of others) expect(count("verticopolisPlate")).toBeGreaterThan(count(other));
    }
  });

  it("shows only sponsors that suit the place, and never one that hangs beside it", () => {
    for (const half of HALVES) {
      const { sign } = plateBoard("one", half);
      if (typeof sign !== "number") continue;
      expect(sheet.calm).toContain(sign);
      const beside = boardsOf("one", half).filter((board) => {
        const { x, z } = middle(board);
        return z > 5 && Math.abs(x) < 10;
      });
      expect(beside.filter((board) => board.sign === sign)).toHaveLength(1);
    }
  });
});
