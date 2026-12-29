import { BoxGeometry, Color, Group, Mesh, MeshBasicMaterial } from "three";

import type { ZoneBox } from "../../field/strikeZone";

/** What helps a hitter: the strike zone, and a frame that closes in on it as the ball comes. */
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
}

const COLORS = { plain: "#f6efdf", now: "#ffc53d", edge: "#07100d" } as const;
/** Metres. */
const LINE = { box: 0.011, frame: 0.014, faint: 0.007, now: 0.034 } as const;
/** How far outside the zone the frame starts, in metres. */
const STARTS = 0.62;

/** Four bars round an opening. Dark ones behind keep them readable over grass, dirt and sky. */
const createBars = (unit: BoxGeometry) => {
  const light = new MeshBasicMaterial({ depthTest: false, toneMapped: false, fog: false });
  const dark = light.clone();
  dark.color.set(COLORS.edge);
  const group = new Group();
  const bars = [dark, light].map((material, i) =>
    Array.from({ length: 4 }, () => {
      const bar = new Mesh(unit, material);
      bar.renderOrder = 60 + i;
      group.add(bar);
      return bar;
    }),
  );
  const colors = { plain: new Color(COLORS.plain), now: new Color(COLORS.now) };
  return {
    group,
    show: ({ left, right, bottom, top, z }: ZoneBox, thick: number, isNow = false): void => {
      group.visible = true;
      light.color.copy(isNow ? colors.now : colors.plain);
      const [x, y] = [(left + right) / 2, (bottom + top) / 2];
      const [w, h] = [right - left, top - bottom];
      bars.forEach((four, i) => {
        const line = i === 0 ? thick + 0.008 : thick;
        const across = w + line;
        const spots = [
          [x, top, across, line],
          [x, bottom, across, line],
          [left, y, line, h + line],
          [right, y, line, h + line],
        ] as const;
        four.forEach((bar, n) => {
          const [cx, cy, sx, sy] = spots[n]!;
          bar.position.set(cx, cy, z);
          bar.scale.set(sx, sy, 0.002);
        });
      });
    },
    dispose: () => {
      light.dispose();
      dark.dispose();
    },
  };
};

export const createTimingFrame = () => {
  const unit = new BoxGeometry(1, 1, 1);
  const [box, frame] = [createBars(unit), createBars(unit)];
  const group = new Group();
  group.add(box.group, frame.group);
  group.visible = false;
  return {
    group,
    help: (help: ZoneHelp | null): void => {
      group.visible = help !== null;
      if (!help) return;
      const { zone, hasBox, ahead, isNow, isFaint } = help;
      const thick = isFaint ? LINE.faint : LINE.frame;
      box.group.visible = frame.group.visible = false;
      if (hasBox) box.show(zone, LINE.box);
      if (ahead !== null && isNow) frame.show(zone, isFaint ? LINE.frame : LINE.now, true);
      else if (ahead) {
        const { left, right, bottom, top, z } = zone;
        const out = STARTS * ahead;
        frame.show({ left: left - out, right: right + out, bottom: bottom - out, top: top + out, z }, thick); // prettier-ignore
      }
    },
    dispose: () => {
      unit.dispose();
      box.dispose();
      frame.dispose();
    },
  };
};
