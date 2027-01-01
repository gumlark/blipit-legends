import type { SlideTrack } from "@blipit/engine";
import type { RecordedStep } from "@feat/gameplay/context/playEvents";

/** When the batter doubles standing up, a slide can belong to the runner
 * ahead of him. Follow the first return, never a later throw behind him. */
export const leadSlide = (
  batter: string,
  steps: readonly RecordedStep[],
  slides: readonly SlideTrack[],
) => {
  if (!slides.length || slides.some((slide) => slide.runner === batter)) return;
  const target = steps.find((step) => step.type === "threw");
  if (!target) return;
  return slides.find(
    (slide) =>
      slide.bag === target.to && slide.contact !== undefined && slide.contact >= target.tick,
  );
};
