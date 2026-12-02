# Third-party sources and licenses

**English** · [简体中文](./third-party.zh-CN.md) · [README](../README.md)

## Project and engine origins

- **Repository upstream.** PvZ Garden Hub is a direct fork of the pvz-browser play site, which integrates a WebAssembly build of PvZ-Portable with GOTY game assets. [leonardoscheitz/pvz-browser](https://github.com/leonardoscheitz/pvz-browser)
- **Engine upstream.** PvZ-Portable is a community C++20 reimplementation of GOTY with built-in support for WebAssembly. Garden Hub's build script takes the pinned commit `2493154`, applies the project's patches, and compiles the engine to WebAssembly for the browser. [PvZ-Portable source at `2493154`](https://github.com/wszqkzqk/PvZ-Portable/tree/2493154028b8542a58bc2caed14fda83b1b7c57e)

## Original game

The original artwork, audio, text, and trademarks of *Plants vs. Zombies: Game of the Year Edition* belong to PopCap Games / Electronic Arts.

## Component licenses

| Component | Source and license |
| --- | --- |
| PvZ-Portable | Garden Hub's changes are in [`engine/garden.inc`](../engine/garden.inc) and [the patch script](../scripts/patch_garden_engine.py). [LGPL-3.0-or-later](../licenses/PvZ-Portable-LGPL.txt) · [GPL text](../licenses/GPL.txt) |
| PopCap Games Framework | The project includes parts of the framework. [License](../licenses/PopCap-Framework.txt) |
| fcaseopen | The project includes parts of this component. [License](../licenses/fcaseopen.txt) |
| Boxedwine | The legacy runtime in [`modern/`](../modern) includes Boxedwine. [License](../modern/LICENSE-Boxedwine.txt) |
| Noto Sans SC | The [font generator](../tools/gen-zh-fonts.py) uses this font for the Simplified Chinese in-game bitmap fonts. [SIL Open Font License 1.1](../assets-i18n/fonts/OFL.txt) |

## Simplified Chinese localization

The Simplified Chinese textures and related patches in [`assets-zh-overlay/`](../assets-zh-overlay) draw on the Steam Community guides below. Their work belongs to the respective authors. PvZ Garden Hub is an unofficial, non-commercial project for learning, research, and preservation.

- [Plants vs. Zombies Chinese Localization Guide](https://steamcommunity.com/sharedfiles/filedetails/?id=2779596685)
- [Plants vs. Zombies Steam GOTY Chinese Localization Patch](https://steamcommunity.com/sharedfiles/filedetails/?id=3808312584)
