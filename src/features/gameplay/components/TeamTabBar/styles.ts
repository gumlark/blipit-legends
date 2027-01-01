import { focusRing } from "@shared/utils/focusRing";
import styled from "styled-components";

export const Tabs = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing.xs};
  margin-bottom: ${({ theme }) => theme.spacing.s6};
`;

export const TabBtn = styled.button<{ $active: boolean }>`
  ${focusRing}
  flex: 1;
  min-width: 0;
  min-height: ${({ theme }) => theme.sizes.btnLg};
  background: ${({ $active, theme }) => ($active ? theme.colors.bgInput : "transparent")};
  border: 1px solid
    ${({ $active, theme }) => ($active ? theme.colors.textNavDim : theme.colors.borderLog)};
  color: ${({ $active, theme }) => ($active ? theme.colors.textBodyAlt : theme.colors.textDimmer)};
  border-radius: ${({ theme }) => theme.radii.sm};
  padding: ${({ theme }) => theme.spacing.s3} ${({ theme }) => theme.spacing.s6};
  font-family: inherit;
  font-size: ${({ theme }) => theme.fontSizes.xs};
  cursor: pointer;
`;

export const Name = styled.span`
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

/** What the team is doing, in words, so that it doesn't rest on the color. */
export const Role = styled.span<{ $batting: boolean }>`
  display: block;
  margin-top: ${({ theme }) => theme.spacing.xxs};
  color: ${({ $batting, theme }) =>
    $batting ? theme.colors.accentPrimary : theme.colors.textHint};
  font-weight: ${({ $batting }) => ($batting ? 700 : 400)};
`;
