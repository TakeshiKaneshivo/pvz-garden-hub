#!/usr/bin/env python3
"""Generate UTF-8 bitmap font descriptors and 2D PNG atlases for Simplified Chinese PvZ."""

from __future__ import annotations

import argparse
import os
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable
from zipfile import ZipFile

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_GOTY_ZIP = ROOT / "modern" / "pvz-goty.zip"
DEFAULT_ZH_DIR = ROOT / "assets-i18n" / "zh"
DEFAULT_FONT_PATH = ROOT / "assets-i18n" / "fonts" / "NotoSansSC-Variable.ttf"
DEFAULT_OUT_DIR = ROOT / "assets-i18n" / "zh" / "data-generated"

FALLBACK_EXTRA_CHARS = (
    "®©°·—…“”‘’！？，。、：；（）《》【】「」"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
    "~!@#$%^&*()-_=+[{]};:'\",<.>/?"
)


@dataclass(frozen=True)
class LayerStyle:
    layer_name: str
    image_stem: str
    kind: str  # "alpha", "rgba_outline", "rgba_inset"
    fill_rgb: tuple[int, int, int] = (255, 255, 255)
    outline_rgb: tuple[int, int, int, int] = (0, 0, 0, 255)
    outline_px: int = 0
    shadow_offset: tuple[int, int] = (0, 0)
    shadow_alpha: int = 0
    color_mult: str | None = None


@dataclass(frozen=True)
class FontSpec:
    txt_name: str
    point_size: int
    render_px: int
    weight: int
    ascent: int
    ascent_padding: int
    line_spacing_offset: int
    space_width: int
    atlas_width: int
    layers: tuple[LayerStyle, ...]
    # Share exact atlas PNGs when descriptors only differ by layer set (e.g. BrianneTod32Black)
    generate_images: bool = True


# Styles and metrics derived directly from modern/pvz-goty.zip data/*.txt + PNG/GIF inspection.
FONT_SPECS: tuple[FontSpec, ...] = (
    FontSpec(
        txt_name="Pico129.txt",
        point_size=9, render_px=11, weight=450,
        ascent=10, ascent_padding=0, line_spacing_offset=0, space_width=3,
        atlas_width=1024,
        layers=(LayerStyle("Main", "Pico129", "alpha"),),
    ),
    FontSpec(
        txt_name="Pix118Bold.txt",
        point_size=8, render_px=11, weight=600,
        ascent=10, ascent_padding=0, line_spacing_offset=0, space_width=4,
        atlas_width=1024,
        layers=(LayerStyle("Main", "Pix118Bold", "alpha"),),
    ),
    FontSpec(
        txt_name="BrianneTod12.txt",
        point_size=12, render_px=13, weight=500,
        ascent=14, ascent_padding=0, line_spacing_offset=0, space_width=4,
        atlas_width=1024,
        layers=(LayerStyle("Main", "BrianneTod12", "alpha"),),
    ),
    FontSpec(
        txt_name="BrianneTod16.txt",
        point_size=16, render_px=16, weight=500,
        ascent=19, ascent_padding=0, line_spacing_offset=0, space_width=5,
        atlas_width=1024,
        layers=(LayerStyle("Main", "BrianneTod16", "alpha"),),
    ),
    FontSpec(
        txt_name="ContinuumBold14.txt",
        point_size=14, render_px=15, weight=650,
        ascent=23, ascent_padding=4, line_spacing_offset=-4, space_width=5,
        atlas_width=1024,
        layers=(LayerStyle("Main", "ContinuumBold14", "alpha"),),
    ),
    FontSpec(
        txt_name="ContinuumBold14outback.txt",
        point_size=14, render_px=15, weight=650,
        ascent=23, ascent_padding=4, line_spacing_offset=-4, space_width=5,
        atlas_width=1024,
        layers=(LayerStyle("Main", "ContinuumBold14outback", "alpha"),),
    ),
    FontSpec(
        txt_name="HouseofTerror16.txt",
        point_size=16, render_px=17, weight=700,
        ascent=24, ascent_padding=2, line_spacing_offset=-11, space_width=5,
        atlas_width=1024,
        layers=(
            LayerStyle("Outline", "HouseofTerror16Outline", "rgba_outline", outline_px=2, outline_rgb=(0, 0, 0, 255)),
            LayerStyle("Main", "HouseofTerror16", "alpha"),
        ),
    ),
    FontSpec(
        txt_name="HouseofTerror20.txt",
        point_size=20, render_px=22, weight=700,
        ascent=31, ascent_padding=3, line_spacing_offset=0, space_width=7,
        atlas_width=2048,
        layers=(
            LayerStyle("Outline", "HouseofTerror20Outline", "rgba_outline", outline_px=2, outline_rgb=(0, 0, 0, 255)),
            LayerStyle("Main", "HouseofTerror20", "alpha"),
        ),
    ),
    FontSpec(
        txt_name="HouseofTerror28.txt",
        point_size=28, render_px=30, weight=750,
        ascent=41, ascent_padding=3, line_spacing_offset=0, space_width=9,
        atlas_width=2048,
        layers=(
            LayerStyle("Main", "HouseofTerror28", "rgba_outline", fill_rgb=(255, 255, 255), outline_px=2, outline_rgb=(0, 0, 0, 255)),
        ),
    ),
    FontSpec(
        txt_name="BrianneTod32.txt",
        point_size=32, render_px=32, weight=700,
        ascent=42, ascent_padding=3, line_spacing_offset=3, space_width=11,
        atlas_width=2048,
        layers=(
            LayerStyle("Outline", "BrianneTod32Outline", "alpha", outline_px=2, color_mult="0"),
            LayerStyle("Main", "BrianneTod32", "alpha"),
        ),
    ),
    FontSpec(
        txt_name="BrianneTod32Black.txt",
        point_size=32, render_px=32, weight=700,
        ascent=42, ascent_padding=3, line_spacing_offset=3, space_width=11,
        atlas_width=2048,
        layers=(
            LayerStyle("Main", "BrianneTod32", "alpha"),
        ),
        generate_images=False,  # Reuses _BrianneTod32.png generated by BrianneTod32.txt
    ),
    FontSpec(
        txt_name="DwarvenTodcraft12.txt",
        point_size=12, render_px=13, weight=650,
        ascent=15, ascent_padding=3, line_spacing_offset=0, space_width=7,
        atlas_width=1024,
        layers=(
            LayerStyle("Main", "DwarvenTodcraft12", "rgba_inset", fill_rgb=(255, 255, 255), outline_px=1, outline_rgb=(0, 0, 0, 180), shadow_offset=(1, 1), shadow_alpha=150),
        ),
    ),
    FontSpec(
        txt_name="DwarvenTodcraft15.txt",
        point_size=15, render_px=16, weight=650,
        ascent=18, ascent_padding=0, line_spacing_offset=0, space_width=9,
        atlas_width=1024,
        layers=(
            LayerStyle("Main", "DwarvenTodcraft15", "rgba_inset", fill_rgb=(255, 255, 255), outline_px=1, outline_rgb=(0, 0, 0, 200), shadow_offset=(1, 1), shadow_alpha=160),
        ),
    ),
    FontSpec(
        txt_name="DwarvenTodcraft18.txt",
        point_size=18, render_px=19, weight=700,
        ascent=21, ascent_padding=0, line_spacing_offset=0, space_width=11,
        atlas_width=1024,
        layers=(
            LayerStyle("Main", "DwarvenTodcraft18", "rgba_inset", fill_rgb=(255, 255, 255), outline_px=1, outline_rgb=(0, 0, 0, 220), shadow_offset=(1, 1), shadow_alpha=180),
        ),
    ),
    FontSpec(
        txt_name="DwarvenTodcraft18Yellow.txt",
        point_size=18, render_px=19, weight=700,
        ascent=21, ascent_padding=0, line_spacing_offset=0, space_width=11,
        atlas_width=1024,
        layers=(
            LayerStyle("Main", "DwarvenTodcraft18Yellow", "rgba_inset", fill_rgb=(213, 159, 43), outline_px=1, outline_rgb=(0, 0, 0, 180), shadow_offset=(1, 1), shadow_alpha=140),
        ),
    ),
    FontSpec(
        txt_name="DwarvenTodcraft18GreenInset.txt",
        point_size=18, render_px=19, weight=700,
        ascent=21, ascent_padding=0, line_spacing_offset=0, space_width=11,
        atlas_width=1024,
        layers=(
            LayerStyle("Main", "DwarvenTodcraft18GreenInset", "rgba_inset", fill_rgb=(0, 196, 0), outline_px=1, outline_rgb=(0, 0, 0, 175), shadow_offset=(1, 1), shadow_alpha=140),
        ),
    ),
    FontSpec(
        txt_name="DwarvenTodcraft18BrightGreenInset.txt",
        point_size=18, render_px=19, weight=700,
        ascent=21, ascent_padding=0, line_spacing_offset=0, space_width=11,
        atlas_width=1024,
        layers=(
            LayerStyle("Main", "DwarvenTodcraft18BrightGreenInset", "rgba_inset", fill_rgb=(1, 233, 1), outline_px=1, outline_rgb=(0, 0, 0, 175), shadow_offset=(1, 1), shadow_alpha=140),
        ),
    ),
    FontSpec(
        txt_name="DwarvenTodcraft24.txt",
        point_size=24, render_px=25, weight=700,
        ascent=27, ascent_padding=0, line_spacing_offset=0, space_width=14,
        atlas_width=2048,
        layers=(
            LayerStyle("Main", "DwarvenTodcraft24", "rgba_inset", fill_rgb=(255, 255, 255), outline_px=2, outline_rgb=(0, 0, 0, 220), shadow_offset=(1, 1), shadow_alpha=180),
        ),
    ),
    FontSpec(
        txt_name="DwarvenTodcraft36GreenInset.txt",
        point_size=36, render_px=34, weight=750,
        ascent=48, ascent_padding=12, line_spacing_offset=0, space_width=21,
        atlas_width=2048,
        layers=(
            LayerStyle("Main", "DwarvenTodcraft36GreenInset", "rgba_inset", fill_rgb=(0, 196, 0), outline_px=2, outline_rgb=(0, 0, 0, 190), shadow_offset=(2, 2), shadow_alpha=150),
        ),
    ),
    FontSpec(
        txt_name="DwarvenTodcraft36BrightGreenInset.txt",
        point_size=36, render_px=34, weight=750,
        ascent=48, ascent_padding=12, line_spacing_offset=0, space_width=21,
        atlas_width=2048,
        layers=(
            LayerStyle("Main", "DwarvenTodcraft36BrightGreenInset", "rgba_inset", fill_rgb=(1, 233, 1), outline_px=2, outline_rgb=(0, 0, 0, 190), shadow_offset=(2, 2), shadow_alpha=150),
        ),
    ),
)


def verify_goty_descriptors(goty_zip: Path) -> None:
    """Sanity-check that all 20 GOTY descriptors exist in pvz-goty.zip."""
    with ZipFile(goty_zip) as zf:
        goty_txts = {
            Path(name).name
            for name in zf.namelist()
            if name.startswith("data/") and name.endswith(".txt")
        }
    expected = {spec.txt_name for spec in FONT_SPECS}
    missing = expected - goty_txts
    if missing:
        raise RuntimeError(f"Missing expected font descriptors in {goty_zip}: {sorted(missing)}")


def collect_glyphs(zh_dir: Path) -> list[str]:
    """Scan all ZH text/XML files and combine with ASCII + CJK punctuation."""
    chars: set[str] = set()
    for p in sorted(zh_dir.iterdir()):
        if p.is_file() and p.suffix in (".txt", ".xml"):
            for ch in p.read_text(encoding="utf-8"):
                if ord(ch) > 0x20 and ch != "\\":
                    chars.add(ch)
    for ch in FALLBACK_EXTRA_CHARS:
        if ord(ch) > 0x20 and ch != "\\":
            chars.add(ch)
    # Deterministic order: ASCII first, then sorted Unicode codepoints.
    return sorted(chars, key=lambda c: (ord(c) >= 0x80, ord(c)))


def quote_desc_char(ch: str) -> str:
    """Format a single character safely for SexyApp DescParser."""
    if ch == "'":
        return '"\'"'
    if ch == "\\":
        return "'\\\\'"
    return f"'{ch}'"


def load_ttf(font_path: Path, px: int, weight: int) -> ImageFont.FreeTypeFont:
    font = ImageFont.truetype(str(font_path), px)
    try:
        font.set_variation_by_axes([weight])
    except Exception:
        pass
    return font


def measure_glyphs(
    font: ImageFont.FreeTypeFont,
    chars: Iterable[str],
    pad_x: int,
) -> list[tuple[str, int, int, int]]:
    """Return list of (ch, advance_width, cell_width, x_draw_offset) for each glyph."""
    metrics: list[tuple[str, int, int, int]] = []
    for ch in chars:
        bbox = font.getbbox(ch, anchor="ls")
        adv = max(1, round(font.getlength(ch)))
        if bbox is None:
            metrics.append((ch, adv, max(1, adv + pad_x * 2), pad_x))
            continue
        left, _top, right, _bottom = bbox
        glyph_w = max(1, right - left)
        x_draw = pad_x - left
        cell_w = max(adv + pad_x * 2, glyph_w + pad_x * 2)
        metrics.append((ch, adv, cell_w, x_draw))
    return metrics


def pack_rects(metrics: list[tuple[str, int, int, int]], cell_h: int, atlas_w: int) -> tuple[list[tuple[int, int, int, int]], int]:
    """Tight 2D row packing with 1px gutter; returns (rects, atlas_height)."""
    rects: list[tuple[int, int, int, int]] = []
    x = 0
    y = 0
    row_h = cell_h
    for _ch, _adv, cell_w, _x_draw in metrics:
        if cell_w > atlas_w:
            raise ValueError(f"Glyph cell width {cell_w} exceeds atlas width {atlas_w}")
        if x + cell_w > atlas_w:
            x = 0
            y += row_h + 1
        rects.append((x, y, cell_w, cell_h))
        x += cell_w + 1
    total_h = y + row_h
    if total_h > 2048:
        raise ValueError(f"Packed atlas height {total_h} exceeds 2048px limit (width={atlas_w})")
    return rects, total_h


def draw_styled_atlas(
    spec: FontSpec,
    layer: LayerStyle,
    font: ImageFont.FreeTypeFont,
    metrics: list[tuple[str, int, int, int]],
    rects: list[tuple[int, int, int, int]],
    atlas_w: int,
    atlas_h: int,
    baseline_y: int,
) -> tuple[Path, Image.Image]:
    """Render one layer's bitmap atlas image."""
    if layer.kind == "alpha":
        img = Image.new("L", (atlas_w, atlas_h), 0)
        draw = ImageDraw.Draw(img)
        for (ch, _adv, _cw, x_draw), (rx, ry, _rw, _rh) in zip(metrics, rects):
            draw.text(
                (rx + x_draw, ry + baseline_y),
                ch,
                font=font,
                fill=255,
                anchor="ls",
                stroke_width=layer.outline_px,
                stroke_fill=255 if layer.outline_px else None,
            )
        # Quantize alpha to 16 evenly spaced levels (4-bit palette PNG, matching GOTY's _HouseofTerror*.png).
        quant_bytes = bytes((v + 8) // 17 for v in img.tobytes())
        pal_img = Image.frombytes("P", img.size, quant_bytes)
        palette = []
        for i in range(16):
            g = i * 17
            palette.extend((g, g, g))
        palette.extend([0] * (768 - len(palette)))
        pal_img.putpalette(palette)
        return Path(f"_{layer.image_stem}.png"), pal_img

    # Full RGBA styled atlas (outline-only or fill + outline + shadow)
    img = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))

    # Optional drop shadow pass first
    if layer.shadow_alpha > 0 and layer.shadow_offset != (0, 0):
        shadow_mask = Image.new("L", (atlas_w, atlas_h), 0)
        sdraw = ImageDraw.Draw(shadow_mask)
        sx, sy = layer.shadow_offset
        for (ch, _adv, _cw, x_draw), (rx, ry, _rw, _rh) in zip(metrics, rects):
            sdraw.text(
                (rx + x_draw + sx, ry + baseline_y + sy),
                ch,
                font=font,
                fill=layer.shadow_alpha,
                anchor="ls",
                stroke_width=layer.outline_px,
                stroke_fill=layer.shadow_alpha if layer.outline_px else None,
            )
        shadow_rgba = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
        shadow_rgba.putalpha(shadow_mask)
        img.alpha_composite(shadow_rgba)

    if layer.kind == "rgba_outline" and layer.outline_px > 0 and layer.fill_rgb == (255, 255, 255) and len(spec.layers) > 1:
        # Outline-only layer (e.g. HouseofTerror16Outline / HouseofTerror20Outline)
        out_mask = Image.new("L", (atlas_w, atlas_h), 0)
        odraw = ImageDraw.Draw(out_mask)
        for (ch, _adv, _cw, x_draw), (rx, ry, _rw, _rh) in zip(metrics, rects):
            odraw.text(
                (rx + x_draw, ry + baseline_y),
                ch,
                font=font,
                fill=layer.outline_rgb[3],
                anchor="ls",
                stroke_width=layer.outline_px,
                stroke_fill=layer.outline_rgb[3],
            )
        out_rgba = Image.new("RGBA", (atlas_w, atlas_h), (layer.outline_rgb[0], layer.outline_rgb[1], layer.outline_rgb[2], 0))
        out_rgba.putalpha(out_mask)
        img.alpha_composite(out_rgba)
    else:
        # Single-layer RGBA with outline + colored fill
        fg = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
        fdraw = ImageDraw.Draw(fg)
        for (ch, _adv, _cw, x_draw), (rx, ry, _rw, _rh) in zip(metrics, rects):
            fdraw.text(
                (rx + x_draw, ry + baseline_y),
                ch,
                font=font,
                fill=(*layer.fill_rgb, 255),
                anchor="ls",
                stroke_width=layer.outline_px,
                stroke_fill=layer.outline_rgb if layer.outline_px else None,
            )
        img.alpha_composite(fg)

    # Quantize to 64-color paletted PNG with full alpha for compact bundle size.
    quantized = img.quantize(colors=64, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    return Path(f"{layer.image_stem}.png"), quantized


def format_descriptor(
    spec: FontSpec,
    metrics: list[tuple[str, int, int, int]],
    rects: list[tuple[int, int, int, int]],
    pad_x: int,
    offset_y: int,
) -> str:
    """Emit UTF-8 SexyApp ImageFont descriptor matching GOTY layer conventions."""
    lines: list[str] = []

    def emit_wrapped(name: str, items: list[str], per_line: int = 16) -> None:
        lines.append(f"Define {name}")
        chunks = [items[i : i + per_line] for i in range(0, len(items), per_line)]
        for idx, chunk in enumerate(chunks):
            prefix = "  ( " if idx == 0 else "    "
            suffix = ");" if idx == len(chunks) - 1 else ","
            lines.append(prefix + ", ".join(chunk) + suffix)
        lines.append("")

    emit_wrapped("CharList", [quote_desc_char(m[0]) for m in metrics], per_line=16)
    emit_wrapped("WidthList", [f"{m[1]:3d}" for m in metrics], per_line=16)
    emit_wrapped(
        "RectList",
        [f"({rx:4d},{ry:4d},{rw:3d},{rh:3d})" for rx, ry, rw, rh in rects],
        per_line=6,
    )
    # Shift drawing left by pad_x so outline padding doesn't push spacing, and align baseline_y to spec.ascent.
    ox = -pad_x
    emit_wrapped("OffsetList", [f"({ox:3d},{offset_y:3d})" for _ in metrics], per_line=8)

    for layer in spec.layers:
        ln = layer.layer_name
        lines.append(f"CreateLayer               {ln};")
        lines.append(f"LayerSetImage             {ln} '{layer.image_stem}';")
        lines.append(f"LayerSetAscent            {ln} {spec.ascent};")
        lines.append(f"LayerSetCharWidths        {ln} CharList WidthList;")
        lines.append(f"LayerSetCharWidths        {ln} (' ') ({spec.space_width});")
        lines.append(f"LayerSetImageMap          {ln} CharList RectList;")
        lines.append(f"LayerSetCharOffsets       {ln} CharList OffsetList;")
        lines.append(f"LayerSetAscentPadding     {ln} {spec.ascent_padding};")
        lines.append(f"LayerSetLineSpacingOffset {ln} {spec.line_spacing_offset};")
        lines.append(f"LayerSetPointSize         {ln} {spec.point_size};")
        if layer.color_mult is not None:
            lines.append(f"LayerSetColorMult         {ln} {layer.color_mult};")

    lines.append(f"SetDefaultPointSize  {spec.point_size};")
    lines.append("")
    return "\n".join(lines)


def choose_baseline(font: ImageFont.FreeTypeFont, chars: list[str], spec: FontSpec, max_outline: int, max_shadow_y: int) -> tuple[int, int, int]:
    """Pack tightly inside cell_h while offsetting baseline_y to match spec.ascent."""
    min_top = 0
    max_bottom = 0
    for ch in chars:
        bbox = font.getbbox(ch, anchor="ls")
        if bbox is not None:
            min_top = min(min_top, bbox[1])
            max_bottom = max(max_bottom, bbox[3])
    needed_above = -min_top + max_outline + 1
    needed_below = max_bottom + max_outline + max_shadow_y + 1
    cell_h = needed_above + needed_below
    baseline_y = needed_above
    offset_y = spec.ascent - baseline_y
    return baseline_y, cell_h, offset_y


def _generate_one(args: tuple[FontSpec, list[str], Path, Path]) -> tuple[str, list[str], int]:
    spec, chars, font_path, out_dir = args
    font = load_ttf(font_path, spec.render_px, spec.weight)
    max_outline = max((l.outline_px for l in spec.layers), default=0)
    max_shadow_x = max((abs(l.shadow_offset[0]) for l in spec.layers), default=0)
    max_shadow_y = max((max(0, l.shadow_offset[1]) for l in spec.layers), default=0)
    pad_x = max_outline + max(0, max_shadow_x)

    baseline_y, cell_h, offset_y = choose_baseline(font, chars, spec, max_outline, max_shadow_y)
    metrics = measure_glyphs(font, chars, pad_x=pad_x)
    rects, atlas_h = pack_rects(metrics, cell_h=cell_h, atlas_w=spec.atlas_width)

    desc_text = format_descriptor(spec, metrics, rects, pad_x=pad_x, offset_y=offset_y)
    (out_dir / spec.txt_name).write_text(desc_text, encoding="utf-8")

    logs: list[str] = []
    png_bytes = 0
    if spec.generate_images:
        for layer in spec.layers:
            img_rel, img = draw_styled_atlas(
                spec, layer, font, metrics, rects,
                atlas_w=spec.atlas_width, atlas_h=atlas_h, baseline_y=baseline_y,
            )
            img_path = out_dir / img_rel
            save_kwargs = {"format": "PNG", "compress_level": 6}
            if img.mode == "P" and img_rel.name.startswith("_"):
                save_kwargs["bits"] = 4
            img.save(img_path, **save_kwargs)
            sz = img_path.stat().st_size
            png_bytes += sz
            logs.append(f"  {spec.txt_name:40s} -> {img_rel.name:38s} ({spec.atlas_width}x{atlas_h}, {sz // 1024} KB)")
    else:
        logs.append(f"  {spec.txt_name:40s} -> (shares _{spec.layers[0].image_stem}.png)")
    return spec.txt_name, logs, png_bytes


def generate_fonts(goty_zip: Path, zh_dir: Path, font_path: Path, out_dir: Path) -> None:
    from concurrent.futures import ThreadPoolExecutor

    t0 = time.monotonic()
    verify_goty_descriptors(goty_zip)
    if not font_path.is_file():
        raise FileNotFoundError(f"Font file not found: {font_path}")

    chars = collect_glyphs(zh_dir)
    print(f"Collected {len(chars)} unique glyphs from {zh_dir}")

    out_dir = out_dir.resolve()
    out_dir.parent.mkdir(parents=True, exist_ok=True)

    total_png_bytes = 0
    with tempfile.TemporaryDirectory(dir=out_dir.parent) as tmp:
        staging = Path(tmp) / "data-generated"
        staging.mkdir(parents=True)

        tasks = [(spec, chars, font_path, staging) for spec in FONT_SPECS]
        with ThreadPoolExecutor(max_workers=8) as ex:
            for _name, logs, png_bytes in ex.map(_generate_one, tasks):
                total_png_bytes += png_bytes
                for line in logs:
                    print(line)

        previous = Path(tmp) / "previous"
        if out_dir.exists():
            out_dir.rename(previous)
        try:
            os.replace(staging, out_dir)
        except OSError:
            if previous.exists():
                previous.rename(out_dir)
            raise

    dt = time.monotonic() - t0
    print(f"Generated 20 descriptors + atlases in {dt:.2f}s (raw PNG total: {total_png_bytes / (1024 * 1024):.2f} MB)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--goty", type=Path, default=DEFAULT_GOTY_ZIP)
    parser.add_argument("--zh-dir", type=Path, default=DEFAULT_ZH_DIR)
    parser.add_argument("--font", type=Path, default=DEFAULT_FONT_PATH)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR)
    args = parser.parse_args()
    generate_fonts(args.goty, args.zh_dir, args.font, args.out)


if __name__ == "__main__":
    main()
