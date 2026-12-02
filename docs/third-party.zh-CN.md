# 第三方来源与许可

[English](./third-party.md) · **简体中文** · [项目首页](../README.zh-CN.md)

## 项目与引擎来源

- **仓库上游**是 pvz-browser 游玩站点。PvZ Garden Hub 直接 fork 自该项目。pvz-browser 将 PvZ-Portable 的 WebAssembly 构建与 GOTY 游戏资源整合在一起，提供浏览器游玩入口。[leonardoscheitz/pvz-browser](https://github.com/leonardoscheitz/pvz-browser)
- **引擎上游**是 PvZ-Portable。它是社区用 C++20 重新实现的 GOTY 引擎，自身支持 WebAssembly。Garden Hub 的构建脚本使用固定提交 `2493154`，应用项目补丁后编译为在浏览器中运行的 WebAssembly。[PvZ-Portable 源码版本 `2493154`](https://github.com/wszqkzqk/PvZ-Portable/tree/2493154028b8542a58bc2caed14fda83b1b7c57e)

## 原版游戏

《植物大战僵尸》年度版（GOTY）的原版美术、音频、文本和商标归 PopCap Games / Electronic Arts 所有。

## 组件许可

| 组件 | 来源与许可 |
| --- | --- |
| PvZ-Portable | 本项目对引擎的改动见 [`engine/garden.inc`](../engine/garden.inc) 和[补丁脚本](../scripts/patch_garden_engine.py)。[LGPL-3.0-or-later](../licenses/PvZ-Portable-LGPL.txt) · [GPL 许可原文](../licenses/GPL.txt) |
| PopCap Games Framework | 项目包含部分框架代码。[许可原文](../licenses/PopCap-Framework.txt) |
| fcaseopen | 项目包含部分组件代码。[许可原文](../licenses/fcaseopen.txt) |
| Boxedwine | [`modern/`](../modern) 中的旧版运行时包含 Boxedwine。[许可原文](../modern/LICENSE-Boxedwine.txt) |
| Noto Sans SC | [字体生成脚本](../tools/gen-zh-fonts.py)使用该字体生成游戏内的简体中文位图字体。[SIL Open Font License 1.1](../assets-i18n/fonts/OFL.txt) |

## 简体中文汉化

[`assets-zh-overlay/`](../assets-zh-overlay) 中的简体中文贴图与相关汉化补丁参考以下 Steam 社区指南，汉化成果归各自作者所有。PvZ Garden Hub 是用于学习、研究和保存的非官方、非商业项目。

- [植物大战僵尸汉化中文指南](https://steamcommunity.com/sharedfiles/filedetails/?id=2779596685)
- [植物大战僵尸 Steam 年度版官中移植汉化补丁](https://steamcommunity.com/sharedfiles/filedetails/?id=3808312584)
