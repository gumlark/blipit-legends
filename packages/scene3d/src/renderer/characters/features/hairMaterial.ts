import { DoubleSide, MeshStandardMaterial } from "three";

import { movesByItself } from "../../finish/moving";
import { PULLED, PULLS } from "./hairdresser";

const CORNERS = /* glsl */ `
#include <common>
attribute vec4 along;
attribute vec4 tone;
attribute float wide;
varying vec3 vAlong;
varying vec3 vAside;
varying vec4 vTone;
`;
/** Turns a hair's flat side to the camera, and never lets it get thinner than the picture shows. */
const TURN = /* glsl */ `
#include <project_vertex>
vec3 runs = along.xyz;
#ifdef USE_SKINNING
  runs = ( skinMatrix * vec4( runs, 0.0 ) ).xyz;
#endif
runs = normalize( normalMatrix * runs );
vec3 aside = cross( runs, normalize( - mvPosition.xyz ) );
float turned = length( aside );
aside = turned > 0.001 ? aside / turned : vec3( 1.0, 0.0, 0.0 );
// Half a pixel to each side, for a picture of about a thousand lines.
float thin = - mvPosition.z / projectionMatrix[ 1 ][ 1 ] * 0.0009;
mvPosition.xyz += aside * along.w * max( wide, min( thin, wide * 3.0 ) );
gl_Position = projectionMatrix * mvPosition;
vAlong = runs;
vAside = aside * along.w;
vTone = tone * tone;
`;
const ACROSS = /* glsl */ `
#include <common>
varying vec3 vAlong;
varying vec3 vAside;
varying vec4 vTone;
`;
/**
 * Light on hair (Kajiya and Kay, 1989): a hair is a thin cylinder, so it shines in a band across
 * all hairs, and light gets around it. Marschner's second, deeper band has the color of the hair.
 */
const LIGHT = /* glsl */ `
#include <lights_physical_pars_fragment>
float band( const in vec3 runs, const in vec3 between, const in float sharp ) {
  float along = dot( runs, between );
  return smoothstep( - 1.0, 0.0, along ) * pow( sqrt( max( 0.0, 1.0 - along * along ) ), sharp );
}
void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 runs = normalize( vAlong );
  float facing = dot( geometryNormal, directLight.direction );
  float reaches = saturate( ( facing + 0.35 ) / 1.35 );
  float across = sqrt( max( 0.0, 1.0 - pow2( dot( runs, directLight.direction ) ) ) );
  reflectedLight.directDiffuse += reaches * mix( 0.6, 1.0, across ) * directLight.color * BRDF_Lambert( material.diffuseColor );
  vec3 between = normalize( directLight.direction + geometryViewDir );
  float seen = saturate( facing * 2.0 + 0.3 );
  vec3 shine = vec3( 0.022 ) * band( normalize( runs + geometryNormal * 0.08 ), between, 90.0 )
    + material.diffuseColor * 0.22 * band( normalize( runs - geometryNormal * 0.12 ), between, 18.0 );
  reflectedLight.directSpecular += vTone.a * seen * shine * directLight.color;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`;

/** How far the face pulls on a beard, for each of `PULLS`. */
const PULL = /* glsl */ `
#include <begin_vertex>
transformed += ${PULLED.toFixed(3)} * ( ${PULLS.map((_, i) => `pull${i} * pulls[ ${i} ]`).join(" + ")} );
`;
const PULLING = `uniform float pulls[ ${PULLS.length} ];\n${PULLS.map((_, i) => `attribute vec3 pull${i};`).join("\n")}\n`;

const createHair = (pulls?: { value: number[] }): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.85 });
  movesByItself(material);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", CORNERS + (pulls ? PULLING : ""))
      .replace("#include <begin_vertex>", pulls ? PULL : "#include <begin_vertex>")
      .replace("#include <project_vertex>", TURN);
    if (pulls) shader.uniforms.pulls = pulls;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", ACROSS)
      .replace("#include <lights_physical_pars_fragment>", LIGHT)
      .replace("#include <color_fragment>", "diffuseColor.rgb *= vTone.rgb;")
      .replace(
        "#include <normal_fragment_begin>",
        // Rounded from one side to the other. Which way the ribbon was wound says nothing.
        "vec3 normal = normalize( normalize( vNormal ) + vAside * 0.55 );\nvec3 nonPerturbedNormal = normal;",
      );
  };
  material.customProgramCacheKey = () => `broadcast-character-${pulls ? "beard" : "hair"}`;
  return material;
};

let made: MeshStandardMaterial | null = null;
/** One material draws all hair: its color, shape and shine are in the corners. */
export const hairMaterial = (): MeshStandardMaterial => (made ??= createHair());

/** Every beard has its own, because it goes along with one face. */
export const createBeardMaterial = () => {
  const pulls = { value: PULLS.map(() => 0) };
  return { material: createHair(pulls), pulls };
};

/** Lets go of what all hair shares; it is made again when next needed. */
export const disposeHair = (): void => {
  made?.dispose();
  made = null;
};
