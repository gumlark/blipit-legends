import styled, { css } from "styled-components";

import { cq } from "../containerQueries";
import { panelSurface } from "../shared.styles";

/** Beside the scorebug, clear of a panel on the right. */
const aside = css`
  position: absolute;
  top: max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-top));
  left: calc(max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-left)) + 184px);
`;

const hidden = css`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
`;

export const Actions = styled.div<{ $aside: boolean; $stacked: boolean; $brief: boolean }>`
  ${panelSurface}
  pointer-events: auto;
  display: flex;
  border-radius: ${({ theme }) => theme.radii.lg};

  /* As tall as the bar beside it, so that a button's hover color fills the box. */
  button {
    height: auto;
    min-height: ${({ theme }) => theme.sizes.btnLg};
    gap: ${({ theme }) => theme.spacing.xs};
    padding: 0 ${({ theme }) => theme.spacing.sm};
  }

  /* Too narrow to sit beside the playback controls: goes to the corner opposite the scorebug. */
  ${cq.narrow} {
    position: absolute;
    top: max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-top));
    right: max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-right));
    /* Beside the score, Radio needs the room for the runners' names. */
    ${({ $stacked }) => $stacked && "flex-direction: column;"}
    /* A decision or menu starts right below the full screen button. */
    [data-pop-out] {
      ${({ $brief }) => $brief && "display: none;"}
    }
  }
  ${cq.smallSideways} {
    ${({ $aside }) => $aside && aside}
  }
`;

export const Label = styled.span`
  font-size: ${({ theme }) => theme.fontSizes.md};
  font-weight: 700;
  white-space: nowrap;

  /* The scorebug needs the room; the name stays for screen readers. */
  ${cq.narrow} {
    ${hidden}
  }
  ${cq.smallSideways} {
    ${hidden}
  }
`;
