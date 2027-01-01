import { css } from "styled-components";

/** Match Home on the dark surfaces used by the game and its menus. */
export const focusRing = css`
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
`;

/** Keep the whole outline inside a scrollable table, even at its edges. */
export const insetFocusRing = css`
  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: -3px;
  }
`;
