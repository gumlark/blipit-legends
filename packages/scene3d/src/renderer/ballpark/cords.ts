import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshStandardMaterial,
  Vector2,
} from "three";

/** Metres that a cord is thick. */
export const CORD_THICK = 0.0014;

const size = new Vector2();

/**
 * Cords as round threads. Each is a band that turns to the camera, as wide as the cord, but never
 * thinner than a point of the picture: farther away it gets fainter instead.
 */
export const cordMaterial = (): { material: MeshStandardMaterial; points: { value: number } } => {
  const material = new MeshStandardMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    roughness: 1,
    vertexColors: true,
  });
  const points = { value: 720 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms["cordPoints"] = points;
    const shared = `varying vec3 vCordAcross;\nvarying vec3 vCordToward;\nvarying float vCordSide;\nvarying float vCordCovers;`;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nattribute vec3 cordAhead;\nattribute float cordSide;\nuniform float cordPoints;\n${shared}`,
      )
      .replace(
        "#include <project_vertex>",
        /* glsl */ `
        vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
        vCordToward = normalize( - mvPosition.xyz );
        vec3 cordAcross = cross( mat3( modelViewMatrix ) * cordAhead, vCordToward );
        vCordAcross = cordAcross / max( length( cordAcross ), 1e-5 );
        vCordSide = cordSide;
        float cordPoint = - 2.0 * mvPosition.z / ( projectionMatrix[ 1 ][ 1 ] * cordPoints );
        float cordWide = max( ${CORD_THICK}, cordPoint );
        vCordCovers = ${CORD_THICK} / cordWide;
        mvPosition.xyz += vCordAcross * cordSide * cordWide * 0.5;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${shared}`)
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.a = min( 1.0, diffuseColor.a * vCordCovers );",
      )
      .replace(
        "#include <normal_fragment_begin>",
        /* glsl */ `
        float faceDirection = 1.0;
        vec3 normal = normalize( vCordAcross * vCordSide + vCordToward * sqrt( max( 0.0, 1.0 - vCordSide * vCordSide ) ) );
        vec3 nonPerturbedNormal = normal;`,
      );
  };
  return { material, points };
};

/** So many cords, each through a row of points that can move. `rows` are the numbers of the points. */
export const cordMesh = (
  count: number,
  rows: readonly (readonly number[])[],
  { material, points }: ReturnType<typeof cordMaterial>,
) => {
  // A point where two cords cross is in two rows, and each cord has a band of its own there.
  const line = rows.flat();
  const [index, before, after]: [number[], number[], number[]] = [[], [], []];
  for (const row of rows)
    row.forEach((_, i) => {
      const n = 2 * before.length;
      before.push(row[Math.max(0, i - 1)]!);
      after.push(row[Math.min(row.length - 1, i + 1)]!);
      if (i < row.length - 1) index.push(n, n + 1, n + 3, n, n + 3, n + 2);
    });
  const geometry = new BufferGeometry();
  const make = (name: string, wide: number): BufferAttribute => {
    const made = new BufferAttribute(new Float32Array(line.length * 2 * wide), wide);
    made.setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, made);
    return made;
  };
  const [position, ahead, color, side] = [make("position", 3), make("cordAhead", 3), make("color", 4), make("cordSide", 1)]; // prettier-ignore
  for (let i = 0; i < side.count; i++) side.setX(i, i % 2 ? 1 : -1);
  geometry.setIndex(index);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.onBeforeRender = (renderer) => {
    points.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
  };
  const places = new Float32Array(3 * count);
  const colors = new Float32Array(4 * count);
  return {
    mesh,
    /** Three and four numbers for each point. Call `moved` once they are set. */
    places,
    colors,
    moved: (): void => {
      line.forEach((point, i) => {
        const [a, b] = [3 * before[i]!, 3 * after[i]!];
        for (const n of [2 * i, 2 * i + 1]) {
          for (let k = 0; k < 3; k++) {
            position.array[3 * n + k] = places[3 * point + k]!;
            ahead.array[3 * n + k] = places[b + k]! - places[a + k]!;
          }
          for (let k = 0; k < 4; k++) color.array[4 * n + k] = colors[4 * point + k]!;
        }
      });
      position.needsUpdate = ahead.needsUpdate = color.needsUpdate = true;
    },
  };
};
