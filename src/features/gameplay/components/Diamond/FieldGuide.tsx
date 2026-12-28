import * as React from "react";

import type { State } from "@feat/gameplay/context/index";

import { fieldKey, landmarks } from "./fieldKey";
import { identify } from "./identify";
import { FieldWrapper, Hint, KeyButton, Panel } from "./styles";

interface Props extends React.PropsWithChildren {
  state: State;
  playing: boolean;
  deciding: boolean;
}

type Selection = { lines: string[]; playing: boolean };
type Press = Selection & { id: number; x: number; y: number };

function spotFor(field: HTMLElement): React.CSSProperties {
  const { left, right, top, bottom } = field.getBoundingClientRect();
  // The transport runs immediately below the field on phones and above it on tablets.
  const above = top - 76;
  const below = window.innerHeight - bottom - 76;
  if (window.innerWidth - right >= 350 || left >= 350) {
    return { right: left >= 350 ? "auto" : "8px", left: left >= 350 ? "8px" : "auto" };
  }
  if (below >= 140 || below > above)
    return { maxHeight: `max(88px, ${below}px - env(safe-area-inset-bottom, 0px))` };
  return {
    top: "max(8px, env(safe-area-inset-top, 0px))",
    bottom: "auto",
    maxHeight: `max(88px, ${above}px - env(safe-area-inset-top, 0px))`,
  };
}

/** A single keyboard entry, even with the bases full. The field keeps playing.
 * A tap captures the identities under the finger, not the next frame's lineup. */
export function FieldGuide({ state, playing, deciding, children }: Props) {
  const guide = React.useMemo(() => fieldKey(state), [state]);
  const [show, setShow] = React.useState<"key" | Selection | null>(null);
  const [hint, setHint] = React.useState<string>();
  const [position, setPosition] = React.useState<React.CSSProperties>({});
  const zone = React.useRef<HTMLDivElement>(null);
  const opener = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const closeButton = React.useRef<HTMLButtonElement>(null);
  const press = React.useRef<Press | null>(null);
  const leaveTimer = React.useRef<number | undefined>(undefined);
  const id = React.useId();
  const preview = !!hint;

  const close = React.useCallback(() => {
    window.clearTimeout(leaveTimer.current);
    if (panel.current?.contains(document.activeElement))
      opener.current?.focus({ preventScroll: true });
    setShow(null);
    setHint(undefined);
  }, []);

  React.useEffect(() => {
    // A second finger can land outside the SVG. Leave scrolling and zooming to the browser.
    const cancel = () => {
      press.current = null;
    };
    document.addEventListener("pointerdown", cancel, true);
    window.addEventListener("scroll", cancel, true);
    return () => {
      document.removeEventListener("pointerdown", cancel, true);
      window.removeEventListener("scroll", cancel, true);
      window.clearTimeout(leaveTimer.current);
    };
  }, []);

  React.useLayoutEffect(() => {
    if (deciding) {
      press.current = null;
      close();
      return;
    }
    if (!show && !preview) return;
    const place = () => setPosition(spotFor(zone.current!));
    place();
    panel.current?.showPopover?.();
    if (show) closeButton.current?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!zone.current?.contains(e.target as Node)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      close();
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("keydown", escape, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [show, preview, deciding, close]);

  const inspect = (e: React.PointerEvent<HTMLDivElement>, touch: boolean) =>
    identify(e.currentTarget, e.target, e.clientX, e.clientY, touch)
      .map(guide.describe)
      .filter(Boolean);
  const moved = (e: React.PointerEvent, p: Press) =>
    Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8;
  return (
    <FieldWrapper
      data-testid="field-view"
      ref={zone}
      onPointerOver={(e) => {
        window.clearTimeout(leaveTimer.current);
        if (
          e.pointerType === "mouse" &&
          !deciding &&
          !show &&
          !panel.current?.contains(e.target as Node)
        ) {
          const line = inspect(e, false)[0];
          if (line || e.target === opener.current) setHint(line);
        }
      }}
      onPointerLeave={() => {
        // Give the pointer time to cross the gap to the hover text.
        if (preview) leaveTimer.current = window.setTimeout(() => setHint(undefined), 500);
      }}
      onPointerDown={(e) => {
        press.current = null;
        if (
          deciding ||
          e.pointerType === "mouse" ||
          !e.isPrimary ||
          e.button !== 0 ||
          !(e.target instanceof SVGElement)
        )
          return;
        const lines = inspect(e, true);
        press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lines, playing };
      }}
      onPointerMove={(e) => {
        if (press.current && moved(e, press.current)) press.current = null;
      }}
      onPointerCancel={() => {
        press.current = null;
      }}
      onPointerUp={(e) => {
        const p = press.current;
        press.current = null;
        if (!p || p.id !== e.pointerId || moved(e, p) || deciding) return;
        setHint(undefined);
        setShow(p.lines.length ? p : null);
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      {children}
      <KeyButton
        type="button"
        ref={opener}
        aria-expanded={show === "key"}
        aria-haspopup="dialog"
        aria-controls={show === "key" ? id : undefined}
        disabled={deciding}
        onClick={() => {
          setHint(undefined);
          setShow(show === "key" ? null : "key");
        }}
      >
        Field key
      </KeyButton>
      {show ? (
        <Panel
          id={id}
          role="dialog"
          aria-labelledby={id + "-title"}
          aria-describedby={show === "key" ? undefined : id + "-lines"}
          popover="manual"
          ref={panel}
          style={position}
        >
          <header>
            <strong id={id + "-title"}>{show === "key" ? "Field key" : "At this spot"}</strong>
            <button type="button" ref={closeButton} onClick={close}>
              Close
            </button>
          </header>
          {show === "key" ? (
            <>
              <p>
                {playing
                  ? "Players at the start of this play."
                  : state.gameOver
                    ? "Final positions."
                    : "Starting positions for the next pitch."}
              </p>
              <h3>Triangles · At bat and on base</h3>
              {Object.values(guide.batters).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
              <h3>Circles · Defense</h3>
              {Object.values(guide.fielders).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
              <h3>Ball and field</h3>
              <p>
                The small white ball follows recorded play. Short lines connect symbols to their
                positions.
              </p>
              <p>
                White diamonds mark first, second and third. A triangle on the bag marks a runner
                there. Home plate is at the bottom.
              </p>
              <p>{Object.values(landmarks).slice(4).join(" · ")}</p>
            </>
          ) : (
            <div id={id + "-lines"}>
              {show.lines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
              <small>
                {show.playing
                  ? "When you tapped during the play"
                  : "Starting positions when you tapped"}
              </small>
            </div>
          )}
        </Panel>
      ) : hint ? (
        <Hint ref={panel} aria-hidden="true" popover="manual" style={position}>
          {hint}
        </Hint>
      ) : null}
    </FieldWrapper>
  );
}
