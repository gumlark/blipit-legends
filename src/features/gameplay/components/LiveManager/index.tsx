import * as React from "react";

import { tabId, useTabs } from "@gumlark/blipit-components/game/Tabs/index";
import Icon from "@shared/components/Icon";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";

import { Calls, ConfirmCall } from "./Calls";
import Help from "./Help";
import {
  Body,
  Button,
  Header,
  Heading,
  Hint,
  Panel,
  Stack,
  State,
  Status,
  Subject,
  Tab,
  Tabs,
} from "./styles";
import type { LiveManagerProps, ManagerCall, ManagerTab } from "./types";
import { HOLD_SHORTCUT, useManagerKeys } from "./useManagerKeys";

export type { LiveManagerProps, ManagerCall, ManagerTab } from "./types";

type Sheet = { opener: HTMLButtonElement; choice?: { call: ManagerCall; position: string } };

const side = { bat: "batting", field: "fielding", watch: "watching" };

type Review = {
  choice: NonNullable<Sheet["choice"]>;
  position: string;
  calls?: readonly ManagerCall[];
};

function unavailable({ choice, position, calls }: Review) {
  const { call } = choice;
  const current = calls?.find((other) => other.id === call.id);
  if (current?.reason) return current.reason;
  if (
    choice.position !== position ||
    !current?.confirm ||
    current.label !== call.label ||
    current.selected ||
    current.state ||
    current.confirm.action !== call.confirm?.action ||
    current.confirm.detail !== call.confirm?.detail ||
    current.confirm.title !== call.confirm?.title
  )
    return "This choice has changed. Cancel and choose again.";
}

function LiveManager(props: LiveManagerProps) {
  const {
    role,
    team,
    count,
    score,
    inning,
    bases,
    headline,
    calls,
    lineup,
    lineupCalls,
    settings,
    status,
    note,
    held,
    onHoldChange,
    waiting,
    onFinishPlay,
    onConfirmChange,
    onClose,
    backToQuestion,
    initialTab = "calls",
    broadcast,
    shortcuts = true,
  } = props;
  const [open, onOpen] = React.useState<ManagerTab>(initialTab);
  const [sheet, setSheet] = React.useState<Sheet>();
  const panelId = React.useId();
  const heading = React.useRef<HTMLHeadingElement>(null);
  const scope = React.useRef<HTMLElement>(null);
  const anchor = React.useRef<HTMLButtonElement | null>(null);
  const tabs = [
    { id: "calls", label: role === "bat" ? "Bat" : role === "field" ? "Field" : "Game" },
    { id: "lineup", label: "Lineup" },
    { id: "settings", label: "Settings" },
  ] as const;
  const tabProps = useTabs<ManagerTab>({ tabs, panelId, open, onOpen });
  const reduce = useMediaQuery("(prefers-reduced-transparency: reduce)");
  const position = JSON.stringify([team, role, score, inning, count, bases, headline, waiting]);
  const review = sheet?.choice;
  const canHold = role !== "watch" && !backToQuestion;
  const hold = () => onHoldChange(!held);
  useManagerKeys({ scope, onHold: canHold && !sheet && shortcuts ? hold : null });
  const back = () => {
    if (!sheet) return onClose();
    anchor.current = sheet.opener;
    setSheet(undefined);
  };
  const choose = (call: ManagerCall, opener: HTMLButtonElement) => {
    if (!call.confirm) return call.onChoose();
    setSheet({ opener, choice: { call, position } });
  };

  // A new score, clock update or callback must not release and reacquire a hold.
  const notify = React.useRef(onConfirmChange);
  React.useLayoutEffect(() => {
    notify.current = onConfirmChange;
  }, [onConfirmChange]);
  React.useLayoutEffect(() => {
    if (!sheet) return;
    notify.current(true);
    return () => notify.current(false);
  }, [sheet]);
  React.useLayoutEffect(() => {
    const modal = document.activeElement?.closest('dialog[open], [aria-modal="true"]');
    if (!modal || modal.contains(heading.current)) heading.current?.focus({ preventScroll: true });
  }, []);
  React.useLayoutEffect(() => {
    const opener = anchor.current;
    if (!opener || sheet) return;
    anchor.current = null;
    const target =
      opener.isConnected && !opener.disabled
        ? opener
        : document.getElementById(tabId(panelId, open));
    target?.focus();
  }, [sheet, open, panelId]);

  const escape = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.stopPropagation();
    event.preventDefault();
    back();
  };
  const live = !held && !sheet && !backToQuestion;
  return (
    <Panel
      ref={scope}
      aria-label="Manager"
      role="region"
      data-testid="live-manager"
      data-view={broadcast ? "broadcast" : "classic"}
      $translucent={live && !reduce}
      onKeyDown={escape}
    >
      <Header>
        <Heading ref={heading} tabIndex={-1}>
          Manager
        </Heading>
        <Button
          type="button"
          hidden={!!sheet}
          onClick={(event) => setSheet({ opener: event.currentTarget })}
        >
          Help
        </Button>
        <Button
          type="button"
          aria-label={sheet ? "Back to manager" : "Close manager"}
          onClick={back}
        >
          <Icon name="close" size={20} />
        </Button>
      </Header>
      <Body hidden={!!sheet} data-testid="live-manager-content">
        <Stack>
          <Tabs role="tablist" aria-label="Manager sections">
            {tabs.map(({ id, label }) => (
              <Tab key={id} {...tabProps(id)}>
                {label}
              </Tab>
            ))}
          </Tabs>
          <Stack id={panelId} role="tabpanel" aria-labelledby={tabId(panelId, open)}>
            <State>
              <span>
                {backToQuestion ? "Question held" : held ? "Next pitch held" : "Live"} · {team}{" "}
                {side[role]}
              </span>
              {canHold && (
                <Button
                  type="button"
                  aria-keyshortcuts={shortcuts ? HOLD_SHORTCUT : undefined}
                  title={shortcuts ? `${held ? "Resume" : "Hold"} (${HOLD_SHORTCUT})` : undefined}
                  onClick={hold}
                >
                  {held ? "Resume" : "Hold"}
                </Button>
              )}
            </State>
            <Hint>
              {inning} · {score} · {count}
              {bases && <> · {bases}</>}
            </Hint>
            <Status role="status">{status}</Status>
            {open === "settings" ? (
              settings
            ) : waiting ? (
              <>
                <Subject>After this play</Subject>
                {waiting !== "After this play" && <p>{waiting}</p>}
                <Button type="button" onClick={onClose}>
                  Cancel
                </Button>
                {onFinishPlay && (
                  <Button type="button" onClick={onFinishPlay}>
                    Finish play
                  </Button>
                )}
              </>
            ) : open === "lineup" ? (
              <>
                {lineup}
                {!!lineupCalls?.length && (
                  <Calls calls={lineupCalls} onChoose={choose} position={position} />
                )}
              </>
            ) : (
              <>
                <Subject>{headline}</Subject>
                {note && <Hint>{note}</Hint>}
                {calls.length > 0 ? (
                  <Calls calls={calls} onChoose={choose} position={position} />
                ) : (
                  !note && <Hint>No calls available right now.</Hint>
                )}
              </>
            )}
          </Stack>
          {backToQuestion && (
            <Button type="button" onClick={onClose}>
              Back to question · {backToQuestion}
            </Button>
          )}
        </Stack>
      </Body>
      {sheet && (
        <Body>
          {review ? (
            <ConfirmCall
              call={review.call}
              reason={unavailable({
                choice: review,
                position,
                calls: open === "lineup" ? lineupCalls : calls,
              })}
              onBack={back}
            />
          ) : (
            <Help onBack={back} shortcuts={shortcuts} />
          )}
        </Body>
      )}
    </Panel>
  );
}

export default LiveManager;
