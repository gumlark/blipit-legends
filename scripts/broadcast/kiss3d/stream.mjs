import { ambientLight } from "./ambient.mjs";
import { zonePacket } from "./zone.mjs";
import { Color, DataUtils, Frustum, Matrix4, NoBlending, SRGBColorSpace, Vector3 } from "three";

// Geometry and photos stay resident. The frame packet contains only view, instance and joint data.
const STRIDE = 34;
// The camera cuts back to the same people, so their models stay for a minute of frames.
const KEPT = 3600;
const tmp = new Matrix4();
const joint = new Matrix4();
const v = new Vector3();
const shade = new Color();

// Where people.wgsl finds what only the crowd, or only a player, has.
function people(data, i, a, u, { color, defines }) {
  const at = i * STRIDE;
  if (!a.skin) {
    for (const [name, place, size] of [
      ["trim", 22, 4],
      ["rest", 26, 4],
      ["decal", 30, 3],
      ["mark", 33, 1],
    ])
      for (let k = 0; a[name] && k < size; k++) data[at + place + k] = a[name].getComponent(i, k);
    return;
  }
  const head = Number(defines.HEAD);
  const packed = a.rest.getW(i);
  const share = a.skin.getZ(i) / 255;
  for (let k = 0; a.heft && k < 4; k++) data[at + 22 + k] = a.heft.getComponent(i, k);
  data[at + 26] = packed % 32;
  data[at + 27] = Math.floor(packed / 32) / 255;
  data[at + 28] = a.skin.getW(i) / 255;
  data[at + 29] = a.skin.getX(i) === head ? share : a.skin.getY(i) === head ? 1 - share : 0;
  data.set([...u.neckAt.value, u.cloth.value], at + 30);
  const crown = u.crownAt.value;
  const [x, y, z] = crown.toArray?.() ?? crown;
  data.set([x, y], at + 14);
  // The stands' share of the light, negative for the simple bodies far away.
  data.set([z, defines.FAR_CAP === undefined ? color.r : -color.r], at + 18);
}

// Every player's own numbers, laid out as kitColor reads them.
function kitBlock(u) {
  const block = new Float32Array(14 * 16);
  const put = (at, value) => value?.toArray(block, at);
  put(0, u.trimming.value);
  block[3] = u.lettered.value;
  put(4, u.teamMarked.value);
  put(8, u.chestLogo.value);
  put(12, u.dirt.value);
  u.decalInks.value.forEach((ink, i) => put(16 + 4 * i, ink));
  put(32, u.dirtSeed.value);
  u.markFrames.value.forEach((frame, i) => put(48 + 16 * i, frame));
  u.markRects.value.forEach((rect, i) => put(160 + 4 * i, rect));
  block.set(u.markDepths.value, 192);
  u.decalRects.value.forEach((rect, i) => put(208 + 4 * i, rect));
  return block;
}

function skinBlock(u) {
  const block = new Float32Array(16);
  u.beard.value.toArray(block, 0);
  block[3] = u.tint.value;
  u.beardColor.value.toArray(block, 4);
  return block;
}

function vertices(o, u) {
  const g = o.geometry,
    a = g.attributes,
    p = a.position ?? a.rest;
  const data = new Float32Array(p.count * STRIDE);
  // Only the crowd packs its positions into whole numbers. Players carry a rest pose as well.
  const units = a.position ? 1 : Number(o.material.defines.UNITS);
  for (let i = 0; i < p.count; i++) {
    const offset = i * STRIDE;
    v.fromBufferAttribute(p, i).divideScalar(units).toArray(data, offset);
    data[offset + 3] = a.sheet?.getX(i) ?? 0;
    if (a.normal) v.fromBufferAttribute(a.normal, i).toArray(data, offset + 4);
    data[offset + 7] = a.strength?.getX(i) ?? 0;
    if (a.color) shade.fromBufferAttribute(a.color, i);
    else shade.setRGB(1, 1, 1);
    shade.toArray(data, offset + 8);
    // Bullpen floors have no colour, so alpha carries their distance from the dirt.
    data[offset + 11] = a.dirt?.getX(i) ?? (a.color?.itemSize === 4 ? a.color.getW(i) : 1);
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
    if (a.rest) people(data, i, a, u, o.material);
    if (a.kind) data[offset + 25] = a.kind.getX(i);
    if (a.seam) {
      data.set([a.seam.getX(i), a.seam.getY(i)], offset + 22);
      data.set([a.way.getX(i), a.way.getY(i), a.way.getZ(i)], offset + 26);
    }
    data[offset + 20] = a.uv?.getX(i) ?? 0;
    data[offset + 21] = a.uv?.getY(i) ?? 0;
  }
  return data;
}

// Blinks and speech move a face many times a second, so its shapes are kept as plain numbers
// and only the positions are written again.
function shapes(g) {
  const plain = (a) => {
    const out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) v.fromBufferAttribute(a, i).toArray(out, 3 * i);
    return out;
  };
  const rest = plain(g.attributes.position);
  const moves = g.morphAttributes.position.map((a) => {
    const move = plain(a);
    if (!g.morphTargetsRelative) for (let i = 0; i < move.length; i++) move[i] -= rest[i];
    return move;
  });
  return { rest, moves };
}

function morph(data, { rest, moves }, influences) {
  for (let i = 0, at = 0; i < rest.length; i += 3, at += STRIDE)
    for (let k = 0; k < 3; k++) data[at + k] = rest[i + k];
  moves.forEach((move, m) => {
    const weight = influences[m] ?? 0;
    if (weight === 0) return;
    for (let i = 0, at = 0; i < move.length; i += 3, at += STRIDE) {
      data[at] += move[i] * weight;
      data[at + 1] += move[i + 1] * weight;
      data[at + 2] += move[i + 2] * weight;
    }
  });
}

function picture(texture) {
  const src = texture.image;
  // Drawn data and painted logos hold their pixels already. Logos start from the top.
  if (src?.data?.BYTES_PER_ELEMENT === 1 && !src.depth) {
    const { width, height, data } = src;
    const pixels = new Uint8Array(data);
    if (texture.flipY)
      for (let y = 0, row = width * 4; y < height; y++)
        pixels.set(data.subarray(y * row, (y + 1) * row), (height - 1 - y) * row);
    return [width, height, pixels];
  }
  if (!src?.width || !src?.height || src.data || texture.isRenderTargetTexture) return null;
  const surface = document.createElement("canvas");
  const scale = Math.min(1, 4096 / Math.max(src.width, src.height));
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

// What stands around the field, by the inputs of its material: the modes park.wgsl knows.
function parkMode(u, g) {
  if (u.smear) return 16;
  if (u.facades) return 14;
  if (g.attributes.place) return 15;
  if (u.concretePhoto) return 11;
  if (u.wear) return 10;
  if (u.lit) return 12;
  return u.detailMap ? 13 : 0;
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

// The sixteen numbers after an item's place, without making a list of them for every seat.
function write(data, at, ...rest) {
  for (let i = 0; i < 16; i++) data[at + i] = rest[i];
}

// Reuse capacity across views. Typed storage keeps the upper-deck instances out
// of a large, temporary array of JS numbers on every camera cut.
class Batch {
  length = 0;
  data = new Float32Array(4096);
  // Where to write this many numbers.
  take(count) {
    const at = this.length;
    this.length += count;
    if (this.length > this.data.length) {
      const larger = new Float32Array(Math.max(this.data.length * 2, this.length));
      larger.set(this.data);
      this.data = larger;
    }
    return at;
  }
  push(...values) {
    const at = this.take(values.length);
    this.data.set(values, at);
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
      tv.photo(entry.id, ...image, t.colorSpace !== SRGBColorSpace);
      entry.version = t.version;
    }
    return entry.id;
  }
  // One spectator's square out of the sheet that holds them all.
  const squares = new Map();
  function square(t, k) {
    const name = t.id + "/" + k;
    if (!squares.has(name)) squares.set(name, { name });
    const entry = resource(squares.get(name), true);
    if (entry.version !== t.version) {
      const { data, width, height } = t.image;
      const size = width * height * 4;
      tv.photo(entry.id, width, height, data.subarray(k * size, (k + 1) * size), false);
      entry.version = t.version;
    }
    return entry.id;
  }
  const morphs = new WeakMap();
  const surface = [];
  // The pictures that every draw can reach, in the order of their bindings in the shaders.
  function share(...inputs) {
    inputs.forEach((input, slot) => {
      const t = input?.value;
      if (!t || (surface[slot]?.t === t && surface[slot].version === t.version)) return;
      const { data, width, height } = t.image ?? {};
      const image =
        slot === 3
          ? [width, height, new Uint8Array(data.buffer, data.byteOffset, data.byteLength)]
          : picture(t);
      if (!image) return;
      tv.ground(slot, ...image, t.colorSpace !== SRGBColorSpace);
      surface[slot] = { t, version: t.version };
    });
  }
  function geometry(o, u) {
    const g = o.geometry;
    const entry = resource(o.morphTargetInfluences?.length ? o : g, false);
    const signature = Object.entries(g.attributes)
      .filter(([name]) => !["pose", "gaze", "spot", "place"].includes(name))
      .map(([, a]) => a.version ?? a.data.version)
      .join("/");
    const influences = g.morphAttributes.position && o.morphTargetInfluences;
    const face = influences?.join("/");
    const pose = () => {
      if (!influences) return;
      if (!morphs.has(g)) morphs.set(g, shapes(g));
      morph(entry.data, morphs.get(g), influences);
      entry.face = face;
    };
    const index = g.index;
    if (entry.geometry !== g || entry.index !== index || entry.version !== index?.version) {
      const data = (entry.data = vertices(o, u));
      pose();
      const indices = index
        ? new Uint32Array(index.array)
        : Uint32Array.from({ length: data.length / STRIDE }, (_, i) => i);
      tv.mesh(entry.id, data, indices);
      if (!influences) entry.data = null;
      Object.assign(entry, {
        geometry: g,
        index,
        version: index?.version,
        count: indices.length,
        signature,
      });
    } else if (entry.signature !== signature) {
      morphs.delete(g);
      entry.data = vertices(o, u);
      pose();
      tv.update(entry.id, entry.data);
      if (!influences) entry.data = null;
      entry.signature = signature;
    } else if (entry.face !== face) {
      pose();
      tv.update(entry.id, entry.data);
    }
    return entry;
  }
  const zone = zonePacket(tv);
  let park = null,
    ambient = null;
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
    const view = new Float32Array(108);
    projection.toArray(view);
    v.setFromMatrixPosition(camera.matrixWorld).toArray(view, 16);
    (scene.fog?.color ?? new Color(0x99bad1)).toArray(view, 20);
    view[23] = scene.fog?.density ?? 0;
    if (park !== scene.environment) {
      park = scene.environment;
      ambient = park && ambientLight(renderer, park);
    }
    if (ambient)
      for (let i = 0; i < 24; i++) view[84 + i] = ambient[i] * scene.environmentIntensity;
    view[27] = 1 / renderer.domElement.width;
    view[31] = 1 / renderer.domElement.height;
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
        const joints = Math.floor(frames.width / 3);
        let to = bones.take(joints * 16);
        for (let j = 0, i = line * frames.width * 4; j < joints; j++, i += 12, to += 16)
          for (let k = 0; k < 4; k++) {
            bones.data[to + 4 * k] = read(i + k);
            bones.data[to + 4 * k + 1] = read(i + 4 + k);
            bones.data[to + 4 * k + 2] = read(i + 8 + k);
            bones.data[to + 4 * k + 3] = k === 3 ? 1 : 0;
          }
        rows.set(line, first);
        return first;
      }
      for (let i = 0; i < g.instanceCount; i++) {
        const at = pose.getX(i) * 12;
        const scale = people[at + 10],
          step = Math.floor(gaze.getW(i) + 0.25);
        const yaw = spot ? spot.getW(i) : people[at + 3];
        const moved = spot ? 0 : step / 500;
        tmp.makeRotationY(yaw);
        tmp.scale(v.setScalar(scale));
        if (spot) tmp.setPosition(spot.getX(i), spot.getY(i), spot.getZ(i));
        else
          tmp.setPosition(
            people[at] + moved * Math.cos(yaw),
            people[at + 1] + gaze.getW(i) - step,
            people[at + 2] - moved * Math.sin(yaw),
          );
        tmp.premultiply(o.matrixWorld);
        const to = items.take(32);
        items.data.set(tmp.elements, to);
        write(
          items.data,
          to + 16,
          people[at + 4],
          people[at + 5],
          people[at + 6],
          people[at + 7],
          row(pose.getY(i)),
          spot ? 8 : 5,
          people[at + 8],
          spot ? gaze.getW(i) : 0,
          people[at + 9],
          people[at + 11],
          gaze.getX(i),
          gaze.getY(i),
          pose.getW(i) > 0 ? row(pose.getZ(i)) : 0,
          pose.getW(i),
          0,
          gaze.getZ(i),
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
      const inputsOf = (m) => {
        if (!inputs.has(m)) inputs.set(m, uniforms(m, renderer));
        return inputs.get(m);
      };
      const mesh = geometry(o, g.attributes.skin ? inputsOf(o.material) : null);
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
        if (!m?.visible) continue;
        // Zero opacity without blending marks a moving player for the finish (finish/moving.ts).
        const opacity = m.blending === NoBlending ? 1 : m.opacity;
        if (opacity <= 0 || (!sky && !g.attributes.strength && m.isShaderMaterial)) continue;
        const start = Math.max(g.drawRange.start, group.start);
        const end = Math.min(
          mesh.count,
          group.start + group.count,
          g.drawRange.start + g.drawRange.count,
        );
        if (end <= start) continue;
        const u = inputsOf(m);
        const map =
          u.decalMap?.value ??
          u.grassPhoto?.value ??
          u.faceMap?.value ??
          u.concretePhoto?.value ??
          (sky ? m.uniforms.photo?.value : m.map);
        const mode = sky
          ? 6
          : u.grassPhoto
            ? 1
            : g.attributes.strength
              ? 2
              : u.faceMap
                ? 3
                : u.kitMask
                  ? 9
                  : m.isMeshBasicMaterial
                    ? 4
                    : parkMode(u, g);
        if (mode === 1) share(u.detailMap, u.clayPhoto, u.logoMap, u.wallMap);
        if (mode === 10 || mode === 11 || mode === 13) share(u.detailMap);
        if (mode === 3) share(...Array(7), u.armMap, u.beardMap);
        if (mode === 9) share(...Array(4), u.kitMask, u.clothMap, u.leagueMark);
        const own = mode === 9 ? kitBlock(u) : mode === 3 ? skinBlock(u) : null;
        const worn = own && bones.length / 16 + 1;
        if (own) bones.push(...own);
        const fronts = mode === 14 ? u.grid.value : [null];
        fronts.forEach((plan, kind) => {
          const first = items.length / 32;
          if (g.attributes.rest && g.attributes.pose) spectators(o, u);
          else {
            const skin = palette(o);
            // For the sky, whether a photograph stands in for the painted one.
            const glow = sky
              ? Number(!!map)
              : m.emissive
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
              const to = items.take(32);
              items.data.set(tmp.elements, to);
              write(
                items.data,
                to + 16,
                shade.r,
                shade.g,
                shade.b,
                opacity,
                skin,
                mode,
                glow,
                worn ?? u.wear?.value ?? u.lit?.value ?? m.alphaTest ?? 0,
                ...(mode === 1
                  ? [0, 0, u.mowing.value, Number(!!g.attributes.dirt)]
                  : plan
                    ? [plan.x, plan.y, plan.z, kind]
                    : mode === 16
                      ? [...u.smear.value.toArray(), 9]
                      : [
                          map?.repeat.x ?? 1,
                          map?.repeat.y ?? 1,
                          map?.offset.x ?? 0,
                          map?.offset.y ?? 0,
                        ]),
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
              u.faces
                ? square(u.faces.value, u.person.value)
                : plan
                  ? square(u.facades.value, kind)
                  : texture(map),
              texture(u.letters?.value ?? u.teamMark?.value),
            );
        });
      }
    });
    for (const [key, entry] of cache)
      if (epoch - entry.used > KEPT) {
        tv.remove(entry.id, entry.photo);
        cache.delete(key);
      }
    if (show) zone(show, camera, renderer.domElement, items, alpha);
    const commands = new Uint32Array([...opaque, ...alpha]);
    let triangles = 0;
    for (let i = 0; i < commands.length; i += 7)
      triangles += Math.floor(commands[i + 2] / 3) * commands[i + 4];
    return {
      args: [view, items.view(), bones.view(), commands],
      proof: {
        actors,
        crowd,
        seats,
        shadowMap: view[72] ? 2048 : 0,
        zone: !!show,
        draws: commands.length / 7,
        triangles,
        projection: projection.toArray(),
      },
    };
  };
}
