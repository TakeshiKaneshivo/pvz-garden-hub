#!/usr/bin/env python3
"""Import Simplified Chinese textures and localized strings from Steam PvZ ZH patches."""

from __future__ import annotations

import argparse
import io
import os
import re
import shutil
import struct
import subprocess
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_GOTY_ZIP = ROOT / "modern" / "pvz-goty.zip"
DEFAULT_OVERLAY_DIR = ROOT / "assets-zh-overlay"
DEFAULT_ZH_DIR = ROOT / "assets-i18n" / "zh"

XOR = bytes(v ^ 0xF7 for v in range(256))
IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".gif", ".tga")
TEXTURE_DIRS = {"images", "particles", "reanim"}
TAG_RE = re.compile(r"\{[A-Z0-9_]+\}")

# 3 extra GOTY-matched Credits MV textures present only in the 7z patch
SEVEN_Z_EXTRA_TEXTURES = {
    "reanim/credits_mtv.png",
    "reanim/credits_wearetheundead.jpg",
    "reanim/credits_wearetheundead_.png",
}

# Companion alpha-mask files needed by JPEG/base textures in the overlay
COMPANION_MASKS = {
    "images/options_menuback_.png",
}

# Keys in pvz-portable.xml where the patch has an obvious mistranslation
XML_KEEP_REPO_FALLBACK = {"STORE", "LIMBO_PAGE_BUTTON"}

# Keys in LawnStrings.txt where the patch overflows UI buttons (e.g. confirmation text in button slot)
LAWN_BUTTON_OVERRIDES = {
    "RESTART_LEVEL": "重新开始关卡",
}

ACHIEVEMENT_XML_MAP: dict[str, str] = {
    "Home Lawn Security": "ACHIEVEMENT_HOME_SECURITY_TITLE",
    "Complete Adventure Mode.": "ACHIEVEMENT_HOME_SECURITY_DESCRIPTION",
    "Nobel Peas Prize": "ACHIEVEMENT_NOBEL_PEAS_PRIZE_TITLE",
    "Get the golden sunflower trophy.": "ACHIEVEMENT_NOBEL_PEAS_PRIZE_DESCRIPTION",
    "Better Off Dead": "ACHIEVEMENT_BETTER_OFF_DEAD_TITLE",
    "Get to a streak of 10 in I, Zombie Endless": "ACHIEVEMENT_BETTER_OFF_DEAD_DESCRIPTION",
    "China Shop": "ACHIEVEMENT_CHINA_SHOP_TITLE",
    "Get to a streak of 15 in Vasebreaker Endless": "ACHIEVEMENT_CHINA_SHOP_DESCRIPTION",
    "SPUDOW!": "ACHIEVEMENT_SPUDOW_TITLE",
    "Blow up a zombie using a Potato Mine.": "ACHIEVEMENT_SPUDOW_DESCRIPTION",
    "Explodonator": "ACHIEVEMENT_EXPLODONATOR_TITLE",
    "Take out 10 full-sized zombies with a single Cherry Bomb.": "ACHIEVEMENT_EXPLODONATOR_DESCRIPTION",
    "Morticulturalist": "ACHIEVEMENT_MORTICULTURALIST_TITLE",
    "Collect all 49 plants (including plants from Crazy Dave's shop).": "ACHIEVEMENT_MORTICULTURALIST_DESCRIPTION",
    "Don't Pea in the Pool": "ACHIEVEMENT_DONT_PEA_IN_POOL_TITLE",
    "Complete a daytime pool level without using pea shooters of any kind.": "ACHIEVEMENT_DONT_PEA_IN_POOL_DESCRIPTION",
    "Roll Some Heads": "ACHIEVEMENT_ROLL_SOME_HEADS_TITLE",
    "Bowl over 5 zombies with a single Wall-Nut.": "ACHIEVEMENT_ROLL_SOME_HEADS_DESCRIPTION",
    "Grounded": "ACHIEVEMENT_GROUNDED_TITLE",
    "Defeat a normal roof level without using any catapult plants.": "ACHIEVEMENT_GROUNDED_DESCRIPTION",
    "Zombologist": "ACHIEVEMENT_ZOMBOLOGIST_TITLE",
    "Discover the Yeti zombie.": "ACHIEVEMENT_ZOMBOLOGIST_DESCRIPTION",
    "Penny Pincher": "ACHIEVEMENT_PENNY_PINCHER_TITLE",
    "Pick up 30 coins in a row on a single level without letting any disappear.": "ACHIEVEMENT_PENNY_PINCHER_DESCRIPTION",
    "Sunny Days": "ACHIEVEMENT_SUNNY_DAYS_TITLE",
    "Get 8000 sun during a single level.": "ACHIEVEMENT_SUNNY_DAYS_DESCRIPTION",
    "Popcorn Party": "ACHIEVEMENT_POPCORN_PARTY_TITLE",
    "Defeat 2 Gargantuars with Corn Cob missiles in a single level.": "ACHIEVEMENT_POPCORN_PARTY_DESCRIPTION",
    "Good Morning": "ACHIEVEMENT_GOOD_MORNING_TITLE",
    "Complete a daytime level by planting only Mushrooms and Coffee Beans.": "ACHIEVEMENT_GOOD_MORNING_DESCRIPTION",
    "No Fungus Among Us": "ACHIEVEMENT_NO_FUNGUS_AMONG_US_TITLE",
    "Complete a nighttime level without planting any Mushrooms.": "ACHIEVEMENT_NO_FUNGUS_AMONG_US_DESCRIPTION",
    "Beyond the Grave": "ACHIEVEMENT_BEYOND_THE_GRAVE_TITLE",
    "Beat all 20 mini games.": "ACHIEVEMENT_BEYOND_THE_GRAVE_DESCRIPTION",
    "Immortal": "ACHIEVEMENT_IMMORTAL_TITLE",
    "Survive 20 waves of pure zombie ferocity.": "ACHIEVEMENT_IMMORTAL_DESCRIPTION",
    "Towering Wisdom": "ACHIEVEMENT_TOWERING_WISDOM_TITLE",
    "Grow the Tree of Wisdom to 100 feet.": "ACHIEVEMENT_TOWERING_WISDOM_DESCRIPTION",
    "Mustache Mode": "ACHIEVEMENT_MUSTACHE_MODE_TITLE",
    "Enable Mustache Mode": "ACHIEVEMENT_MUSTACHE_MODE_DESCRIPTION",
}


def parse_pak(raw_xor: bytes) -> dict[str, tuple[str, bytes]]:
    """Decode a PopCap XOR-0xF7 main.pak archive into {casefold_path: (orig_path, bytes)}."""
    data = raw_xor.translate(XOR)
    magic, _ver = struct.unpack_from("<II", data, 0)
    if magic != 0xBAC04AC0:
        raise ValueError(f"Invalid PAK magic: {hex(magic)}")
    offset = 8
    entries: list[tuple[str, int]] = []
    while True:
        flag = data[offset]
        offset += 1
        if flag & 0x80:
            break
        nlen = data[offset]
        offset += 1
        name = data[offset : offset + nlen].decode("cp936", errors="replace").replace("\\", "/")
        offset += nlen
        size, _ftime = struct.unpack_from("<IQ", data, offset)
        offset += 12
        entries.append((name, size))
    files: dict[str, tuple[str, bytes]] = {}
    for name, size in entries:
        files[name.casefold()] = (name, data[offset : offset + size])
        offset += size
    return files


def resolve_7z_extractor() -> tuple[str, str]:
    """Return ('bsdtar', path) or ('7z', path), or fail with a clear install hint."""
    if bsdtar := shutil.which("bsdtar"):
        return ("bsdtar", bsdtar)
    for candidate in ("7z", "7zz"):
        if sevenz := shutil.which(candidate):
            return ("7z", sevenz)
    raise SystemExit(
        "Error: neither 'bsdtar' nor '7z'/'7zz' was found in PATH.\n"
        "Install libarchive-tools (bsdtar) or p7zip-full / 7zip (7z) to extract .7z patch archives."
    )


def extract_7z_member(archive_7z: Path, member: str, extractor: tuple[str, str] | None = None) -> bytes:
    """Extract a single member from a .7z archive via bsdtar or 7z."""
    kind, binary = extractor or resolve_7z_extractor()
    if kind == "bsdtar":
        return subprocess.check_output([binary, "-xOf", str(archive_7z), member])
    return subprocess.check_output([binary, "x", "-so", "-bd", str(archive_7z), member])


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


def canonicalize_texture_path(
    goty_rel: str, xml_case_map: dict[str, str]
) -> str:
    """Resolve canonical casing via resources.xml (preserving _ mask marker and lowercase ext)."""
    p = Path(goty_rel)
    ext = p.suffix.lower()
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
    return f"{parent}/{stem}{ext}" if parent != "." else f"{stem}{ext}"


def parse_lawn_strings_ordered(txt: str) -> list[tuple[str, str]]:
    """Parse [KEY]/value sections preserving exact key order."""
    items: list[tuple[str, str]] = []
    cur: str | None = None
    buf: list[str] = []
    for line in txt.splitlines():
        m = re.match(r"^\[([^\]]+)\]\s*$", line)
        if m:
            if cur is not None:
                items.append((cur, "\n".join(buf).strip()))
            cur = m.group(1).strip()
            buf = []
        elif cur is not None:
            buf.append(line)
    if cur is not None:
        items.append((cur, "\n".join(buf).strip()))
    return items


def replace_last(text: str, old: str, new: str) -> str:
    idx = text.rfind(old)
    if idx < 0:
        raise ValueError(f"Expected {old!r} in {text!r}")
    return text[:idx] + new + text[idx + len(old) :]


def repair_lawn_tags(key: str, en_val: str, zh_val: str) -> str:
    """Restore exact GOTY {TAG} placeholders while keeping 100% of patch Chinese wording."""
    en_tags = TAG_RE.findall(en_val)
    zh_tags = TAG_RE.findall(zh_val)
    if sorted(en_tags) == sorted(zh_tags):
        return zh_val

    # 62 Almanac descriptions swapped {FLAVOR} -> {KEYWORD}
    if sorted(t if t != "{FLAVOR}" else "{KEYWORD}" for t in en_tags) == sorted(zh_tags):
        return replace_last(zh_val, "{KEYWORD}", "{FLAVOR}")

    if key == "CRAZY_DAVE_2000":
        return "{NO_SOUND}" + zh_val
    if key == "CRAZY_DAVE_2414":
        return "{SHAKE}" + zh_val
    if key == "CRAZY_DAVE_2502":
        return zh_val + " {SCREAM}"
    if key == "CRAZY_DAVE_2601":
        return "{SHOW_FERTILIZER}" + zh_val

    if key == "BOSS_DESCRIPTION":
        fixed = zh_val.replace("\n{KEYWORD}\n", "\n{SHORTLINE}\n", 1)
        return replace_last(fixed, "{KEYWORD}", "{FLAVOR}")

    if key in (
        "BUCKETHEAD_ZOMBIE_DESCRIPTION",
        "FOOTBALL_ZOMBIE_DESCRIPTION",
        "JACK_IN_THE_BOX_ZOMBIE_DESCRIPTION",
        "POGO_ZOMBIE_DESCRIPTION",
    ):
        fixed = zh_val.replace("{KEYWORD}弱点：{STAT}磁力菇", "{KEYMETAL}弱点：{METAL}磁力菇", 1)
        return replace_last(fixed, "{KEYWORD}", "{FLAVOR}")

    if key == "CABBAGE_PULT_DESCRIPTION":
        fixed = zh_val.replace("伤害：{STAT}", "{KEYWORD}伤害：{STAT}", 1).replace(
            "范围：{STAT}", "{KEYWORD}范围：{STAT}", 1
        )
        return replace_last(fixed, "{KEYWORD}", "{FLAVOR}")

    if key == "JALAPENO_DESCRIPTION":
        fixed = zh_val.replace("用法：{STAT}", "{KEYWORD}用法：{STAT}", 1)
        return replace_last(fixed, "{KEYWORD}", "{FLAVOR}")

    if key == "PEASHOOTER_DESCRIPTION":
        fixed = zh_val.replace("豌豆射手说：{STAT}\n", "豌豆射手说：\n", 1)
        return replace_last(fixed, "{KEYWORD}", "{FLAVOR}")

    if key == "SCREEN_DOOR_ZOMBIE_DESCRIPTION":
        fixed = zh_val.replace("和磁力菇\n", "和磁力菇{KEYWORD}\n", 1)
        return replace_last(fixed, "{KEYWORD}", "{FLAVOR}")

    if key == "SNORKEL_ZOMBIE_DESCRIPTION":
        fixed = zh_val.replace("{KEYWORD}僵尸不呼吸。", "{FLAVOR}僵尸不呼吸。", 1).replace(
            "{KEYWORD}答案：{STAT}", "{KEYWORD}答案：{FLAVOR}", 1
        )
        return fixed

    if key == "TANGLE_KELP_DESCRIPTION":
        fixed = zh_val.replace("必须种植在水中", "{AQUATIC}必须种植在水中", 1)
        return replace_last(fixed, "{KEYWORD}", "{FLAVOR}")

    if key == "WINTER_MELON_DESCRIPTION":
        fixed = zh_val.replace("特点：{STAT}", "{KEYWORD}特点：{STAT}", 1)
        return replace_last(fixed, "{KEYWORD}", "{FLAVOR}")

    if key == "ZOMBONI_DESCRIPTION":
        fixed = zh_val.replace("{SHORTLINE}\n", "")
        return replace_last(fixed, "{KEYWORD}", "{FLAVOR}")

    raise AssertionError(f"Unhandled tag mismatch in [{key}]: EN={en_tags} vs ZH={zh_tags}")


def import_textures(
    goty: ZipFile,
    zip_pak: dict[str, tuple[str, bytes]],
    z7_pak: dict[str, tuple[str, bytes]],
    xml_case_map: dict[str, str],
    overlay_dir: Path,
) -> dict[str, int]:
    """Extract merged Chinese texture overlay into assets-zh-overlay/."""
    goty_files = {
        n.casefold(): (n, goty.read(n))
        for n in goty.namelist()
        if not n.endswith("/")
    }

    selected: dict[str, tuple[str, bytes]] = {}

    for cf, (gname, gbytes) in sorted(goty_files.items()):
        top = gname.split("/", 1)[0].lower()
        if top not in TEXTURE_DIRS or Path(gname).suffix.lower() not in IMAGE_EXTS:
            continue
        if cf in COMPANION_MASKS:
            # Prefer ZIP copy if modified, else GOTY original
            payload = zip_pak[cf][1] if cf in zip_pak else gbytes
            selected[cf] = (canonicalize_texture_path(gname, xml_case_map), payload)
            continue
        if cf in SEVEN_Z_EXTRA_TEXTURES:
            if cf not in z7_pak:
                raise AssertionError(f"Expected 7z texture missing: {gname}")
            selected[cf] = (canonicalize_texture_path(gname, xml_case_map), z7_pak[cf][1])
            continue
        if cf in zip_pak and zip_pak[cf][1] != gbytes:
            selected[cf] = (canonicalize_texture_path(gname, xml_case_map), zip_pak[cf][1])

    # Verify every image decodes cleanly with Pillow
    for rel_path, payload in selected.values():
        with Image.open(io.BytesIO(payload)) as im:
            im.load()

    # Clear existing non-dotfile entries in overlay_dir while preserving .gitkeep
    overlay_dir.mkdir(parents=True, exist_ok=True)
    for child in list(overlay_dir.iterdir()):
        if child.name.startswith("."):
            continue
        if child.is_dir():
            shutil.rmtree(child)
        else:
            child.unlink()

    counts: dict[str, int] = {}
    for rel_path, payload in sorted(selected.values()):
        dest = overlay_dir / rel_path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(payload)
        top = rel_path.split("/", 1)[0]
        counts[top] = counts.get(top, 0) + 1

    return counts


def import_lawn_strings(
    goty: ZipFile,
    zip_pak: dict[str, tuple[str, bytes]],
    z7_lawn_raw: bytes,
    zh_dir: Path,
) -> tuple[dict[str, str], int]:
    """Merge LawnStrings.txt (ZIP primary + 7Z ADVICE_HUGE_WAVE + tag repair) -> UTF-8."""
    en_ordered = parse_lawn_strings_ordered(goty.read("properties/LawnStrings.txt").decode("cp1252"))
    zip_dict = dict(parse_lawn_strings_ordered(zip_pak["properties/lawnstrings.txt"][1].decode("gb18030")))
    z7_dict = dict(parse_lawn_strings_ordered(z7_lawn_raw.decode("gb18030")))

    out_lines: list[str] = []
    for key, en_val in en_ordered:
        if key in LAWN_BUTTON_OVERRIDES:
            zh_val = LAWN_BUTTON_OVERRIDES[key]
        elif key == "ADVICE_HUGE_WAVE":
            zh_val = z7_dict[key]
        else:
            zh_val = zip_dict[key]
        zh_val = repair_lawn_tags(key, en_val, zh_val)

        if sorted(TAG_RE.findall(en_val)) != sorted(TAG_RE.findall(zh_val)):
            raise AssertionError(f"Tag repair failed for [{key}]")
        if "[" in zh_val or "]" in zh_val:
            raise AssertionError(f"Forbidden bracket in [{key}]")
        if key.startswith("ADVICE_") or key in ("ONE_FLAG", "COUNT_FLAGS", "ENDLESS_STREAK"):
            blen = len(zh_val.encode("utf-8"))
            if blen > 120:
                raise AssertionError(f"Toast [{key}] > 120 UTF-8 bytes ({blen}B)")

        out_lines.append(f"[{key}]")
        out_lines.append(zh_val)
        out_lines.append("")

    (zh_dir / "LawnStrings.txt").write_text("\n".join(out_lines), encoding="utf-8", newline="\n")
    return zip_dict, len(en_ordered)


def collapse_hard_wraps(text: str) -> str:
    """Preserve paragraph breaks and sentence-end line breaks; remove PC mid-sentence wraps."""
    paragraphs = text.split("\n\n")
    cleaned_paras: list[str] = []
    for para in paragraphs:
        lines = [ln.strip() for ln in para.splitlines() if ln.strip()]
        if not lines:
            continue
        merged = lines[0]
        for nxt in lines[1:]:
            if merged.endswith(("。", "？", "！", "：", ":", ".", "?", "!")):
                merged += "\n" + nxt
            else:
                merged += nxt
        cleaned_paras.append(merged)
    return "\n\n".join(cleaned_paras)


def to_xml_string_body(text: str) -> str:
    """Convert internal newlines to &cr; and XML-escape special characters."""
    cleaned = collapse_hard_wraps(text)
    escaped = escape(cleaned)
    return escaped.replace("\n", "&cr;")


def import_pvz_portable_xml(zip_dict: dict[str, str], zh_dir: Path) -> tuple[int, int]:
    """Update assets-i18n/zh/pvz-portable.xml with patch strings (repo fallback for gaps)."""
    xml_path = zh_dir / "pvz-portable.xml"
    raw = xml_path.read_text(encoding="utf-8")

    # Verify XML parses before editing
    root = ET.fromstring(raw.replace("&cr;", "\n"))
    if root.tag != "Properties":
        raise AssertionError("pvz-portable.xml root must be <Properties>")

    updated_ui = 0
    updated_ach = 0
    fallback_kept = 0
    out_lines: list[str] = []
    line_re = re.compile(r'^(\s*<String id="([^"]+)">)(.*)(</String>\s*)$')

    for line in raw.splitlines():
        m = line_re.match(line)
        if not m:
            out_lines.append(line)
            continue
        prefix, sid, old_body, suffix = m.groups()
        new_body: str | None = None
        if sid in ACHIEVEMENT_XML_MAP:
            patch_key = ACHIEVEMENT_XML_MAP[sid]
            if patch_key in zip_dict:
                new_body = to_xml_string_body(zip_dict[patch_key])
                updated_ach += 1
        elif sid not in XML_KEEP_REPO_FALLBACK and sid in zip_dict:
            new_body = to_xml_string_body(zip_dict[sid])
            updated_ui += 1
        else:
            fallback_kept += 1

        out_lines.append(f"{prefix}{new_body if new_body is not None else old_body}{suffix}")

    merged_xml = "\n".join(out_lines) + "\n"
    check_root = ET.fromstring(merged_xml.replace("&cr;", "\n"))
    if check_root.tag != "Properties":
        raise AssertionError("Merged pvz-portable.xml failed XML check")
    xml_path.write_text(merged_xml, encoding="utf-8", newline="\n")
    return updated_ui + updated_ach, fallback_kept


def import_zombatar_tos(zip_pak: dict[str, tuple[str, bytes]], zh_dir: Path) -> None:
    """Merge Chinese headers from patch ZombatarTOS.txt with full Chinese body in repo."""
    patch_txt = zip_pak["properties/zombatartos.txt"][1].decode("gb18030")
    patch_sections = dict(parse_lawn_strings_ordered(patch_txt))
    header_title = patch_sections["ZOMBATAR_TOS_HEADER"].splitlines()[0].strip()
    body_title = patch_sections["ZOMBATAR_TOS"].splitlines()[0].strip()

    tos_path = zh_dir / "ZombatarTOS.txt"
    repo_sections = dict(parse_lawn_strings_ordered(tos_path.read_text(encoding="utf-8")))
    body_lines = repo_sections["ZOMBATAR_TOS"].splitlines()
    body_lines[0] = body_title

    merged = (
        "[ZOMBATAR_TOS_HEADER]\n"
        f"{header_title}\n\n"
        "[ZOMBATAR_TOS]\n"
        + "\n".join(body_lines)
        + "\n"
    )
    tos_path.write_text(merged, encoding="utf-8", newline="\n")


def main() -> None:
    env_patch_zip = os.environ.get("PVZ_ZH_PATCH_ZIP")
    env_patch_7z = os.environ.get("PVZ_ZH_PATCH_7Z")

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--goty-zip", type=Path, default=DEFAULT_GOTY_ZIP)
    parser.add_argument(
        "--patch-zip",
        type=Path,
        default=Path(env_patch_zip) if env_patch_zip else None,
        help="Path to PvZ Steam ZH .zip patch (or set PVZ_ZH_PATCH_ZIP)",
    )
    parser.add_argument(
        "--patch-7z",
        type=Path,
        default=Path(env_patch_7z) if env_patch_7z else None,
        help="Path to PvZ Steam ZH .7z patch (or set PVZ_ZH_PATCH_7Z)",
    )
    parser.add_argument("--overlay-dir", type=Path, default=DEFAULT_OVERLAY_DIR)
    parser.add_argument("--zh-dir", type=Path, default=DEFAULT_ZH_DIR)
    args = parser.parse_args()

    if args.patch_zip is None:
        parser.error("Missing --patch-zip (or set PVZ_ZH_PATCH_ZIP)")
    if args.patch_7z is None:
        parser.error("Missing --patch-7z (or set PVZ_ZH_PATCH_7Z)")
    if not args.patch_zip.is_file():
        parser.error(f"Patch .zip archive not found: {args.patch_zip}")
    if not args.patch_7z.is_file():
        parser.error(f"Patch .7z archive not found: {args.patch_7z}")
    if not args.goty_zip.is_file():
        parser.error(f"GOTY .zip archive not found: {args.goty_zip}")

    extractor = resolve_7z_extractor()

    with ZipFile(args.patch_zip) as zf:
        zip_pak = parse_pak(zf.read("main.pak"))

    z7_pak = parse_pak(
        extract_7z_member(args.patch_7z, "Steam版植物大战僵尸汉化补丁/main.pak", extractor)
    )
    z7_lawn_raw = extract_7z_member(
        args.patch_7z, "Steam版植物大战僵尸汉化补丁/properties/LawnStrings.txt", extractor
    )

    with ZipFile(args.goty_zip) as goty:
        xml_case_map = parse_resources_xml_case_map(goty)
        tex_counts = import_textures(goty, zip_pak, z7_pak, xml_case_map, args.overlay_dir)
        zip_dict, lawn_key_count = import_lawn_strings(goty, zip_pak, z7_lawn_raw, args.zh_dir)

    xml_updated, xml_kept = import_pvz_portable_xml(zip_dict, args.zh_dir)
    import_zombatar_tos(zip_pak, args.zh_dir)

    total_tex = sum(tex_counts.values())
    print(
        f"Imported {total_tex} overlay textures {tex_counts} -> {args.overlay_dir}\n"
        f"Updated LawnStrings.txt ({lawn_key_count} keys, UTF-8), pvz-portable.xml ({xml_updated} updated, {xml_kept} fallback), ZombatarTOS.txt -> {args.zh_dir}"
    )


if __name__ == "__main__":
    if sys.version_info < (3, 10):
        raise SystemExit("Python 3.10+ required")
    main()
