import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { BAR } from "./drawFloatingFrame";
import { createFieldPicture } from "./fieldPicture";

const context = { drawImage: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn(), fillStyle: "" };
/** Every picture asked for, as the drawing in it. */
let drawings: { text: string; load: () => void; fail: () => void }[] = [];

beforeEach(() => {
  drawings = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  vi.stubGlobal(
    "Image",
    class {
      onload = () => {};
      onerror = () => {};
      set src(value: string) {
        const text = decodeURIComponent(value.slice(value.indexOf(",") + 1));
        drawings.push({ text, load: () => this.onload(), fail: () => this.onerror() });
      }
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  document.body.replaceChildren();
});

const field = (): SVGSVGElement => {
  document.body.innerHTML = `
    <style>.ball { fill: rgb(1, 2, 3); }</style>
    <svg viewBox="0 0 10 10"><g data-detail="stands"><path d="M0 0"/></g>
    <g data-marker="fielder"><circle r="1"/></g><circle class="ball" r="2"/></svg>`;
  return document.querySelector("svg")!;
};
const size = { width: 640, height: 360 };

it("draws the park once and the players whenever they move, above the score", () => {
  const picture = createFieldPicture();
  const svg = field();
  picture.draw(svg, size, false);
  expect(drawings).toHaveLength(2);
  const [park, players] = drawings;
  expect(park!.text).toContain("stands");
  expect(park!.text).toContain(`height="${size.height - BAR}"`);
  expect(players!.text).toContain("fielder");
  expect(players!.text).not.toContain("stands");
  drawings.forEach(({ load }) => load());
  picture.draw(svg, size, false);
  expect(drawings).toHaveLength(2);
  svg.querySelector("circle")!.setAttribute("cx", "5");
  picture.draw(svg, size, false);
  expect(drawings).toHaveLength(3);
  expect(drawings[2]!.text).toContain("fielder");
});

it("takes along the colors that the page's styles give", () => {
  createFieldPicture().draw(field(), size, false);
  expect(drawings[1]!.text).toContain('fill="rgb(1, 2, 3)"');
  expect(drawings[1]!.text).not.toContain("class=");
});

it("waits for one picture before it asks for the next", () => {
  const picture = createFieldPicture();
  const svg = field();
  for (const x of ["1", "2", "3"]) {
    svg.querySelector("circle")!.setAttribute("cx", x);
    picture.draw(svg, size, false);
  }
  expect(drawings).toHaveLength(2);
  drawings[1]!.load();
  picture.draw(svg, size, false);
  expect(drawings).toHaveLength(3);
  expect(drawings[2]!.text).toContain('cx="3"');
});

it("has an empty picture until there is a field", () => {
  expect(createFieldPicture().draw(null, size, false)).toBeInstanceOf(HTMLCanvasElement);
  expect(drawings).toHaveLength(0);
});

it("draws the park again for a new size that comes while the first is loading, or fails", () => {
  const picture = createFieldPicture();
  const svg = field();
  picture.draw(svg, size, false);
  const upright = { width: 480, height: 640 };
  picture.draw(svg, upright, false);
  drawings.forEach(({ load }) => load());
  picture.draw(svg, upright, false);
  const again = () => drawings.filter(({ text }) => text.includes("stands")).slice(1);
  expect(again()).toHaveLength(1);
  expect(again()[0]!.text).toContain('width="480"');
  again()[0]!.fail();
  picture.draw(svg, upright, false);
  expect(again()).toHaveLength(2);
});

it("moves down for words across the top", () => {
  createFieldPicture().draw(field(), size, true);
  expect(drawings[0]!.text).toContain(`height="${size.height - 2 * BAR}"`);
  expect(context.drawImage).toHaveBeenLastCalledWith(
    expect.anything(),
    0,
    BAR,
    size.width,
    size.height - 2 * BAR,
  );
});
