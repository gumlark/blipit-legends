import * as React from "react";

import { ReplayBar as SharedReplay } from "@gumlark/blipit-tv";

import type { ReplayControls } from "../props";
import { QuietButton, SelectBox } from "../shared.styles";
import { Badge, Bar, Seek } from "./styles";

const slots = { Badge, Bar, Seek, QuietButton, SelectBox };
const ReplayBar: React.FunctionComponent<{ replay: ReplayControls }> = ({ replay }) => (
  <SharedReplay replay={replay} slots={slots} />
);
export default ReplayBar;
