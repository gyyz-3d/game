"""Import two explicit asset exports. Regular game builds use only the snapshot."""
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

TARGET = Path(__file__).resolve().parents[1] / "src/world"
ASSETS = TARGET / "assets"


def layer_path(name: str) -> Path:
    if not re.fullmatch(r"(?:medium|high|district)/[A-Za-z0-9_-]+\.glb", name):
        raise ValueError(f"Unknown game model path: {name}")
    return Path(name)


def sync(source: Path, extra: Path) -> None:
    site = source.resolve() / "frontend"

    def export(*args):
        return subprocess.check_output(
            ["deno", "run", "--allow-read", "scripts/export-world.mjs", *args], cwd=site
        )

    catalog = export()
    models = export("--models")
    layers = (extra / "layers.json").read_bytes()
    additions = json.loads(layers)
    if additions["version"] != 1:
        raise ValueError("Unsupported layer format")

    # Check the entire transfer before replacing any files in this checkout.
    files = {Path("shade.zlib"): (extra / "shade.zlib", additions["shade"])}
    for entry in json.loads(models)["models"]:
        path = site / "public" / entry["path"].lstrip("/")
        files[Path(path.name)] = path, entry
    for entry in additions["models"]:
        path = layer_path(entry["path"])
        files[path] = extra / path, entry
    for path, entry in files.values():
        data = path.read_bytes()
        if len(data) != entry["bytes"] or sha256(data).hexdigest() != entry["sha256"]:
            raise ValueError(f"Source changed during export: {path}")

    previous = TARGET / "layers.json"
    if previous.exists():
        for old in json.loads(previous.read_bytes())["models"]:
            path = layer_path(old["path"])
            if path not in files:
                (ASSETS / path).unlink(missing_ok=True)
    for name, (path, _) in files.items():
        dest = ASSETS / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, dest)
    shutil.copyfile(source / "LICENSE", TARGET / "CAMPUS-LICENSE")
    (TARGET / "models.json").write_bytes(models)
    (TARGET / "landmarks.json").write_bytes(catalog)
    previous.write_bytes(layers)
    print(f"Imported {len(files)} assets and {len(json.loads(catalog)['landmarks'])} landmarks")


if __name__ == "__main__":
    sync(Path(sys.argv[1]), Path(sys.argv[2]))
