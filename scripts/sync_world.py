"""Refresh the game snapshot from an explicitly supplied tour checkout."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import sys

TARGET = Path(__file__).resolve().parents[1] / "src/world"


def sync(source: Path) -> None:
    site = source.resolve() / "frontend"

    def export(*args):
        return subprocess.check_output(
            ["deno", "run", "--allow-read", "scripts/export-world.mjs", *args], cwd=site
        )

    catalog = export()
    models = export("--models")
    files = []
    for model in json.loads(models)["models"]:
        path = site / "public" / model["path"].lstrip("/")
        if sha256(path.read_bytes()).hexdigest() != model["sha256"]:
            raise ValueError(f"Source changed during export: {path.name}")
        files.append(path)
    (TARGET / "assets").mkdir(parents=True, exist_ok=True)
    for path in files:
        shutil.copyfile(path, TARGET / "assets" / path.name)
    shutil.copyfile(source / "LICENSE", TARGET / "CAMPUS-LICENSE")
    (TARGET / "models.json").write_bytes(models)
    (TARGET / "landmarks.json").write_bytes(catalog)
    print(f"Imported {len(files)} models and {len(json.loads(catalog)['landmarks'])} landmarks")


if __name__ == "__main__":
    sync(Path(sys.argv[1]))
