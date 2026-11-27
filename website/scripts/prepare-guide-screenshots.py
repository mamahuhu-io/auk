"""Regenerate public guide WebPs from safe, already-cropped PNG sources.

Optional authoring tool: requires Pillow, never runs during website builds.
Raw full-window captures must remain outside the repository.
"""
from pathlib import Path
import json
from PIL import Image

root = Path(__file__).resolve().parents[1]
source = root / "src/assets/screenshots/guides"
destination = root / "public/assets/screenshots/guides"
destination.mkdir(parents=True, exist_ok=True)
for entry in json.loads((source / "manifest.json").read_text()):
    image = Image.open(source / f'{entry["name"]}.png').convert("RGB")
    assert image.size == (entry["width"], entry["height"])
    image.save(destination / f'{entry["name"]}.webp', quality=88, method=6)
