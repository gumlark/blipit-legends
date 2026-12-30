"""Count the triangles and compressed bytes of one mitt, excluding shared GLB overhead."""

import json
import struct
from pathlib import Path

EQUIPMENT = Path(__file__).resolve().parents[3] / "public/broadcast/characters"


def sizes(path):
    data = path.read_bytes()
    magic, version, length, size, kind = struct.unpack_from("<4sIII4s", data)
    if (magic, version, length, kind) != (b"glTF", 2, len(data), b"JSON"):
        raise ValueError(f"Expected a binary glTF 2.0 model in {path}")
    scene = json.loads(data[20 : 20 + size])
    accessors = scene["accessors"]
    for mesh in scene["meshes"]:
        triangles = 0
        views = set()
        for part in mesh["primitives"]:
            triangles += accessors[part["indices"]]["count"] // 3
            indices = [part["indices"], *part["attributes"].values()]
            for target in part.get("targets", []):
                indices.extend(target.values())
            views.update(accessors[i]["bufferView"] for i in indices)
        payload = 0
        for index in views:
            view = scene["bufferViews"][index]
            payload += view.get("extensions", {}).get("EXT_meshopt_compression", view)["byteLength"]
        yield mesh["name"], triangles, payload


if __name__ == "__main__":
    for level in ("near", "mid", "far"):
        for name, triangles, payload in sizes(EQUIPMENT / f"equipment-{level}.glb"):
            if name in ("mitt", "first", "glove"):
                print(level, name, triangles, "triangles,", payload, "bytes")
