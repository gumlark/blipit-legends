"""Build all three sets from the scene3d directory. See README.md. GPL-3.0-only."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import cloth
import eyewear

if __name__ == "__main__":
    eyewear.build()
    cloth.build()
