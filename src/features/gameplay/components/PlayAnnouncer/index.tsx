import * as React from "react";

import { useGameContext } from "@feat/gameplay/context/index";
import { playLinesOf } from "@feat/gameplay/context/playLines";
import { usePresentationGate } from "@feat/gameplay/context/presentation";

import { SrOnly } from "../LineScore/styles";

/** More new lines than this at once are an older save being opened, which may have no id. */
const MOST_AT_ONCE = 5;

/** Reads each play out to screen readers once it has been shown, with the score when it changed. */
const PlayAnnouncer: React.FunctionComponent = () => {
  const { plays, playLog, gameInstanceId, teamLabels, score } = useGameContext();
  const ready = usePresentationGate()?.ready ?? true;
  const lines = playLinesOf({ plays, playLog });
  const count = lines.length;
  // Keep the previous words and score intact until the whole play has been shown.
  const [news, setNews] = React.useState({ game: gameInstanceId, to: count, words: "" });
  const isOpened =
    news.game !== gameInstanceId || (ready && (count < news.to || count > news.to + MOST_AT_ONCE));
  if (isOpened) setNews({ game: gameInstanceId, to: count, words: "" });
  else if (ready && count > news.to) {
    const told = lines.slice(news.to);
    const words = told.map((line) => line.text);
    if (told.some((line) => line.runs > 0))
      words.push(teamLabels.map((name, team) => `${name} ${score[team]}`).join(", "));
    setNews({ ...news, to: count, words: words.map((sentence) => `${sentence}.`).join(" ") });
  }
  return (
    <SrOnly role="status" data-testid="play-announcer">
      {/* A new element each time, so that the same words twice in a row are read twice. */}
      {news.words && <span key={news.to}>{news.words}</span>}
    </SrOnly>
  );
};

export default PlayAnnouncer;
