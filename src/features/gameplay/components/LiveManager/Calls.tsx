import * as React from "react";

import { useQuestionWindow } from "@shared/components/ConfirmWindow/useQuestionWindow";

import { Button, Choice, Choices, Hint, Label, Stack, Subject } from "./styles";
import type { ManagerCall } from "./types";

type Choose = (call: ManagerCall, opener: HTMLButtonElement) => void;
type Props = { call: ManagerCall; onChoose: Choose; position: string };

const states = { queued: "Queued", applied: "Applied", default: "Default" };

function CallButton({ call, onChoose, position }: Props) {
  const description = React.useId();
  const pressed = React.useRef<{ call: ManagerCall; position: string } | null>(null);
  const remember = () => {
    pressed.current = { call, position };
  };
  const forget = () => {
    pressed.current = null;
  };
  const state = call.state ?? (call.selected ? "queued" : undefined);
  const explain = call.reason || call.hint;
  // The next pitch can arrive between press and release. Use the original handler,
  // which rechecks the pitch, never the replacement now under the finger.
  const choose = (event: React.MouseEvent<HTMLButtonElement>) => {
    const start = pressed.current;
    forget();
    if (start && start.position !== position) return;
    const original = start?.call ?? call;
    if (
      call.reason ||
      state ||
      original.reason ||
      original.state ||
      original.selected ||
      original.label !== call.label ||
      event.detail > 1
    )
      return;
    onChoose(original, event.currentTarget);
  };
  return (
    <Choice $wide={!!call.primary || !!explain}>
      <Button
        type="button"
        $primary={!!call.primary && !call.reason}
        disabled={!!call.reason && !state}
        aria-disabled={state ? true : undefined}
        aria-pressed={state ? true : call.selected}
        aria-describedby={explain ? description : undefined}
        onPointerDown={remember}
        onPointerCancel={forget}
        onBlur={forget}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            if (event.repeat) event.preventDefault();
            else remember();
          }
        }}
        onClick={choose}
      >
        {call.label}
        {state && <Label>✓ {states[state]}</Label>}
      </Button>
      {explain && <Hint id={description}>{explain}</Hint>}
    </Choice>
  );
}

type CallList = Omit<Props, "call"> & { calls: readonly ManagerCall[] };

export function Calls({ calls, ...props }: CallList) {
  return (
    <Choices>
      {calls.map((call) => (
        <CallButton key={call.id} call={call} {...props} />
      ))}
    </Choices>
  );
}

type ReviewProps = {
  call: ManagerCall;
  reason?: string;
  onBack: () => void;
};

export function ConfirmCall({ call, reason, onBack }: ReviewProps) {
  // Use Core's Cancel focus and double-tap guard. The stage owns the surface,
  // so this step stays inline instead of opening a second modal over fullscreen.
  const { focusRef, unlessTooSoon } = useQuestionWindow(onBack);
  const title = React.useId();
  const detail = React.useId();
  const confirm = call.confirm!;
  return (
    <Stack role="group" aria-labelledby={title} aria-describedby={detail}>
      <Subject id={title}>{confirm.title}</Subject>
      <p id={detail}>{confirm.detail}</p>
      {reason && <Hint role="alert">{reason}</Hint>}
      <Choices>
        <Button type="button" ref={focusRef} onClick={onBack}>
          Cancel
        </Button>
        <Button
          type="button"
          $primary={!reason}
          disabled={!!reason}
          onClick={unlessTooSoon(() => {
            call.onChoose();
            onBack();
          })}
        >
          {confirm.action}
        </Button>
      </Choices>
    </Stack>
  );
}
