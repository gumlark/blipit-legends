import { EYEPIECE } from "@blipit/scene3d/renderer/seat/closeUp";
import styled from "styled-components";

const { radius, offset, clear } = EYEPIECE;

/**
 * Drawn at once, without a fade: an animation over the 3D picture makes it stutter. It lies under
 * the score and the buttons, which come later in the page, and lets every touch through.
 */
export const Eyepiece = styled.div`
  position: absolute;
  inset: 0;
  pointer-events: none;
  container-type: size;

  /* Keep the surround black behind the rounded corners of the picker. */
  &::after {
    content: "";
    position: absolute;
    top: 100%;
    width: 100%;
    height: 100vh;
    background: #000;
  }

  /* Paint the left opening and cut the right one out of the same black surround. */
  &::before {
    content: "";
    position: absolute;
    inset: 0;
    --radius: min(${radius.width}cqw, ${radius.height}cqh);
    --offset: min(${offset.width}cqw, ${offset.height}cqh);
    --rim: transparent ${clear}%, rgba(0, 0, 0, 0.55) 95%, #000 98%;
    background: radial-gradient(circle var(--radius) at calc(50% - var(--offset)) 50%, var(--rim));
    --right-lens: radial-gradient(
      circle var(--radius) at calc(50% + var(--offset)) 50%,
      var(--rim)
    );
    -webkit-mask-image: var(--right-lens);
    mask-image: var(--right-lens);
  }
`;
