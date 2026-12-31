import styled from "styled-components";

import { cq } from "../containerQueries";
import { panelSurface } from "../shared.styles";

export const Strip = styled.div`
  ${panelSurface}
  display: flex;
  max-width: 100%;
  overflow: hidden;
  border-radius: ${({ theme }) => theme.radii.lg};
`;

export const What = styled.strong`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.lg};
  background: ${({ theme }) => theme.colors.accentPrimary};
  color: ${({ theme }) => theme.colors.btnPrimaryText};
  font-size: ${({ theme }) => theme.fontSizes.f20};
  font-weight: 900;
  line-height: 1.1;
  text-transform: uppercase;
  white-space: nowrap;

  ${cq.phone} {
    padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
    font-size: ${({ theme }) => theme.fontSizes.md};
  }
`;

export const Sponsor = styled.div`
  min-width: 0;
  overflow-wrap: anywhere;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.lg};

  ${cq.phone} {
    padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
  }
`;

export const By = styled.div`
  font-size: ${({ theme }) => theme.fontSizes.md};

  ${cq.phone} {
    font-size: ${({ theme }) => theme.fontSizes.sm};
  }
`;

export const Name = styled.div`
  color: ${({ theme }) => theme.colors.accentBright};
  font-size: ${({ theme }) => theme.fontSizes.lg};
  font-weight: 800;

  ${cq.phone} {
    font-size: ${({ theme }) => theme.fontSizes.md};
  }
`;
