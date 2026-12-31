"""Models the batting helmet again inside people-*.glb and leaves everybody and everything else as it is.

Run: python rebuild_helmet.py, then python -m hockey.build_classic, whose helmet has the same dome.
Needs numpy, scipy, scikit-image, matplotlib, meshoptimizer and fast-simplification, but no Blender.
"""

import copy
import json
import struct
import sys
from pathlib import Path

import numpy as np
from glb import Writer
from helmet import helmet
from hockey.gear import ASSETS, LEVELS, REST
from lod import JOINTS, ordered, simplify
from rig import top_four

# The simplifier looks at the joints that bend, which hold no part of a helmet.
NAMES = [*json.loads(REST.read_text())["bones"], *(f"{joint}_{side}" for joint in JOINTS for side in "lr")]


def carry(v):
    weights = np.zeros((len(v), len(NAMES)))
    weights[:, NAMES.index("head")] = 1
    return weights, np.zeros((len(v), 0, 3))


def copied(writer, document, body, mesh):
    """The mesh in its compressed form, bit for bit."""
    mesh = copy.deepcopy(mesh)

    def accessor(number):
        entry = dict(document["accessors"][number])
        view = document["bufferViews"][entry["bufferView"]]
        packed = view["extensions"]["EXT_meshopt_compression"]
        data = body[packed["byteOffset"] :][: packed["byteLength"]]
        entry["bufferView"] = writer._view(data, packed["count"], packed["byteStride"], packed["mode"])
        writer.accessors.append(entry)
        return len(writer.accessors) - 1

    for primitive in mesh["primitives"]:
        for attributes in [primitive["attributes"], *primitive.get("targets", [])]:
            for name in attributes:
                attributes[name] = accessor(attributes[name])
        primitive["indices"] = accessor(primitive["indices"])
    writer.meshes.append(mesh)


def rebuild(level, part, out):
    data = (ASSETS / f"people-{level}.glb").read_bytes()
    size = struct.unpack("<I", data[12:16])[0]
    document, body = json.loads(data[20 : 20 + size]), data[28 + size :]
    writer = Writer(document["asset"]["copyright"])
    for node, mesh in zip(document["nodes"], document["meshes"], strict=True):
        if mesh["name"] != "helmet":
            copied(writer, document, body, mesh)
            writer.nodes.append({**node, "mesh": len(writer.meshes) - 1})
            continue
        target = document["accessors"][mesh["primitives"][0]["indices"]]["count"] // 3
        keep, f = ordered(simplify(part, target, part.w, NAMES), len(part.v))
        writer.mesh("helmet", f, part.v[keep], part.n[keep], part.uv[keep], *top_four(part.w[keep]), part.z[keep], part.m[keep], [])
        print(level, "helmet", target, len(f))
    print(writer.save(out / f"people-{level}.glb"), "bytes, before", len(data))


if __name__ == "__main__":
    shape = helmet(carry)
    shape.uv = np.zeros((len(shape.v), 2))
    for each in LEVELS:
        rebuild(each, shape, Path(sys.argv[1]) if len(sys.argv) > 1 else ASSETS)
