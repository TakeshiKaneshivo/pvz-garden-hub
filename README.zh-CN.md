# PvZ Garden Hub

[English](./README.md) · **简体中文**

## 项目介绍

PvZ Garden Hub 是《植物大战僵尸》一代年度版（GOTY）的非官方网页版。项目使用 PvZ-Portable 在浏览器中复原经典玩法，并保留原版美术、音乐和音效。

**[在线试玩](https://pvz.jingge.space/)**

## 项目功能

- **原版体验**：包含冒险、迷你游戏、益智、生存和禅境花园。选择「从零开始」即可从冒险 1-1 起步，按原版流程逐步解锁。
- **游客试玩**：无需注册即可游玩，刷新或关闭页面后，游客进度会清除。
- **云存档**：登录后可保存进度、保留历史备份，并恢复到较早的版本。
- **两种起点**：游客和账号存档均可选「从零开始」按原版流程解锁，或选「全解锁」直接体验植物和关卡。
- **无尽排行榜**：查看七种无尽模式的排名，并从云存档提交成绩。
- **沙盒练习**：在独立的练习模式中跳关、调整阳光或改变游戏速度。
- **中英双语**：在电脑和手机上都能切换大厅与游戏内的语言。游戏内的简体中文贴图和部分汉化补丁来自 Steam 社区指南。[查看汉化来源](./docs/third-party.zh-CN.md#简体中文汉化)

## 技术栈

| 模块 | 技术 |
| --- | --- |
| 前端 | Vue 3、TypeScript、Vite |
| 后端 | Node.js 22、Express 5、SQLite |
| 游戏引擎 | PvZ-Portable（C++20 经 Emscripten 编译为 WebAssembly） |
| 资源构建与部署 | Python 生成游戏资源，Docker Compose 部署 |

PvZ-Portable 是社区用 C++20 重新实现的 GOTY 引擎。它经 Emscripten 编译为 WebAssembly，在玩家的浏览器中运行，用 WebGL 绘制画面，通过 Web Audio 播放音乐和音效。[游戏引擎与原版体验](./docs/guide.zh-CN.md#游戏引擎与原版体验)

## 目录结构

| 目录 | 用途 |
| --- | --- |
| [`web/`](./web) | 大厅、游玩页和沙盒的前端 |
| [`server/`](./server) | 账号、云存档、备份和排行榜 |
| [`engine/`](./engine) | 游戏引擎补丁与扩展 |
| [`tools/`](./tools) | 字体生成、资源打包和 WASM 构建工具 |
| [`scripts/`](./scripts)、[`tests/`](./tests) | 测试脚本、测试用例和引擎辅助脚本 |
| [`assets-i18n/`](./assets-i18n)、[`assets-zh-overlay/`](./assets-zh-overlay) | 本地化文本、字体和简体中文贴图 |
| [`vendor/`](./vendor)、[`modern/`](./modern) | 预编译 WASM 归档、原版游戏资源和旧版运行时文件 |

## 部署指南

安装 Git、Docker 和 Docker Compose 插件后，执行以下命令。

```bash
git clone https://github.com/TakeshiKaneshivo/pvz-garden-hub.git
cd pvz-garden-hub
docker compose up -d --build
```

启动后打开 [http://localhost:3000](http://localhost:3000)。服务就绪时，[健康检查](http://localhost:3000/api/health) 返回 `{"ok":true}`。SQLite 数据库和存档备份保存在 Compose 的 `pvz_hub_data` 数据卷中。

## 详细文档与致谢

[详细指南](./docs/guide.zh-CN.md)包含游玩操作、本地开发、部署配置、测试和引擎构建说明。

PvZ Garden Hub 从 [leonardoscheitz/pvz-browser](https://github.com/leonardoscheitz/pvz-browser) 游玩站点 fork 而来，沿用其基于 [PvZ-Portable](https://github.com/wszqkzqk/PvZ-Portable) 的引擎方案。本项目对引擎源码应用补丁，再编译为 WebAssembly。原版游戏、汉化资源与组件许可见[第三方来源与许可](./docs/third-party.zh-CN.md)。
