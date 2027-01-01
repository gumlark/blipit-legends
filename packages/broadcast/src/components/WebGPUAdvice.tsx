import * as React from "react";

import styled from "styled-components";

import type { WebGPUPacing } from "../hooks/webgpuPacing";
import { chooseWebGPU } from "../hooks/webgpuTrial";
import { panelSurface, QuietButton, TextButton } from "./shared.styles";

const Prompt = styled.div`
  ${panelSurface}
  position: absolute;
  z-index: 6;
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
  button {
    min-height: 44px;
    flex: 1 1 auto;
    padding: 0 10px;
  }
`;

/** Keep the notice inside the stage so it remains available in full screen. */
export function WebGPUAdvice({ pacing }: { pacing: WebGPUPacing }) {
  const slow = React.useSyncExternalStore(pacing.subscribe, pacing.shouldWarn);
  if (!slow) return null;
  return (
    <Prompt
      data-tool=""
      data-testid="webgpu-advice"
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <span role="status">WebGPU is skipping. WebGL 2 may be smoother.</span>
      <TextButton
        type="button"
        onClick={() => {
          pacing.dismiss();
          chooseWebGPU(false);
        }}
      >
        Switch to WebGL 2
      </TextButton>
      <QuietButton type="button" onClick={pacing.dismiss}>
        Keep WebGPU
      </QuietButton>
    </Prompt>
  );
}
