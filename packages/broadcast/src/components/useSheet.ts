import * as React from "react";

/** As wide as `cq.narrow`. */
const NARROW = 640;

const isNarrow = (stage: HTMLElement | null): boolean =>
  !!stage && stage.clientWidth > 0 && stage.clientWidth <= NARROW;

/**
 * Whether the panel is lifted out of the picture to the bottom of the window. The stage of an
 * upright phone is too low for a list, and as a size container it holds everything in it, fixed or
 * not. A popover leaves it for the browser's top layer, also in full screen. Browsers without
 * popovers keep the panel inside the picture.
 */
export const useSheet = (
  panelRef: React.RefObject<HTMLElement | null>,
  stageRef: React.RefObject<HTMLElement | null>,
  wanted: boolean,
  onSeatCover?: (fraction: number) => void,
): boolean => {
  const [narrow, setNarrow] = React.useState(false);
  React.useLayoutEffect(() => {
    if (!wanted) return;
    const measure = () => setNarrow(isNarrow(stageRef.current));
    measure();
    const view = stageRef.current?.ownerDocument.defaultView ?? window;
    view.addEventListener("resize", measure);
    return () => view.removeEventListener("resize", measure);
  }, [wanted, stageRef]);
  const isSheet = wanted && narrow && typeof HTMLElement.prototype.showPopover === "function";
  React.useLayoutEffect(() => {
    const panel = panelRef.current;
    if (isSheet && panel && !panel.matches(":popover-open")) panel.showPopover();
  }, [isSheet, panelRef]);
  // A picture that goes to full screen lands on top of everything that was open before it.
  React.useEffect(() => {
    if (!isSheet) return;
    const page = panelRef.current?.ownerDocument;
    const lift = () => {
      const panel = panelRef.current;
      if (!page?.fullscreenElement || !panel?.matches(":popover-open")) return;
      const focused = page.activeElement;
      panel.hidePopover();
      panel.showPopover();
      if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    };
    page?.addEventListener("fullscreenchange", lift);
    return () => page?.removeEventListener("fullscreenchange", lift);
  }, [isSheet, panelRef]);
  // The sheet is anchored to the window, but the camera sees only the stage.
  // On embedded stages the two can move relative to each other as the page scrolls.
  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    const panel = panelRef.current;
    if (!onSeatCover || !stage || !panel) return;
    const measure = () => {
      const picture = stage.getBoundingClientRect();
      const sheet = panel.getBoundingClientRect();
      const covered = picture.bottom - sheet.top;
      onSeatCover(
        isNarrow(stage) && picture.height && sheet.height && sheet.bottom > picture.top
          ? Math.min(1, Math.max(0, covered / picture.height))
          : 0,
      );
    };
    measure();
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    sizes?.observe(stage);
    sizes?.observe(panel);
    const view = stage.ownerDocument.defaultView ?? window;
    view.addEventListener("resize", measure);
    if (isSheet) view.addEventListener("scroll", measure, true);
    return () => {
      sizes?.disconnect();
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure, true);
      onSeatCover(0);
    };
  }, [isSheet, onSeatCover, panelRef, stageRef]);
  return isSheet;
};
