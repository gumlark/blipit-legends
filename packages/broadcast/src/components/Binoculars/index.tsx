import * as React from "react";

import type { SeatView } from "@blipit/scene3d/renderer/seat/SeatView";
import { Binoculars as SharedBinoculars } from "@gumlark/blipit-tv";

import { Eyepiece } from "./styles";
type Props = { view: Pick<SeatView, "subscribe" | "binoculars" | "cover"> };
const Binoculars: React.FunctionComponent<Props> = ({ view }) => {
  const covered = React.useSyncExternalStore(view.subscribe, view.cover);
  return (
    <SharedBinoculars view={view}>
      <Eyepiece aria-hidden data-testid="binoculars" style={{ bottom: `${100 * covered}%` }} />
    </SharedBinoculars>
  );
};
export default Binoculars;
