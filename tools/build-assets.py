#!/usr/bin/env python3
"""Build language-split game asset packs, WASM assets, clean UI sprites, and manifest."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_ENGINE_ZIP = ROOT / "vendor" / "pvz-garden.zip"
DEFAULT_GOTY_ZIP = ROOT / "modern" / "pvz-goty.zip"
DEFAULT_ZH_DIR = ROOT / "assets-i18n" / "zh"
DEFAULT_ZH_DATA_DIR = DEFAULT_ZH_DIR / "data-generated"
DEFAULT_OVERLAY_DIR = ROOT / "assets-zh-overlay"
DEFAULT_OUT_DIR = ROOT / "dist-assets"

RESOURCE_DIRS = {"images", "particles", "reanim", "sounds", "compiled"}  # Note: data/ intentionally excluded!
PAK_PART_BYTES = 2 * 1024 * 1024
XOR = bytes(value ^ 0xF7 for value in range(256))
IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".gif", ".tga")
TAG_RE = re.compile(r"\{[A-Z0-9_]+\}")
LAYER_IMAGE_RE = re.compile(r"LayerSetImage\s+\S+\s+'([^']+)'")


def image_logical_stem(rel_path: str) -> tuple[str, str] | None:
    """Return casefolded (parent_dir, base_stem) stripping leading/trailing '_' mask marker."""
    p = Path(rel_path)
    if p.suffix.lower() not in IMAGE_EXTS:
        return None
    stem = p.stem
    if stem.endswith("_"):
        stem = stem[:-1]
    elif stem.startswith("_"):
        stem = stem[1:]
    return (p.parent.as_posix().casefold(), stem.casefold())


def is_mask_image(rel_path: str) -> bool:
    p = Path(rel_path)
    return p.suffix.lower() in IMAGE_EXTS and (p.stem.endswith("_") or p.stem.startswith("_"))


def parse_resources_xml_case_map(goty: ZipFile) -> dict[str, str]:
    """Build {casefold_stem_path: canonical_stem_path} from properties/resources.xml."""
    raw = goty.read("properties/resources.xml").decode("latin1")
    root = ET.fromstring(raw)
    case_map: dict[str, str] = {}
    for res_group in root.findall("Resources"):
        prefix = ""
        for elem in res_group:
            if elem.tag == "SetDefaults":
                prefix = elem.attrib.get("path", "").replace("\\", "/").strip("/")
            elif elem.tag == "Image":
                for attr in ("path", "alphagrid"):
                    val = elem.attrib.get(attr)
                    if not val:
                        continue
                    rel = f"{prefix}/{val}".replace("\\", "/").lstrip("/")
                    case_map[rel.casefold()] = rel
    return case_map


def canonicalize_overlay_path(
    rel_path: str, xml_case_map: dict[str, str], goty_lookup_cf: dict[str, str]
) -> str:
    """Resolve exact MEMFS casing via resources.xml (or GOTY archive) with lowercase extension."""
    p = Path(rel_path)
    ext = p.suffix.lower()
    if ext in IMAGE_EXTS:
        stem = p.stem
        prefix_mask = "_" if stem.startswith("_") and not stem.endswith("_") else ""
        suffix_mask = "_" if stem.endswith("_") else ""
        base_stem = stem[1:] if prefix_mask else (stem[:-1] if suffix_mask else stem)
        parent = p.parent.as_posix()
        lookup_stem = f"{parent}/{base_stem}" if parent != "." else base_stem
        canonical_base = xml_case_map.get(lookup_stem.casefold())
        if canonical_base:
            cp = Path(canonical_base)
            return f"{cp.parent.as_posix()}/{prefix_mask}{cp.name}{suffix_mask}{ext}"
    orig = goty_lookup_cf.get(rel_path.casefold())
    if orig:
        op = Path(orig)
        return f"{op.parent.as_posix()}/{op.stem}{op.suffix.lower()}" if op.parent.as_posix() != "." else f"{op.stem}{op.suffix.lower()}"
    return f"{p.parent.as_posix()}/{p.stem}{ext}" if p.parent.as_posix() != "." else f"{p.stem}{ext}"


def gzip_bytes(data: bytes) -> bytes:
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode="wb", compresslevel=9, mtime=0) as gz:
        gz.write(data)
    return out.getvalue()


def publish_file(out_dir: Path, stem: str, extension: str, data: bytes) -> dict:
    digest = hashlib.sha256(data).hexdigest()[:16]
    rel = f"assets/{stem}-{digest}.{extension}"
    dest = out_dir / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return {"url": rel, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def pack_binary_bundle(entries: dict[str, bytes]) -> bytes:
    """Pack {rel_path: bytes} into [u32le count][u16le pathLen][pathUtf8][u32le dataLen][data]..."""
    buf = io.BytesIO()
    ordered = sorted(entries.items(), key=lambda kv: kv[0])
    buf.write(struct.pack("<I", len(ordered)))
    for rel_path, payload in ordered:
        path_bytes = rel_path.encode("utf-8")
        buf.write(struct.pack("<H", len(path_bytes)))
        buf.write(path_bytes)
        buf.write(struct.pack("<I", len(payload)))
        buf.write(payload)
    return buf.getvalue()


def unpack_binary_bundle(raw: bytes) -> dict[str, bytes]:
    """Round-trip unpacker for self-checks."""
    offset = 0
    (count,) = struct.unpack_from("<I", raw, offset)
    offset += 4
    result: dict[str, bytes] = {}
    for _ in range(count):
        (plen,) = struct.unpack_from("<H", raw, offset)
        offset += 2
        rel_path = raw[offset : offset + plen].decode("utf-8")
        offset += plen
        (dlen,) = struct.unpack_from("<I", raw, offset)
        offset += 4
        data = raw[offset : offset + dlen]
        offset += dlen
        result[rel_path] = data
    if offset != len(raw):
        raise AssertionError(f"Bundle trailing bytes: {offset} != {len(raw)}")
    return result


def parse_lawn_strings(txt: str) -> dict[str, str]:
    res: dict[str, str] = {}
    cur: str | None = None
    buf: list[str] = []
    for line in txt.splitlines():
        m = re.match(r"^\[([^\]]+)\]\s*$", line)
        if m:
            if cur is not None:
                res[cur] = "\n".join(buf).strip()
            cur = m.group(1).strip()
            buf = []
        elif cur is not None:
            buf.append(line)
    if cur is not None:
        res[cur] = "\n".join(buf).strip()
    return res


def validate_zh_strings(goty: ZipFile, zh_dir: Path) -> None:
    en_txt = goty.read("properties/LawnStrings.txt").decode("cp1252")
    zh_txt = (zh_dir / "LawnStrings.txt").read_text(encoding="utf-8")
    en = parse_lawn_strings(en_txt)
    zh = parse_lawn_strings(zh_txt)

    missing = sorted(set(en) - set(zh))
    extra = sorted(set(zh) - set(en))
    if missing or extra:
        raise AssertionError(f"LawnStrings.txt key mismatch: missing={missing[:10]}, extra={extra[:10]}")

    for key, en_val in en.items():
        zh_val = zh[key]
        en_tags = sorted(TAG_RE.findall(en_val))
        zh_tags = sorted(TAG_RE.findall(zh_val))
        if en_tags != zh_tags:
            raise AssertionError(f"Tag mismatch in [{key}]: EN={en_tags} vs ZH={zh_tags}")
        if "[" in zh_val or "]" in zh_val:
            raise AssertionError(f"Forbidden literal bracket in [{key}] (breaks PvzpStringListReadValue)")
        if key.startswith("ADVICE_") or key in ("ONE_FLAG", "COUNT_FLAGS", "ENDLESS_STREAK"):
            byte_len = len(zh_val.encode("utf-8"))
            if byte_len > 120:
                raise AssertionError(f"Toast [{key}] exceeds 120 UTF-8 bytes ({byte_len}B): {zh_val}")

    tos = (zh_dir / "ZombatarTOS.txt").read_text(encoding="utf-8")
    if "[ZOMBATAR_TOS_HEADER]" not in tos or "[ZOMBATAR_TOS]" not in tos:
        raise AssertionError("ZombatarTOS.txt missing required section headers")

    xml_raw = (zh_dir / "pvz-portable.xml").read_text(encoding="utf-8")
    root = ET.fromstring(xml_raw.replace("&cr;", "\n"))
    if root.tag != "Properties":
        raise AssertionError(f"pvz-portable.xml root must be <Properties>, got <{root.tag}>")


def validate_font_bundle(label: str, bundle: dict[str, bytes]) -> int:
    """Verify every LayerSetImage and _* alpha mask target in data/*.txt has exact byte-for-byte casing."""
    keys = set(bundle.keys())
    txt_files = sorted(k for k in keys if k.startswith("data/") and k.endswith(".txt"))
    if len(txt_files) != 20:
        raise AssertionError(f"[{label}] Expected 20 data/*.txt descriptors, found {len(txt_files)}")

    checked_refs = 0
    for txt_path in txt_files:
        content = bundle[txt_path].decode("utf-8", errors="replace")
        stems = LAYER_IMAGE_RE.findall(content)
        if not stems:
            raise AssertionError(f"[{label}] No LayerSetImage directives found in {txt_path}")
        for stem in stems:
            # ImageLib::GetImage checks base image OR _<stem>.<ext> / <stem>_.<ext> via case-sensitive std::filesystem::exists!
            base_candidates = [f"data/{stem}{ext}" for ext in IMAGE_EXTS]
            alpha_candidates = [f"data/_{stem}{ext}" for ext in IMAGE_EXTS] + [f"data/{stem}_{ext}" for ext in IMAGE_EXTS]
            found_base = [c for c in base_candidates if c in keys]
            found_alpha = [c for c in alpha_candidates if c in keys]
            if not found_base and not found_alpha:
                raise AssertionError(
                    f"[{label}] Missing exact-case image/alpha-mask for LayerSetImage '{stem}' in {txt_path}"
                )
            checked_refs += 1
    return checked_refs


def collect_overlay_files(overlay_dir: Path) -> dict[str, bytes]:
    """Collect optional non-dotfile overlay assets relative to overlay_dir."""
    if not overlay_dir.exists():
        return {}
    overlays: dict[str, bytes] = {}
    for p in sorted(overlay_dir.rglob("*")):
        if not p.is_file():
            continue
        if any(part.startswith(".") for part in p.relative_to(overlay_dir).parts):
            continue
        rel = p.relative_to(overlay_dir).as_posix()
        overlays[rel] = p.read_bytes()
    return overlays


def pack_resources(
    out_dir: Path,
    goty: ZipFile,
    excluded_casefold: set[str],
    excluded_stems_cf: set[tuple[str, str]],
) -> dict:
    def is_excluded(filename: str) -> bool:
        if filename.casefold() in excluded_casefold:
            return True
        stem = image_logical_stem(filename)
        return stem is not None and stem in excluded_stems_cf

    entries = sorted(
        (
            info
            for info in goty.infolist()
            if not info.is_dir()
            and info.filename.partition("/")[0] in RESOURCE_DIRS
            and not is_excluded(info.filename)
        ),
        key=lambda info: info.filename.casefold(),
    )
    for entry in entries:
        if entry.filename.partition("/")[0].casefold() == "data":
            raise AssertionError(f"data/ leaked into main.pak: {entry.filename}")
        if is_excluded(entry.filename):
            raise AssertionError(f"Overlay or companion stem leaked into main.pak: {entry.filename}")

    header = io.BytesIO()
    header.write(struct.pack("<II", 0xBAC04AC0, 0))
    for entry in entries:
        name = entry.filename.encode("ascii")
        header.write(struct.pack("BB", 0, len(name)) + name)
        header.write(struct.pack("<IQ", entry.file_size, 0))
    header.write(b"\x80")

    parts = []
    with tempfile.TemporaryFile() as pak:
        pak.write(header.getvalue().translate(XOR))
        for entry in entries:
            pak.write(goty.read(entry).translate(XOR))
        raw_size = pak.tell()
        pak.seek(0)
        while raw := pak.read(PAK_PART_BYTES):
            part = publish_file(out_dir, "lawn", "bin", gzip_bytes(raw))
            parts.append({**part, "offset": pak.tell() - len(raw), "rawSize": len(raw)})

    return {"parts": parts, "size": sum(p["size"] for p in parts), "rawSize": raw_size, "fileCount": len(entries)}


def composite_alpha_png(rgb_bytes: bytes, mask_bytes: bytes) -> bytes:
    """Composite an RGB image and grayscale alpha mask into a transparent RGBA PNG."""
    with Image.open(io.BytesIO(rgb_bytes)) as rgb_img, Image.open(io.BytesIO(mask_bytes)) as mask_img:
        rgba = rgb_img.convert("RGBA")
        alpha = mask_img.convert("L")
        if alpha.size != rgba.size:
            alpha = alpha.resize(rgba.size, Image.Resampling.BILINEAR)
        rgba.putalpha(alpha)
        buf = io.BytesIO()
        rgba.save(buf, format="PNG")
        return buf.getvalue()


def publish_clean_ui_sprites(
    out_dir: Path, goty: ZipFile, overlay_dir: Path | None = None
) -> dict[str, str]:
    """Extract only clean non-text UI sprites (never options_menuback.jpg or Almanac.png)."""
    def norm(val: str) -> str:
        return re.sub(r"[^a-z0-9]", "", val.casefold())

    images_by_key: dict[str, list[str]] = {}
    lookup_cf: dict[str, str] = {}
    for name in goty.namelist():
        lookup_cf[name.casefold()] = name
        p = Path(name)
        if p.parent.as_posix().casefold() == "images" and p.suffix.lower() in (".png", ".jpg", ".jpeg") and not p.stem.endswith("_"):
            images_by_key.setdefault(norm(p.stem), []).append(name)

    sprites: dict[str, str] = {}

    def add_sprite(label: str, *candidates: str) -> None:
        for cand in candidates:
            matches = images_by_key.get(norm(cand), [])
            if not matches:
                continue
            exact = sorted(matches, key=lambda n: (not n.lower().endswith(".png"), n))[0]
            p = Path(exact)
            slug = "ui-" + label.lower().replace("_", "-")
            sprites[label] = publish_file(out_dir, slug, p.suffix[1:].lower(), goty.read(exact))["url"]
            mask_name = lookup_cf.get(str(p.with_name(p.stem + "_.png")).casefold())
            if mask_name:
                sprites[label + "_MASK"] = publish_file(out_dir, slug + "-mask", "png", goty.read(mask_name))["url"]
            return
        raise ValueError(f"Clean UI sprite not found: {label} ({', '.join(candidates)})")

    add_sprite("BACKGROUND", "titlescreen")
    add_sprite("STONE_BUTTON", "options_backtogamebutton0")
    add_sprite("STONE_PRESSED", "options_backtogamebutton2")
    for vert in ("top", "center", "bottom"):
        for horiz in ("left", "middle", "right"):
            add_sprite(
                f"DIALOG_{vert.upper()}_{horiz.upper()}",
                f"dialog_{vert}{horiz}",
                f"dialog_{vert}_{horiz}",
            )
    add_sprite("SHOVEL", "Shovel")
    add_sprite("TROPHY", "trophy", "Trophy")
    add_sprite("LOADBAR_DIRT", "LoadBar_dirt")
    add_sprite("LOADBAR_GRASS", "LoadBar_grass")

    en_logo_rgb = goty.read(lookup_cf.get("images/pvz_logo.jpg", "images/PvZ_Logo.jpg"))
    en_logo_mask = goty.read(lookup_cf.get("images/pvz_logo_.png", "images/PvZ_Logo_.png"))
    sprites["LOGO_EN"] = publish_file(
        out_dir, "ui-logo-en", "png", composite_alpha_png(en_logo_rgb, en_logo_mask)
    )["url"]

    zh_logo_rgb_path = overlay_dir / "images" / "PvZ_Logo.jpg" if overlay_dir is not None else None
    zh_logo_mask_path = overlay_dir / "images" / "PvZ_Logo_.png" if overlay_dir is not None else None
    if zh_logo_rgb_path and zh_logo_mask_path and zh_logo_rgb_path.is_file() and zh_logo_mask_path.is_file():
        zh_logo_rgb = zh_logo_rgb_path.read_bytes()
        zh_logo_mask = zh_logo_mask_path.read_bytes()
    else:
        zh_logo_rgb = en_logo_rgb
        zh_logo_mask = en_logo_mask
    sprites["LOGO_ZH"] = publish_file(
        out_dir, "ui-logo-zh", "png", composite_alpha_png(zh_logo_rgb, zh_logo_mask)
    )["url"]

    for forbidden in ("options_menuback", "almanac"):
        for k, url in sprites.items():
            if forbidden in url.lower():
                raise AssertionError(f"Forbidden text-baked sprite emitted: {k}={url}")
    return sprites


def build_lang_bundles(
    out_dir: Path,
    goty: ZipFile,
    zh_dir: Path,
    zh_data_dir: Path,
    overlays: dict[str, bytes],
) -> dict[str, dict]:
    goty_lookup_cf = {n.casefold(): n for n in goty.namelist() if not n.endswith("/")}
    xml_case_map = parse_resources_xml_case_map(goty)
    excluded_cf = {rel.casefold() for rel in overlays}
    excluded_stems_cf = {
        stem for rel in overlays if (stem := image_logical_stem(rel)) is not None
    }

    goty_stems: set[tuple[str, str]] = set()
    goty_masks_by_stem: set[tuple[str, str]] = set()
    for name in goty_lookup_cf.values():
        stem = image_logical_stem(name)
        if stem is not None:
            goty_stems.add(stem)
            if is_mask_image(name):
                goty_masks_by_stem.add(stem)

    overlay_masks_by_stem = {
        stem
        for rel in overlays
        if is_mask_image(rel) and (stem := image_logical_stem(rel)) is not None
    }
    for rel in sorted(overlays):
        stem = image_logical_stem(rel)
        if rel.casefold() not in goty_lookup_cf and (stem is None or stem not in goty_stems):
            raise AssertionError(f"Stray non-GOTY overlay file: {rel}")
        if Path(rel).suffix.lower() in (".jpg", ".jpeg") and stem in goty_masks_by_stem:
            if stem not in overlay_masks_by_stem:
                raise AssertionError(
                    f"Overlay JPEG {rel} lacks companion alpha-mask in assets-zh-overlay/"
                )

    # --- EN bundle ---
    en_files: dict[str, bytes] = {}
    for name in sorted(goty.namelist()):
        if name.endswith("/"):
            continue
        stem = image_logical_stem(name)
        if name.startswith(("properties/", "data/")):
            en_files[name] = goty.read(name)
        elif name.casefold() in excluded_cf or (stem is not None and stem in excluded_stems_cf):
            canon = canonicalize_overlay_path(name, xml_case_map, goty_lookup_cf)
            en_files[canon] = goty.read(name)

    en_refs = validate_font_bundle("lang-en", en_files)
    en_raw = pack_binary_bundle(en_files)
    if set(unpack_binary_bundle(en_raw).keys()) != set(en_files.keys()):
        raise AssertionError("lang-en bundle round-trip failed")
    en_gz = gzip_bytes(en_raw)
    en_pub = publish_file(out_dir, "lang-en", "bin", en_gz)

    # --- ZH bundle ---
    zh_files: dict[str, bytes] = {}
    for name in sorted(goty.namelist()):
        if name.endswith("/"):
            continue
        if name.startswith("properties/"):
            zh_files[name] = goty.read(name)
    zh_files["properties/LawnStrings.txt"] = (zh_dir / "LawnStrings.txt").read_bytes()
    zh_files["properties/ZombatarTOS.txt"] = (zh_dir / "ZombatarTOS.txt").read_bytes()
    zh_files["properties/pvz-portable.xml"] = (zh_dir / "pvz-portable.xml").read_bytes()

    for p in sorted(zh_data_dir.iterdir()):
        if p.is_file() and not p.name.startswith("."):
            zh_files[f"data/{p.name}"] = p.read_bytes()
    for rel, data in overlays.items():
        canon = canonicalize_overlay_path(rel, xml_case_map, goty_lookup_cf)
        zh_files[canon] = data

    zh_refs = validate_font_bundle("lang-zh", zh_files)
    zh_raw = pack_binary_bundle(zh_files)
    if set(unpack_binary_bundle(zh_raw).keys()) != set(zh_files.keys()):
        raise AssertionError("lang-zh bundle round-trip failed")
    zh_gz = gzip_bytes(zh_raw)
    zh_pub = publish_file(out_dir, "lang-zh", "bin", zh_gz)

    print(
        f"Self-check OK: lang-en ({len(en_files)} files, {en_refs} font layer refs, {en_pub['size']:,} B gz) | "
        f"lang-zh ({len(zh_files)} files, {zh_refs} font layer refs, {zh_pub['size']:,} B gz)"
    )

    return {
        "en": {**en_pub, "rawSize": len(en_raw), "fileCount": len(en_files)},
        "zh": {**zh_pub, "rawSize": len(zh_raw), "fileCount": len(zh_files)},
    }


def build_all(
    engine_zip: Path,
    goty_zip: Path,
    zh_dir: Path,
    zh_data_dir: Path,
    overlay_dir: Path,
    out_dir: Path,
    skip_sha_check: bool = False,
) -> None:
    engine_bytes = engine_zip.read_bytes()
    sha_file = engine_zip.parent / "pvz-garden.sha256"
    if not skip_sha_check:
        if not sha_file.is_file():
            raise FileNotFoundError(
                f"Missing SHA-256 checksum file {sha_file} for {engine_zip} (pass --skip-sha-check to bypass)"
            )
        expected_sha = sha_file.read_text(encoding="utf-8").strip()
        actual_sha = hashlib.sha256(engine_bytes).hexdigest()
        if actual_sha != expected_sha:
            raise ValueError(f"SHA-256 mismatch for {engine_zip}: expected {expected_sha}, got {actual_sha}")

    if not zh_data_dir.is_dir() or not any(zh_data_dir.glob("*.txt")):
        print(f"ZH font atlases missing in {zh_data_dir}; running tools/gen-zh-fonts.py...")
        subprocess.run(
            [
                sys.executable,
                str(ROOT / "tools" / "gen-zh-fonts.py"),
                "--goty",
                str(goty_zip),
                "--zh-dir",
                str(zh_dir),
                "--out",
                str(zh_data_dir),
            ],
            check=True,
        )

    overlays = collect_overlay_files(overlay_dir)
    excluded_cf = {rel.casefold() for rel in overlays}
    excluded_stems_cf = {
        stem for rel in overlays if (stem := image_logical_stem(rel)) is not None
    }

    out_dir = out_dir.resolve()
    out_dir.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out_dir.parent) as tmp:
        staging = Path(tmp) / "dist-assets"
        (staging / "assets").mkdir(parents=True)

        with ZipFile(io.BytesIO(engine_bytes)) as engine:
            glue = publish_file(staging, "engine", "js", engine.read("pvz-portable.js"))
            wasm_raw = engine.read("pvz-portable.wasm")
            wasm = {**publish_file(staging, "engine-wasm", "bin", gzip_bytes(wasm_raw)), "rawSize": len(wasm_raw)}

        with ZipFile(goty_zip) as goty:
            validate_zh_strings(goty, zh_dir)
            pak = pack_resources(staging, goty, excluded_cf, excluded_stems_cf)
            langs = build_lang_bundles(staging, goty, zh_dir, zh_data_dir, overlays)
            ui_sprites = publish_clean_ui_sprites(staging, goty, overlay_dir)

        manifest = {
            "bundleFormat": "pvz-bundle-v1-le",
            "glue": glue,
            "wasm": wasm,
            "pak": pak,
            "langs": langs,
            "uiSprites": ui_sprites,
        }
        (staging / "assets-manifest.json").write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

        previous = Path(tmp) / "previous"
        if out_dir.exists():
            out_dir.rename(previous)
        try:
            os.replace(staging, out_dir)
        except OSError:
            if previous.exists():
                previous.rename(out_dir)
            raise

    total_bytes = sum(p.stat().st_size for p in (out_dir / "assets").iterdir())
    print(
        f"Built {out_dir}: total assets={total_bytes / (1024 * 1024):.2f} MB | "
        f"main.pak={pak['size'] / (1024 * 1024):.2f} MB gz ({pak['rawSize'] / (1024 * 1024):.2f} MB raw, {pak['fileCount']} files)"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine-zip", type=Path, default=DEFAULT_ENGINE_ZIP)
    parser.add_argument("--goty-zip", type=Path, default=DEFAULT_GOTY_ZIP)
    parser.add_argument("--zh-dir", type=Path, default=DEFAULT_ZH_DIR)
    parser.add_argument("--zh-data-dir", type=Path, default=DEFAULT_ZH_DATA_DIR)
    parser.add_argument("--overlay-dir", type=Path, default=DEFAULT_OVERLAY_DIR)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--skip-sha-check", action="store_true")
    args = parser.parse_args()
    build_all(
        engine_zip=args.engine_zip,
        goty_zip=args.goty_zip,
        zh_dir=args.zh_dir,
        zh_data_dir=args.zh_data_dir,
        overlay_dir=args.overlay_dir,
        out_dir=args.out,
        skip_sha_check=args.skip_sha_check,
    )


if __name__ == "__main__":
    main()
