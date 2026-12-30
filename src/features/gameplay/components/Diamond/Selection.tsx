import * as React from "react";

import { theme } from "@shared/theme";

export const Selected = React.createContext<string | undefined>(undefined);

export function identity(key: string, team?: string | number | null, id?: string | null) {
  return id && team != null ? `player:${team}:${id}` : key;
}

/** Draw at the glyph's own coordinates, including a lead or a slide. */
export function Ring({ target, x, z }: { target: string; x: number; z: number }) {
  const selected = React.useContext(Selected);
  if (selected !== target) return null;
  return (
    <g data-selected={target} aria-hidden="true" pointerEvents="none" fill="none">
      <circle cx={x} cy={z} r="6.4" stroke={theme.colors.bgInputSm} strokeWidth="3.8" />
      <circle cx={x} cy={z} r="6.4" stroke={theme.colors.brandCream} strokeWidth="1.7" />
    </g>
  );
}
