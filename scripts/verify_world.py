"""Check all three world editions against the game's own asset snapshot."""
from base64 import b64decode
from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import ZipFile
import zlib

ROOT = Path(__file__).resolve().parents[1]
WORLD = ROOT / "src/world"
DIST = ROOT / "dist"
WEB = DIST / "online"
DESKTOP = DIST / "desktop"
CATALOG = re.compile(rb'<script id="catalog" type="application/json">([^<]+)</script>')
EMBED = re.compile(
    rb'<script type="application/octet-stream" id="asset-([^"]+)"( data-compression="deflate")?>([^<]+)</script>'
    rb'(?:\n(?=<script type="application/octet-stream"))?'
)
CHUNK = b'document.currentScript.dispatchEvent(new CustomEvent("chunk",{detail:"'
END = b'"}));'


def read_json(path):
    return json.loads(path.read_bytes())


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check_runtime(data):
    # The new JS runtime includes Rapier's own WASM. Exclude only the retired
    # engine and references to another full game document.
    for token in (b"bin-engine", b"engine.wasm", b"offline.html", b"index.html"):
        require(token not in data, f"Unexpected game dependency: {token!r}")


def check_blob(key, ref, data):
    require(len(data) == ref["bytes"] and sha256(data).hexdigest() == ref["sha256"],
            f"Asset length or SHA-256 mismatch: {key}")
    if key == "runtime":
        script = zlib.decompress(data)
        require(script == (ROOT / "frontend/out/world.js").read_bytes(), "Wrong runtime after inflation")
        check_runtime(script)
    if ref["path"].endswith(".surf.js"):
        pixels = zlib.decompress(data)
        if key == "hd-material-worker":
            require(0 < len(pixels) <= 32768, "Unexpected material worker size")
            check_runtime(pixels)
            return
        expected = {"probe": 4 * 512**2 * 4, "court": 256**2 * 128,
                    "lamps": 3072 * 2560 // 4}.get(key.split("-")[1], 2 * 1024**2)
        # A slab entirely away from windows can legitimately be dark.
        # Validate illumination over each full channel in check_models.
        require(len(pixels) == expected and (key.startswith("hd-ambient-") or any(pixels)),
                f"Damaged surface {key}")
    if key == "shade":
        require(len(zlib.decompress(data)) == 2048**2 + 1024**2, "Incorrect shade mask size")


def page(path, edition):
    html = path.read_bytes()
    catalog, = CATALOG.findall(html)
    manifest = json.loads(catalog)
    require(manifest.pop("edition") == edition, f"Wrong edition: {path}")
    if edition == "web":
        script = (ROOT / "frontend/out/world.js").read_bytes()
        sha = sha256(script).hexdigest()
        require(manifest.pop("runtimeScript") == {"path": f"assets/world.{sha[:20]}.js",
                "bytes": len(script), "sha256": sha}, "Invalid decoded runtime cache entry")
    assets = manifest.pop("assets")
    shell = html
    if edition == "single":
        remaining = assets.copy()

        def embedded(match):
            key = match[1].decode()
            data = b64decode(match[3], validate=True)
            if match[2]:
                data = zlib.decompress(data)
            check_blob(key, remaining.pop(key), data)
            return b""

        shell = EMBED.sub(embedded, shell)
        require(not remaining, f"Missing embedded assets: {list(remaining)}")
    return manifest, assets, CATALOG.sub(b"", shell)


def inventory(root):
    return {p.relative_to(root).as_posix(): p for p in root.rglob("*") if p.is_file()}


def check_files(root, assets):
    desktop = root == DESKTOP
    files = inventory(root)
    expected = {"index.html"} if desktop else {"index.html", "game-support.json"}
    paths = {ref["path"] for ref in assets.values()}
    require(len(paths) == len(assets) and files.keys() == expected | paths,
            f"Missing, duplicate or unlisted files in {root}")
    for key, ref in assets.items():
        filename = ref["path"]
        raw = filename.removesuffix(".js") if desktop else filename
        require(filename.startswith("assets/") and Path(raw).suffixes[-2] == "." + ref["sha256"][:20],
                f"Incorrect content-addressed path: {filename}")
        data = files[filename].read_bytes()
        if desktop:
            require(data.startswith(CHUNK) and data.endswith(END), f"Invalid data script: {key}")
            data = b64decode(data[len(CHUNK):-len(END)], validate=True)
        check_blob(key, ref, data)
    return sum(path.stat().st_size for path in files.values())


def check_models(web, desktop):
    # Derive keys from the snapshot, not from the builder's list of outputs.
    expected = {}
    for item in read_json(WORLD / "models.json")["models"]:
        stem = Path(item["path"]).stem.removeprefix("guiyang-")
        expected["base" if stem == "yizhong" else stem] = item
    sizes = [web[key]["bytes"] for key in expected]
    require(max(sizes) <= 768_000 and sum(sizes) <= 10_000_000,
            "Lightweight campus model budget exceeded")
    layers = read_json(WORLD / "layers.json")
    tiers = {"medium": set(), "high": set(), "district": set()}
    for item in layers["models"]:
        path = Path(item["path"])
        tier = path.parent.name
        tiers[tier].add(path.stem)
        expected[("hd-" if tier == "high" else "") + path.stem] = item
    require(tiers["medium"] and tiers["medium"] == tiers["high"] and tiers["district"],
            "Incomplete medium, high or street layers")
    textures = ROOT / "frontend/out/surfaces"
    surfaces = read_json(textures / "files.json")
    required = {"material-worker.surf", "interior-grain.surf"}
    for family, count in {"probe": 55, "court": 55, "lamps": 4}.items():
        required.update(f"{family}-{i}.surf" for i in range(count))
    room_parts = {"class": 8, "dorm": 2, "library": 2, "store": 2, "dining": 2,
                  "bridge": 4, "science": 4, "gym": 4, "concert": 4}
    required.update(f"ambient-{room}-{i}.surf" for room, parts in room_parts.items()
                    for i in range(4 * parts))
    require(set(surfaces) == required and len(surfaces) == len(required),
            "Unexpected or missing desktop surfaces")
    for room, parts in room_parts.items():
        for channel in range(4):
            require(any(any(zlib.decompress((textures / f"ambient-{room}-{channel * parts + i}.surf").read_bytes()))
                        for i in range(parts)), f"Empty lighting channel {channel} in {room}")
    for name in surfaces:
        path = Path(name)
        require(path.name == name and path.suffix == ".surf", "Bad surface key")
        data = (textures / name).read_bytes()
        key = "hd-" + path.stem
        digest = sha256(data).hexdigest()
        require(desktop[key] == {"path": f"assets/{path.stem}.{digest[:20]}.surf.js",
                                  "bytes": len(data), "sha256": digest},
                f"Surface differs from bake: {name}")
    require({key for key, v in desktop.items() if v["path"].endswith(".surf.js")} ==
            {"hd-" + Path(name).stem for name in surfaces}, "Extra surface")
    expected["shade"] = layers["shade"]
    alpha = (ROOT / "src/game/assets/data/hullA.zlib").read_bytes()
    expected["hullA"] = {"path": "hullA.zlib", "bytes": len(alpha), "sha256": sha256(alpha).hexdigest()}
    packable = tiers["district"] | tiers["medium"] | {"hd-" + stem for stem in tiers["high"]}
    for key, item in expected.items():
        source = Path(item["path"])
        digest = item["sha256"]
        ref = desktop[key]
        if ref["path"].endswith(".glz.js"):
            require(source.suffix == ".glb" and key in packable, f"Unexpected packed model: {key}")
            packed = (DESKTOP / ref["path"]).read_bytes()
            raw = zlib.decompress(b64decode(packed[len(CHUNK):-len(END)], validate=True))
            require(len(raw) == item["bytes"] and sha256(raw).hexdigest() == digest
                    and len(raw) > ref["bytes"] + 32
                    and ref["path"] == f"assets/{source.stem}.{ref['sha256'][:20]}.glz.js",
                    f"Packed model does not match snapshot: {key}")
            continue
        filename = f"assets/{source.stem}.{digest[:20]}{source.suffix}.js"
        require(desktop[key] == {"path": filename, "bytes": item["bytes"], "sha256": digest},
                f"Model does not match snapshot: {key}")
    require({k for k, v in desktop.items() if k != "runtime" and v["path"].endswith((".glb.js", ".glz.js", ".zlib.js"))}
            == expected.keys(), "Unlisted model or binary layer")
    common = {k: {**v, "path": v["path"].removesuffix(".js")}
              for k, v in desktop.items() if not k.startswith("hd-")}
    require(common == web, "Web edition must contain the common medium assets only")
    require(len({v["sha256"] for v in web.values()}) == len(web), "Repeated web payload")
    require(web["runtime"]["path"].endswith(".zlib") and
            not any(v["path"].endswith(".js") for v in web.values()),
            "Expected a compressed runtime and no standalone scripts")


def check_archive():
    path = DIST / "gyyz-high.zip"
    files = inventory(DESKTOP)
    with ZipFile(path) as archive:
        require(sorted(archive.namelist()) == sorted("gyyz-high/" + name for name in files),
                "Archive file list differs from desktop")
        for name, file in files.items():
            require(archive.read("gyyz-high/" + name) == file.read_bytes(),
                    f"Archive differs from desktop: {name}")


def check():
    online = WEB / "index.html"
    single = DIST / "offline.html"
    manifest, web, shell = page(online, "web")
    require(page(single, "single") == (manifest, web, shell), "Single HTML differs from web")
    details, desktop, offline_shell = page(DESKTOP / "index.html", "desktop")
    require(offline_shell == shell and details == manifest, "Desktop shell or landmarks differ")
    check_runtime(shell)
    require(b'application/octet-stream' not in shell and b'<script src=' not in shell and
            shell.rstrip().endswith(b"</html>"), "Unexpected embedded data or incomplete shell")
    check_models(web, desktop)
    landmarks = read_json(WORLD / "landmarks.json")["landmarks"]
    stops = read_json(ROOT / "src/game/tour-v1.json")["landmarks"]
    ids = [stop["id"] for stop in stops]
    zones = {place["id"]: place["zone"] for place in landmarks}
    initial = {"default": "plaza", **{key: zones[key] for key in ids}}
    require(manifest == {"landmarks": landmarks, "stops": stops, "initial": initial}
            and set(zones.values()) <= web.keys(), "Inconsistent landmark or startup zones")
    data = online.read_bytes()
    startup = {key: len(data) + sum(web[k]["bytes"] for k in ("runtime", "base", zone))
               for key, zone in initial.items()}
    require(read_json(WEB / "game-support.json") == {
        "version": 2, "landmarks": ids, "bytes": len(data), "sha256": sha256(data).hexdigest(),
        "startupBytes": startup,
    }, "Incorrect game-support v2 or startup budget")
    models = sum(ref["bytes"] for key, ref in desktop.items()
                 if ref["path"].endswith((".glb.js", ".glz.js", ".surf.js")) or key in ("land", "shade", "orbiter", "orbiterLights", "hull", "hullA", "thread")
                 or key.lower().endswith("print"))
    sizes = {"web": check_files(WEB, web), "singleHtml": single.stat().st_size,
             "highModels": models, "highDirectory": check_files(DESKTOP, desktop)}
    require(read_json(DIST / "budgets.json") == sizes, "Artifact sizes differ from budgets.json")
    require(max(sizes["web"], sizes["singleHtml"]) <= 100_000_000 and
            models <= sizes["highDirectory"] <= 768_000_000, "Asset budget exceeded")
    print(f"Verified web, single HTML and desktop: {len(web)} common assets, "
          f"{len(desktop) - len(web)} high-detail layers, {len(landmarks)} landmarks")


if __name__ == "__main__":
    check()
