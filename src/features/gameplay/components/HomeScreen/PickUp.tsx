import * as React from "react";

import type { UnfinishedExhibition } from "@feat/gameplay/utils/unfinishedExhibitions";
import { PrimaryBtn } from "@gumlark/blipit-components/game/Home/styles";
import Icon from "@shared/components/Icon";

import type { SaveRecord } from "@storage/types";

import { Card, Lines, More, Score, Section, Slim } from "./PickUp.styles";

export type PickUpProps = {
  /** Goes on with the game that was played last. */
  onResumeCurrent?: () => void;
  onResumeLeagueGame?: (id: string) => void;
  onLoadSave?: (save: SaveRecord) => void;
  /** Called with the season to go on with. */
  onContinueSeason?: (id: string) => void;
  /** Opens the leagues page, which shows every league. */
  onOpenLeagues?: () => void;
  onLoadSaves?: () => void;
};

type Props = PickUpProps & { items: readonly UnfinishedExhibition[] };

/** How many slim lines there are below the card. */
const MAX_LINES = 2;

/** The game played last first. */
const lastPlayedFirst = (items: readonly UnfinishedExhibition[]): UnfinishedExhibition[] =>
  [...items].sort((a, b) => b.playedAt - a.playedAt);

const actionOf = ({ kind, teams }: UnfinishedExhibition): string => {
  if (kind === "season") return "Next season";
  if (kind === "next") return teams ? "Next game" : "Open league";
  return "Continue";
};

const testIdOf = ({ kind, current }: UnfinishedExhibition): string => {
  if (current) return "home-resume-current-game-button";
  if (kind === "game") return "home-resume-league-game";
  return kind === "exhibition" ? "home-resume-exhibition" : "home-continue-season-button";
};

/** Such as "Aces at Hawks · 2–1 · Inning 5". */
const summaryOf = ({ teams, score, status, when, kind }: UnfinishedExhibition): string =>
  [teams?.join(" at "), score?.join("–"), status, (!teams || kind === "next") && when]
    .filter(Boolean)
    .join(" · ");

/**
 * The games, leagues and seasons that the player left. A league can have more than one paused game:
 * each opens by its own address, with no new choice to play or watch.
 */
const PickUp: React.FunctionComponent<Props> = ({
  items,
  onResumeCurrent,
  onResumeLeagueGame,
  onLoadSave,
  onContinueSeason,
  onOpenLeagues,
  onLoadSaves,
}) => {
  const id = React.useId();
  const [first, ...others] = lastPlayedFirst(items);
  if (!first) return null;

  const open = ({ id: itemId, kind, current, save }: UnfinishedExhibition) => {
    if (kind === "next" || kind === "season") onContinueSeason?.(itemId);
    else if (kind === "game" && onResumeLeagueGame) onResumeLeagueGame(itemId);
    else if (current && onResumeCurrent) onResumeCurrent();
    else if (save) onLoadSave?.(save);
  };
  const hidden = others.slice(MAX_LINES);
  const hidesSave = hidden.some(({ kind }) => kind === "exhibition");
  const hidesLeague = hidden.some(({ kind }) => kind !== "exhibition");

  return (
    <Section aria-labelledby={id}>
      <h2 id={id}>Pick up where you left off</h2>
      <div>
        <Card data-testid="home-continue-card">
          <p id={`${id}-place`}>
            <b>{first.place}</b> {first.when && <span>{first.when}</span>}
          </p>
          {first.teams && (
            <Score id={`${id}-teams`}>
              {first.teams.map((team, i) => (
                <li key={i}>
                  <span>{team}</span> {first.score && <b>{first.score[i]}</b>}
                </li>
              ))}
            </Score>
          )}
          <div>
            <span id={`${id}-status`}>{first.status}</span>
            {/* "Continue" alone doesn't say with what. */}
            <PrimaryBtn
              type="button"
              id={`${id}-go`}
              aria-labelledby={["go", "place", "teams", "status"]
                .map((x) => `${id}-${x}`)
                .join(" ")}
              onClick={() => open(first)}
              data-testid={testIdOf(first)}
            >
              <Icon name="play" size={20} /> {actionOf(first)}
            </PrimaryBtn>
          </div>
        </Card>
        {others.length > 0 && (
          <Lines>
            {others.slice(0, MAX_LINES).map((item) => (
              <li key={item.id}>
                <Slim type="button" onClick={() => open(item)} data-testid={testIdOf(item)}>
                  <span>
                    <b>{item.place}</b> <small>{summaryOf(item)}</small>
                  </span>{" "}
                  <em>{actionOf(item)}</em>
                  <Icon name="open" size={16} />
                </Slim>
              </li>
            ))}
            {hidden.length > 0 && (
              <More>
                {hidesSave && (
                  <button type="button" onClick={onLoadSaves}>
                    All saved games
                  </button>
                )}
                {hidesLeague && (
                  <button type="button" onClick={onOpenLeagues}>
                    All leagues
                  </button>
                )}
              </More>
            )}
          </Lines>
        )}
      </div>
    </Section>
  );
};

export default PickUp;
