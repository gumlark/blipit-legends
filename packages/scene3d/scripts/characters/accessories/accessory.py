"""Head-bound accessory parts, using the catcher kits' mesh conventions. GPL-3.0-only."""

import base64
import json
import struct

import numpy as np
from glb import Writer
from hockey.gear import ASSETS, HEAD
from meshops import normals
from part import ZONES


def pack(part):
    """Join the surfaces in drawing order, keeping material seams split."""
    points, faces, shading, zones = [], [], [], []
    offset = 0
    for (zone, v, f), smooth in zip(part.parts, part.shading):
        faces.append(f + offset)
        points.append(v)
        shading.append(normals(v, f) if smooth is None else smooth)
        zones.extend([ZONES.index(zone)] * len(v))
        offset += len(v)
    return (
        np.vstack(points) / 1000,
        np.vstack(faces),
        np.vstack(shading),
        np.array(zones),
    )


def material(name, color, roughness, metallic=0.0, opacity=1.0):
    """Linear RGB defaults for standalone viewers. Each slot is independently tintable."""
    result = {
        "name": name,
        "doubleSided": True,
        "pbrMetallicRoughness": {
            "baseColorFactor": [*color, opacity],
            "metallicFactor": metallic,
            "roughnessFactor": roughness,
        },
    }
    if opacity < 1:
        result["alphaMode"] = "BLEND"
    return result


class RigidWriter(Writer):
    """Reuse constant streams across the parts of the same rigid model.

    All surfaces bind to the same head bone. The smaller pieces can read
    a prefix of the frame's joints and weights.
    """

    def __init__(self, notice):
        super().__init__(notice)
        self.constants = {}

    def attribute(self, values, normalized=False, bounds=False):
        if bounds or not np.all(values == values[0]):
            return super().attribute(values, normalized, bounds)
        key = (values.dtype, values.shape[1], values[0].tobytes(), normalized)
        shared = self.constants.get(key)
        if shared and len(values) <= shared["count"]:
            self.accessors.append({**shared, "count": len(values)})
            return len(self.accessors) - 1
        index = super().attribute(values, normalized, bounds)
        self.constants[key] = self.accessors[index]
        return index


def save(
    style, level, parts, materials, fits=None, *, uv=None, textures=(), child_of=None
):
    writer = (RigidWriter if textures else Writer)("BlipIt Legends | GPL-3.0-only")
    triangles = 0
    fits = fits or {}
    for i, (name, part) in enumerate(parts.items()):
        p, f, n, zones = pack(part)
        count = len(p)
        offsets = np.empty((count, len(fits), 3))
        for j, fitted in enumerate(fits.values()):
            target, indices, _, _ = pack(fitted[name])
            np.testing.assert_array_equal(indices, f)
            offsets[:, j] = target - p
        writer.mesh(
            name,
            f,
            p,
            n,
            uv[name] if uv and name in uv else np.zeros((count, 2)),
            np.tile([HEAD, 0, 0, 0], (count, 1)),
            np.tile([1.0, 0, 0, 0], (count, 1)),
            zones,
            offsets,
            list(fits),
        )
        writer.meshes[i]["primitives"][0]["material"] = i
        triangles += len(f)

    # The uniform writer leaves materials to the team shader. Add the material
    # table here so clear lenses also transmit light in ordinary glTF viewers.
    path = ASSETS / f"{style}-{level}.glb"
    writer.save(path)
    raw = path.read_bytes()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20 : 20 + length])
    doc["materials"] = materials
    for child, parent in (child_of or {}).items():
        # A contact surface follows the rigid frame. Its coordinates share
        # the parent's quantisation scale, which is applied exactly once.
        index = list(parts).index(child)
        doc["scenes"][0]["nodes"].remove(index)
        doc["nodes"][list(parts).index(parent)].setdefault("children", []).append(index)
        del doc["nodes"][index]["scale"]
    if textures:
        # Linearly interpolate the fade between its two texels. Avoid mip bleed.
        doc["samplers"] = [{"magFilter": 9729, "minFilter": 9729}]
        doc["images"] = [
            {"uri": "data:image/png;base64," + base64.b64encode(png).decode()}
            for png in textures
        ]
        doc["textures"] = [{"source": i, "sampler": 0} for i in range(len(textures))]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    size = len(raw) - length + len(text)
    path.write_bytes(
        raw[:8]
        + struct.pack("<II", size, len(text))
        + raw[16:20]
        + text
        + raw[20 + length :]
    )
    print(style, level, triangles, size)
