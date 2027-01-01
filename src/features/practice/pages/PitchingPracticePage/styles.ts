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
  position: relative;
  isolation: isolate;
  overflow: hidden;
  height: ${({ theme }) => theme.sizes.page};
  background: #0b1827;
  color: white;
  h1,
  h2,
  h3,
  p {
    margin: 0;
  }
  h1 {
    font-size: 1rem;
  }
  h2 {
    font-size: 1.2rem;
  }
  > div,
  > div > canvas,
  > div > svg,
  > section {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  > div {
    display: grid;
    place-items: center;
  }
  > div > [role="alert"] {
    position: relative;
    z-index: 2;
    background: #112339;
    padding: 1rem;
  }
  > div > svg {
    touch-action: none;
    user-select: none;
    cursor: crosshair;
    filter: drop-shadow(0 1px 2px #00142a);
  }
  > section {
    pointer-events: none;
    background: linear-gradient(#07152699, transparent 22%, transparent 80%, #07152688);
  }
  button,
  dialog {
    pointer-events: auto;
    color: white;
    background: #0d2035;
    border: 1px solid #7391aa;
    border-radius: 0.8rem;
  }
  button {
    min-height: 44px;
    min-width: 44px;
    padding: 0.4rem 0.8rem;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    line-height: 1.12;
  }
  button[aria-pressed="true"] {
    background: #ffc462;
    color: #102238;
    border-color: #ffc462;
  }
  :focus-visible {
    outline: 3px solid white;
    outline-offset: -4px;
  }
  button:focus-visible {
    outline-color: #52e8f0;
  }
  header,
  nav {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  > section > header {
    position: absolute;
    top: 0.65rem;
    left: 0.65rem;
    right: 0.65rem;
    align-items: flex-start;
    justify-content: space-between;
  }
  header > button:first-child {
    display: grid;
    place-items: center;
    width: 44px;
    min-width: 44px;
  }
  header > [data-testid="frame-rate"] {
    position: absolute;
    top: 100%;
    left: 50%;
    transform: translateX(-50%);
    white-space: nowrap;
    font-size: 0.75rem;
  }
  header > div,
  .coach {
    background: #081a2ef2;
    border-radius: 0.85rem;
    padding: 0.6rem 0.9rem;
    font-size: 0.9rem;
    line-height: 1.38;
  }
  header > div {
    margin-right: auto;
    min-width: 0;
    max-width: 40vw;
  }
  header p,
  header h1 {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  header p {
    color: #c1d9ed;
  }
  header p:last-child {
    color: #ffd387;
  }
  .coach {
    position: absolute;
    top: 24%;
    right: 3%;
    max-width: 24%;
    border-left: 3px solid #ffc462;
    pointer-events: auto;
  }
  output {
    font-weight: 650;
    display: block;
  }
  output strong[data-accurate="true"],
  .aim-symbol {
    color: #7af9f5;
  }
  .miss-symbol {
    color: #ffac86;
  }
  .hit-symbol {
    color: #a4f7c0;
  }
  .coach p {
    margin-top: 0.4rem;
    color: #d1e5f3;
  }
  .coach button {
    background: none;
    border: none;
    text-decoration: underline;
    color: #ffda91;
    padding: 0.25rem;
  }
  > section > nav {
    position: absolute;
    bottom: 0.6rem;
    left: 0;
    right: 0;
    width: fit-content;
    max-width: 96%;
    margin: auto;
    overflow: auto;
    pointer-events: auto;
    background: #081a2ee6;
    border-radius: 1rem;
    padding: 0.3rem;
    white-space: nowrap;
    box-sizing: border-box;
    flex-direction: ${({ $left }) => ($left ? "row-reverse" : "row")};
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  dialog {
    box-sizing: border-box;
    width: min(34rem, 94vw);
    max-height: 90dvh;
    padding: 1rem;
    overflow: auto;
    line-height: 1.4;
  }
  dialog::backdrop {
    background: #041426ac;
  }
  dialog header {
    justify-content: space-between;
  }
  dialog p,
  dialog h3,
  dialog nav {
    margin-top: 0.7rem;
  }
  dialog nav {
    flex-wrap: wrap;
  }
  dialog h3 {
    color: #ffda91;
  }
  .chart {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.4rem;
    margin-top: 0.5rem;
    align-items: center;
  }
  .chart svg {
    width: 100%;
    background: #0a1829;
    border-radius: 1rem;
  }
  .chart div {
    display: grid;
    gap: 0.2rem;
    max-height: 13rem;
    overflow: auto;
    font-size: 0.82rem;
  }
  ${mq.phone} {
    > section {
      font-size: 0.78rem;
    }
    > section > header {
      top: 0.3rem;
      left: 0.3rem;
      right: 0.3rem;
      gap: 0.2rem;
    }
    header > div {
      font-size: 0.73rem;
      padding: 0.4rem;
      max-width: none;
      flex: 1;
    }
    header h1 {
      font-size: 0.82rem;
    }
    header button {
      padding: 0.25rem;
      width: 4.5rem;
    }
    .coach {
      top: 15%;
      max-width: 90%;
      font-size: 0.81rem;
      left: 50%;
      right: auto;
      transform: translateX(-50%);
      width: max-content;
      box-sizing: border-box;
      text-align: center;
      padding: 0.25rem 0.6rem;
    }
    .coach p {
      margin: 0;
    }
    > section > nav {
      bottom: 0.25rem;
    }
  }
  ${mq.phoneLandscape} {
    > section {
      font-size: 0.76rem;
    }
    header h1 {
      font-size: 0.84rem;
    }
    header > div {
      font-size: 0.72rem;
      padding: 0.4rem;
      max-width: 30vw;
    }
    > section > header {
      top: 0.2rem;
      left: 0.3rem;
      right: 0.3rem;
    }
    header button {
      padding: 0.3rem;
      width: auto;
    }
    .coach {
      top: 25%;
      left: ${({ $left }) => ($left ? "auto" : "0.5rem")};
      right: ${({ $left }) => ($left ? "0.5rem" : "auto")};
      transform: none;
      text-align: left;
      max-width: 25%;
      font-size: 0.78rem;
      padding: 0.35rem;
      max-height: 65%;
      overflow: auto;
    }
    > section > nav {
      top: 33%;
      bottom: 0.3rem;
      right: ${({ $left }) => ($left ? "auto" : "0.3rem")};
      left: ${({ $left }) => ($left ? "0.3rem" : "auto")};
      flex-direction: column;
      align-items: stretch;
      max-width: 24%;
    }
  }
`;
