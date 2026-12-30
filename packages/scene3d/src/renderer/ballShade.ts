import type { IUniform } from "three";
import { Vector4 } from "three";

import { BALL_RADIUS, type Vec3 } from "../field/geometry";

/**
 * What a ball in a hand or a glove takes from the leather and skin round it: the sun that it
 * stands before, and the light from all around on the side toward it. One dot of the park's shadows
 * is often as wide as half a ball, which left it looking pasted in, so both are worked out exactly.
 */

/** Where the ball that somebody holds is in the park, and its radius: 0 while nobody holds one. */
const held: IUniform<Vector4> = { value: new Vector4() };
export const heldBall = { heldBall: held };

interface HeldBall {
  at: Vec3;
  /** From 0 to 1 while a hand takes it. */
  share: number;
  /** From the camera to it, and whether it is in the picture. */
  metres: number;
  inPicture: boolean;
}
/** Relievers hold balls of their own in the bullpen. One ball is enough: the nearest to be seen. */
const all = new Map<object, HeldBall>();
/** `by` is whoever draws the ball. Without `ball` it isn't held any more. */
export const shadeHand = (by: object, ball: HeldBall | null): void => {
  if (ball) all.set(by, ball);
  else if (!all.delete(by)) return;
  let first: HeldBall | null = null;
  for (const next of all.values())
    if (
      !first ||
      (next.inPicture === first.inPicture ? next.metres < first.metres : next.inPicture)
    )
      first = next;
  if (first) held.value.set(...first.at, BALL_RADIUS * first.share);
  else held.value.w = 0;
};

/** For the fragment shader of whatever can hold a ball, after its own direct lighting. */
export const BALL_LIGHT = /* glsl */ `
uniform vec4 heldBall;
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
  float soft = 0.004 + 0.1 * max( ahead, 0.0 );
  float near = smoothstep( 0.0, 0.3 * heldBall.w, ahead ) * ( 1.0 - smoothstep( 1.5 * heldBall.w, 3.5 * heldBall.w, ahead ) );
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
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Behind
`;

export const BALL_AROUND = /* glsl */ `
{
  float open = 1.0 - 0.9 * besideBall( - vViewPosition, normal );
  reflectedLight.indirectDiffuse *= open;
  reflectedLight.indirectSpecular *= open;
}
`;
