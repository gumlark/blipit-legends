import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Role = styled.button`
  min-height: 44px;
  padding: 0.55rem;
  border-radius: 0.65rem;
  font: inherit;
  cursor: pointer;
  overflow-wrap: anywhere;
  color: ${({ theme }) => theme.colors.textBody};
  background: ${({ theme }) => theme.colors.bgSurface};
  border: 1px solid currentColor;
  &[aria-pressed="true"] {
    color: ${({ theme }) => theme.colors.btnPrimaryText};
    background: ${({ theme }) => theme.colors.accentPrimary};
    border-color: transparent;
    font-weight: 700;
  }
`;

export const Court = styled.main<{ $left: boolean }>`
  display: flex;
  flex-direction: ${({ $left }) => ($left ? "row-reverse" : "row")};
  background: #101a28;
  color: white;
  height: ${({ theme }) => theme.sizes.page};
  overflow: auto;
  > div {
    flex: 1;
    min-width: 0;
    display: grid;
    place-items: center;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    position: relative;
    overflow: hidden;
    background: #101a28;
    min-height: 270px;
  }
  > div > canvas,
  > div > svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  > div > [role="alert"] {
    position: relative;
    z-index: 2;
  }
  > div > svg {
    display: block;
    touch-action: none;
    filter: drop-shadow(0 1px 2px #08192c);
    user-select: none;
    width: 100%;
    height: 100%;
    min-height: 0;
    cursor: crosshair;
  }
  > section {
    box-sizing: border-box;
    width: clamp(17rem, 33%, 26rem);
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    overflow: auto;
  }
  > section > * {
    flex: none;
  }
  h1,
  p {
    margin: 0;
    overflow-wrap: anywhere;
    line-height: 1.35;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    border-bottom: 1px solid #45666a;
    padding-bottom: 0.5rem;
  }
  header button {
    flex: none;
    max-width: 46%;
  }
  header p {
    color: #c2d9d6;
  }
  h1 {
    font-size: 1.15rem;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  button {
    min-height: 44px;
    min-width: 44px;
    padding: 0.4rem 0.65rem;
    border-radius: 0.65rem;
    border: 1px solid #8da6bd;
    color: white;
    background: #20354a;
    font: inherit;
    cursor: pointer;
  }
  button[aria-pressed="true"] {
    background: #ffbd60;
    color: #142830;
    border-color: #ffbd60;
    font-weight: 700;
  }
  :focus-visible {
    outline: 3px solid white;
    outline-offset: -4px;
  }
  button:focus-visible {
    outline-offset: 1px;
  }
  output {
    border-left: 3px solid #ffbd60;
    padding-left: 0.65rem;
    display: block;
    color: #ffe3a6;
    line-height: 1.35;
  }
  ${mq.phone} {
    flex-direction: column;
    > div {
      flex: 1 0 48%;
    }
    > section {
      width: 100%;
      padding: 0.6rem;
      gap: 0.4rem;
      flex: 1 1 52%;
      min-height: 180px;
      overflow: auto;
    }
    nav {
      justify-content: ${({ $left }) => ($left ? "flex-start" : "flex-end")};
    }
  }
  ${mq.phoneLandscape} {
    flex-direction: ${({ $left }) => ($left ? "row-reverse" : "row")};
    > section {
      width: 46%;
      overflow: auto;
      padding: 0.5rem;
      gap: 0.4rem;
    }
  }
`;
