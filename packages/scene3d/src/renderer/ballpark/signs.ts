import {
  drawHouseSign,
  drawSponsor,
  HOUSE_SIGNS,
  type HouseSign,
  SPONSORS,
} from "@gumlark/blipit-components/boards";
import { CanvasTexture, SRGBColorSpace } from "three";

import type { ParkDesign } from "./design";
import { pick } from "./variety";

export const SIGN_COLUMNS = 2;
export const SIGN_ROWS = 10;
const CELLS = SIGN_COLUMNS * SIGN_ROWS;

export interface SignSheet {
  texture: CanvasTexture;
  /** Texture rectangle [u0, v0, u1, v1] for the nth board. */
  rect(index: number): readonly [number, number, number, number];
  /** How many made-up sponsors there are. They come first. */
  count: number;
  /** The sponsors that can hang where the pitching camera looks, in this park's order. */
  calm: readonly number[];
  /** The board with one of the studio's own signs. */
  house(sign: HouseSign): number;
}

/** Keep the artwork at its native aspect ratio. Use quieter colors behind the pitch. */
const houseBoard = (
  g: CanvasRenderingContext2D,
  sign: HouseSign,
  cell: [number, number, number, number],
) => {
  const [x, y, w, h] = cell;
  const lark = sign === "gumlark" || sign === "gumlarkSide" || sign === "gumlarkPlate";
  const tower = sign === "verticopolis" || sign === "verticopolisPlate";
  if (!lark && !tower) return drawHouseSign(g, sign, cell);
  const plate = sign === "gumlarkPlate" || sign === "verticopolisPlate";
  g.save();
  if (lark) {
    // The drawing uses nearly the full height. Make a little room beneath it.
    g.fillStyle = plate ? "#708cac" : sign === "gumlarkSide" ? "#d9cbb5" : "#fff0dc";
    g.fillRect(x, y, w, h);
    g.save();
    g.translate(x + w * 0.1, y);
    g.scale(0.8, 0.8);
    g.translate(-x, -y);
    drawHouseSign(g, sign, cell);
    g.restore();
  } else drawHouseSign(g, sign, cell);
  // Keep the tower skyline clear of the caption on the outfield wall.
  const inset = sign === "verticopolis" ? w * 0.29 : 0;
  const width = w - inset;
  g.fillStyle = lark ? "#23395b" : "#261c48";
  g.fillRect(x + inset, y + h * 0.7, width, h * 0.3);
  g.fillStyle = plate ? "#c6bddd" : "#fff0dc";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `800 ${h * 0.255}px 'Liberation Sans', Arial, Helvetica, sans-serif`;
  g.fillText(
    lark ? "gumlark.com" : "verticopolis.com",
    x + inset + width / 2,
    y + h * 0.835,
    width * 0.93,
  );
  g.restore();
};

export const createSignSheet = (design: ParkDesign, large: boolean): SignSheet => {
  const canvas = document.createElement("canvas");
  canvas.width = large ? 2048 : 1024;
  canvas.height = canvas.width;
  const g = canvas.getContext("2d");
  const w = canvas.width / SIGN_COLUMNS;
  const h = canvas.height / SIGN_ROWS;
  const order = SPONSORS.map((s, i) => ({ s, k: pick(design.seed, i, 40) })).sort(
    (a, b) => a.k - b.k,
  );
  if (g) {
    g.textAlign = "center";
    g.textBaseline = "middle";
    const corner = (i: number) =>
      [(i % SIGN_COLUMNS) * w, Math.floor(i / SIGN_COLUMNS) * h] as const;
    order.forEach(({ s }, i) => drawSponsor(g, s, [...corner(i), w, h]));
    HOUSE_SIGNS.forEach((sign, i) => houseBoard(g, sign, [...corner(SPONSORS.length + i), w, h]));
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return {
    texture,
    count: SPONSORS.length,
    calm: order.flatMap(({ s }, i) => (s.calm ? [i] : [])),
    house: (sign) => SPONSORS.length + HOUSE_SIGNS.indexOf(sign),
    rect: (index) => {
      const i = index % CELLS;
      const u = (i % SIGN_COLUMNS) / SIGN_COLUMNS;
      const v = 1 - Math.floor(i / SIGN_COLUMNS) / SIGN_ROWS;
      const e = 0.002;
      return [u + e, v - 1 / SIGN_ROWS + e, u + 1 / SIGN_COLUMNS - e, v - e];
    },
  };
};
