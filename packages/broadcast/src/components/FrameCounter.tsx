import * as React from "react";

import styled from "styled-components";

import type { Renderer } from "../analytics/events";
import type { FrameRate } from "../hooks/frameRate";

const Reading = styled.span`
  display: block;
  width: fit-content;
  margin-top: ${({ theme }) => theme.spacing.xs};
  padding: 2px ${({ theme }) => theme.spacing.sm};
  color: ${({ theme }) => theme.colors.textPrimary};
  background: ${({ theme }) => theme.colors.overlayDark};
  border-radius: ${({ theme }) => theme.radii.md};
  font-size: ${({ theme }) => theme.fontSizes.sm};
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
`;

interface Props {
  rate: Pick<FrameRate, "subscribe" | "read">;
  renderer: Renderer;
}

/** The renderer that owns the current canvas. Only this label updates while playing. */
export function FrameCounter({ rate, renderer }: Props) {
  const sample = React.useSyncExternalStore(rate.subscribe, rate.read);
  return (
    <Reading
      data-testid="frame-rate"
      role="group"
      aria-label="Frames per second and longest gap between draws in the same sample"
    >
      {renderer === "webgpu" ? "WebGPU" : "WebGL 2"} · {sample?.fps ?? "—"} FPS
      {sample && ` · ${sample.maxMs} ms max`}
    </Reading>
  );
}
