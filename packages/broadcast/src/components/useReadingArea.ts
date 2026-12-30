import * as React from "react";

/** Only add a keyboard stop when a call or name needs scrolling. Don't
 * carry the last line's scroll position into the next announcement. */
export function useReadingArea<T extends HTMLElement>(content: string | null) {
  const ref = React.useRef<T>(null);
  React.useLayoutEffect(() => {
    const node = ref.current;
    if (!node || content === null) return;
    node.scrollTop = 0;
    const sync = () => {
      if (node.scrollHeight > node.clientHeight) node.tabIndex = 0;
      else node.removeAttribute("tabindex");
    };
    sync();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    observer?.observe(node);
    return () => {
      observer?.disconnect();
      node.removeAttribute("tabindex");
    };
  }, [content]);
  return ref;
}
