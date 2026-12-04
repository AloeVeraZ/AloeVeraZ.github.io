"""Build versioned viewer assets from checksum-pinned private CAD (see CAD-IMPORT.md)."""
import argparse
import hashlib
import json
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def document(path):
    with path.open("rb") as stream:
        magic, version, total, length, kind = struct.unpack("<4s4I", stream.read(20))
        if magic != b"glTF" or version != 2 or total != path.stat().st_size or kind != 0x4E4F534A:
            raise ValueError(f"Invalid GLB: {path}")
        return json.loads(stream.read(length))


def verified(root, revision, item):
    path = root / item["project"] / revision / item["name"]
    if digest(path) != item["sha256"]:
        raise ValueError(f"Source checksum mismatch: {path}")
    return path


def build(options, revision, name, item):
    source = verified(options.intake, revision, item)
    out = options.output / revision / name
    if out.exists():
        record = json.loads((out / "asset.json").read_text())
        if record["sourceSHA256"] != item["sha256"] or any(digest(out / k) != v for k, v in record["files"].items()):
            raise ValueError(f"Revision already exists with different content: {out}")
        if "joints" in item and json.loads((out / "joints.json").read_text()) != item["joints"]:
            raise ValueError(f"Pivot map changed within revision: {name}")
        print("Verified prior import", name, flush=True)
        return
    scratch = options.intake / "build" / revision / name / item["sha256"]
    scratch.mkdir(parents=True, exist_ok=True)
    if item.get("member"):
        member = item["member"]
        local = scratch / Path(member).name
        with zipfile.ZipFile(source) as archive, archive.open(member) as src, local.open("wb") as dst:
            shutil.copyfileobj(src, dst)
    else:
        local = source
    if local.suffix.lower() == ".step":
        raw = scratch / "assembly.glb"
        if not raw.exists():
            temp = scratch / "mesh.partial.glb"
            subprocess.run([sys.executable, str(ROOT / "tools/step-to-glb.py"), str(local), str(temp)], check=True)
            document(temp)
            temp.replace(raw)
    else:
        raw = local
    original = document(raw)
    names = sorted({n["name"] for n in original["nodes"] if n.get("name")})
    if not names or not original["meshes"]:
        raise ValueError(f"No named CAD geometry: {raw}")
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as folder:
        target = Path(folder) / name
        target.mkdir()
        for file, ratio, error in [("assembly.glb", "0.48", "0.003"), ("light.glb", "0.12", "0.012")]:
            args = ["node", str(options.pack), "-i", str(raw), "-o", str(target / file),
                    "-kn", "-km", "-cc", "-ce", "ext", "-si", ratio, "-se", error]
            if file == "light.glb":
                args += ["-sp"]
            subprocess.run(args, check=True, stdout=subprocess.DEVNULL)
            model = document(target / file)
            if set(names) - {n.get("name") for n in model["nodes"]} or not model["meshes"]:
                raise ValueError(f"Missing named components in {file}")
        if "joints" in item:
            (target / "joints.json").write_text(json.dumps(item["joints"], indent=2) + "\n")
        record = dict(revision=revision, source=item["name"], member=item.get("member"),
                      sourceSHA256=item["sha256"], units="metres", names=names,
                      envelopeMm=item["envelopeMm"], orientation=item["orientation"],
                      files={f.name: digest(f) for f in target.iterdir()})
        (target / "asset.json").write_text(json.dumps(record, indent=2), encoding="utf8")
        target.rename(out)
    print("Imported", name, flush=True)


def build_references(options, recipe):
    from PIL import Image
    revision = recipe["revision"]
    out = ROOT / "cad" / "figures" / revision
    out.parent.mkdir(parents=True, exist_ok=True)
    for item in recipe["stills"]:
        source = verified(options.intake, revision, item)
        destination = ROOT / "cad" / "stills" / revision / (item["stem"] + ".webp")
        destination.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=destination.parent) as staging:
            candidate = Path(staging) / destination.name
            with Image.open(source) as image:
                image.thumbnail((1440, 1080))
                image.save(candidate, quality=84, method=4)
            if not destination.exists():
                candidate.rename(destination)
            elif digest(candidate) != digest(destination):
                raise ValueError(f"Still changed within revision: {destination.name}")
    sources = [verified(options.intake, revision, row) for row in recipe["references"]]
    with tempfile.TemporaryDirectory(dir=out.parent) as folder:
        target = Path(folder) / "figures"
        target.mkdir()
        for archive in sources:
            with zipfile.ZipFile(archive) as z:
                for member in z.namelist():
                    if not member.endswith(".png"):
                        continue
                    name = Path(member).stem
                    if archive.name.startswith("A301"):
                        name = "a301-" + name
                    elif member.startswith("kiwi/"):
                        name = "kiwi-" + name
                    else:
                        name = "omni-" + name
                    with z.open(member) as stream, Image.open(stream) as image:
                        image.thumbnail((1440, 1080))
                        image.save(target / (name + ".webp"), quality=84, method=4)
        if out.exists():
            if {f.name: digest(f) for f in out.iterdir()} != {f.name: digest(f) for f in target.iterdir()}:
                raise ValueError("Reference images changed within an existing revision")
        else:
            target.rename(out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "cad/models")
    parser.add_argument("--intake", required=True, type=Path)
    parser.add_argument("--recipe", required=True, type=Path)
    parser.add_argument("--pack", required=True, type=Path)
    parser.add_argument("models", nargs="*")
    parser.add_argument("--figures", action="store_true", help="Only build the reference renders")
    args = parser.parse_args()
    if args.intake.resolve().is_relative_to(ROOT):
        parser.error("Stage private source models outside the website checkout")
    recipe = json.loads(args.recipe.read_text())
    if args.figures or not args.models:
        build_references(args, recipe)
    for model in ([] if args.figures else args.models or recipe["models"]):
        build(args, recipe["revision"], model, recipe["models"][model])
