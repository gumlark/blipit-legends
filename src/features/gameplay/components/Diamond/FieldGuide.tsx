import * as React from "react";

import { FieldActions, FieldScore, FieldScreen } from "@blipit/broadcast/components/FieldDisplay";
import type { State } from "@feat/gameplay/context/index";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";

import { fieldKey, landmarks } from "./fieldKey";
import { identify } from "./identify";
import { Selected } from "./Selection";
import { FieldWrapper, Hint, KeyButton, Panel } from "./styles";

interface Props extends React.PropsWithChildren {
  state: State;
  seq?: number;
  playing: boolean;
  deciding: boolean;
}

type Spot = { title: string; team?: string; target: string };
type Selection = { spots: Spot[]; playing: boolean };
type Press = Selection & { id: number; x: number; y: number };

function spotFor(field: HTMLElement): React.CSSProperties {
  const { left, right, top: fieldTop, bottom } = field.getBoundingClientRect();
  const caption = field.parentElement?.querySelector('[data-testid="classic-caption"]');
  const top = Math.min(fieldTop, caption?.getBoundingClientRect().top ?? fieldTop);
  // The transport runs immediately below the field on phones and above it on tablets.
  const log = field.closest("main")?.querySelector('[data-testid="log-panel"]');
  const floor =
    log && getComputedStyle(log).position === "fixed"
      ? log.getBoundingClientRect().top
      : window.innerHeight;
  const above = top - 12;
  const below = floor - bottom - 110;
  if (field.closest("[data-field-full]"))
    return {
      top: "max(8px, env(safe-area-inset-top))",
      bottom: "auto",
      maxHeight: "min(45dvh, 320px)",
    };
  if (window.innerWidth - right >= 350 || left >= 350) {
    return { right: left >= 350 ? "auto" : "8px", left: left >= 350 ? "8px" : "auto" };
  }
  if (below >= 140 && below > above)
    return { bottom: window.innerHeight - floor + 8, maxHeight: below };
  return {
    bottom: Math.max(8, window.innerHeight - Math.max(100, top) + 4),
    maxHeight: `max(88px, ${above}px - env(safe-area-inset-top, 0px))`,
  };
}

/** A single keyboard entry, even with the bases full. The field keeps playing.
 * A tap captures the identities under the finger, not the next frame's lineup. */
export function FieldGuide({ state, seq, playing, deciding, children }: Props) {
  const screen = React.useContext(FieldScreen);
  const narrow = useMediaQuery("(max-width: 640px)");
  const guide = React.useMemo(() => fieldKey(state), [state]);
  const [show, setShow] = React.useState<"key" | Selection | null>(null);
  const [choices, setChoices] = React.useState<Spot[]>([]);
  const [find, setFind] = React.useState("");
  const chosen = choices.find((spot) => spot.target === find);
  const [hint, setHint] = React.useState<Spot & { above?: boolean }>();
  const [embedded, setEmbedded] = React.useState(false);
  const [position, setPosition] = React.useState<React.CSSProperties>({});
  const zone = React.useRef<HTMLDivElement>(null);
  const opener = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const closeButton = React.useRef<HTMLButtonElement>(null);
  const returnFocus = React.useRef(false);
  const press = React.useRef<Press | null>(null);
  const leaveTimer = React.useRef<number | undefined>(undefined);
  const id = React.useId();
  const preview = !!hint;
  const primary = show && show !== "key" ? show.spots[0] : undefined;
  const compact = Boolean(!embedded && screen && narrow && primary);
  // Reading the bases or scrolling the current call is part of inspecting
  // this play. Keep the selection while focus moves between those controls.
  const inspecting = React.useCallback((target: EventTarget | null) => {
    if (!(target instanceof Element)) return false;
    const stage = zone.current?.closest('[data-testid="broadcast-overlay"]');
    return (
      !!stage?.contains(target) &&
      !!target.closest('[data-testid="broadcast-scorebug"], [data-testid="classic-caption"]')
    );
  }, []);

  React.useLayoutEffect(() => {
    setEmbedded(!!zone.current?.closest('[data-testid="broadcast-overlay"]'));
  }, []);

  const close = React.useCallback((restore?: boolean) => {
    window.clearTimeout(leaveTimer.current);
    returnFocus.current = restore ?? !!panel.current?.contains(document.activeElement);
    setShow(null);
    setHint(undefined);
  }, []);

  // In the overlay the button yields its space to the selection. Wait for it
  // to reappear, without taking focus from a new decision or another control.
  React.useLayoutEffect(() => {
    if (show || !returnFocus.current) return;
    returnFocus.current = false;
    if (
      !deciding &&
      (document.activeElement === document.body || zone.current?.contains(document.activeElement))
    )
      opener.current?.focus({ preventScroll: true });
  }, [show, deciding]);

  const previous = React.useRef(seq);
  React.useLayoutEffect(() => {
    if (previous.current === seq) return;
    previous.current = seq;
    press.current = null;
    if (show !== "key") close();
  }, [seq, show, close]);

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
    if (!embedded) panel.current?.showPopover?.();
    if (show) {
      if (panel.current) panel.current.scrollTop = 0;
      closeButton.current?.focus({ preventScroll: true });
    }
    const outside = (e: PointerEvent) => {
      if (!zone.current?.contains(e.target as Node) && !(primary && inspecting(e.target))) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      if (primary && inspecting(e.target)) {
        if (
          e.target instanceof Element &&
          e.target
            .closest('[data-testid="broadcast-scorebug"]')
            ?.querySelector('[aria-expanded="true"]')
        )
          return;
        e.stopPropagation();
        e.preventDefault();
        close(true);
        return;
      }
      if (
        embedded &&
        (zone.current?.closest("[inert]") ||
          (e.target instanceof Element &&
            e.target !== document.body &&
            !zone.current?.contains(e.target)))
      ) {
        close(false);
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      close(!!show);
    };
    document.addEventListener("keydown", escape, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [show, preview, deciding, close, embedded, primary, inspecting]);

  React.useLayoutEffect(() => {
    // The shared stage reserves its own row for captions and controls.
    if (embedded || deciding || (!show && !preview)) return;
    const place = () => setPosition(spotFor(zone.current!));
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (zone.current) observer?.observe(zone.current);
    const watchCaption = () => {
      const caption = zone.current?.parentElement?.querySelector('[data-testid="classic-caption"]');
      if (caption) observer?.observe(caption);
      place();
    };
    const changes = new MutationObserver(watchCaption);
    if (zone.current?.parentElement)
      changes.observe(zone.current.parentElement, { childList: true });
    watchCaption();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer?.disconnect();
      changes.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [show, preview, deciding, embedded]);

  const inspect = React.useCallback(
    (field: HTMLDivElement, target: EventTarget | null, x = 0, y = 0, touch = false): Spot[] => {
      const hits = identify(field, target, x, y, touch);
      return hits
        .filter((hit) => hit.key !== hits[0]?.onBase)
        .flatMap(({ key, target, player, onBase }) => {
          const label = guide.describe(key);
          if (!label) return [];
          const parts = label.split(" · ");
          const team = player && parts.length > 1 ? parts.pop() : undefined;
          if (onBase) parts[parts.length - 1] = "On " + onBase;
          return [{ target, title: parts.join(" · "), team }];
        });
    },
    [guide],
  );
  const visibleSpots = React.useCallback(() => {
    const field = zone.current;
    if (!field) return [];
    return [...field.querySelectorAll("[data-marker], [data-base], [data-detail='home']")].flatMap(
      (marker) => inspect(field, marker),
    );
  }, [inspect]);
  React.useLayoutEffect(() => {
    if (show === "key") setChoices(visibleSpots());
  }, [show, seq, visibleSpots]);
  const moved = (e: React.PointerEvent, p: Press) =>
    Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8;
  return (
    <FieldWrapper
      data-testid="field-view"
      data-embedded={embedded || undefined}
      ref={zone}
      onPointerOver={() => {
        window.clearTimeout(leaveTimer.current);
      }}
      onPointerLeave={() => {
        // Give the pointer time to cross the gap to the hover text.
        if (preview) leaveTimer.current = window.setTimeout(() => setHint(undefined), 500);
      }}
      onPointerDown={(e) => {
        press.current = null;
        if (
          deciding ||
          (!embedded && e.pointerType === "mouse") ||
          !e.isPrimary ||
          e.button !== 0 ||
          !(e.target instanceof SVGElement) ||
          !e.target.closest('svg[role="img"]')
        )
          return;
        const spots = inspect(
          e.currentTarget,
          e.target,
          e.clientX,
          e.clientY,
          e.pointerType !== "mouse",
        );
        press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, spots, playing };
      }}
      onPointerMove={(e) => {
        if (press.current && moved(e, press.current)) press.current = null;
        // Moving the field under a stationary pointer (entering full screen or
        // a runner crossing the pointer) must not summon a new hint.
        if (
          e.pointerType === "mouse" &&
          !deciding &&
          !show &&
          !panel.current?.contains(e.target as Node)
        ) {
          const next = inspect(e.currentTarget, e.target)[0];
          if (next?.target === hint?.target) return;
          if (!embedded || !next) setHint(next);
          else {
            // Keep the preview on the opposite edge without moving the field under the pointer.
            const box = e.currentTarget.getBoundingClientRect();
            setHint({ ...next, above: e.clientY > box.top + box.height / 2 });
          }
        }
      }}
      onMouseDown={(e) => {
        // Ignore the compatibility mouse press that arrives after a touch.
        if (primary && e.target instanceof SVGElement && e.target.closest('svg[role="img"]'))
          e.preventDefault();
      }}
      onPointerCancel={() => {
        press.current = null;
      }}
      onPointerUp={(e) => {
        const p = press.current;
        press.current = null;
        if (!p || p.id !== e.pointerId || moved(e, p) || deciding) return;
        setHint(undefined);
        setShow(p.spots.length ? p : null);
      }}
      onBlur={(e) => {
        if (
          e.relatedTarget &&
          !e.currentTarget.contains(e.relatedTarget) &&
          !(primary && inspecting(e.relatedTarget))
        )
          close(false);
      }}
    >
      <Selected.Provider value={primary?.target ?? hint?.target}>{children}</Selected.Provider>
      {!embedded && <FieldActions scoreInPanel={compact} />}
      <KeyButton
        type="button"
        ref={opener}
        aria-expanded={show === "key"}
        aria-haspopup="dialog"
        aria-controls={show === "key" ? id : undefined}
        disabled={deciding}
        hidden={embedded && !!show}
        onClick={() => {
          setHint(undefined);
          setFind("");
          setShow(show === "key" ? null : "key");
        }}
      >
        Field key
      </KeyButton>
      {show ? (
        <Panel
          $compact={compact}
          data-selection={!!primary || undefined}
          data-field-choice={compact || undefined}
          id={id}
          role="dialog"
          aria-labelledby={id + "-title"}
          aria-describedby={show === "key" ? undefined : id + "-lines"}
          popover={embedded ? undefined : "manual"}
          ref={panel}
          style={embedded ? undefined : position}
          onKeyDown={(e) => {
            if (embedded) e.stopPropagation();
          }}
        >
          {compact && <FieldScore />}
          <div>
            <header>
              <strong id={id + "-title"}>{show === "key" ? "Field key" : primary?.title}</strong>
              <button
                type="button"
                ref={closeButton}
                aria-label="Close"
                onClick={() => close(true)}
              >
                {compact || (embedded && primary) ? "×" : "Close"}
              </button>
            </header>
            {show === "key" ? (
              <>
                <select
                  aria-label="Find on field"
                  value={chosen?.target ?? ""}
                  onChange={(event) => setFind(event.target.value)}
                >
                  <option value="">Find on field</option>
                  {choices.map((spot) => (
                    <option value={spot.target} key={spot.target}>
                      {[spot.title, spot.team].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!chosen}
                  onClick={() => {
                    // A runner can have left while the keyboard user was choosing.
                    const current = visibleSpots();
                    const spot = current.find((item) => item.target === find);
                    if (spot) setShow({ spots: [spot], playing });
                    else {
                      setChoices(current);
                      setFind("");
                      panel.current?.querySelector("select")?.focus();
                    }
                  }}
                >
                  Show on field
                </button>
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
                {primary?.team && <p>{primary.team}</p>}
                {show.spots.length > 1 && (
                  <p>
                    Nearby:{" "}
                    {show.spots
                      .slice(1)
                      .map((spot) => [spot.title, spot.team].filter(Boolean).join(" · "))
                      .join(", ")}
                  </p>
                )}
                {show.playing && <small>Position at selection</small>}
              </div>
            )}
          </div>
        </Panel>
      ) : hint ? (
        <Hint
          ref={panel}
          aria-hidden="true"
          popover={embedded ? undefined : "manual"}
          style={embedded ? undefined : position}
          data-above={hint.above || undefined}
        >
          {[hint.title, hint.team].filter(Boolean).join(" · ")}
        </Hint>
      ) : null}
    </FieldWrapper>
  );
}
