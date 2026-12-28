import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

/**
 * Side of the field on phones. It follows the height too, so that on a small one the pause button
 * under the field is still in view, above the stats.
 */
export const MOBILE_FIELD = "min(59vw, max(120px, 45dvh - 145px), 260px)";

export const FieldWrapper = styled.div`
  position: relative;
  overflow: hidden;
  height: 280px;
  width: 100%;
  flex-shrink: 0;

  > svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  ${mq.desktop} {
    --desktop-field: clamp(300px, min(38vw, 52vh), 560px);
    height: calc(var(--desktop-field) * 0.933);
  }

  ${mq.tablet} {
    /*
     * On portrait tablet the field takes the full column width; scale by the
     * narrower of viewport-width and viewport-height so the field is large
     * but doesn't overflow the screen vertically.
     */
    --desktop-field: clamp(300px, min(60vw, 38vh), 520px);
    height: calc(var(--desktop-field) * 0.933);
  }

  ${mq.mobile} {
    flex: 1;
    height: auto;
  }
`;
