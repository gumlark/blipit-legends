import { Color, MeshStandardMaterial, type Texture, Vector2, Vector3, Vector4 } from "three";

import type { CharacterTextures, Face } from "./assets";
import { applySurface } from "./characterMaterial";
import type { Identity } from "./identity";
import { createPores } from "./pores";

const SKIN_HEAD = /* glsl */ `
uniform sampler2D faceMap;
uniform sampler2D armMap;
uniform sampler2D armNormal;
uniform sampler2D beardMap;
uniform vec3 beard;
uniform vec3 beardColor;
uniform float tint;
uniform sampler2D pores;
uniform vec4 brim;
uniform vec2 brimSide;
varying vec3 vSide;
varying vec3 vUp;
float shine = 0.0;
float thin = 0.0;
/** How open the skin is to the light around it: below 1 in creases, above on ridges. */
float open = 1.0;
/** Set for the eyeball, whose wet surface mirrors the world. */
float eyeball = 0.0;
`;

/**
 * Creases and ridges, read off how the bumps lean toward or away from each other, `width` 512ths
 * of the map apart. From afar, where a pixel holds more than that, it looks wider and says less,
 * so nothing glitters.
 */
const RELIEF = /* glsl */ `
float bend( sampler2D bumps, vec2 at, vec2 pixel, float width ) {
  vec2 size = vec2( textureSize( bumps, 0 ) );
  vec2 unit = vec2( 1.0, size.x / size.y ) / 512.0;
  float wide = max( width, max( pixel.x / unit.x, pixel.y / unit.y ) );
  vec2 across = wide * unit;
  float level = log2( max( 1.0, across.x * size.x ) );
  return width / wide * (
    textureLod( bumps, at + vec2( across.x, 0.0 ), level ).r - textureLod( bumps, at - vec2( across.x, 0.0 ), level ).r
    + textureLod( bumps, at + vec2( 0.0, across.y ), level ).g - textureLod( bumps, at - vec2( 0.0, across.y ), level ).g
  );
}
`;

/** The bones turn a head; light has to be turned back to meet the hat where it was modelled. */
const SKIN_VERTEX = {
  head: /* glsl */ `
varying vec3 vSide;
varying vec3 vUp;
`,
  body: /* glsl */ `
#ifdef USE_SKINNING
vSide = normalize( ( modelViewMatrix * skinMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz );
vUp = normalize( ( modelViewMatrix * skinMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
#else
vSide = normalize( ( modelViewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz );
vUp = normalize( ( modelViewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
#endif
`,
};

/** Where the avatars' face maps keep the eyeball, the middle of its iris, and the iris's size. */
const EYE = { left: 0.196, right: 0.35, top: 0.155, x: 0.263, y: 0.068, iris: 0.0168 };
/** … and the inside of the mouth, which hardly any daylight reaches. */
const MOUTH = { right: 0.195, top: 0.38 };
/** The part of the face map that `beards.webp` covers, from its lower left corner. */
const JAW = { left: 0.25, bottom: 0.34, width: 0.5, height: 0.3 };
/** Sheets: 0 photo face, 1 arms and hands. */
const SKIN_COLOR = /* glsl */ `
vec2 pixel = fwidth( vNormalMapUv );
vec3 plain = texture2D( faceMap, vNormalMapUv ).rgb;
vec3 photo = plain * tint;
// The arm map is centered on one half, so it can take any skin tone. The man it is from has
// pinker hands than cheeks, which isn't so for everybody, and a face loses light to its pores.
vec3 flesh = texture2D( armMap, vNormalMapUv ).rgb * vec3( 1.84, 1.67, 1.60 );
vec2 jaw = ( vNormalMapUv - vec2( ${JAW.left}, ${JAW.bottom} ) ) / vec2( ${JAW.width}, ${JAW.height} );
vec3 hairs = texture2D( beardMap, jaw ).rgb;
float rough = 0.55;
vec4 fine = texture2D( pores, vNormalMapUv * ( vSheet < 0.5 ? 17.0 : 9.0 ) );
// Low on the neck the map is stretched over skin that no camera saw, and pores would be streaks.
vec2 rightward = dFdx( vNormalMapUv );
vec2 downward = dFdy( vNormalMapUv );
float stretch = ( dot( rightward, rightward ) + dot( downward, downward ) ) / max( 1e-12, abs( rightward.x * downward.y - rightward.y * downward.x ) );
vec2 onNeck = 29.0 * vec2( 0.0604 * atan( vRest.x, vRest.z ), vRest.y );
float apart = 29.0 * float( textureSize( pores, 0 ).x ) * length( fwidth( vRest.xyz ) );
float unseen = step( vSheet, 0.5 ) * smoothstep( 1.60, 1.57, vRest.y ) * smoothstep( 5.0, 12.0, stretch );
fine = mix( fine, textureLod( pores, onNeck, log2( max( 1.0, apart ) ) ), unseen );
float blotches = mix( texture2D( pores, vNormalMapUv * 3.1 ).a, textureLod( pores, onNeck * 0.18, log2( max( 1.0, apart * 0.18 ) ) ).a, unseen ) - 0.5;
float gloss = 1.0;
if ( vSheet < 0.5 ) {
  diffuseColor.rgb = photo * vColor.rgb;
  vec2 within = step( abs( jaw - 0.5 ), vec2( 0.5 ) );
  float grown = min( dot( hairs, beard ), 1.0 ) * within.x * within.y;
  diffuseColor.rgb = mix( diffuseColor.rgb, beardColor, grown * 0.92 );
  rough += 0.2 * grown;
  // Behind the ears there is hair further down than above the brows.
  float behindEars = 1.0 - smoothstep( 0.028, 0.040, vRest.z );
  float hair = 1.0 - smoothstep( 0.10, 0.24, dot( photo, vec3( 0.333 ) ) / max( tint, 0.4 ) );
  float bare = 1.0 - max( grown, hair * max( step( 1.70, vRest.y ), behindEars ) );
  // Blood and sun never color a face evenly.
  diffuseColor.rgb *= 1.0 + bare * blotches * vec3( 0.10, 0.20, 0.20 );
  diffuseColor.rgb *= 1.0 - 0.12 * bare * fine.b;
  // Pale skin in full sun would burn out to white; ballplayers are tanned.
  diffuseColor.rgb *= 1.0 - 0.2 * bare * smoothstep( 0.28, 0.62, dot( diffuseColor.rgb, vec3( 0.333 ) ) );
  // Forehead, nose and lips are oilier than cheeks, and pores break the shine up.
  float middle = 1.0 - smoothstep( 0.012, 0.045, abs( vRest.x ) );
  float oily = max( middle * smoothstep( 1.655, 1.68, vRest.y ), smoothstep( 1.735, 1.75, vRest.y ) );
  rough = mix( 0.72, mix( 0.56, 0.43, oily ), bare ) + ( 0.22 * fine.b - 0.16 * blotches ) * bare;
  shine = bare * ( 0.35 + 0.65 * oily );
  // Ears let light through.
  thin = bare * ( 1.0 - behindEars ) * smoothstep( 0.080, 0.090, abs( vRest.x ) ) * smoothstep( 1.63, 1.65, vRest.y ) * ( 1.0 - smoothstep( 1.722, 1.735, vRest.y ) );
  vec2 fromIris = vNormalMapUv - vec2( ${EYE.x}, ${EYE.y} );
  eyeball = step( ${EYE.left}, vNormalMapUv.x ) * step( vNormalMapUv.x, ${EYE.right} ) * step( vNormalMapUv.y, ${EYE.top} );
  if ( eyeball > 0.5 ) {
    float r = length( fromIris ) / ${EYE.iris};
    float iris = 1.0 - smoothstep( 0.92, 1.06, r );
    vec3 seen = plain;
    // The photo froze two studio lamps in the iris; the pupil and the real light replace them.
    // Its lower half is clean, so it stands in for the upper one.
    vec2 mirrored = vec2( vNormalMapUv.x, ${EYE.y} - abs( fromIris.y ) );
    seen = mix( seen, min( seen, textureLod( faceMap, mirrored, 0.0 ).rgb * 1.1 ), iris );
    float pupil = 1.0 - smoothstep( 0.30, 0.38, r );
    float glare = max( max( seen.r, seen.g ), seen.b );
    seen = mix( seen, min( seen, vec3( 0.13 ) * seen / max( glare, 0.05 ) + 0.02 ), iris * smoothstep( 0.10, 0.2, glare ) );
    seen *= 1.0 - 0.95 * pupil * iris;
    seen *= 1.0 - 0.45 * smoothstep( 0.72, 0.95, r ) * iris;
    // White of the eye: never white, darker toward the corners and under the upper lid.
    vec3 white = seen * vec3( 0.66, 0.62, 0.60 ) * ( 1.0 - 0.55 * smoothstep( 1.2, 2.9, r ) );
    seen = mix( white, seen, iris );
    seen *= 1.0 - 0.6 * smoothstep( 0.35, 1.25, fromIris.y / ${EYE.iris} );
    // The bright band of sky between brim and stands, as every wet eye outdoors mirrors it.
    vec2 spark = ( fromIris / ${EYE.iris} - vec2( 0.22, 0.34 ) ) / vec2( 0.26, 0.15 );
    seen += 0.85 * ( 1.0 - smoothstep( 0.5, 1.1, length( spark ) ) );
    diffuseColor.rgb = seen;
    rough = 0.08;
    shine = 0.0;
  }
  open = 1.0 + ( 2.2 * bend( normalMap, vNormalMapUv, pixel, 2.0 ) + 0.35 * bend( normalMap, vNormalMapUv, pixel, 7.0 ) ) * ( 1.0 - eyeball );
  float inside = step( vNormalMapUv.x, ${MOUTH.right} ) * step( vNormalMapUv.y, ${MOUTH.top} );
  diffuseColor.rgb *= 1.0 - 0.45 * inside;
  gloss = 1.0 - inside;
} else {
  float weight = dot( flesh, vec3( 0.333 ) );
  diffuseColor.rgb = vColor.rgb * mix( flesh, vec3( mix( 1.0, weight, 0.5 ) ), vTrim.a );
  diffuseColor.rgb *= 1.0 - 0.2 * ( 1.0 - vTrim.a ) * smoothstep( 0.28, 0.62, dot( diffuseColor.rgb, vec3( 0.333 ) ) );
  rough = mix( rough, 0.72, vTrim.a );
  open = 1.0 + ( 1.1 * bend( armNormal, vNormalMapUv, pixel, 2.0 ) + 0.7 * bend( armNormal, vNormalMapUv, pixel, 7.0 ) ) * ( 1.0 - vTrim.a );
}
`;

/**
 * Light travels under skin and comes out redder, so the edge of a shadow glows instead of going
 * straight to gray. Each channel wraps around the form by a different amount.
 */
const SKIN_LIGHT = /* glsl */ `
#undef RE_Direct
/** How much of a lamp the hat's brim hides. The park's shadows are too coarse for one hat. */
float underHat( const in vec3 direction ) {
  vec3 side = normalize( vSide );
  vec3 up = normalize( vUp );
  vec3 toward = vec3( dot( direction, side ), dot( direction, up ), dot( direction, cross( side, up ) ) );
  if ( brim.w <= 0.0 || vSheet > 0.5 || toward.y < 0.03 ) return 0.0;
  float height = brim.x;
  vec3 at = vRest.xyz;
  float t = 0.0;
  for ( int i = 0; i < 3; i ++ ) {
    t = max( 0.0, ( height - vRest.y ) / toward.y );
    at = vRest.xyz + toward * t;
    vec2 off = vec2( min( abs( at.x ), 0.09 ), clamp( at.z, 0.10, brim.w ) - 0.10 );
    height = brim.x - brim.y * off.y - brim.z * off.x * off.x;
  }
  if ( vRest.y > height + 0.004 ) return 0.0;
  float blur = 0.0025 + 0.05 * t;
  float across = abs( at.x ) / brimSide.x;
  float tip = 0.10 + ( brim.w - 0.10 ) * sqrt( max( 0.0, 1.0 - across * across * across ) );
  return smoothstep( - blur, blur, tip - at.z ) * smoothstep( - blur, blur, brimSide.x - abs( at.x ) ) * smoothstep( - 0.14, - 0.10, at.z );
}
void RE_Direct_Skin( const in IncidentLight lamp, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  IncidentLight directLight = lamp;
  directLight.color *= 1.0 - 0.88 * underHat( lamp.direction );
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float facing = dot( geometryNormal, directLight.direction );
  // A thin film of oil and sweat over the rough skin, with a much tighter highlight.
  PhysicalMaterial film = material;
  film.roughness = 0.27;
  reflectedLight.directSpecular += shine * 0.28 * saturate( facing ) * directLight.color * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, film );
  // Lit grass, dirt and jersey throw light back up, which is what fills a face under a cap.
  float below = 0.6 - 0.4 * dot( geometryNormal, normalize( vUp ) );
  reflectedLight.directDiffuse += ( vSheet < 0.5 ? 0.32 : 0.10 ) * below * vec3( 1.0, 0.93, 0.80 ) * lamp.color * BRDF_Lambert( material.diffuseColor );
  if ( eyeball > 0.5 ) return;
  vec3 wrap = vec3( 0.20, 0.09, 0.05 );
  vec3 soft = saturate( ( facing + wrap ) / ( ( 1.0 + wrap ) * ( 1.0 + wrap ) ) );
  reflectedLight.directDiffuse += max( soft - saturate( facing ), 0.0 ) * directLight.color * BRDF_Lambert( material.diffuseColor );
  reflectedLight.directDiffuse += thin * saturate( - facing ) * vec3( 0.55, 0.12, 0.05 ) * directLight.color * BRDF_Lambert( vec3( 1.0 ) );
}
#define RE_Direct RE_Direct_Skin
`;

/** The dark of the mouth must not mirror the sky. */
const SKIN_GLOSS = /* glsl */ `
#include <lights_physical_fragment>
material.specularColor *= gloss;
material.specularColorBlended *= gloss;
material.specularF90 *= gloss;
`;

/**
 * Light from all around reaches into a crease less than onto a cheek, and hardly anything of the
 * sky comes past a hat's brim. Without this a face in the shade looks like a flat photo.
 */
const SKIN_AROUND = /* glsl */ `
float around = clamp( open, 0.7, 1.2 );
if ( brim.w > 0.0 && vSheet < 0.5 ) {
  float drop = max( 0.0, brim.x - vRest.y );
  float ahead = max( 0.0, brim.w - vRest.z );
  float shaded = ahead / ( ahead + drop + 0.02 );
  shaded *= 1.0 - smoothstep( 0.7, 1.6, abs( vRest.x ) / brimSide.x );
  shaded *= smoothstep( 0.0, 0.08, vRest.z );
  around *= 1.16 - 0.62 * shaded * ( 0.6 + 0.4 * dot( normal, normalize( vUp ) ) );
}
reflectedLight.indirectDiffuse *= around;
reflectedLight.indirectSpecular *= around * around;
reflectedLight.directDiffuse *= mix( 1.0, clamp( open, 0.7, 1.1 ), 0.5 );
`;

/** Every sheet is read, whichever is used, so that neighbouring pixels agree on the mip level. */
const SKIN_BUMPS = `vec3 mapN = mix( texture2D( normalMap, vNormalMapUv ), texture2D( armNormal, vNormalMapUv ), step( 0.5, vSheet ) ).xyz * 2.0 - 1.0;
  mapN = eyeball > 0.5 ? vec3( 0.0, 0.0, 1.0 ) : mapN;
  mapN.xy += ( fine.xy * 2.0 - 1.0 ) * 0.27 * ( 1.0 - eyeball ) * gloss`;

/** Brims in the bind pose: height at the crown, fall per metre, droop at the sides, tip; width. */
export const BRIMS = {
  cap: { shape: [1.775, 0.2, 7, 0.236], width: 0.079 },
  helmet: { shape: [1.763, 0.12, 2, 0.246], width: 0.09 },
  mask: { shape: [1.777, 0, 6, 0.165], width: 0.08 },
  hockey: { shape: [1.763, 0, 4, 0.188], width: 0.1 },
} as const;
/** A bare forehead is in the sun. */
const NO_BRIM = { shape: [0, 0, 0, 0], width: 1 } as const;

let pores: Texture | null = null;
/** Lets go of what every wearer's skin shares; it is drawn again when next needed. */
export const disposePores = (): void => {
  pores?.dispose();
  pores = null;
};

export const createSkinMaterial = ({
  textures,
  face,
  identity: { tint, beard, drawnBeard },
  hat,
}: {
  textures: CharacterTextures;
  face: Pick<Face, "color" | "normal">;
  identity: Pick<Identity, "tint" | "beard" | "drawnBeard">;
  hat: keyof typeof BRIMS | "shell" | "none";
}): MeshStandardMaterial => {
  const brim = hat === "none" ? NO_BRIM : BRIMS[hat === "shell" ? "mask" : hat];
  const material = new MeshStandardMaterial({
    vertexColors: true,
    normalMap: face.normal,
    normalScale: new Vector2(0.9, 0.9),
  });
  applySurface(material, {
    name: "skin",
    head: SKIN_HEAD,
    vertex: SKIN_VERTEX,
    light: SKIN_LIGHT,
    color: SKIN_COLOR,
    rough: "rough",
    metal: "0.0",
    bumps: SKIN_BUMPS,
    also: [
      ["#include <lights_physical_fragment>", SKIN_GLOSS],
      ["#include <aomap_fragment>", SKIN_AROUND],
      ["#include <normalmap_pars_fragment>", `#include <normalmap_pars_fragment>\n${RELIEF}`],
    ],
    uniforms: {
      faceMap: { value: face.color },
      armMap: { value: textures.arm },
      armNormal: { value: textures.armNormal },
      beardMap: { value: textures.beards },
      beard: { value: new Vector3(...beard) },
      beardColor: { value: new Color(drawnBeard) },
      tint: { value: tint },
      pores: { value: (pores ??= createPores()) },
      brim: { value: new Vector4(...brim.shape) },
      brimSide: { value: new Vector2(brim.width, 0) },
    },
  });
  return material;
};
