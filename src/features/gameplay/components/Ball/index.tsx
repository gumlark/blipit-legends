import * as React from "react";

import { Ring } from "../Diamond/Selection";
import { Baseball, Flight } from "./styles";
import { useClassicPlay } from "./useClassicPlay";

/** The ground marker follows x/z in metres. A capped lift keeps high flies over the park. */
const Ball: React.FunctionComponent = () => {
  const { ball } = useClassicPlay();
  if (!ball) return null;
  const [x, height, z] = ball;
  const lift = Math.min(5, Math.sqrt(Math.max(0, height)) * 1.5);
  return (
    <Flight
      data-marker="ball"
      data-detail="ball"
      transform={`translate(${x} ${z})`}
      aria-hidden="true"
    >
      <ellipse rx={2.3} ry={1.3} fill="currentColor" opacity={0.55} />
      <Ring target="ball" x={0} z={-lift} />
      <circle
        cy={-lift}
        r={1.8}
        stroke="currentColor"
        strokeWidth={5}
        vectorEffect="non-scaling-stroke"
      />
      <Baseball cy={-lift} r={1.8} strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </Flight>
  );
};

export default Ball;
