import * as React from "react";

import { By, Name, Sponsor, Strip, What } from "./styles";

/** Under the play of the game: what it is, and who pays for it. The sponsor is made up. */
const SponsorStrip: React.FunctionComponent = () => (
  <Strip role="status" data-testid="play-of-the-game">
    <What>Play of the game</What>
    <Sponsor>
      <By>brought to you by</By> <Name>Whistlestop Hot Dogs</Name>
    </Sponsor>
  </Strip>
);

export default SponsorStrip;
