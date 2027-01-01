import { LEFT_LYING, type LooseBall } from "@blipit/scene3d/field/ballBasket";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { NetHit } from "@blipit/scene3d/field/practiceNets";
import { bringPhysics } from "@blipit/scene3d/physics/loadRapier";
import {
  createPracticeGear,
  type PracticeGear,
} from "@blipit/scene3d/renderer/ballpark/practiceGear";
import type { Seat } from "@blipit/scene3d/renderer/ballpark/stands";
import type { ZoneHelp } from "@blipit/scene3d/renderer/ballpark/timingFrame";
import type { Scuff } from "@blipit/scene3d/renderer/ballpark/wear";
import type { CameraMode } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { FreeCamera } from "@blipit/scene3d/renderer/cameras/FreeCamera";
import { EyesView } from "@blipit/scene3d/renderer/eyes/EyesView";
import { loadFilm } from "@blipit/scene3d/renderer/finish/filmCurve";
import { type Focus, focusFor } from "@blipit/scene3d/renderer/finish/focus";
import { PictureFinish } from "@blipit/scene3d/renderer/finish/PictureFinish";
import { type BallMoment, BallView } from "@blipit/scene3d/renderer/scene/BallView";
import { comingDown, outOfSight, spareBallSeen } from "@blipit/scene3d/renderer/scene/comingDown";
import { CrewGear } from "@blipit/scene3d/renderer/scene/CrewGear";
import { type DustAir, DustView } from "@blipit/scene3d/renderer/scene/dustView";
import { FrameGovernor } from "@blipit/scene3d/renderer/scene/FrameGovernor";
import { NEAR, nearPlaneOf } from "@blipit/scene3d/renderer/scene/nearPlane";
import { PortraitCamera } from "@blipit/scene3d/renderer/scene/PortraitCamera";
import { createSketchLibrary } from "@blipit/scene3d/renderer/scene/sketchCharacters";
import { graphicsDone, warmUp } from "@blipit/scene3d/renderer/scene/warmUp";
import { Blink } from "@blipit/scene3d/renderer/seat/blink";
import { LiveFeed } from "@blipit/scene3d/renderer/seat/LiveFeed";
import { SeatView } from "@blipit/scene3d/renderer/seat/SeatView";
import type {
  Attendance,
  Ballpark,
  CharacterLibrary,
  CreateBallpark,
  LoadCharacterLibrary,
  ParkWeather,
  QualityLevel,
  ScoreboardFeed,
  TeamLook,
  TeamRoster,
  TimeOfDay,
} from "@blipit/scene3d/renderer/types";
import { zoneShow } from "@blipit/scene3d/renderer/zone/zoneShow";
import { ZoneView } from "@blipit/scene3d/renderer/zone/ZoneView";
import { sampleBallHold } from "@blipit/scene3d/timeline/ballHold";
import { sampleBallTurn, turnFromNet } from "@blipit/scene3d/timeline/ballTurn";
import { handInRapier } from "@blipit/scene3d/timeline/headgear";
import {
  gameBallShows,
  sampleBall,
  sampleLeftBall,
  sampleRoot,
} from "@blipit/scene3d/timeline/sampling";
import type { BallSegment, CrowdReaction, Shot } from "@blipit/scene3d/timeline/types";
import { loadGameRapier } from "@feat/gameplay/engineAdapter/physics";
import { drawFieldLogo } from "@feat/teamLogos/drawFieldLogo";
import { drawUniformLogos } from "@feat/teamLogos/drawUniformLogos";
import { theme } from "@shared/theme";
import { PCFSoftShadowMap, PerspectiveCamera, Scene, Vector2, WebGLRenderer } from "three";

import type { CrowdMusic } from "../../audio/types";
import { closeLookOf } from "../../closePitch/closeLook";
import type { RenderScale } from "../../components/settings";
import { GraphicsLost } from "../../downloadProblem";
import { LOADED } from "../../loading";
import { gateOpen } from "../../timeline/bullpen";
import {
  chalkWear,
  plateAt,
  type PlateDirt,
  plateDirt,
  slideMemory,
} from "../../timeline/chalkWear";
import { groundCareAt } from "../../timeline/groundCare";
import type { SavedPlayerLooks } from "../../timeline/physique";
import type { PlayScript } from "../../timeline/playScript";
import type { PreviewTV } from "../previewTV";
import { ActorPool, SETTING_UP } from "./ActorPool";
import type { Laundry } from "./dirt";
import { LooseBat } from "./LooseBat";
import { LooseGear } from "./LooseGear";
import { type SavedNumbers, Shirts } from "./shirts";

/** The last drawing buffer in pixels, with the targets used for that frame. */
export interface PictureSize {
  backend?: "WebGL 2" | "WebGPU" | "Checking WebGPU";
  width: number;
  height: number;
  preset: { width: number; height: number };
  ceiling: { width: number; height: number };
  reduced: boolean;
  limit: "device" | "density" | "budget" | null;
}

export interface SceneParts {
  loadCharacterLibrary: LoadCharacterLibrary | null;
  createBallpark: CreateBallpark;
}

export interface SceneOptions {
  canvas: HTMLCanvasElement;
  quality: QualityLevel;
  renderScale?: RenderScale;
  /** Give up some sharpness when the device falls behind. Off when the viewer chose a level. */
  adaptive: boolean;
  /** Learns from how smoothly this picture runs which level the next one gets. */
  trial?: { sample: (seconds: number, eased: boolean) => void };
  timeOfDay: TimeOfDay;
  looks: readonly [TeamLook, TeamLook];
  identity: string;
  attendance?: Attendance;
  /** When the picture opens; see `setWeather`. */
  weather?: ParkWeather | null;
  /** Who may appear for each side. */
  rosters?: readonly TeamRoster[];
  baseUrl: string;
  reducedMotion: boolean;
  /** How dirty everyone is, which outlives a change of quality. */
  laundry?: Laundry;
  /** Numbers saved with the players. */
  shirtNumbers: SavedNumbers;
  /** How the players look, where that is saved. */
  playerLooks?: SavedPlayerLooks;
  signal: AbortSignal;
  /** `downloading` until nothing it waits for is left to download. */
  onProgress?: (fraction: number, downloading: boolean) => void;
  onContextLost: () => void;
}

export interface SceneFrame {
  script: PlayScript;
  time: number;
  replaying: boolean;
  /** Set for clips: how long this one has been on, its last moment, and its own camera if any. */
  elapsed?: number;
  until?: number;
  shot?: Omit<Shot, "t">;
  /** Set for clips that show the strike zone and the way of the pitch. */
  zone?: boolean;
  /** Set for live plays that are going to be cut away from, to be shown again. */
  shownAgain?: boolean;
  /** Seconds of play in each second of the viewer's: 1 unless told otherwise. */
  rate?: number;
  /** Where the picture is taken from, instead of by the television cameras. */
  view?: CameraView;
}

/** A camera that is told where to stand. */
export interface CameraView {
  at: Vec3;
  /** What it looks at. */
  to: Vec3;
  /** From the top of the picture to the bottom, in degrees. */
  fov: number;
  /** Moves the picture up by this share of its height, to make room for controls below. */
  shift?: number;
}

/** Sharpest and softest picture per level, in device pixels per CSS pixel. */
const PIXEL_RATIO: Record<QualityLevel, { min: number; max: number }> = {
  low: { min: 1.2, max: 1.5 },
  medium: { min: 1.5, max: 2.25 },
  high: { min: 1.5, max: 2.5 },
  ultra: { min: 1.5, max: 3 },
};
/** Ultra draws finer than an ordinary monitor shows, which steadies thin lines and faces. */
const ULTRA_FINER_THAN_SCREEN = 1.5;

/** The big screen's picture has about a quarter of the lines, so its players need less detail. */
const FEED_IS_SMALLER = 4;

const MPH = 0.447;
const airOf = ({ event }: PlayScript): DustAir => {
  const { windMph = 0, windTowardDeg = 0, wetness = 0 } = event.before.weather ?? {};
  const toward = (windTowardDeg * Math.PI) / 180;
  const speed = windMph * MPH;
  return { wind: [Math.sin(toward) * speed, -Math.cos(toward) * speed], wetness };
};

/** As many as people ever warm up with at once: pitcher, infield, outfield and four in the bullpens. */
const SPARE_BALLS = 7;
/** Owns the WebGL context and everything in it. React never touches three.js objects. */
export class BroadcastScene {
  readonly camera = new PerspectiveCamera(30, 16 / 9, NEAR, 900);
  private readonly scene = new Scene();
  private readonly rig = new CameraRig(this.camera);
  private readonly ball: BallView;
  private readonly spares: BallView[];
  /** A foul that lies where the net let it fall, while the next ball is in play. */
  private readonly left: BallView;
  private readonly bat: LooseBat;
  private readonly looseGear: LooseGear;
  private readonly crewGear: CrewGear;
  private readonly dust: DustView;
  private readonly zone: ZoneView;
  private readonly actors: ActorPool;
  private readonly governor: FrameGovernor;
  private scale: RenderScale;
  private readonly maxSide: number;
  private readonly finish: PictureFinish | ReturnType<PreviewTV["finish"]> | null;
  private readonly portraits: PortraitCamera;
  private gear: PracticeGear | null = null;
  private free: FreeCamera | null = null;
  /** Someone watching from the stands instead of through the television cameras. */
  readonly seat: SeatView;
  /** Someone watching through the eyes of a player or an umpire. */
  readonly eyes: EyesView;
  private feed: LiveFeed | null = null;
  private readonly blink = new Blink();
  /** Seconds at the start of a play during which nobody should be missing. */
  readonly settingUp = SETTING_UP;
  private calm: boolean;
  /** The script whose chalk and plate are on the field. */
  private worn?: { script: PlayScript; plate: PlateDirt; chalk: Scuff[]; slid: number };
  private readonly slid = slideMemory();
  private clock = 0;
  private size: readonly [number, number] | null = null;
  private resized = false;
  private applied: PictureSize | null = null;
  private dirty = true;

  get manualLow(): boolean {
    return this.options.quality === "low" && !this.options.adaptive;
  }

  /** Viewers in the park can still turn their heads while the action is paused. */
  get interactive(): boolean {
    return this.seat.taken || this.eyes.taken;
  }

  get needsFrame(): boolean {
    return this.resized || this.dirty;
  }

  private invalidate = (): void => {
    this.dirty = true;
  };

  private constructor(
    private readonly renderer: WebGLRenderer | PreviewTV["renderer"],
    private readonly park: Ballpark,
    private readonly library: CharacterLibrary,
    private readonly options: SceneOptions,
    scene: Scene,
    private readonly preview?: PreviewTV,
  ) {
    this.scale = options.renderScale ?? 100;
    if ("isWebGPURenderer" in renderer) {
      if (!preview) throw new GraphicsLost("Missing preview device");
      this.maxSide = preview.maxSide;
      this.finish = preview.finish();
    } else {
      const gl = renderer.getContext();
      const viewport: Int32Array | null = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
      if (!viewport) throw new GraphicsLost("WebGL context lost");
      this.maxSide = Math.min(
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
        gl.getParameter(gl.MAX_TEXTURE_SIZE),
        viewport[0],
        viewport[1],
      );
      this.finish = PictureFinish.create(renderer, options.quality);
    }
    this.scene = scene;
    // One picture takes several passes; count them together.
    renderer.info.autoReset = false;
    const ball = () => (preview ? preview.ball(scene) : new BallView(scene));
    this.ball = ball();
    this.spares = Array.from({ length: SPARE_BALLS }, ball);
    this.left = ball();
    this.bat = new LooseBat(scene, options.playerLooks, preview?.moving);
    this.looseGear = new LooseGear(scene, library, options.looks);
    this.crewGear = new CrewGear(scene, preview?.moving);
    this.dust = new DustView(scene, options.quality === "low" ? 3 : undefined, preview?.dust);
    this.zone = new ZoneView(
      scene,
      {
        strike: theme.colors.bsoStrike,
        ball: theme.colors.bsoBall,
      },
      preview?.zone,
    );
    this.actors = new ActorPool(
      scene,
      library,
      options.looks,
      options.laundry,
      new Shirts(options.shirtNumbers),
    );
    this.seat = new SeatView(this.camera, options.canvas, (seat) => this.takeSeat(seat));
    this.eyes = new EyesView(this.camera, options.canvas, () => this.takeEyes());
    this.portraits = new PortraitCamera(options.canvas, (id, picture) => {
      park.setPortrait(id, picture);
      this.invalidate();
    });
    this.governor = new FrameGovernor(this.pixelRatios, () => (this.resized = true));
    options.canvas.addEventListener("webglcontextlost", this.handleLost);
    options.canvas.addEventListener("webglcontextrestored", this.invalidate);
    // Something worth looking at until the first play is ready.
    this.camera.position.set(0, 36, 34);
    this.camera.lookAt(0, 0, -42);
    this.camera.fov = 48;
    this.camera.updateProjectionMatrix();
    this.calm = options.reducedMotion;
    this.rig.steady = options.reducedMotion;
    park.setReducedMotion(options.reducedMotion);
    this.seat.setStill(options.reducedMotion);
    this.eyes.setStill(options.reducedMotion);
  }

  static async create(
    options: SceneOptions,
    parts: SceneParts,
    preview?: PreviewTV,
  ): Promise<BroadcastScene> {
    const { canvas, quality, onProgress, signal } = options;
    const renderer =
      preview?.renderer ??
      new WebGLRenderer({
        canvas,
        // Finished pictures arrive with smooth edges already; only the plain path needs its own.
        antialias: quality === "low",
        powerPreference: "high-performance",
      });
    if (!("isWebGPURenderer" in renderer)) {
      loadFilm(renderer);
      renderer.shadowMap.enabled = quality !== "low";
      renderer.shadowMap.type = PCFSoftShadowMap;
    }
    let lost = false;
    // Loading takes seconds, and a phone short of memory takes the graphics away just then.
    const noticeLoss = (event: Event) => {
      event.preventDefault();
      lost = true;
      options.onContextLost();
    };
    canvas.addEventListener("webglcontextlost", noticeLoss);
    const goOn = () => {
      signal.throwIfAborted();
      if (lost) throw new GraphicsLost("WebGL context lost");
    };
    const scene = new Scene();
    let park: Ballpark | null = null;
    let people: Promise<CharacterLibrary> | null = null;
    let created: BroadcastScene | null = null;
    try {
      const { looks: teams, timeOfDay, identity, baseUrl, rosters } = options;
      let arrived = 0;
      let built = 0;
      let parkHere = false;
      const report = () =>
        onProgress?.(
          arrived + built * (LOADED.files - LOADED.people),
          !parkHere || arrived < LOADED.people,
        );
      const load = preview?.players ?? parts.loadCharacterLibrary;
      people = load
        ? load({
            quality,
            rosters,
            baseUrl,
            signal,
            drawLogos: drawUniformLogos,
            onProgress: (f) => {
              arrived = f * LOADED.people;
              report();
            },
          })
            // Missing character data should not cost the viewer the game.
            .catch(() => createSketchLibrary())
        : Promise.resolve(createSketchLibrary());
      let library: CharacterLibrary;
      const parkOptions: Omit<Parameters<CreateBallpark>[0], "renderer" | "scene"> = {
        quality,
        timeOfDay,
        teams,
        identity,
        attendance: options.attendance,
        weather: options.weather,
        baseUrl,
        drawFieldLogo,
        signal,
        onProgress: (f) => {
          parkHere = true;
          built = f;
          report();
        },
      };
      const building =
        "isWebGPURenderer" in renderer
          ? preview?.park(scene, parkOptions)
          : parts.createBallpark({ ...parkOptions, scene, renderer });
      if (!building) throw new GraphicsLost("Missing preview park");
      [park, library] = await Promise.all([
        building,
        people,
        // Without it caps and helmets stay on.
        loadGameRapier().then(handInRapier, () => undefined),
      ]);
      goOn();
      park.stockDugouts?.(library);
      library.setWind?.(options.weather ?? null);
      void bringPhysics(library, park);
      onProgress?.(LOADED.files, false);
      const opened = new BroadcastScene(renderer, park, library, options, scene, preview);
      created = opened;
      await opened.actors.rehearse(async () => {
        const into = opened.finish?.exposure ?? null;
        const share = LOADED.ready - LOADED.files;
        const onShaders = (f: number) => onProgress?.(LOADED.files + f * share, false);
        if (!("isWebGPURenderer" in renderer))
          await warmUp(renderer, {
            scene,
            camera: opened.camera,
            into,
            signal,
            onProgress: onShaders,
          });
        goOn();
        onProgress?.(LOADED.ready, false);
        await opened.rehearse();
      });
      goOn();
      onProgress?.(LOADED.drawn, false);
      return opened;
    } catch (error) {
      if (created) created.dispose();
      else {
        park?.dispose();
        // Still on their way when the park gave up first.
        void people?.then((late) => late.dispose());
        if ("isWebGPURenderer" in renderer) preview?.dispose();
        else {
          renderer.dispose();
          renderer.forceContextLoss();
        }
      }
      throw error;
    } finally {
      canvas.removeEventListener("webglcontextlost", noticeLoss);
    }
  }

  /**
   * Draws one picture behind the loading bar. Shadows, the finish and geometry only get ready by
   * being drawn, and doing it now keeps that work out of the first picture of the game.
   */
  private async rehearse(): Promise<void> {
    const { clientWidth, clientHeight } = this.options.canvas;
    this.resize(clientWidth, clientHeight);
    this.applySize();
    this.park.update(this.clock, 0, this.camera);
    // A soft background takes a pass of its own, so ask for one.
    this.draw({ metres: this.rig.metres, blur: 1 }, 0);
    // The stand-ins are not part of the show.
    this.renderer.setRenderTarget(null);
    this.renderer.clear();
    // Drawing only hands the work over; the graphics card may need seconds more for it.
    if ("isWebGPURenderer" in this.renderer) await this.preview?.verify();
    else await graphicsDone(this.renderer, this.options.signal);
  }

  private handleLost = (event: Event): void => {
    event.preventDefault();
    this.options.onContextLost();
  };

  private get pixelRatios() {
    const { quality } = this.options;
    const { min, max } = PIXEL_RATIO[quality];
    const own = window.devicePixelRatio || 1;
    const screen = quality === "ultra" ? Math.max(own, ULTRA_FINER_THAN_SCREEN) : own;
    const [width, height] = this.size ?? [1, 1];
    // Keep the whole preset at 100%. Only the optional boost spends additional
    // pixels, up to a 4K frame. Never exceed the GPU or the existing 3x ceiling.
    const deviceLimit = this.maxSide / Math.max(width, height);
    const preset = Math.min(max, screen);
    const base = Math.min(preset, deviceLimit);
    const requested = (base * this.scale) / 100;
    const budget = Math.sqrt((3840 * 2160) / (width * height));
    const ceiling = Math.min(requested, Math.max(base, budget), deviceLimit, PIXEL_RATIO.ultra.max);
    const floor = (Math.min(min, screen) * Math.min(100, this.scale)) / 100;
    let limit: PictureSize["limit"] = null;
    if (deviceLimit < preset || (ceiling < requested && ceiling === deviceLimit)) {
      limit = "device";
    } else if (ceiling < requested) {
      limit = ceiling === PIXEL_RATIO.ultra.max ? "density" : "budget";
    }
    return { min: Math.min(ceiling, floor), max: ceiling, base, limit };
  }

  /** A monitor or zoom change can affect the ratio without resizing the stage. */
  setResolution(scale: RenderScale): void {
    this.scale = scale;
    this.governor.setLimits(this.pixelRatios);
    // A capped boost can change the explanation without changing a single pixel.
    if (!this.resized) this.rememberSize();
  }

  private rememberSize(): void {
    if (!this.size) return;
    const [width, height] = this.size;
    const pixels = (ratio: number) => ({
      width: Math.floor(width * ratio),
      height: Math.floor(height * ratio),
    });
    const { base, max, limit } = this.pixelRatios;
    const { ratio } = this.governor;
    this.applied = {
      ...pixels(ratio),
      preset: pixels(base),
      ceiling: pixels(max),
      reduced: this.options.adaptive && ratio < max,
      limit,
    };
  }

  drawingSize(): PictureSize | null {
    const { drawingBufferWidth: width, drawingBufferHeight: height } =
      "isWebGPURenderer" in this.renderer
        ? {
            drawingBufferWidth: this.options.canvas.width,
            drawingBufferHeight: this.options.canvas.height,
          }
        : this.renderer.getContext();
    let applied = this.applied;
    if (applied) {
      applied = {
        ...applied,
        backend: this.preview
          ? this.options.canvas.dataset.webgpuFrame === "complete"
            ? "WebGPU"
            : "Checking WebGPU"
          : "WebGL 2",
      };
    }
    if (!applied || !width || !height) return null;
    // The browser can allocate a smaller buffer than the one we asked for.
    if (width !== applied.width || height !== applied.height) {
      return { ...applied, width, height, limit: "device" };
    }
    return applied;
  }

  resize(width: number, height: number): void {
    if (width < 1 || height < 1) return;
    this.size = [width, height];
    this.governor.setLimits(this.pixelRatios);
    this.resized = true;
  }

  /** Resizing wipes the canvas, so it only ever happens right before a new picture is drawn. */
  private applySize(): void {
    if (!this.resized || !this.size) return;
    this.resized = false;
    const [width, height] = this.size;
    this.renderer.setDrawingBufferSize(width, height, this.governor.ratio);
    this.rememberSize();
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  react(reaction: CrowdReaction, intensity: number, favors: 0 | 1 | null): void {
    this.invalidate();
    this.park.react(reaction, intensity, favors);
  }

  keepTime(music: CrowdMusic | null): void {
    this.invalidate();
    this.park.keepTime(music);
  }

  /** Returns true when the big screen has just asked the home crowd for noise. */
  setScoreboard(feed: ScoreboardFeed): boolean {
    this.invalidate();
    return this.park.setScoreboard(feed);
  }

  /** The weather at the moment on screen, or null for a game without any. */
  setWeather(weather: ParkWeather | null): void {
    this.invalidate();
    this.park.setWeather(weather);
    this.library.setWind?.(weather);
  }

  /** See `Ballpark.hearScreen`. */
  hearScreen(listener: Parameters<Ballpark["hearScreen"]>[0]): void {
    this.park.hearScreen(listener);
  }

  setReducedMotion(reduced: boolean): void {
    this.invalidate();
    this.seat.setStill(reduced);
    this.eyes.setStill(reduced);
    this.calm = reduced;
    this.rig.steady = reduced;
    this.park.setReducedMotion(reduced);
  }

  /** Gets a script's cast ready a little at a time. Returns true while there is more to do. */
  prepare(script: PlayScript): boolean {
    return this.actors.prepare(script);
  }

  private setFree(on: boolean): void {
    if (on === (this.free !== null)) return;
    this.free?.dispose();
    this.free = on ? new FreeCamera(this.camera, this.options.canvas) : null;
  }

  /** Only one way of watching has the canvas at a time, whichever order they are switched in. */
  private takeEyes(): void {
    this.setFree(false);
    this.seat.sit(null);
  }

  private takeSeat(seat: Seat | null): void {
    if (seat) {
      this.setFree(false);
      this.eyes.choose(null);
    }
    this.park.keepClear(seat && [seat.x, seat.y, seat.z]);
    const { renderer, scene, park } = this;
    if (seat && !("isWebGPURenderer" in renderer))
      this.feed ??= new LiveFeed({ renderer, scene, park, quality: this.options.quality });
    else {
      this.feed?.dispose();
      this.feed = null;
    }
  }

  /** Rolls the batting cage up to the plate, with a screen for a pitcher who throws with `arm`. */
  setUpPractice(arm: "L" | "R" | null): void {
    this.gear?.dispose();
    this.gear = arm && createPracticeGear(arm, this.preview?.pileBall);
    if (this.gear) {
      this.scene.add(this.gear.group);
      while (this.spares.length < LEFT_LYING)
        this.spares.push(this.preview?.ball(this.scene) ?? new BallView(this.scene));
      this.ball.standOut();
      this.ball.overMarks();
    }
    this.invalidate();
  }

  /** Leaves a cone where a practice ball came down; the longest one stands out. */
  markPractice(at: Vec3, isLongest: boolean): void {
    this.gear?.mark(at, isLongest);
    this.invalidate();
  }

  /**
   * The strike zone, whose outline fills up until it is time to swing. Null once the ball was hit.
   * Then the camera flies after it, unless it `follows` nothing.
   */
  helpHitter(help: ZoneHelp | null, follows = true): void {
    this.gear?.help(help);
    if (this.gear) this.ball.follow(help ? null : follows ? "near" : "far");
  }

  /** The net of the cage or the pitcher's screen, `since` seconds after a ball flew into it. */
  pushNet(hit: Pick<NetHit, "at" | "way"> | null, since: number): void {
    this.gear?.push(hit, since);
  }

  /** The balls that are still in the basket beside the pitcher. */
  fillBasket(balls: readonly LooseBall[]): void {
    this.gear?.fill(balls);
    this.invalidate();
  }

  /** Free view back to where it starts, behind home plate. Does nothing in other views. */
  resetFreeView(): void {
    this.free?.reset();
  }

  /**
   * Draws one frame. `dt` is presentation time, so a paused broadcast holds still, and is kept
   * short for whatever moves by steps. `passed` is all of it, slow frames and hidden tabs
   * included: the crowd and the screen go by that, or they would fall behind the music.
   */
  render(frame: SceneFrame | null, mode: CameraMode, dt: number, passed = dt): void {
    this.dirty = false;
    this.applySize();
    this.clock += passed;
    // Whatever is shown again is for the television cameras, wherever the viewer is.
    const happening = !frame?.replaying && frame?.until === undefined;
    const seated = this.seat.taken && happening;
    const inside = this.eyes.taken && happening;
    const shot = (this.seat.taken || this.eyes.taken) && mode === "free" ? "auto" : mode;
    this.setFree(shot === "free");
    this.seat.setActive(seated);
    if (seated) this.seat.update(frame, dt);
    this.eyes.setActive(inside);
    if (inside && frame) this.eyes.update(frame, dt);
    let filmed = false;
    if (frame) {
      const { inning, atBat, outs } = frame.script.event.before;
      const half = (inning - 1) * 2 + atBat;
      this.park.turnSign(half);
      this.park.setPlayed(half + Math.min(outs, 2) / 3);
      this.park.tendGround(groundCareAt(frame.script, frame.time));
      const slid = this.slid(frame.script, frame.time);
      if (this.worn?.script !== frame.script || this.worn.slid !== slid.length) {
        // A slide adds to its path several times a second, the rest is worked out once for each play.
        if (this.worn?.script !== frame.script) {
          const { before } = frame.script.event;
          const [chalk, plate] = [chalkWear(before), plateDirt(before)];
          this.worn = { script: frame.script, plate, chalk, slid: 0 };
        }
        this.worn.slid = slid.length;
        this.park.wearGround([...this.worn.chalk, ...slid]);
      }
      this.park.dirtyPlate(...plateAt(frame.script, frame.time, this.worn.plate));
      // The net says where a ball in it is, so it comes before whatever draws or follows that ball.
      const { inNet = null } = frame.script;
      this.park.pushNet(inNet, inNet ? frame.time - inNet.t : 0);
      // A lens easing back to its subject can still be moving when pause is pressed.
      const before =
        dt === 0 && !this.interactive && !this.free ? this.camera.matrixWorld.clone() : null;
      const fov = this.camera.fov;
      if (frame.view) this.standAt(frame.view);
      else if (!seated && !inside) this.rig.update(frame, shot, Math.max(dt, 1 / 120));
      this.free?.update(
        frame.script.actors
          .filter(({ visible }) => frame.time >= visible[0] && frame.time <= visible[1])
          .map((track) => sampleRoot(track, frame.time).at),
      );
      const free = this.free !== null || frame.view !== undefined;
      this.setNear(nearPlaneOf({ inside, seated, free, metres: this.rig.metres }));
      this.camera.updateMatrixWorld();
      if (before && (!before.equals(this.camera.matrixWorld) || fov !== this.camera.fov))
        this.invalidate();
      if (seated && this.feed)
        filmed = this.feed.update({
          frame,
          viewer: this.camera,
          clock: this.clock,
          dt,
          pose: (camera, dots) => this.pose(frame, camera, dots, FEED_IS_SMALLER),
        });
      this.pose(frame, this.camera, this.dots);
      const { script, time, rate = 1 } = frame;
      for (const team of [0, 1] as const) this.park.openGate(team, gateOpen(script, team, time));
      // The scoreboard follows the ball in play, never one that is only thrown to get loose.
      const soon = comingDown(script, time);
      this.park.watchBall(
        gameBallShows(script, time) ? sampleBall(script, time) : null,
        soon && { at: soon.at, seconds: soon.seconds / rate },
      );
    }
    this.park.update(this.clock, dt, this.camera);
    const focus = focusFor(this.rig.metres, this.camera.fov);
    // Whoever flies the camera decides what to look at, so nothing is left soft.
    // Nor does it streak, and neither for viewers who asked for less motion.
    const own = this.free !== null || seated || inside || !!frame?.view;
    // Shadows one frame late go unnoticed, and make room for the picture on the big screen.
    if (!("isWebGPURenderer" in this.renderer)) this.renderer.shadowMap.autoUpdate = !filmed;
    const awake =
      seated || inside ? this.blink.light(frame?.script ?? null, performance.now() / 1000) : 1;
    // Before the first play is queued the live camera still draws the stadium.
    // The loader's offscreen rehearsal calls draw directly, never render.
    const submitted = this.preview?.beginLive();
    this.renderer.toneMappingExposure = awake;
    this.draw(own ? { ...focus, blur: 0 } : focus, own || this.calm ? 0 : dt);
    this.renderer.toneMappingExposure = 1;
    if (!("isWebGPURenderer" in this.renderer)) this.renderer.shadowMap.autoUpdate = true;
    const watching = { mode: seated || inside ? null : shot, calm: this.calm };
    const show = frame && zoneShow({ ...frame, look: closeLookOf(frame.script.event) }, watching);
    if (show) this.zone.draw(this.renderer, this.camera, show);
    submitted?.();
    // A batter who is looked out of has no head to take a picture of.
    if (frame && this.eyes.own?.track.role !== "batter") this.portraits.watch(frame, this.camera);
  }

  private standAt({ at, to, fov, shift = 0 }: CameraView): void {
    const { camera } = this;
    const { x: width, y: height } = this.renderer.getSize(new Vector2());
    camera.position.set(...at);
    camera.up.set(0, 1, 0);
    camera.lookAt(...to);
    camera.fov = fov;
    if (shift) camera.setViewOffset(width, height, 0, shift * height, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  private setNear(near: number): void {
    if (Math.abs(near / this.camera.near - 1) < 0.02) return;
    this.camera.near = near;
    this.camera.updateProjectionMatrix();
  }

  /** How high the picture is, in dots of the page, or in the dots it is drawn with if they are larger. */
  private get dots(): number | undefined {
    return this.size ? this.size[1] * Math.min(1, this.governor.ratio) : undefined;
  }

  /** Puts the players and the ball where they belong. Only those `camera` can see are shown. */
  private pose(
    { script, time, rate }: SceneFrame,
    camera: PerspectiveCamera,
    dots?: number,
    smaller = 1,
  ): void {
    const own = camera === this.camera ? this.eyes.own : null;
    this.actors.update(script, time, camera, { own, smaller });
    this.bat.update(script, time);
    this.looseGear.update(script, time);
    this.crewGear.update(script.actors, time);
    this.dust.update(script, time, airOf(script), camera);
    const shows = gameBallShows(script, time) && !outOfSight(script, time);
    const show = (
      view: BallView,
      at: Vec3 | null,
      ball: BallSegment[],
      turned: BallMoment["turned"] = () => sampleBallTurn(script, ball, time),
    ): void => {
      const hold = () => sampleBallHold(script, ball, time);
      view.update(at, { ball, time, turned, hold, rate, dots }, camera);
    };
    show(this.ball, shows ? sampleBall(script, time) : null, script.ball);
    this.spares.forEach((view, n) =>
      show(view, spareBallSeen(script, n, time), script.spareBalls[n] ?? []),
    );
    const left = sampleLeftBall(script, time);
    const until = script.inNet?.until ?? 0;
    // Its flight ended when the next ball came into play.
    const flown = left ? script.ball.filter(({ t0 }) => t0 < until) : [];
    show(this.left, left, flown, () => turnFromNet(script, time)!);
  }

  private draw(focus: Focus, dt: number): void {
    const { scene, camera } = this;
    this.renderer.info.reset();
    if (this.finish) this.finish.render({ scene, camera, focus, dt, night: this.park.night });
    else this.renderer.render(scene, camera);
  }

  /**
   * Real frame durations in, resolution changes out.
   * `onScreen` is false for one that came late, from a timer.
   */
  measure(seconds: number, onScreen = true): void {
    if (!this.options.adaptive) return;
    this.governor.sample(seconds);
    if (onScreen) this.options.trial?.sample(seconds, this.governor.ratio < this.pixelRatios.base);
  }

  stats(): { quality: QualityLevel; calls: number; triangles: number; ratio: number } {
    const counters = this.renderer.info.render;
    const calls = "drawCalls" in counters ? counters.drawCalls : counters.calls;
    const { triangles } = counters;
    return { quality: this.options.quality, calls, triangles, ratio: this.governor.ratio };
  }

  dispose(): void {
    this.options.canvas.removeEventListener("webglcontextlost", this.handleLost);
    this.options.canvas.removeEventListener("webglcontextrestored", this.invalidate);
    this.free?.dispose();
    this.seat.dispose();
    this.eyes.dispose();
    this.feed?.dispose();
    this.actors.dispose();
    this.ball.dispose();
    this.spares.forEach((view) => view.dispose());
    this.left.dispose();
    this.bat.dispose();
    this.looseGear.dispose();
    this.crewGear.dispose();
    this.dust.dispose();
    this.zone.dispose();
    this.gear?.dispose();
    this.finish?.dispose();
    this.library.dispose();
    this.park.dispose();
    if ("isWebGPURenderer" in this.renderer) {
      this.preview?.dispose();
      return;
    }
    this.renderer.dispose();
    // Or the graphics memory stays taken while the next picture asks for its own.
    this.renderer.forceContextLoss();
  }
}
