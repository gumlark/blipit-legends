import type { IUniform, Object3D, Scene, WebGLRenderer } from "three";
import {
  Color,
  DepthTexture,
  DoubleSide,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene as Stage,
  UnsignedIntType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from "three";

import { BALL_RADIUS, type Vec3 } from "../field/geometry";
import { EDGE, HALF_LEFT, type MainLight } from "./scene/contactShadows";
import { bodies } from "./scene/contactSources";

/**
 * The light close round a ball. One dot of the park's shadows is often wider than half a ball and
 * keeps two centimetres off whatever casts it, so a ball in a glove or a hand looked pasted in.
 * A shadow map of its own follows the ball: whoever is close to it is drawn there finely, and the
 * shadow of a rim or a finger falls across the ball, the leather and the skin. What the ball itself
 * hides from them is worked out exactly, since it is round.
 */

/** Where the ball is in the park, and its radius: 0 without one. */
const held: IUniform<Vector4> = { value: new Vector4(0, 0, 0, 0) };
/** The fine map, how to get there from the park, and the way to the lamp that casts it. `w` is 0 while
 * there is none, or how much of the light from there is that lamp's: at sundown the sky shines too. */
const fineMap: IUniform<DepthTexture | null> = { value: null };
const fineMatrix = { value: new Matrix4() };
const fineLamp = { value: new Vector4() };
/** What the leather or skin round the ball sends back of the light. */
const lining = { value: new Color() };
/** 1 while it lies or hardly moves, and 0 while it is fast: then grass is no sharp thing round it. */
const rests = { value: 1 };
export const nearBall = { heldBall: held, ballRests: rests, fineMap, fineMatrix, fineLamp, lining };

interface BallNearby {
  at: Vec3;
  /** What holds it: 1 for a glove, 0 for a bare hand, null for nothing. */
  gloved: number | null;
  /** From the camera to it, whether it is in the picture, and its share of the picture's height. */
  metres: number;
  inPicture: boolean;
  size: number;
  /** Turns a second, in radians. */
  spin?: number;
}
/** Radians a second at which a rolling ball does a foot a second, and seven. */
const SLOW = 8;
const FAST = 60;
/** Relievers hold balls of their own, and others lie about in practice. One is enough. */
const all = new Map<object, BallNearby>();
let first: BallNearby | null = null;
const rank = ({ inPicture, gloved }: BallNearby): number =>
  2 * Number(inPicture) + Number(gloved !== null);
/** `by` is whoever draws the ball, and null means that it is gone. Counts the one that shows best. */
export const lightRound = (by: object, ball: BallNearby | null): void => {
  if (ball) all.set(by, ball);
  else if (!all.delete(by)) return;
  first = null;
  for (const next of all.values())
    if (!first || rank(next) > rank(first) || (rank(next) === rank(first) && next.metres < first.metres)) first = next; // prettier-ignore
  if (first) held.value.set(...first.at, BALL_RADIUS);
  else held.value.w = 0;
  rests.value = 1 - Math.min(1, Math.max(0, ((first?.spin ?? 0) - SLOW) / (FAST - SLOW)));
};

/** Metres from the ball to the edge of the fine map, and toward the lamp and away from it. */
const REACH = 0.28;
const BEFORE = 0.8;
const BEHIND = 0.35;
/** Metres that the park's own shadow map is deep. */
export const SHADOW_DEPTH = 220;
/** How far the fine one goes toward the lamp, as a share of that. */
export const SHADOW_BEFORE = BEFORE / (SHADOW_DEPTH - 1);
/** Metres from the ball to a joint of somebody who may shade it. */
const CLOSE = 0.75;
/** A ball smaller than this share of the picture's height shows no shadow that fine. */
const LEAST_SIZE = 0.007;
const JOINTS = ["fingers_l", "fingers_r", "spine_03", "head", "calf_l", "calf_r", "ball_l", "ball_r"] as const; // prettier-ignore
/** The colors that a player's glove and bare hand send light back in. */
export interface Lining {
  glove: Color;
  skin: Color;
}
const UNKNOWN: Lining = { glove: new Color(0.36, 0.2, 0.11), skin: new Color(0.45, 0.27, 0.18) };
const TO_PAGE = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** Draws the fine map before every picture of the scene in which a ball is close to somebody. */
export const createFineShadow = (
  scene: Scene,
  light: Pick<MainLight, "toSun"> & { readonly direct: number },
  dots = 512,
) => {
  const map = new WebGLRenderTarget(dots, dots);
  const depth = new DepthTexture(dots, dots, UnsignedIntType);
  depth.compareFunction = LessEqualCompare;
  depth.minFilter = depth.magFilter = LinearFilter;
  map.depthTexture = depth;
  const lens = new OrthographicCamera(-REACH, REACH, REACH, -REACH, 0, BEFORE + BEHIND);
  // Borrows whoever is close, who stay where they are in the park.
  const stage = new Stage();
  stage.matrixWorldAutoUpdate = false;
  const plain = new MeshBasicMaterial({ side: DoubleSide, colorWrite: false });
  stage.overrideMaterial = plain;
  const [ball, joint] = [new Vector3(), new Vector3()];

  const metresTo = (root: Object3D): number => {
    const body = root.visible && bodies.get(root);
    // A dive takes nobody farther than this from where their model stands.
    if (!body || root.position.distanceTo(ball) > 7) return Infinity;
    return Math.min(...JOINTS.map((name) => body.joint(name, joint).distanceTo(ball)));
  };
  const film = (renderer: WebGLRenderer, casters: Object3D[]): void => {
    lens.position.copy(ball).addScaledVector(light.toSun, BEFORE);
    lens.up.set(0, Math.abs(light.toSun.y) > 0.99 ? 0 : 1, Math.abs(light.toSun.y) > 0.99 ? 1 : 0);
    lens.lookAt(ball);
    lens.updateMatrixWorld();
    const before = renderer.getRenderTarget();
    stage.children = casters;
    renderer.setRenderTarget(map);
    renderer.clear();
    renderer.render(stage, lens);
    renderer.setRenderTarget(before);
    stage.children = [];
  };
  let isReady = false;
  const draw = (renderer: WebGLRenderer): void => {
    fineLamp.value.w = 0;
    if (!isReady) {
      // Behind the loading screen, or its shaders would be built in the middle of the first pitch.
      const people = scene.children.filter((root) => root.visible && bodies.has(root));
      isReady = people.length > 0;
      for (const root of people) {
        bodies.get(root)!.joint("fingers_r", ball);
        film(renderer, [root]);
      }
    }
    if (!first?.inPicture || first.size < LEAST_SIZE) return;
    ball.set(...first.at);
    const casters: Object3D[] = [];
    let [holder, nearest]: [Object3D | null, number] = [null, CLOSE];
    for (const root of scene.children) {
      const metres = metresTo(root);
      if (metres < CLOSE) casters.push(root);
      if (metres < nearest) [holder, nearest] = [root, metres];
    }
    if (!holder) return;
    film(renderer, casters);
    fineMap.value = depth;
    fineMatrix.value.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse).premultiply(TO_PAGE); // prettier-ignore
    fineLamp.value.set(...light.toSun.toArray(), light.direct);
    const { skin, glove } = (holder.userData.lining as Lining | undefined) ?? UNKNOWN;
    lining.value.lerpColors(skin, glove, first.gloved ?? 0);
  };

  // As in contactShadows.ts: after all places in the scene are known, before anything is drawn.
  const previous = scene.onBeforeRender;
  const update: typeof previous = function (...args) {
    previous.apply(scene, args);
    draw(args[0]);
  };
  scene.onBeforeRender = update;
  return {
    dispose: () => {
      if (scene.onBeforeRender === update) scene.onBeforeRender = previous;
      if (fineMap.value === depth) {
        fineMap.value = null;
        fineLamp.value.w = 0;
      }
      map.dispose();
      depth.dispose();
      plain.dispose();
    },
  };
};

/** For any fragment shader that light close to the ball falls on. */
export const FINE_SHADOW = /* glsl */ `
uniform highp sampler2DShadow fineMap;
uniform mat4 fineMatrix;
uniform vec4 fineLamp;
/** Whether this is the lamp that the fine map is of. */
bool isFineLamp( const in vec3 lamp ) {
  return fineLamp.w > 0.0 && dot( lamp, ( viewMatrix * vec4( fineLamp.xyz, 0.0 ) ).xyz ) > 0.9999;
}
/** How much of that lamp comes past whoever is close to the ball. */
float fineLight( const in vec3 place, const in vec3 facing ) {
  vec3 at = ( fineMatrix * vec4( cameraPosition + ( place + facing * 0.002 ) * mat3( viewMatrix ), 1.0 ) ).xyz;
  if ( any( lessThan( at, vec3( 0.0 ) ) ) || any( greaterThan( at, vec3( 1.0 ) ) ) ) return 1.0;
  at.z -= 0.0012;
  vec2 dot2 = 1.4 / vec2( textureSize( fineMap, 0 ) );
  float light = 0.0;
  for ( int i = - 1; i <= 1; i ++ )
    for ( int j = - 1; j <= 1; j ++ ) light += texture( fineMap, vec3( at.xy + vec2( float( i ), float( j ) ) * dot2, at.z ) );
  // It fades toward its edge, or a shadow on a sleeve would end in a straight line.
  vec2 rim = min( at.xy, 1.0 - at.xy );
  return mix( 1.0, light / 9.0, fineLamp.w * smoothstep( 0.0, 0.12, min( rim.x, rim.y ) ) );
}
`;

/** For the fragment shader of whatever can hold a ball, after its own direct lighting. */
export const BALL_LIGHT = /* glsl */ `
${FINE_SHADOW}uniform vec4 heldBall;
vec3 towardBall( const in vec3 place ) {
  return ( viewMatrix * vec4( heldBall.xyz, 1.0 ) ).xyz - place;
}
/** How much of a lamp the ball hides from a place. */
float behindBall( const in vec3 place, const in vec3 lamp ) {
  if ( heldBall.w <= 0.0 ) return 0.0;
  vec3 way = towardBall( place );
  float ahead = dot( way, lamp );
  float past = sqrt( max( 0.0, dot( way, way ) - ahead * ahead ) );
  // Lamps are wide, and farther off the hand and the arm are in the way, or the park's own shadows do.
  float near = smoothstep( 0.0, 0.3 * heldBall.w, ahead );
  #ifdef OPEN_GROUND
  // Out on the grass nothing is in the way: as the ball's oval on the ground, in contactShadows.ts.
  float soft = ${EDGE.least} + ${EDGE.up} * max( ahead, 0.0 );
  near /= 1.0 + max( ahead, 0.0 ) / ${HALF_LEFT.toFixed(1)};
  #else
  float soft = 0.004 + 0.1 * max( ahead, 0.0 );
  near *= 1.0 - smoothstep( 1.5 * heldBall.w, 3.5 * heldBall.w, ahead );
  #endif
  return 0.9 * near * ( 1.0 - smoothstep( heldBall.w - soft, heldBall.w + soft, past ) );
}
/** How much of the light from all around it hides. */
float besideBall( const in vec3 place, const in vec3 facing ) {
  if ( heldBall.w <= 0.0 ) return 0.0;
  vec3 way = towardBall( place );
  float far = max( dot( way, way ), heldBall.w * heldBall.w );
  return saturate( dot( facing, normalize( way ) ) * 0.8 + 0.2 ) * heldBall.w * heldBall.w / far;
}
void RE_Direct_Behind( const in IncidentLight lamp, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  IncidentLight directLight = lamp;
  directLight.color *= 1.0 - behindBall( geometryPosition, lamp.direction );
  if ( isFineLamp( lamp.direction ) ) directLight.color *= fineLight( geometryPosition, geometryNormal );
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Behind
`;

export const BALL_AROUND = /* glsl */ `
{
  float open = 1.0 - 0.75 * besideBall( - vViewPosition, normal );
  reflectedLight.indirectDiffuse *= open;
  reflectedLight.indirectSpecular *= open;
}
`;
