import styled from "styled-components";

export * from "@gumlark/blipit-components/game/Contact/styles";

/** As wide as the page above it. */
export const LastCrash = styled.section`
  max-width: 680px;
  margin: 0 auto;
  padding: 0 ${({ theme }) => theme.spacing.xl} ${({ theme }) => theme.spacing.xxl};
`;
