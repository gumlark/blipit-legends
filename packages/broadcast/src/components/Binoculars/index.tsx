import * as React from "react";

import type { SeatView } from "@blipit/scene3d/renderer/seat/SeatView";
import { Binoculars as SharedBinoculars } from "@gumlark/blipit-tv";

import { Eyepiece } from "./styles";
type Props = { view: Pick<SeatView, "subscribe" | "binoculars"> };
const Binoculars: React.FunctionComponent<Props> = ({ view }) => (
  <SharedBinoculars view={view}>
    <Eyepiece aria-hidden data-testid="binoculars" />
  </SharedBinoculars>
);
export default Binoculars;
