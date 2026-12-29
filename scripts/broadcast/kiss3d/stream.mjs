import { zonePacket } from "./zone.mjs";
import { Color, DataUtils, Frustum, Matrix4, Vector3 } from "three";

// Geometry and photos stay resident. The frame packet contains only view, instance and joint data.
const tmp = new Matrix4();
const joint = new Matrix4();
const v = new Vector3();
const shade = new Color();

function vertices(o) {
  const g = o.geometry,
    a = g.attributes,
    p = a.position ?? a.rest;
  const data = new Float32Array(p.count * 22);
  const units = a.rest ? Number(o.material.defines.UNITS) : 1;
  for (let i = 0; i < p.count; i++) {
    const offset = i * 22;
    v.fromBufferAttribute(p, i).divideScalar(units);
    for (const [m, delta] of (g.morphAttributes.position ?? []).entries()) {
      const weight = o.morphTargetInfluences?.[m] ?? 0;
      if (weight === 0) continue;
      const d = new Vector3().fromBufferAttribute(delta, i);
      if (!g.morphTargetsRelative) d.sub(new Vector3().fromBufferAttribute(p, i));
      v.addScaledVector(d, weight);
    }
    v.toArray(data, offset);
    data[offset + 3] = a.sheet?.getX(i) ?? 0;
    if (a.normal) v.fromBufferAttribute(a.normal, i).toArray(data, offset + 4);
    data[offset + 7] = a.strength?.getX(i) ?? 0;
    if (a.color) shade.fromBufferAttribute(a.color, i);
    else shade.setRGB(1, 1, 1);
    shade.toArray(data, offset + 8);
    data[offset + 11] = a.color?.itemSize === 4 ? a.color.getW(i) : 1;
    if (a.skinIndex) {
      for (let j = 0; j < 4; j++) {
        data[offset + 12 + j] = a.skinIndex.getComponent(i, j);
        data[offset + 16 + j] = a.skinWeight.getComponent(i, j);
      }
    } else if (a.skin && a.rest) {
      data[offset + 12] = a.skin.getX(i);
      data[offset + 13] = a.skin.getY(i);
      data[offset + 16] = a.skin.getZ(i) / 255;
      data[offset + 17] = 1 - data[offset + 16];
    }
    data[offset + 20] = a.uv?.getX(i) ?? 0;
    data[offset + 21] = a.uv?.getY(i) ?? 0;
  }
  return data;
}

function picture(texture) {
  const src = texture.image;
  if (!src?.width || !src?.height || src.data || texture.isRenderTargetTexture) return null;
  const surface = document.createElement("canvas");
  const scale = Math.min(1, 2048 / Math.max(src.width, src.height));
  const w = (surface.width = Math.max(1, Math.round(src.width * scale)));
  const h = (surface.height = Math.max(1, Math.round(src.height * scale)));
  const ctx = surface.getContext("2d");
  if (texture.flipY) {
    ctx.translate(0, h);
    ctx.scale(1, -1);
  }
  ctx.drawImage(src, 0, 0, w, h);
  return [w, h, new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer)];
}

function uniforms(material, renderer) {
  const existing = renderer.properties.get(material).uniforms;
  if (existing) return existing;
  // Before a material's first WebGL draw its CPU inputs still belong to the shader factory.
  const draft = { vertexShader: "", fragmentShader: "", uniforms: {} };
  if (material.isMeshStandardMaterial || material.isMeshLambertMaterial)
    material.onBeforeCompile(draft, renderer);
  return draft.uniforms;
}

// Reuse capacity across views. Typed storage keeps the upper-deck instances out
// of a large, temporary array of JS numbers on every camera cut.
class Batch {
  length = 0;
  data = new Float32Array(4096);
  push(...values) {
    if (this.length + values.length > this.data.length) {
      const larger = new Float32Array(this.data.length * 2);
      larger.set(this.data);
      this.data = larger;
    }
    this.data.set(values, this.length);
    this.length += values.length;
  }
  view() {
    return this.data.subarray(0, this.length);
  }
}

export function stream(tv, renderer) {
  const items = new Batch(),
    bones = new Batch();
  const cache = new Map(),
    inputs = new WeakMap();
  const frustum = new Frustum();
  let id = 0;
  let epoch = 0;
  function resource(key, photo) {
    const item = cache.get(key) ?? { id: ++id, photo };
    item.used = epoch;
    cache.set(key, item);
    return item;
  }
  function texture(t) {
    if (!t) return 0;
    const entry = resource(t, true);
    if (entry.version !== t.version) {
      const image = picture(t);
      if (!image) return 0;
      tv.photo(entry.id, ...image);
      entry.version = t.version;
    }
    return entry.id;
  }
  function geometry(o) {
    const g = o.geometry;
    const entry = resource(o.morphTargetInfluences?.length ? o : g, false);
    const signature =
      Object.entries(g.attributes)
        .filter(([name]) => !["pose", "gaze", "spot", "place"].includes(name))
        .map(([, a]) => a.version ?? a.data.version)
        .join("/") +
      "|" +
      (o.morphTargetInfluences ?? []).join("/");
    const index = g.index;
    if (entry.geometry !== g || entry.index !== index || entry.version !== index?.version) {
      const data = vertices(o);
      const indices = index
        ? new Uint32Array(index.array)
        : Uint32Array.from({ length: data.length / 22 }, (_, i) => i);
      tv.mesh(entry.id, data, indices);
      Object.assign(entry, {
        geometry: g,
        index,
        version: index?.version,
        count: indices.length,
        signature,
      });
    } else if (entry.signature !== signature) {
      tv.update(entry.id, vertices(o));
      entry.signature = signature;
    }
    return entry;
  }
  const zone = zonePacket(tv);
  return (scene, camera, show) => {
    epoch++;
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    scene.onBeforeRender(renderer, scene, camera, null);
    const projection = new Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    frustum.setFromProjectionMatrix(projection);
    const view = new Float32Array(84);
    projection.toArray(view);
    v.setFromMatrixPosition(camera.matrixWorld).toArray(view, 16);
    (scene.fog?.color ?? new Color(0x99bad1)).toArray(view, 20);
    view[23] = scene.fog?.density ?? 0;
    items.length = bones.length = 0;
    const opaque = [],
      alpha = [];
    const palettes = new Map();
    let seats = 0,
      lights = 0,
      actors = 0,
      crowd = 0;
    function palette(o) {
      const s = o.skeleton;
      if (!s) return 0;
      if (palettes.has(s)) return palettes.get(s);
      s.update();
      o.onBeforeRender(renderer, scene, camera, o.geometry, o.material, null);
      const first = bones.length / 16 + 1;
      for (let i = 0; i < s.bones.length; i++) {
        joint
          .fromArray(s.boneMatrices, 16 * i)
          .premultiply(o.bindMatrixInverse)
          .multiply(o.bindMatrix);
        bones.push(...joint.elements);
      }
      palettes.set(s, first);
      actors++;
      return first;
    }
    const poseRows = new Map();
    function spectators(o, u) {
      const g = o.geometry;
      const { pose, gaze, spot } = g.attributes;
      const people = u.people.value.image.data;
      const frames = u.matrices.value.image;
      if (!poseRows.has(frames)) poseRows.set(frames, new Map());
      const rows = poseRows.get(frames);
      const read = (i) => DataUtils.fromHalfFloat(frames.data[i]);
      function row(n) {
        const line = u.bodyRow.value + n;
        if (rows.has(line)) return rows.get(line);
        const first = bones.length / 16 + 1;
        for (let i = line * frames.width * 4; i < (line + 1) * frames.width * 4; i += 12)
          bones.push(
            read(i),
            read(i + 4),
            read(i + 8),
            0,
            read(i + 1),
            read(i + 5),
            read(i + 9),
            0,
            read(i + 2),
            read(i + 6),
            read(i + 10),
            0,
            read(i + 3),
            read(i + 7),
            read(i + 11),
            1,
          );
        rows.set(line, first);
        return first;
      }
      for (let i = 0; i < g.instanceCount; i++) {
        const at = pose.getX(i) * 12;
        const scale = people[at + 10],
          step = Math.floor(gaze.getW(i) + 0.25);
        tmp.makeRotationY(spot ? spot.getW(i) : people[at + 3]);
        tmp.scale(v.setScalar(scale));
        if (spot) tmp.setPosition(spot.getX(i), spot.getY(i), spot.getZ(i));
        else
          tmp.setPosition(
            people[at] + step / 500,
            people[at + 1] + gaze.getW(i) - step,
            people[at + 2],
          );
        tmp.premultiply(o.matrixWorld);
        shade.setHex(people[at + 4]);
        items.push(
          ...tmp.elements,
          shade.r,
          shade.g,
          shade.b,
          1,
          row(pose.getY(i)),
          5,
          0,
          0,
          1,
          1,
          0,
          0,
          pose.getW(i) > 0 ? row(pose.getZ(i)) : 0,
          pose.getW(i),
          0,
          0,
        );
      }
      crowd += g.instanceCount;
    }
    scene.traverseVisible((o) => {
      if (o.isHemisphereLight) {
        for (let k = 0; k < 3; k++) {
          view[24 + k] += o.color[["r", "g", "b"][k]] * o.intensity;
          view[28 + k] += o.groundColor[["r", "g", "b"][k]] * o.intensity;
        }
      }
      if (o.isDirectionalLight && lights < 3) {
        if (o.castShadow && lights === 0 && renderer.shadowMap?.enabled) {
          const sun = o.shadow.camera.clone();
          sun.position.setFromMatrixPosition(o.matrixWorld);
          sun.lookAt(o.target.getWorldPosition(new Vector3()));
          sun.updateMatrixWorld();
          tmp.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse).toArray(view, 56);
          view.set([1, o.shadow.normalBias, o.shadow.bias, o.shadow.radius], 72);
        }
        const base = 32 + 8 * lights++;
        v.setFromMatrixPosition(o.matrixWorld)
          .sub(o.target.getWorldPosition(new Vector3()))
          .normalize()
          .toArray(view, base);
        shade
          .copy(o.color)
          .multiplyScalar(o.intensity)
          .toArray(view, base + 4);
      }
      if (!o.isMesh || !o.layers.test(camera.layers)) return;
      const g = o.geometry;
      if (!g.attributes.position && !g.attributes.rest) return;
      if (o.frustumCulled && !frustum.intersectsObject(o)) return;
      const mesh = geometry(o);
      const groups = Array.isArray(o.material)
        ? g.groups
        : [{ start: 0, count: mesh.count, materialIndex: 0 }];
      for (const group of groups) {
        const m = Array.isArray(o.material) ? o.material[group.materialIndex] : o.material;
        const sky = m?.uniforms?.zenith && m.uniforms.horizon;
        if (sky) {
          m.uniforms.zenith.value.toArray(view, 76);
          m.uniforms.horizon.value.toArray(view, 80);
        }
        if (!m?.visible || m.opacity <= 0 || (!sky && !g.attributes.strength && m.isShaderMaterial))
          continue;
        const start = Math.max(g.drawRange.start, group.start);
        const end = Math.min(
          mesh.count,
          group.start + group.count,
          g.drawRange.start + g.drawRange.count,
        );
        if (end <= start) continue;
        if (!inputs.has(m)) inputs.set(m, uniforms(m, renderer));
        const u = inputs.get(m);
        const map = u.grassPhoto?.value ?? u.faceMap?.value ?? m.map;
        const mode = sky
          ? 6
          : u.grassPhoto
            ? 1
            : g.attributes.strength
              ? 2
              : u.faceMap
                ? 3
                : m.isMeshBasicMaterial
                  ? 4
                  : 0;
        const first = items.length / 32;
        if (g.attributes.rest && g.attributes.pose) spectators(o, u);
        else {
          const skin = palette(o);
          const glow = m.emissive
            ? Math.max(m.emissive.r, m.emissive.g, m.emissive.b) * m.emissiveIntensity
            : 0;
          const place = g.attributes.place;
          const copies = place ? g.instanceCount : o.isInstancedMesh ? o.count : 1;
          if (place) seats += copies;
          for (let i = 0; i < copies; i++) {
            if (place) {
              tmp.makeRotationY(place.getW(i));
              tmp
                .setPosition(place.getX(i), place.getY(i), place.getZ(i))
                .premultiply(o.matrixWorld);
            } else if (o.isInstancedMesh) {
              o.getMatrixAt(i, tmp);
              tmp.premultiply(o.matrixWorld);
            } else tmp.copy(o.matrixWorld);
            if (o.instanceColor) o.getColorAt(i, shade);
            else shade.setRGB(1, 1, 1);
            if (m.color) shade.multiply(m.color);
            items.push(
              ...tmp.elements,
              shade.r,
              shade.g,
              shade.b,
              m.opacity,
              skin,
              mode,
              glow,
              m.alphaTest ?? 0,
              map?.repeat.x ?? 1,
              map?.repeat.y ?? 1,
              map?.offset.x ?? 0,
              map?.offset.y ?? 0,
              0,
              0,
              Number(o.castShadow),
              0,
            );
          }
        }
        const count = items.length / 32 - first;
        if (count)
          (m.transparent ? alpha : opaque).push(
            mesh.id,
            start,
            end - start,
            first,
            count,
            texture(map),
          );
      }
    });
    for (const [key, entry] of cache)
      if (epoch - entry.used > 90) {
        tv.remove(entry.id, entry.photo);
        cache.delete(key);
      }
    if (show) zone(show, camera, renderer.domElement, items, alpha);
    const commands = new Uint32Array([...opaque, ...alpha]);
    let triangles = 0;
    for (let i = 0; i < commands.length; i += 6)
      triangles += Math.floor(commands[i + 2] / 3) * commands[i + 4];
    return {
      args: [view, items.view(), bones.view(), commands],
      proof: {
        actors,
        crowd,
        seats,
        shadowMap: view[72] ? 2048 : 0,
        zone: !!show,
        draws: commands.length / 6,
        triangles,
        projection: projection.toArray(),
      },
    };
  };
}
