import { FooterLink } from "@gumlark/blipit-components/game/Home/styles";
import ModalShell from "@shared/components/ModalShell";
import styled, { css } from "styled-components";

const focusRing = css`
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

export const OpenButton = styled(FooterLink).attrs({ as: "button" })<{ type?: "button" }>`
  padding: 0;
  background: none;
  border: none;
  font-family: inherit;
  cursor: pointer;
  ${focusRing}
`;

/** It opens where its link is, at the bottom of the screen. */
export const Window = styled(ModalShell)`
  margin-bottom: max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-bottom));

  [data-testid="privacy-window"] {
    outline: none;
  }
`;

export const Text = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing.md};
  color: ${({ theme }) => theme.colors.textBody};
  line-height: 1.5;
`;

export const Links = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0 ${({ theme }) => theme.spacing.lg};

  a {
    display: inline-flex;
    align-items: center;
    min-height: max(44px, ${({ theme }) => theme.sizes.btnLg});
    color: ${({ theme }) => theme.colors.textLink};
  }
`;

export const LinkButton = styled.button`
  min-height: max(44px, ${({ theme }) => theme.sizes.btnLg});
  padding: 0;
  background: none;
  border: none;
  color: ${({ theme }) => theme.colors.textLink};
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
  ${focusRing}
`;

export const Footer = styled.div`
  width: 100%;
`;

/** Both answers look the same, so that neither is pushed. */
export const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.sm};

  button {
    flex: 1 1 6em;
    min-height: max(44px, ${({ theme }) => theme.sizes.btnXl});
    background: transparent;
    color: ${({ theme }) => theme.colors.textLink};
    border: 1px solid ${({ theme }) => theme.colors.borderForm};
    border-radius: ${({ theme }) => theme.radii.md};
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    ${focusRing}
  }
`;
