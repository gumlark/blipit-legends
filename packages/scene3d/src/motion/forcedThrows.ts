import type { ForcedThrow } from "./forcedThrow";
import overhandChangeup from "./throws/overhand-changeup.json";
import overhandCurveball from "./throws/overhand-curveball.json";
import overhandCutter from "./throws/overhand-cutter.json";
import overhandFastball from "./throws/overhand-fastball.json";
import overhandSinker from "./throws/overhand-sinker.json";
import overhandSlider from "./throws/overhand-slider.json";
import overhandSplitter from "./throws/overhand-splitter.json";
import sidearmChangeup from "./throws/sidearm-changeup.json";
import sidearmCurveball from "./throws/sidearm-curveball.json";
import sidearmCutter from "./throws/sidearm-cutter.json";
import sidearmFastball from "./throws/sidearm-fastball.json";
import sidearmSinker from "./throws/sidearm-sinker.json";
import sidearmSlider from "./throws/sidearm-slider.json";
import sidearmSplitter from "./throws/sidearm-splitter.json";
import submarineChangeup from "./throws/submarine-changeup.json";
import submarineCurveball from "./throws/submarine-curveball.json";
import submarineCutter from "./throws/submarine-cutter.json";
import submarineFastball from "./throws/submarine-fastball.json";
import submarineSinker from "./throws/submarine-sinker.json";
import submarineSlider from "./throws/submarine-slider.json";
import submarineSplitter from "./throws/submarine-splitter.json";
import threeQuarterChangeup from "./throws/three-quarter-changeup.json";
import threeQuarterCurveball from "./throws/three-quarter-curveball.json";
import threeQuarterCutter from "./throws/three-quarter-cutter.json";
import threeQuarterFastball from "./throws/three-quarter-fastball.json";
import threeQuarterSinker from "./throws/three-quarter-sinker.json";
import threeQuarterSlider from "./throws/three-quarter-slider.json";
import threeQuarterSplitter from "./throws/three-quarter-splitter.json";

/** Throws that came out of forces, by the name that a recorded pitch gives them. */
export const FORCED = {
  "forces-overhand-fastball": overhandFastball as unknown as ForcedThrow,
  "forces-overhand-sinker": overhandSinker as unknown as ForcedThrow,
  "forces-overhand-cutter": overhandCutter as unknown as ForcedThrow,
  "forces-overhand-slider": overhandSlider as unknown as ForcedThrow,
  "forces-overhand-curveball": overhandCurveball as unknown as ForcedThrow,
  "forces-overhand-changeup": overhandChangeup as unknown as ForcedThrow,
  "forces-overhand-splitter": overhandSplitter as unknown as ForcedThrow,
  "forces-three-quarter-fastball": threeQuarterFastball as unknown as ForcedThrow,
  "forces-three-quarter-sinker": threeQuarterSinker as unknown as ForcedThrow,
  "forces-three-quarter-cutter": threeQuarterCutter as unknown as ForcedThrow,
  "forces-three-quarter-slider": threeQuarterSlider as unknown as ForcedThrow,
  "forces-three-quarter-curveball": threeQuarterCurveball as unknown as ForcedThrow,
  "forces-three-quarter-changeup": threeQuarterChangeup as unknown as ForcedThrow,
  "forces-three-quarter-splitter": threeQuarterSplitter as unknown as ForcedThrow,
  "forces-sidearm-fastball": sidearmFastball as unknown as ForcedThrow,
  "forces-sidearm-sinker": sidearmSinker as unknown as ForcedThrow,
  "forces-sidearm-cutter": sidearmCutter as unknown as ForcedThrow,
  "forces-sidearm-slider": sidearmSlider as unknown as ForcedThrow,
  "forces-sidearm-curveball": sidearmCurveball as unknown as ForcedThrow,
  "forces-sidearm-changeup": sidearmChangeup as unknown as ForcedThrow,
  "forces-sidearm-splitter": sidearmSplitter as unknown as ForcedThrow,
  "forces-submarine-fastball": submarineFastball as unknown as ForcedThrow,
  "forces-submarine-sinker": submarineSinker as unknown as ForcedThrow,
  "forces-submarine-cutter": submarineCutter as unknown as ForcedThrow,
  "forces-submarine-slider": submarineSlider as unknown as ForcedThrow,
  "forces-submarine-curveball": submarineCurveball as unknown as ForcedThrow,
  "forces-submarine-changeup": submarineChangeup as unknown as ForcedThrow,
  "forces-submarine-splitter": submarineSplitter as unknown as ForcedThrow,
} as const satisfies Record<string, ForcedThrow>;
