import * as React from "react";

import {
  type UniformPlayer,
  type UniformScene,
  type UniformShot,
  type UniformTeam,
} from "@blipit/scene3d/renderer/UniformScene";
import { drawUniformLogos } from "@feat/teamLogos/drawUniformLogos";
import { LookControls, useLookControls } from "@gumlark/blipit-components/game/LookControls/index";
import { appLog } from "@shared/utils/logger";

import { QuietButton } from "../shared.styles";
import { ModelFrame, ModelNote, ModelPicture, StandIn, Surface } from "./styles";

type Status = "loading" | "ready" | "failed";
const DRESS_DELAY = 250;
/** Time to clear the picture first: dressing somebody can hold a slow device up for a second. */
const CLEAR_DELAY = 40;
/** Between two photos, in milliseconds. */
const [SHORTEST_REST, LONGEST_REST] = [20, 2000];

/** Small pictures of players' heads, taken one after another while the browser has nothing to do. */
export interface PhotoAlbum {
  /** Everybody who should have one, in the order in which they are wanted. */
  players: readonly UniformPlayer[];
  /** Whether there is one of them as they look now, in the team's colors of now. */
  has: (player: UniformPlayer) => boolean;
  /** Without a photo, they can't have one. */
  keep: (player: UniformPlayer, photo: string | null) => void;
  /** There won't be any. */
  fail: () => void;
}

const idle = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestIdleCallback === "function")
      requestIdleCallback(() => resolve(), { timeout: 400 });
    else setTimeout(resolve, 40);
  });

/** A photo holds a slow device up, and somebody who is asked a question wants to answer it. */
const isAsking = () => document.querySelector("dialog[open]") !== null;

type Props = UniformTeam & {
  /** One player at home, or two: at home and on the road. A team without any has samples. */
  players?: readonly UniformPlayer[];
  /** Says who is in the picture, for everyone who can't see it. */
  label: string;
  /** The part of a single player that the picture is about. */
  shot?: UniformShot;
  /** A new one restores the framing. Edits and other players with the same one leave it alone. */
  viewKey?: string;
  /** In the comparison view, inspect the home player's face. */
  onInspectHome?: () => void;
  /** Focus the preview after an explicit load request, never on initial page entry. */
  focusOnLoad?: boolean;
  album?: PhotoAlbum;
  /** Puts the buttons down the sides of the picture, where it is large enough for them. */
  buttonsAtSides?: boolean;
  /** A drawing to look at while the players load, or if they can't. */
  children?: React.ReactNode;
};

type PlayersProps = Props & { onRetry: () => void };

const Players: React.FunctionComponent<PlayersProps> = ({
  colors,
  abbreviation,
  logo,
  players,
  label,
  shot,
  site,
  viewKey,
  onInspectHome,
  focusOnLoad,
  album,
  buttonsAtSides = false,
  children,
  onRetry,
}) => {
  const holder = React.useRef<HTMLDivElement>(null);
  const [scene, setScene] = React.useState<UniformScene | null>(null);
  const [status, setStatus] = React.useState<Status>("loading");
  const ready = status === "ready";
  const model = React.useRef<HTMLDivElement>(null);
  const retry = React.useRef<HTMLButtonElement>(null);
  const returnFocus = React.useRef(false);
  const fail = React.useCallback(() => {
    returnFocus.current = !!model.current?.contains(document.activeElement);
    setScene(null);
    setStatus("failed");
  }, []);
  React.useLayoutEffect(() => {
    if (status === "loading" && focusOnLoad) model.current?.focus();
    if (status === "failed" && returnFocus.current) retry.current?.focus();
    if (status === "ready" && document.activeElement === model.current) holder.current?.focus();
  }, [status, focusOnLoad]);
  const initialFocus = shot === "face" ? "head" : shot === "whole" || !shot ? "full" : shot;
  const look = useLookControls<"waist" | "hair" | "legs" | "hands">({
    label,
    disabled: !ready,
    initialFocus,
    minZoom: 0.75,
    maxZoom: 1.85,
    onFocusChange: (focus) => {
      if (focus === "head" && site === "both") onInspectHome?.();
    },
  });
  const bind = look.surfaceProps.ref;
  const bindSurface = React.useCallback(
    (element: HTMLDivElement | null) => {
      holder.current = element;
      bind(element);
    },
    [bind],
  );
  const context = { viewKey, shot, site };
  const previous = React.useRef(context);
  React.useLayoutEffect(() => {
    const last = previous.current;
    previous.current = context;
    if (last.shot !== shot || last.viewKey !== viewKey || (last.site !== site && site === "both"))
      look.setFocus(initialFocus);
  });
  const framing = look.focus === "head" ? "face" : look.focus === "full" ? "whole" : look.focus;
  // A pair uses the scene's original wide shot.
  const frame = site === "both" || (!site && !shot && players?.length !== 1) ? undefined : framing;
  const { primary, secondary } = colors;
  // As text, because the editor makes a new object with every key typed.
  const logoText = JSON.stringify(logo);
  const playersText = players && JSON.stringify(players);
  const people = players?.map(({ id }) => id).join() ?? "";
  const [shownPeople, setShownPeople] = React.useState(people);
  // Their name is on the page already, so nobody else may stay in the picture.
  const isSomebodyElse = ready && shownPeople !== people;
  // Only the first ones: whoever comes later is fetched then.
  const [firstPlayers] = React.useState(players);

  React.useEffect(() => {
    const host = holder.current;
    if (!host) return;
    const abort = new AbortController();
    let created: UniformScene | null = null;
    // A canvas keeps its first context for life, so every scene gets a fresh one.
    const surface = document.createElement("canvas");
    host.append(surface);
    // Without its graphics card the picture stays blank for good. Closing it isn't a failure.
    surface.addEventListener("webglcontextlost", fail, { signal: abort.signal });
    const observer = new ResizeObserver(() =>
      created?.resize(surface.clientWidth, surface.clientHeight),
    );
    const open = async () => {
      const { UniformScene: Uniforms } = await import("@blipit/scene3d/renderer/UniformScene");
      const opened = await Uniforms.create(
        surface,
        import.meta.env.BASE_URL,
        abort.signal,
        drawUniformLogos,
        firstPlayers,
      );
      if (abort.signal.aborted) return opened.dispose();
      created = opened;
      observer.observe(surface);
      setScene(opened);
    };
    open().catch((error: unknown) => {
      if (abort.signal.aborted) return;
      appLog.warn("[broadcast] Uniform preview unavailable:", error);
      fail();
    });
    return () => {
      abort.abort();
      observer.disconnect();
      created?.dispose();
      surface.remove();
      setScene(null);
    };
  }, [firstPlayers, fail]);

  React.useEffect(() => {
    if (isSomebodyElse) scene?.clear();
    // Also for each of several in a row, or one in between could still turn up.
  }, [scene, isSomebodyElse, people]);

  const previousView = React.useRef({ site, people });

  React.useEffect(() => {
    if (!scene) return;
    let isCurrent = true;
    // New uniforms take a moment to make, so wait until typing or dragging a color pauses.
    const last = previousView.current;
    const delay = last.people !== people ? CLEAR_DELAY : last.site !== site ? 0 : DRESS_DELAY;
    previousView.current = { site, people };
    const timer = setTimeout(async () => {
      const team = {
        colors: { primary, secondary },
        abbreviation,
        site,
        logo: JSON.parse(logoText) as UniformTeam["logo"],
      };
      try {
        await scene.dress(
          team,
          playersText ? (JSON.parse(playersText) as UniformPlayer[]) : undefined,
        );
        if (!isCurrent) return;
        setShownPeople(people);
        setStatus("ready");
      } catch (error: unknown) {
        if (!isCurrent) return;
        appLog.warn("[broadcast] Uniform preview unavailable:", error);
        fail();
      }
    }, delay);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [scene, primary, secondary, abbreviation, site, logoText, playersText, people, fail]);

  const latestAlbum = React.useRef(album);
  React.useLayoutEffect(() => {
    latestAlbum.current = album;
  });
  const albumText = album && JSON.stringify(album.players);
  React.useEffect(() => {
    if (!scene || !ready || !albumText) return;
    let isCurrent = true;
    const team = {
      colors: { primary, secondary },
      abbreviation,
      logo: JSON.parse(logoText) as UniformTeam["logo"],
    };
    let rest = SHORTEST_REST;
    const takePhotos = async () => {
      for (const player of JSON.parse(albumText) as UniformPlayer[]) {
        if (latestAlbum.current?.has(player)) continue;
        // A slow device rests twice as long as the last one took, or buttons would lag.
        do await new Promise((resolve) => setTimeout(resolve, rest));
        while (isCurrent && isAsking());
        await idle();
        if (!isCurrent) return;
        const start = performance.now();
        const photo = await scene.photograph(team, player).catch(() => null);
        if (!isCurrent) return;
        rest = Math.min(LONGEST_REST, Math.max(SHORTEST_REST, 2 * (performance.now() - start)));
        latestAlbum.current?.keep(player, photo);
      }
    };
    // Whoever types or drags a color changes everybody's cap, and the big picture goes first.
    const timer = setTimeout(takePhotos, 2 * DRESS_DELAY);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [scene, ready, albumText, primary, secondary, abbreviation, logoText]);
  React.useEffect(() => {
    if (status === "failed") latestAlbum.current?.fail();
  }, [status]);

  React.useEffect(() => scene?.turn(look.turn), [scene, look.turn]);
  React.useEffect(() => scene?.zoom(look.zoom), [scene, look.zoom]);
  React.useEffect(() => scene?.frameOn(frame), [scene, frame]);

  return (
    <ModelFrame
      ref={model}
      $buttonsAtSides={buttonsAtSides}
      tabIndex={-1}
      role="group"
      aria-label="Uniform preview"
      data-testid="uniform-model"
      data-ready={ready && !isSomebodyElse}
      data-turn={look.turn}
      data-zoom={look.zoom}
      data-shot={framing}
    >
      <ModelPicture>
        {!ready && <StandIn>{children}</StandIn>}
        {status !== "failed" && <Surface {...look.surfaceProps} ref={bindSurface} $shown={ready} />}
        {status === "loading" && <ModelNote>Loading 3D…</ModelNote>}
        {status === "failed" && (
          <ModelNote role="status">
            3D couldn&apos;t load.
            <QuietButton ref={retry} type="button" onClick={onRetry}>
              Try again
            </QuietButton>
          </ModelNote>
        )}
      </ModelPicture>
      {ready && <LookControls controls={look} />}
    </ModelFrame>
  );
};

/** The team's uniforms on the players of 3D Broadcast. Drag or use the buttons to turn them. */
const UniformModel: React.FunctionComponent<Props> = (props) => {
  const [attempt, setAttempt] = React.useState(0);
  return (
    <Players
      key={attempt}
      {...props}
      focusOnLoad={attempt > 0 || props.focusOnLoad}
      onRetry={() => setAttempt((n) => n + 1)}
    />
  );
};

export default UniformModel;
