import * as React from "react";

/**
 * Keeps `--header-height` right when only the header's padding changes. On a phone that happens as
 * the status bar goes over the page and off it again. The shared header watches its content alone,
 * so it kept the taller height, and pages ended that much above the bottom of the window.
 */
export const useHeaderHeight = (shell: React.RefObject<HTMLElement | null>): void => {
  React.useLayoutEffect(() => {
    const header = shell.current?.querySelector("header");
    if (!header || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--header-height", `${header.offsetHeight}px`),
    );
    observer.observe(header, { box: "border-box" });
    return () => observer.disconnect();
  }, [shell]);
};
