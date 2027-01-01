import * as React from "react";

import styled from "styled-components";

import type { WebGPUPacing } from "../hooks/webgpuPacing";
import { chooseWebGPU } from "../hooks/webgpuTrial";
import { cq, STAGE_CONTAINER } from "./containerQueries";
import { panelSurface, QuietButton, TextButton } from "./shared.styles";

const Layer = styled.div`
  position: absolute;
  inset: 0;
  container: ${STAGE_CONTAINER} / size;
  pointer-events: none;
  z-index: 6;
`;

const Notice = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
`;

const MESSAGE = "WebGPU is skipping. WebGL 2 may be smoother.";

const Prompt = styled.div`
  ${panelSurface}
  position: absolute;
  top: max(10px, env(safe-area-inset-top));
  right: max(10px, env(safe-area-inset-right));
  /* Leave the score visible on a portrait phone and keep actions inside the stage. */
  width: min(21rem, max(9rem, calc(100% - 204px)), calc(100% - 20px));
  max-height: calc(100% - 20px);
  overflow: auto;
  padding: 10px;
  box-sizing: border-box;
  border-radius: ${({ theme }) => theme.radii.lg};
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: ${({ theme }) => theme.fontSizes.md};
  line-height: 1.3;
  pointer-events: auto;
  ${cq.slim} {
    /* The 172px score and both 44px actions no longer fit side by side. */
    --below-score: calc(max(10px, env(safe-area-inset-top)) + 8rem);
    top: var(--below-score);
    width: calc(100% - 20px);
    max-height: calc(100% - var(--below-score) - 10px);
  }
  button {
    min-height: 44px;
    flex: 1 1 auto;
    padding: 0 10px;
  }
`;

/** Keep the notice inside the stage so it remains available in full screen. */
export function WebGPUAdvice({
  pacing,
  stage,
}: {
  pacing: Pick<WebGPUPacing, "subscribe" | "shouldWarn" | "dismiss">;
  stage: React.RefObject<HTMLElement | null>;
}) {
  const slow = React.useSyncExternalStore(pacing.subscribe, pacing.shouldWarn);
  const close = () => {
    // The stage survives even when switching replaces the canvas and its controls.
    stage.current?.focus({ preventScroll: true });
    pacing.dismiss();
  };
  return (
    <Layer>
      <Notice role="status">
        {slow ? `${MESSAGE} Choose Switch to WebGL 2 or Keep WebGPU.` : ""}
      </Notice>
      {slow && (
        <Prompt
          data-tool=""
          data-testid="webgpu-advice"
          onKeyDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <span aria-hidden="true">{MESSAGE}</span>
          <TextButton
            type="button"
            onClick={() => {
              close();
              chooseWebGPU(false);
            }}
          >
            Switch to WebGL 2
          </TextButton>
          <QuietButton type="button" onClick={close}>
            Keep WebGPU
          </QuietButton>
        </Prompt>
      )}
    </Layer>
  );
}
