import * as React from "react";

import type { HighlightText } from "../../highlights/describe";
import { SrOnly } from "../shared.styles";
import { By, Name, Sponsor, Strip, What } from "./styles";

/** Under the play of the game: who pays for it, then who did what. The sponsor is made up. */
const SponsorStrip: React.FunctionComponent<{ play: HighlightText }> = ({ play }) => (
  <Strip role="status" data-testid="play-of-the-game">
    <What>Play of the game</What>
    {play.title ? (
      <Sponsor>
        <By>{play.inning}</By>
        <Name>
          {play.title}: {play.detail}
        </Name>
      </Sponsor>
    ) : (
      <Sponsor>
        <By>brought to you by</By>
        <Name>Whistlestop Hot Dogs</Name>
        <SrOnly>{` ${play.inning}, ${play.detail}`}</SrOnly>
      </Sponsor>
    )}
  </Strip>
);

export default SponsorStrip;
