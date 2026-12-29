import { Color, Matrix4, Raycaster, Vector2, Vector3 } from "three";
import { ATMOSPHERES } from "@blipit/scene3d/renderer/ballpark/sky";

const rgb = (value) => new Color(value).toArray();
export function lights(light) {
  const a = ATMOSPHERES[light];
  const night = a.floodlights > 0.8;
  const bank = rgb("#eaf0ff");
  return new Float32Array([
    ...rgb(a.horizon),
    a.environment,
    ...rgb(a.skyLight),
    ...rgb(a.fogColor),
    a.fogDensity,
    night ? 1.8 : 1,
    ...a.sun.toArray(),
    ...rgb(a.sunColor),
    a.sunPower,
    0.4,
    0.6,
    0.75,
    ...bank,
    night ? 1.5 : 0,
    0.1,
    0.7,
    -0.8,
    ...bank,
    night ? 0.55 : 0,
  ]);
}

// Reproduce the medium parkLight camera fit for the reference JSON only.
// Kiss3d fits its own shadow frustum, so these are targets, not measured values.
export function reference(camera, a) {
  const ray = new Raycaster(),
    centre = new Vector3();
  const hits = [
    [0, -0.1],
    [-1, -1],
    [1, -1],
    [-1, 0.25],
    [1, 0.25],
  ].map(([x, y]) => {
    ray.setFromCamera(new Vector2(x, y), camera);
    const { origin, direction } = ray.ray;
    const p = ray.ray.at(
      direction.y < -0.002 ? Math.min(190, -origin.y / direction.y) : 120,
      new Vector3(),
    );
    p.clamp(new Vector3(-95, 0, -125), new Vector3(95, 0, 35));
    centre.addScaledVector(p, 0.2);
    return p;
  });
  const spread = Math.max(...hits.map((p) => p.distanceTo(centre)));
  const radius = Math.min(120, Math.max(14, Math.ceil((spread * 1.05) / 6) * 6));
  const texel = (radius * 2) / 2048;
  const basis = new Matrix4().lookAt(a.sun, new Vector3(), new Vector3(0, 1, 0));
  centre.applyMatrix4(basis.clone().invert());
  centre
    .set(Math.round(centre.x / texel) * texel, Math.round(centre.y / texel) * texel, centre.z)
    .applyMatrix4(basis);
  return {
    keyPosition: centre.clone().addScaledVector(a.sun, 110).toArray(),
    keyTarget: centre.toArray(),
    keyColorLinear: rgb(a.sunColor),
    keyIntensity: a.sunPower,
    environmentIntensity: a.environment,
    shadowSize: 2048,
    shadowSpanM: 2 * radius,
    shadowBias: -0.012 / 219,
    shadowNormalBiasM: 0.011,
  };
}
