"""Write the small list of the starter, `starter.json`, from the full `manifest.json`.

A device keeps it together with the common lines, so a game can begin offline before the full list
is there. The full list stays complete: older versions of the game delete what it does not name.
Run it after joining branches that both added recordings. `import_reviewed.py` does it by itself.
"""
import json
from pathlib import Path


def starter_of(manifest):
    names = set(manifest["names"])
    return {"styles": manifest["styles"],
            "clips": {who: {key: stem for key, stem in calls.items() if stem not in names}
                      for who, calls in manifest["clips"].items()}}


def dump(manifest):
    return json.dumps(manifest, indent=0, sort_keys=True).encode()


if __name__ == "__main__":
    booth = Path(__file__).resolve().parents[4] / "public/broadcast/booth"
    payload = dump(starter_of(json.loads((booth / "manifest.json").read_bytes())))
    (booth / "starter.json").write_bytes(payload)
    print(f"{len(payload)} bytes")
