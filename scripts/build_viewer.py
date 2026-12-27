"""Pack the standalone GLB viewer."""
from base64 import b64encode
import gzip
import struct

from build_game import ROOT, inject

SRC = ROOT / "src/viewer"
MODEL = SRC / "assets/campus.glb.gz"
OUTPUT = ROOT / "dist/model/index.html"


def validate(data):
    if data[:12] != struct.pack("<4sII", b"glTF", 2, len(data)):
        raise ValueError("Expected a complete GLB 2.0 file")
    return data


def build():
    packed = MODEL.read_bytes()
    validate(gzip.decompress(packed))
    html = (SRC / "index.html").read_bytes()
    css = (SRC / "style.css").read_bytes()
    # The original bundle shares a closure across these two fragments.
    js = (SRC / "js/vendor.js").read_bytes() + (SRC / "js/main.js").read_bytes()
    if b"</script" in js.lower() or b"</style" in css.lower():
        raise ValueError("Unexpected inline closing tag")
    html = inject(html, b"{{CSS}}", css)
    html = inject(html, b"{{JS}}", js)
    html = inject(html, b"{{MODEL}}", b64encode(packed))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(html)
    print(OUTPUT)


if __name__ == "__main__":
    build()
