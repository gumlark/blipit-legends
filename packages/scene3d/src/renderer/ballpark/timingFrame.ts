import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from "three";

import type { ZoneBox } from "../../field/strikeZone";

/** What helps a hitter: the strike zone, whose outline fills up as the ball comes. */
export interface ZoneHelp {
  zone: ZoneBox;
  hasBox: boolean;
  /**
   * How much of the pitch's way is still ahead: 1 as it is let go, 0 as it gets there. Null for no
   * help with the timing.
   */
  ahead: number | null;
  /** A swing right now would be on time. */
  isNow: boolean;
  /** Thinner, for hitters who hardly need it any more. */
  isFaint: boolean;
  /** For viewers who want less movement: nothing but the change when it is time. */
  isStill: boolean;
}

const COLORS = { box: "#f6efdf", fill: "#2dff9a", now: "#2dff9a", edge: "#07100d" } as const;
/** Metres. It gets thicker as well, for those who can't tell the colors apart. */
const LINE = { box: 0.009, fill: 0.018, faint: 0.012, now: 0.03 } as const;
const EDGE = 0.008;

type Line = readonly [x: number, y: number, width: number, height: number];

/** Lines with a dark edge, to be seen over grass, dirt and sky. Everything is drawn over them later. */
const createLines = (unit: BoxGeometry, color: string, order: number) => {
  const paint = (of: string) =>
    new MeshBasicMaterial({ color: of, depthTest: false, toneMapped: false, fog: false });
  const [dark, light] = [paint(COLORS.edge), paint(color)];
  const group = new Group();
  const bars = [dark, light].map((material, i) =>
    Array.from({ length: 6 }, () => {
      const bar = new Mesh(unit, material);
      bar.renderOrder = order + i;
      bar.visible = false;
      bar.scale.setScalar(0);
      group.add(bar);
      return bar;
    }),
  );
  return {
    group,
    draw: (lines: readonly Line[], z: number, thick: number): void => {
      bars.forEach((six, i) => {
        const line = i === 0 ? thick + EDGE : thick;
        six.forEach((bar, n) => {
          const [x, y, width, height] = lines[n] ?? [0, 0, 0, 0];
          bar.visible = width + height > 0;
          if (!bar.visible) return void bar.scale.setScalar(0);
          bar.position.set(x, y, z);
          bar.scale.set(width + line, height + line, 0.002);
        });
      });
    },
    dispose: () => {
      light.dispose();
      dark.dispose();
    },
  };
};

/** The share `full` of the outline, from the middle of the bottom up both sides to the top. */
export const outline = ({ left, right, bottom, top }: ZoneBox, full: number): Line[] => {
  const [half, tall] = [(right - left) / 2, top - bottom];
  const middle = (left + right) / 2;
  let rest = Math.min(1, Math.max(0, full)) * (2 * half + tall);
  const take = (most: number): number => {
    const part = Math.min(rest, most);
    rest -= part;
    return part;
  };
  const [low, side, high] = [take(half), take(tall), take(half)];
  return [-1, 1].flatMap((way): Line[] => [
    ...(low > 0 ? [[middle + (way * low) / 2, bottom, low, 0] as const] : []),
    ...(side > 0 ? [[middle + way * half, bottom + side / 2, 0, side] as const] : []),
    ...(high > 0 ? [[middle + way * (half - high / 2), top, high, 0] as const] : []),
  ]);
};

export const createTimingFrame = () => {
  const unit = new BoxGeometry(1, 1, 1);
  const box = createLines(unit, COLORS.box, 60);
  const fill = createLines(unit, COLORS.fill, 62);
  const now = createLines(unit, COLORS.now, 64);
  const all = [box, fill, now];
  const group = new Group();
  group.add(...all.map((lines) => lines.group));
  group.visible = false;
  return {
    group,
    help: (help: ZoneHelp | null): void => {
      group.visible = help !== null;
      if (!help) return;
      const { zone, hasBox, ahead, isNow, isFaint, isStill } = help;
      const isDue = ahead !== null && isNow;
      const full = ahead === null || isDue || isStill || ahead === 0 ? 0 : 1 - ahead;
      box.group.visible = hasBox;
      fill.group.visible = full > 0;
      now.group.visible = isDue;
      if (hasBox) box.draw(outline(zone, 1), zone.z, LINE.box);
      if (full > 0) fill.draw(outline(zone, full), zone.z, isFaint ? LINE.faint : LINE.fill);
      if (isDue) now.draw(outline(zone, 1), zone.z, isFaint ? LINE.fill : LINE.now);
    },
    dispose: () => {
      unit.dispose();
      for (const lines of all) lines.dispose();
    },
  };
};
