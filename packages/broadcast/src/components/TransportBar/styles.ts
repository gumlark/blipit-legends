import styled from "styled-components";

import { cq } from "../containerQueries";
import { focusRing, panelSurface } from "../shared.styles";

export const AudioBarLayout = styled.div`
  min-width: 0;
  max-width: 100%;
`;

export const ReplayHint = styled.p`
  ${panelSurface}
  margin: 0;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
  border-radius: ${({ theme }) => theme.radii.lg};
  font-size: ${({ theme }) => theme.fontSizes.md};
  ${focusRing}
`;

export const Bar = styled.div`
  ${panelSurface}
  pointer-events: auto;
  display: flex;
  align-items: center;
  max-width: 100%;
  padding: 0 ${({ theme }) => theme.spacing.xs};
  border-radius: ${({ theme }) => theme.radii.lg};

  ${cq.narrow} {
    width: 100%;
    justify-content: space-between;
  }
  /* Seven buttons share the smallest phones' width. */
  ${cq.slim} {
    padding: 0;

    > button {
      flex: 1 1 0;
      min-width: 0;
    }
  }
`;

/** Pace also lives in Settings, where narrow stages reach it. */
export const QuickSelects = styled.div`
  display: none;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};

  ${cq.roomy} {
    display: flex;
  }
`;

export const ManagerLabel = styled.span`
  padding: 0 ${({ theme }) => theme.spacing.xs};
  font-size: ${({ theme }) => theme.fontSizes.md};
  font-weight: 700;

  ${cq.narrow} {
    display: none;
  }
`;

/** Only where the bar has room for a second word beside the view buttons. */
export const CameraLabel = styled(ManagerLabel)`
  ${cq.unworded} {
    display: none;
  }
`;

/** Seven buttons fill the bar of an upright phone, so the word gives way first. */
export const SkipLabel = styled.span`
  padding-right: ${({ theme }) => theme.spacing.sm};
  font-size: ${({ theme }) => theme.fontSizes.md};
  font-weight: 700;
  white-space: pre;

  ${cq.upright} {
    span {
      display: none;
    }
  }
  ${cq.slim} {
    display: none;
  }
`;
