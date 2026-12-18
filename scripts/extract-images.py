"""Extract the character art bundled in the v1.0 requirements PDF.

Usage: python3 -I scripts/extract-images.py <requirements.pdf> <out-dir>

Writes portrait-<id>.webp (560x1277), face-<id>.webp (192x192) and the two
character sheets chars-a.webp / chars-b.webp. Requires poppler's pdfimages
and Pillow.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

IDS = ["hayato", "mio", "shota", "tachibana", "hikari", "weiss"]
FACE_BOX = (40, 180, 520, 660)
FACE_SIZE = (192, 192)


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    pdf, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["pdfimages", "-all", str(pdf), str(Path(tmp) / "x")], check=True)
        src = Path(tmp)
        for i, cid in enumerate(IDS, start=1):
            im = Image.open(src / f"x-{i:03d}.jpg").convert("RGB")
            im.save(out / f"portrait-{cid}.webp", "WEBP", quality=85)
            im.crop(FACE_BOX).resize(FACE_SIZE, Image.LANCZOS).save(
                out / f"face-{cid}.webp", "WEBP", quality=88)
        Image.open(src / "x-000.png").convert("RGB").save(out / "chars-a.webp", "WEBP", quality=85)
        Image.open(src / "x-008.jpg").convert("RGB").save(out / "chars-b.webp", "WEBP", quality=85)
    for f in sorted(out.glob("*.webp")):
        print(f.name, Image.open(f).size, f.stat().st_size)
    return 0


if __name__ == "__main__":
    sys.exit(main())
