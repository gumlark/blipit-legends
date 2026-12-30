import * as React from "react";

import { Cover, Track } from "./styles";

interface Props {
  words: string;
  /** Out of 1. Left out while there is nothing to measure yet. */
  progress?: number;
  reducedMotion?: boolean;
}

/** Stands where the picture will be until there is one. */
const LoadingPicture: React.FunctionComponent<Props> = ({
  words,
  progress = 0,
  reducedMotion = false,
}) => (
  <Cover data-testid="broadcast-loading">
    <p role="status">{words}</p>
    <Track $still={reducedMotion}>
      <progress aria-label="Loading the picture" max={1} value={progress || undefined} />
    </Track>
  </Cover>
);

export default LoadingPicture;
