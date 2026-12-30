"""Build the six independent left-hand studies outside the game's public assets.

Run python build_mitts.py here, then python -m unittest -v test_mitts.
Use the character pipeline's meshoptimizer==0.2.30a0, numpy, scipy and Pillow
with WebP, plus trimesh and networkx. No scan, photo, external data or Blender
installation is needed. The two extra targets are local studies of the fold.
"""

import io
import json
import struct
import sys
from pathlib import Path

import meshoptimizer as mo
import numpy as np
from PIL import Image

from budget import sizes
from finish import paint, pigment
from patterns import STYLES
from poses import ease, fold
from shell import Shell

HERE = Path(__file__).resolve().parent
MODELS = HERE / "models"
SOURCE = HERE.parents[2] / "src"
sys.path.insert(0, str(HERE.parent))
from glb import Writer  # noqa: E402

# equipment.Hand and rig.ts use this same rest frame and joint order.
rest = json.loads((SOURCE / "motion/skeletonRest.json").read_text())
rig = json.loads((SOURCE / "renderer/characters/rig.json").read_text())
BONES = list(rest["bones"]) + [h["name"] for h in rig["helpers"]]
hand = rest["hands"]["hand_l"]
direction, palm = hand["direction"], hand["palm"]
AXES = np.array([np.cross(direction, palm), direction, palm])
WRIST = np.array(rest["bones"]["hand_l"]["position"])


def weights(points, field):
    """Follow scans.glove for the fingered patterns and mitt.mitt for the solid pads."""
    x, y = points[:, :2].T
    if field:
        finger = 0.5 * ease((y - 0.085) / 0.065) * ease((x + 0.075) / 0.04)
        thumb = 0.5 * ease((-x - 0.045) / 0.04) * ease((y - 0.04) / 0.08)
    else:
        finger = 0.4 * ease((y - 0.10) / 0.08) * ease((x + 0.05) / 0.05)
        thumb = 0.4 * ease((-x - 0.06) / 0.04) * ease((y - 0.05) / 0.07)
    return np.column_stack([1 - finger - thumb, finger, thumb, np.zeros(len(x))])


def atlas(pattern, mesh):
    # One primitive. Split draw vertices only at UV chart boundaries.
    parts = mesh.face_attributes["part"]
    chart = np.select(
        [parts == "back", parts == "lace", parts == "binding", np.isin(parts, ["eye", "strap", "lining"])],
        [1, 2, 3, 4],
        0,
    )
    chart[(parts == "web") & (mesh.face_normals[:, 2] < 0)] = 1
    keys, faces = np.unique(mesh.faces * 5 + chart[:, None], return_inverse=True)
    ids, tile = np.divmod(keys, 5)
    size, strip = 240, 24
    image = np.empty((size + strip, 2 * size, 3), np.uint8)
    for j in range(2):
        image[:size, j * size : (j + 1) * size] = paint(pattern, bool(j), size)
    uv = mesh.vertex_attributes["uv"][ids]
    uv[:, 0] = (uv[:, 0] + tile) * 0.5
    uv[:, 1] *= size / (size + strip)
    colors = [pigment(pattern.cord), pigment(pattern.hide) * 0.75, pigment(pattern.hide) * 0.42]
    for j, rgb in enumerate(colors):
        third = 2 * size // 3
        image[size:, j * third : (j + 1) * third] = np.round(rgb * 255)
        uv[tile == j + 2] = [(j + 0.5) / 3, 1 - strip / 2 / (size + strip)]
    data = io.BytesIO()
    Image.fromarray(image).save(data, "WEBP", quality=67, method=5)
    indices = np.empty(faces.size, dtype=np.uint32)
    mo.optimize_vertex_cache(indices, faces.ravel())
    # Order attributes by first use for delta encoding.
    _, first, inv = np.unique(indices, return_index=True, return_inverse=True)
    order = first.argsort()
    return ids[order], order.argsort()[inv].reshape(-1, 3), uv[order], data.getvalue()


def add_swatch(path, data):
    """The game's writer normally shares a uniform atlas. Pack this study's own swatch."""
    original = path.read_bytes()
    end = 20 + struct.unpack_from("<I", original, 12)[0]
    doc = json.loads(original[20:end])
    body = original[end + 8 :]
    view = {"buffer": 0, "byteOffset": len(body), "byteLength": len(data)}
    body += data
    doc["buffers"][0]["byteLength"] = len(body)
    doc["images"] = [{"mimeType": "image/webp", "bufferView": len(doc["bufferViews"])}]
    doc["bufferViews"].append(view)
    for key in ("extensionsUsed", "extensionsRequired"):
        doc[key].append("EXT_texture_webp")
    doc["textures"] = [{"extensions": {"EXT_texture_webp": {"source": 0}}}]
    doc["materials"] = [
        {"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 0.78}}
    ]
    doc["meshes"][0]["primitives"][0]["material"] = 0
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    body += b"\0" * (-len(body) % 4)
    path.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(body), len(header), b"JSON")
        + header
        + struct.pack("<I4s", len(body), b"BIN\0")
        + body
    )


def build(pattern, path):
    mesh = Shell(pattern).mesh()
    ids, faces, uv, swatch = atlas(pattern, mesh)
    points = mesh.vertices[ids]
    joints = np.tile([BONES.index(name) for name in ("hand_l", "fingers_l", "thumb_l")] + [0], (len(ids), 1))

    def quantize(v):
        return np.rint((WRIST + v @ AXES) * 32767 / 2) * 2 / 32767

    bind = quantize(points)
    targets = np.stack([quantize(fold(points, a)) - bind for a in (0.5, 1.0)], axis=1)
    writer = Writer("GPL-3.0, original procedural leather")
    # Keep signed short normals like the equipment writer. Eight significant bits
    # are enough for the brushed surface and avoid noisy deltas in meshopt.
    normals = np.rint((mesh.vertex_normals[ids] @ AXES) * 127) * (256 / 32767)
    writer.mesh(
        pattern.role,
        faces,
        bind,
        normals,
        uv,
        joints,
        weights(points, pattern.field),
        np.full(len(ids), rig["zones"].index("glove")),
        targets,
        ["studyHalf", "studyShut"],
    )
    writer.save(path)
    add_swatch(path, swatch)


if __name__ == "__main__":
    MODELS.mkdir(exist_ok=True)
    for pattern in STYLES:
        path = MODELS / (pattern.style + ".glb")
        build(pattern, path)
        _, triangles, payload = next(sizes(path))
        print(path.name, triangles, "triangles,", payload, "packed mesh bytes,", path.stat().st_size, "total")
