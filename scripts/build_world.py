"""Emit the streamed web edition, portable medium HTML and offline high-detail directory."""
from base64 import b64encode
import hashlib
import html
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import zlib

ROOT = Path(__file__).resolve().parents[1]
WORLD = ROOT / "src/world"
GAME = ROOT / "src/game"
FRONTEND = ROOT / "frontend"
BUNDLE = FRONTEND / "out"
BUILD = 5001
ONLINE_LIMIT = 100_000_000
MODEL_LIMIT = 768_000_000


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sources(high=False):
    yield "runtime", BUNDLE / "world.zlib"
    if high:
        textures = BUNDLE / "surfaces"
        for name in json.loads((textures / "files.json").read_bytes()):
            yield "hd-" + Path(name).stem, textures / name
    yield "thread", GAME / "assets/images/imgthread.png"
    yield "print", GAME / "assets/images/imgschoolprint.png"
    yield "land", GAME / "assets/images/land.webp"
    yield "surround", GAME / "assets/images/imgsurround.png"
    yield "orbiter", GAME / "assets/images/imgOrbiter.jpg"
    yield "orbiterLights", GAME / "assets/images/imgLights.jpg"
    yield "hull", GAME / "assets/images/hull.webp"
    yield "hullA", GAME / "assets/data/hullA.zlib"
    for group, items in (("car", (9, 10, 1)), ("card", range(9)), ("cardwing", range(9))):
        for index, number in enumerate(items):
            yield f"{group}{index}", GAME / f"assets/images/img{group}{number}.webp"
    for name in ("avenue", "resort", "downtown", "mixc"):
        yield name + "Print", GAME / f"assets/images/img{name}Print.png"
    light_bytes = 0
    for ref in json.loads((WORLD / "models.json").read_bytes())["models"]:
        model = WORLD / "assets" / Path(ref["path"]).name
        data = model.read_bytes()
        light_bytes += len(data)
        if len(data) > 768_000 or light_bytes > 10_000_000:
            raise ValueError(f"Lightweight campus budget exceeded at {model.name}")
        if digest(data) != ref["sha256"]:
            raise ValueError(f"Invalid campus snapshot: {model.name}")
        zone = model.stem.removeprefix("guiyang-")
        yield "base" if zone == "yizhong" else zone, model
    layers = json.loads((WORLD / "layers.json").read_bytes())
    shade = WORLD / "assets/shade.zlib"
    if digest(shade.read_bytes()) != layers["shade"]["sha256"]:
        raise ValueError("Invalid terrain map")
    yield "shade", shade
    for ref in layers["models"]:
        detailed = ref["path"].startswith("high/")
        if detailed and not high:
            continue
        model = WORLD / "assets" / ref["path"]
        if digest(model.read_bytes()) != ref["sha256"]:
            raise ValueError(f"Invalid campus layer: {model.name}")
        yield ("hd-" if detailed else "") + model.stem, model
    for name in ("swind", "slakeNight", "syard", "sengine", "shall", "sturbines",
                 "swaterfront", "srainfall", "styres", "ssplash", "sdoor", "sswish", "sbot",
                 "scat", "spiano", "smeal", "sbell", "smark",
                 "sopenCar", "scloseCar", "signite", "sgrass0", "sgrass1", "sgrass2", "sgrass3",
                 "sstone0", "sstone1", "sstone2", "sstone3"):
        yield name, GAME / f"assets/audio/{name}.mp3"


def notices():
    deps = FRONTEND / "node_modules"
    texts = [WORLD / "CAMPUS-LICENSE", deps / "three/LICENSE",
             deps / "@dimforge/rapier3d-compat/LICENSE", deps / "meshoptimizer/LICENSE.md"]
    return b"<pre hidden id=licenses>" + html.escape(
        "\n\n".join(f"{p.parent.name}\n{p.read_text('utf-8')}" for p in texts)
    ).encode() + b"</pre>"


def transport(path):
    data = path.read_bytes()
    # Preserve shared tour URLs and bytes. Other GLBs have repetitive
    # streams even after Meshopt, especially room and district meshes.
    if path.suffix == ".glb" and path.parent != WORLD / "assets":
        packed = zlib.compress(data, 6)
        if len(packed) + 32 < len(data):
            return packed, ".glz"
    return data, path.suffix


def embed(key, data, suffix):
    # Only plain GLBs may need additional single-file compression. The
    # manifest still describes the same payload as the web edition.
    marker = b""
    if suffix == ".glb":
        compressed = zlib.compress(data, 6)
        if len(compressed) + 32 < len(data):
            data = compressed
            marker = b' data-compression="deflate"'
    return (b'<script type="application/octet-stream" id="asset-' + key.encode() +
            b'"' + marker + b'>' + b64encode(data) + b'</script>')


def emit(site, high):
    assets = site / "assets"
    assets.mkdir(parents=True, exist_ok=True)
    files = {}
    embedded = []
    for key, path in sources(high):
        data, suffix = transport(path)
        sha = digest(data)
        if key in files or not data or data.startswith(b"version https://git-lfs."):
            raise ValueError(f"Missing or duplicated asset: {path.name}")
        name = f"{path.stem}.{sha[:20]}{suffix}"
        if high:
            # A neighbouring data script works on file: without a server,
            # CORS exceptions, folder permissions or external dependencies.
            name += ".js"
            content = (b'document.currentScript.dispatchEvent(new CustomEvent("chunk",{detail:"'
                       + b64encode(data) + b'"}));')
        else:
            content = data
            embedded.append(embed(key, data, suffix))
        files[key] = {"path": "assets/" + name, "bytes": len(data), "sha256": sha}
        (assets / name).write_bytes(content)
    current = {site / f["path"] for f in files.values()}
    for old in assets.iterdir():
        if old.is_file() and old not in current:
            old.unlink()
    return files, embedded


def total_bytes(site):
    return sum(f.stat().st_size for f in site.rglob("*") if f.is_file())


def package():
    dist = ROOT / "dist"
    desktop = dist / "desktop"
    with ZipFile(dist / "gyyz-high.zip", "w", compression=ZIP_DEFLATED, compresslevel=6) as archive:
        for file in sorted(desktop.rglob("*")):
            if file.is_file():
                archive.write(file, Path("gyyz-high") / file.relative_to(desktop))


def build(shell, css, stops):
    dist = ROOT / "dist"
    site = dist / "online"
    desktop = dist / "desktop"
    files, embedded = emit(site, False)
    detailed, _ = emit(desktop, True)
    landmarks = json.loads((WORLD / "landmarks.json").read_bytes())["landmarks"]
    zones = {s["id"]: s["zone"] for s in landmarks}
    initial = {"default": "plaza", **{s["id"]: zones[s["id"]] for s in stops}}
    def payload(edition):
        manifest = {"edition": edition, "assets": detailed if edition == "desktop" else files,
                    "landmarks": landmarks, "stops": stops, "initial": initial}
        if edition == "web":
            # Only the compressed asset ships. The decoded script lives in Cache Storage.
            script = (BUNDLE / "world.js").read_bytes()
            sha = digest(script)
            manifest["runtimeScript"] = {"path": f"assets/world.{sha[:20]}.js",
                                         "bytes": len(script), "sha256": sha}
        description = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
        return b'<script id="catalog" type="application/json">' + description.encode() + b"</script>" + notices()

    template = (GAME / "index.html").read_bytes()
    template = template.replace(b'content="4210"', f'content="{BUILD}"'.encode())
    template = template.replace("离线 3D 游戏。".encode(), "三维校园漫游。".encode())
    template = template.replace(b"{{SHELL}}", shell)
    css += b"\n".join(p.read_bytes() for p in sorted(WORLD.glob("*.css")))
    template = template.replace(b"{{CSS}}", css).replace(b"{{JS}}", (BUNDLE / "boot.js").read_bytes())
    online = template.replace(b"{{ASSETS}}", payload("web"))
    (site / "index.html").write_bytes(online)
    (desktop / "index.html").write_bytes(template.replace(b"{{ASSETS}}", payload("desktop")))
    offline = template.replace(b"{{ASSETS}}", payload("single") + b"\n".join(embedded))
    (dist / "offline.html").write_bytes(offline)
    support = {"version": 2, "landmarks": [s["id"] for s in stops],
               "bytes": len(online), "sha256": digest(online),
               "startupBytes": {stop: len(online) + sum(files[k]["bytes"] for k in
                                 ("runtime", "base", zone)) for stop, zone in initial.items()}}
    (site / "game-support.json").write_text(json.dumps(support, indent=2) + "\n", "utf-8")
    # Include each actual model, texture and collision mesh, once per physical file.
    # Exclude UI previews, map, transport encoding and the future Electron runtime.
    model_bytes = sum(v["bytes"] for key, v in detailed.items() if
                      v["path"].endswith((".glb.js", ".glz.js", ".surf.js")) or key in ("land", "shade", "orbiter", "orbiterLights", "hull", "hullA", "thread") or key.lower().endswith("print"))
    sizes = {"web": total_bytes(site), "singleHtml": len(offline), "highModels": model_bytes,
             "highDirectory": total_bytes(desktop)}
    for name, limit in [("web", ONLINE_LIMIT), ("singleHtml", ONLINE_LIMIT),
                        ("highModels", MODEL_LIMIT), ("highDirectory", MODEL_LIMIT)]:
        if sizes[name] > limit:
            raise ValueError(f"{name} exceeds budget: {sizes[name]:,} > {limit:,}")
    (dist / "budgets.json").write_text(json.dumps(sizes, indent=2) + "\n")
    print(f"Build {BUILD}  {len(files)} assets  {sizes}  {support['startupBytes']}")


if __name__ == "__main__":
    from verify_world import check_archive
    package()
    check_archive()
    print("Verified dist/gyyz-high.zip")
