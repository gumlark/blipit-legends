import * as React from "react";

import { Trail } from "./styles";

/** Milliseconds that a swipe stays on the picture. It goes at once: fading over 3D drops frames. */
const STAYS = 600;

export interface SwipeLine {
  start: (x: number, y: number) => void;
  move: (x: number, y: number) => void;
  end: () => void;
}

/** The way of the finger or the mouse, as a thin line, and a tap as a dot. */
const Swipe = ({ ref }: { ref: React.Ref<SwipeLine> }) => {
  const trail = React.useRef<SVGSVGElement>(null);
  const timer = React.useRef(0);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  // Drawn by hand: a finger moves far more often than React needs to know.
  React.useImperativeHandle(ref, () => {
    let points: string[] = [];
    const draw = () =>
      trail.current
        ?.querySelectorAll("polyline")
        .forEach((line) => line.setAttribute("points", points.join(" ")));
    const add = (x: number, y: number) => {
      const { left = 0, top = 0 } = trail.current?.getBoundingClientRect() ?? {};
      points.push(`${x - left},${y - top}`);
      // One point alone is not a line. The round ends make a dot of it.
      if (points.length === 1) points.push(`${x - left + 0.1},${y - top}`);
      draw();
    };
    return {
      start: (x, y) => {
        window.clearTimeout(timer.current);
        points = [];
        add(x, y);
      },
      move: add,
      end: () => {
        timer.current = window.setTimeout(() => {
          points = [];
          draw();
        }, STAYS);
      },
    };
  }, []);
  return (
    <Trail ref={trail} aria-hidden="true">
      <polyline data-edge />
      <polyline />
    </Trail>
  );
};

export default Swipe;
