"""Read back the actual game and candidate meshes, including EXT_meshopt data."""

import json
import struct

import meshoptimizer as mo

from build_mitts import AXES, WRIST


def read(path, name):
    blob = path.read_bytes()
    end = 20 + struct.unpack_from("<I", blob, 12)[0]
    doc = json.loads(blob[20:end])

    def data(v):
        offset = end + 8 + v.get("byteOffset", 0)
        return blob[offset : offset + v["byteLength"]]

    def access(at):
        a = doc["accessors"][at]
        v = doc["bufferViews"][a["bufferView"]]["extensions"]["EXT_meshopt_compression"]
        raw = data(v)
        if v["mode"] == "TRIANGLES":
            return mo.decode_index_buffer(v["count"], 4, raw).reshape(-1, 3)
        dtype = {5122: "i2", 5123: "u2", 5121: "u1"}[a["componentType"]]
        x = mo.decode_vertex_buffer(v["count"], v["byteStride"], raw).view(dtype).reshape(v["count"], -1)
        return x[:, : int(a["type"][-1]) if a["type"] != "SCALAR" else 1]

    m = next(m for m in doc["meshes"] if m["name"] == name)
    (p,) = m["primitives"]
    attributes = {k: access(v) for k, v in p["attributes"].items()}
    poses = {
        key: access(target["POSITION"])
        for key, target in zip(m["extras"]["targetNames"], p.get("targets", []), strict=True)
    }
    tex = data(doc["bufferViews"][doc["images"][0]["bufferView"]]) if doc.get("images") else None
    return attributes, access(p["indices"]), poses, tex


def local(coords):
    return (coords.astype(float) * 2 / 32767 - WRIST) @ AXES.T
