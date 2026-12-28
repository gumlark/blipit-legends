import * as React from "react";

import type { ManagerCall as Sign } from "@blipit/engine";
import { EngineContext, EngineGameContext, giveSign } from "@feat/gameplay/context/engine";
import { useGameContext } from "@feat/gameplay/context/index";
import { usePresentationGate } from "@feat/gameplay/context/presentation";
import { useUnsaved } from "@feat/space/useUnsaved";

import LiveManager, { type ManagerCall } from "./index";

interface Props {
  side: 0 | 1;
  team: string;
  settings: React.ReactNode;
  hold: (active: boolean) => void;
  close: () => void;
  broadcast?: boolean;
  blocked?: boolean;
  shortcuts?: boolean;
  finish?: () => void;
  remaining?: number;
}

const destination = (to: number) => (to === 2 ? "second" : "third");

/** The camera can trail the engine. Only ask about calls after the presented play has settled. */
export default function ManagerGame({
  side,
  team,
  settings,
  hold,
  close,
  broadcast,
  blocked,
  shortcuts,
  finish,
  remaining,
}: Props) {
  const current = useGameContext();
  const {
    dispatch,
    baseRunnerIds,
    playerOverrides,
    pendingDecision,
    score,
    outs,
    atBat,
    inning,
    balls,
    strikes,
    lineupOrder,
    batterIndex,
  } = current;
  const game = React.useContext(EngineGameContext);
  const engine = React.useContext(EngineContext);
  const gate = usePresentationGate();
  const [held, setHeld] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const [out, setOut] = React.useState("");
  const [sent, setSent] = React.useState<Sign>();
  const [stale, setStale] = React.useState(false);
  const unsaved = useUnsaved().length > 0;
  const waiting = blocked || gate?.ready === false;
  React.useLayoutEffect(() => {
    if (!held && !reading) return;
    hold(true);
    return () => hold(false);
  }, [held, reading, hold]);
  const batting = side === atBat;
  const batter = lineupOrder[atBat][batterIndex[atBat]];
  const name = (id: string) =>
    playerOverrides[0][id]?.nickname ?? playerOverrides[1][id]?.nickname ?? id.slice(0, 8);
  const base = (i: number) => ["first", "second", "third"][i];
  const bases = baseRunnerIds.flatMap((id, i) => (id ? [name(id) + " on " + base(i)] : []));
  const allowed =
    game && !waiting && !pendingDecision ? engine?.availableCalls?.(game, side) : null;
  const choices = allowed?.calls ?? [];
  const replacements = choices.filter(
    (sign) => sign.kind === "substitute" || sign.kind === "changePitcher",
  );
  const outgoing = [...new Set(replacements.map((s) => s.out))];
  const player = outgoing.includes(out) ? out : outgoing[0];
  const active = choices.find((s) => s.kind === "hold" || s.kind === "swingAway");
  const accepted = game?.acceptedCall;
  const fresh = React.useRef(game);
  const enabled = React.useRef(false);
  React.useLayoutEffect(() => {
    fresh.current = game;
    enabled.current = !!allowed && !game?.answered;
  });
  const send = (sign: Sign) => () => {
    if (!game || fresh.current !== game || !enabled.current) {
      setStale(true);
      return;
    }
    enabled.current = false;
    setSent(sign);
    setStale(false);
    dispatch(giveSign(game, sign));
  };
  const calls: ManagerCall[] = [];
  let queued = "";
  for (const sign of choices) {
    const onChoose = send(sign);
    switch (sign.kind) {
      case "steal":
      case "hold": {
        const label = "Steal " + destination(sign.to) + " with " + name(sign.runner);
        const selected = sign.kind === "hold";
        calls.push({
          id: "runner-" + sign.runner,
          label,
          selected,
          onChoose,
          hint: Math.round(100 * sign.chance) + "% estimated chance",
          primary: true,
        });
        if (selected) {
          queued = label;
          calls.push({ id: "hold", label: "Cancel steal", onChoose });
        }
        break;
      }
      case "bunt":
      case "swingAway": {
        const selected = sign.kind === "swingAway";
        const label = "Bunt with " + name(sign.batter);
        calls.push({
          id: "bunt-" + sign.batter,
          label,
          onChoose,
          selected,
          hint: "Until the ball is in play, two strikes or a change of batter.",
        });
        if (selected) {
          queued = label;
          calls.push({ id: "swingAway", label: "Cancel bunt", onChoose });
        }
        break;
      }
      case "intentionalWalk": {
        const label = "Walk " + name(sign.batter) + " intentionally";
        const forced = baseRunnerIds[0]
          ? [
              name(baseRunnerIds[0]) + " takes second",
              ...(baseRunnerIds[1] ? [name(baseRunnerIds[1]) + " takes third"] : []),
            ]
          : [];
        const run = sign.scores
          ? " This scores a run. " +
            name(baseRunnerIds[2]!) +
            " comes home." +
            (sign.walkOff ? " The home team wins." : "")
          : "";
        calls.push({
          id: "walk-" + sign.batter,
          label,
          onChoose,
          confirm: {
            title: label + "?",
            detail:
              name(sign.batter) +
              " goes to first without a pitch. " +
              (forced.length ? forced.join(", ") + "." : "") +
              run,
            action: sign.walkOff ? "Walk " + name(sign.batter) + " and end game" : label,
          },
        });
        break;
      }
    }
  }
  const lineupCalls = replacements
    .filter((s) => s.out === player)
    .map((s): ManagerCall => {
      const label = "Send " + name(s.in) + " in for " + name(s.out);
      const runner = baseRunnerIds.indexOf(s.out);
      const role =
        s.kind === "changePitcher"
          ? "takes the mound"
          : runner !== -1
            ? "takes " + base(runner)
            : s.out === batter
              ? "inherits the count"
              : "takes the field";
      return {
        id: s.out + "/" + s.in,
        label: name(s.in),
        onChoose: send(s),
        confirm: {
          title: label + "?",
          detail: name(s.in) + " " + role + ". " + name(s.out) + " cannot return.",
          action: label,
        },
      };
    });
  const status = waiting
    ? ""
    : stale
      ? "The play has changed. Choose again."
      : pendingDecision
        ? "Answer the question before choosing another call."
        : queued
          ? "Queued for next pitch · " + queued
          : accepted?.kind === "intentionalWalk"
            ? "Applied · " + name(accepted.batter) + " walked"
            : accepted && "in" in accepted
              ? "Applied · " + name(accepted.in) + " replaced " + name(accepted.out)
              : accepted?.kind === "swingAway" || accepted?.kind === "hold"
                ? "Cancelled · No sign queued"
                : sent && ("runner" in sent || sent.kind === "bunt")
                  ? "The sign is no longer active."
                  : "";
  const note =
    active?.kind === "hold"
      ? "Cancel the steal to bunt."
      : active?.kind === "swingAway"
        ? "Cancel the bunt before sending a runner."
        : pendingDecision
          ? "The timer is stopped. Return to the question to answer it."
          : !calls.length
            ? "No call available. Check the count and the tactics enabled in Settings."
            : batting && !bases.length
              ? "No runners on base."
              : undefined;
  return (
    <LiveManager
      team={team}
      role={batting ? "bat" : "field"}
      score={score.join(" – ")}
      inning={(atBat ? "Bottom " : "Top ") + inning}
      count={outs + (outs === 1 ? " out" : " outs") + " · " + balls + "–" + strikes}
      bases={bases.join(", ")}
      headline={batter ? name(batter) + " at bat" : "Between pitches"}
      held={held}
      onHoldChange={setHeld}
      onConfirmChange={setReading}
      onClose={close}
      broadcast={broadcast}
      shortcuts={shortcuts}
      backToQuestion={
        pendingDecision ? (remaining === undefined ? "Timer paused" : remaining + " s") : undefined
      }
      status={status + (unsaved ? " Game not saved." : "")}
      calls={calls}
      note={note}
      settings={settings}
      waiting={waiting ? "Calls become available when live play settles." : undefined}
      onFinishPlay={finish}
      lineup={
        <>
          {pendingDecision && <p>Return to the question before changing the lineup.</p>}
          {!batting && !!allowed?.minimum && (
            <p>
              The pitcher must face {allowed.minimum} more{" "}
              {allowed.minimum === 1 ? "batter" : "batters"} or finish the half-inning.
            </p>
          )}
          {player ? (
            <label>
              Replace{" "}
              <select value={player} onChange={(e) => setOut(e.target.value)}>
                {outgoing.map((id) => (
                  <option key={id} value={id}>
                    {name(id)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            !pendingDecision && <p>No eligible replacement right now.</p>
          )}
        </>
      }
      lineupCalls={lineupCalls}
    />
  );
}
