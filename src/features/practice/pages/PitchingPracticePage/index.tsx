import * as React from "react";

import {
  customTeamToDisplayName,
  validateCustomTeamForGame,
} from "@feat/customTeams/adapters/customTeamAdapter";
import { PlayBallButton, Select } from "@feat/exhibition/styles";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import CouldNotRead from "@shared/components/CouldNotRead";
import Icon from "@shared/components/Icon";
import PageContainer from "@shared/components/PageLayout/PageContainer";
import PlayerList from "@shared/components/PlayerStage/PlayerList";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { generateFreshSeed } from "@shared/utils/rng";
import { useNavigate } from "react-router";

import type { TeamPlayer } from "@storage/types";

import TeamPicker from "../../components/TeamPicker";
import { stateFor } from "../../utils/matchup";
import { armOf, battersOf, canPractice } from "../../utils/picks";
import { Back, Head } from "../BattingPracticePage/styles";
import Bullpen from "./Bullpen";
import { Options } from "./styles";

interface Round {
  game: PracticeGame;
  pitcher: TeamPlayer;
  hitter?: TeamPlayer;
}

export default function PitchingPracticePage() {
  const navigate = useNavigate();
  const { teams: saved, loading, failed } = useCustomTeams();
  const teams = React.useMemo(
    () => saved.filter((t) => canPractice(t) && validateCustomTeamForGame(t) === null),
    [saved],
  );
  const [teamId, setTeam] = React.useState("");
  const [player, setPlayer] = React.useState("");
  const [opponent, setOpponent] = React.useState("");
  const [batter, setBatter] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [round, setRound] = React.useState<Round | null>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  const pitchers = team?.roster.pitchers ?? [];
  const pitcher = pitchers.find((p) => p.id === player) ?? pitchers[0];
  const other = teams.find((t) => t.id === opponent);
  const hitters = other ? battersOf(other) : [];
  const hitter = hitters.find((p) => p.id === batter) ?? hitters[0];
  async function start() {
    if (!team || !pitcher) return;
    setBusy(true);
    setError(false);
    try {
      const physics = await loadGamePhysics();
      const state = stateFor({
        team,
        battingTeam: other ?? team,
        batterId: hitter?.id ?? team.roster.lineup[0]!.id,
        pitcherId: pitcher.id,
      });
      const game = practiceGame(state, generateFreshSeed(), physics);
      if (!game.kinds.length) throw Error("No pitches");
      setRound({ game, pitcher, hitter });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  if (round)
    return (
      <Bullpen
        {...round}
        leave={() => {
          setRound(null);
          requestAnimationFrame(() => button.current?.focus());
        }}
      />
    );
  return (
    <PageContainer data-testid="pitching-practice-page">
      <main>
        <Head>
          <Back type="button" aria-label="Back to Practice" onClick={() => navigate("/practice")}>
            <Icon name="back" size={22} />
          </Back>
          <h1>Pitching practice</h1>
        </Head>
        {failed && !team && <CouldNotRead what="Your teams" />}
        {!failed && !loading && !team && (
          <p>
            Practice needs a team with nine batters and a pitcher.{" "}
            <button type="button" onClick={() => navigate("/teams")}>
              Manage teams
            </button>
          </p>
        )}
        {team && pitcher && (
          <Options aria-label="Pitching setup" disabled={busy}>
            <div>
              <TeamPicker teams={teams} team={team} onTeam={setTeam} />
              <PlayerList
                groups={[
                  {
                    title: "Pitchers",
                    people: pitchers.map((p) => ({
                      id: p.id,
                      name: p.name,
                      detail: armOf(p) === "L" ? "Left-handed" : "Right-handed",
                      aside: [p.position ?? "P"],
                      face: <Icon name="teams" size={24} />,
                    })),
                  },
                ]}
                chosen={pitcher.id}
                onChoose={setPlayer}
              />
            </div>
            <div>
              <h2>{pitcher.name}</h2>
              <label>
                Hitter’s team
                <Select value={other?.id ?? ""} onChange={(e) => setOpponent(e.target.value)}>
                  <option value="">No hitter</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {customTeamToDisplayName(t)}
                    </option>
                  ))}
                </Select>
              </label>
              {hitter && (
                <label>
                  Hitter
                  <Select value={hitter.id} onChange={(e) => setBatter(e.target.value)}>
                    {hitters.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <p>
                Draw a pitch to the target. The hitter watches. Nothing counts toward a game or
                anyone’s stats.
              </p>
              <PlayBallButton type="button" ref={button} onClick={start}>
                {busy ? "Opening…" : "Enter bullpen"}
              </PlayBallButton>
              {error && <p role="alert">Couldn’t open the bullpen. Try again.</p>}
            </div>
          </Options>
        )}
      </main>
    </PageContainer>
  );
}
