# PvZ Garden Hub（植物大战僵尸一代网页版）

*Plants vs. Zombies GOTY 网页版 — 多账户云端存档 · 历史版本备份 · 无尽模式排行榜*

[English](./README.md) | **简体中文**

---

**PvZ Garden Hub** 是一个可在浏览器中原生运行《植物大战僵尸年度版（GOTY）》的全栈 Web 应用，提供多账户云端存档、历史版本备份与恢复、存档冲突解决、断网离线保存队列、服务端权威无尽排行榜、隔离沙盒练习模式，以及网页端与游戏内的中英双语本地化支持。

## 功能特性

- **浏览器原生 PvZ 年度版引擎**
  - 基于社区版 `PvZ-Portable`（C++ 经 Emscripten 编译为 WebAssembly），使用 WebGL 渲染画面、Web Audio API 播放音乐与音效。
  - 完整支持 **冒险模式**、**迷你游戏**、**益智模式**、**生存模式**、**禅境花园**、**图鉴**、**僵尸大头贴（Zombatar）** 及全部无尽模式。
- **多账户体系与云端存档**
  - 支持用户名与密码注册登录（`scrypt` 加盐密码哈希 + `HttpOnly` / `SameSite=Lax` 会话 Cookie，有效期 30 天）。
  - 单账号最多可创建 **20 个云端存档**，新建时可选择两种不可变初始模式：
    - **从零开始（From Zero）**：从冒险模式 1-1 起步，体验原版解锁流程。
    - **全解锁（Full Unlock）**：直接解锁全部植物、关卡、戴夫商店升级与五大无尽模式，同时保留原版阳光、冷却与战斗规则（无尽纪录从 0 起算）。
- **历史版本备份、冲突解决与离线队列**
  - 每个云端存档自动保留最近 **10 个版本快照**，支持一键恢复任意历史备份（恢复后生成新的修订版本）。
  - 基于存档修订号（`revision`）的乐观并发控制，发生 `409` 冲突时提供**三向选择**（保留云端 / 覆盖云端 / 另存为冲突副本）。
  - 内置 **IndexedDB 离线保存队列**（`pvz-hub-offline-v1`），网络异常时自动将存档变更暂存本地，联网后可随时重试上传，或在下次加载/退出登录时决定合并或丢弃。
- **服务端权威无尽排行榜**
  - 支持 **7 个无尽模式**：
    - 生存模式（泳池无尽 / 白天无尽 / 黑夜无尽 / 浓雾无尽 / 屋顶无尽）：按**完成旗数**排名
    - 砸罐子无尽、我是僵尸无尽：按**连胜次数**排名
  - 成绩由服务端直接解析并校验二进制 `user1.dat` 存档，不采信前端直接上报的分数数值。（注：由于游戏引擎在浏览器本地运行，排行榜成绩仍源自客户端上传的 `user1.dat` 存档文件。）
  - 保存云端存档时自动检测个人新纪录并弹窗提示一键提交；排行榜面板支持查看个人提交历史及存档来源标签（`从零开始` / `全解锁`）。
- **游客模式与隔离沙盒模式**
  - **游客模式**：无需注册账号即可直接游玩（可选 *从零体验* 或 *全解锁体验*），进度仅保存在当前页面内存中，刷新或关闭后自动清空。
  - **沙盒练习模式**（`/sandbox.html`）：与云端存档和排行榜完全隔离。提供 1-1 至 5-10 跳关、阳光与金币修改、游戏速度切换（慢速 / 正常 / 快速）、免费种植、无限阳光、无冷却、治疗植物、清除僵尸、冰冻减速僵尸，以及实验性融合模式（Fusion）开关。
- **中英双语界面与游戏内简体中文本地化**
  - 网页大厅、游玩页与游戏内资源均支持 **简体中文** 与 **English** 切换。
  - 构建管线使用开源 `Noto Sans SC` 字体自动生成 UTF-8 位图字体图集，结合本地化 `LawnStrings.txt` / `pvz-portable.xml` 与简体中文贴图叠加层，按语言拆分打包资源。
- **桌面端与移动端适配**
  - PvZ 主题响应式界面，提供可收起的极简纯图标顶部工具栏、独立音乐/音效音量滑块、网页全屏切换与手机全屏视野指南、玩家名称软键盘输入桥接与可关闭的横屏提示。

## 技术栈

| 层级 | 使用技术 |
| --- | --- |
| **游戏引擎与运行时** | `PvZ-Portable`（C++ → Emscripten / CMake / Ninja 编译为 WebAssembly）、WebGL、Web Audio API、Emscripten MEMFS |
| **前端（`web/`）** | Vue 3（`^3.5.13`）、TypeScript（`^5.7.3`）、Vite 6（`^6.0.11`）多页应用（`index.html`、`play.html`、`sandbox.html`）、IndexedDB、LocalStorage |
| **后端（`server/`）** | Node.js 22、Express 5（`^5.1.0`）、TypeScript（`^5.8.3`）、`better-sqlite3`（`^11.9.1`，SQLite WAL 模式）、`cookie-parser`、Node `crypto`（`scrypt` + SHA-256）、PopCap 二进制存档解析与校验器（`users.dat` v14、`user1.dat` v12、`game*.v4`） |
| **资源与本地化管线（`tools/`）** | Python 3.12+、Pillow（`>=10.0.0`）、`Noto Sans SC`（SIL OFL 1.1）位图字体图集生成器、PopCap XOR-0xF7 `.pak` 解包与分块 gzip 资源打包器 |
| **测试与部署** | Vitest + Supertest（后端测试）、Playwright + Python `unittest`（端到端验收测试）、多阶段 Docker & Docker Compose |

## 如何使用

### 方式一：Docker Compose 一键部署（推荐）

执行一条命令即可自动完成字体/资源打包、前端构建、后端编译与启动：

```bash
docker compose up -d --build
```

启动后在浏览器访问 **http://localhost:3000**。
- SQLite 数据库（`hub.sqlite`）与存档快照持久化保存在挂载至 `/data` 的 `pvz_hub_data` 卷中。
- 健康检查接口：`GET /api/health`。

### 方式二：本地开发运行

**环境准备：** Node.js 22+ 与 Python 3.12+（含 `pip`）。

1. **生成简体中文字体图集并构建拆分游戏资源包（`dist-assets/`）：**

   ```bash
   pip install -r tools/requirements.txt
   python3 tools/gen-zh-fonts.py
   python3 tools/build-assets.py
   ```

2. **启动后端服务（端口 `3000`）：**

   ```bash
   cd server
   npm ci
   npm run dev
   ```

3. **启动前端开发服务器（端口 `5173`）：**

   ```bash
   cd web
   npm ci
   npm run dev
   ```

   Vite 会自动将 `/api`、`/assets` 与 `/assets-manifest.json` 代理至 `http://localhost:3000`。在浏览器打开 **http://localhost:5173** 即可游玩。

#### 非 Docker 生产环境构建

```bash
cd web && npm ci && npm run build
cd ../server && npm ci && npm run build && npm start
```

### 环境变量说明

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | HTTP 服务监听端口 |
| `DATA_DIR` | `./data`（Docker 中为 `/data`） | SQLite 数据库与存档快照存储目录 |
| `STATIC_DIR` | `../web/dist`（Docker 中为 `/app/web/dist`） | 构建后的前端静态文件目录 |
| `ASSETS_DIR` | `../dist-assets`（Docker 中为 `/app/dist-assets`） | 构建后的游戏资源包与 `assets-manifest.json` 目录 |
| `DEFAULT_LANG` | `zh` | 新访客默认界面与游戏语言（`zh` \| `en`） |
| `COOKIE_SECURE` | `false` | 使用 HTTPS / TLS 反向代理部署时设为 `true`，为会话 Cookie 启用 `Secure` 标记 |

### 游玩与操作指南

- **开始游戏**：首页直接展示 **登录** 表单，可随时切换至 **注册** 或 **游客模式**（可选 *从零体验* / *全解锁体验*，不保存进度）；页面底部另提供 **沙盒练习模式**（`/sandbox.html`）入口。
- **游戏内工具栏与云端保存**：游戏内顶部工具栏采用极简纯图标设计（`🏆` 排行榜、`⚙` 设置中心、`▲` 收起工具栏）。使用账号存档游玩时，点击 **设置**（`⚙`）打开设置弹窗，在「游戏操作」区即可执行 **保存进度**、**保存并返回大厅**（离线队列存在待同步变更时也可点击 **重试同步**）。
- **无尽排行榜**：在大厅或游戏内工具栏点击 **无尽排行榜**（`🏆`），可查看各模式排名、个人提交记录以及从云端存档提交成绩；保存时若检测到新纪录，页面会弹出提示可直接提交。（注：分数由服务端解析上传的 `user1.dat` 存档校验，不信任前端直接提交的数值，但存档本身来源于浏览器客户端。）
- **设置与全屏**：打开 **设置**（`⚙`）可切换界面与游戏语言（`简体中文` / `English`）、独立调节音乐与音效音量、展开查看操作说明，并在设置弹窗顶部使用 **网页全屏** 按钮（在 iOS 或不支持 Fullscreen API 的设备上会提供 **手机全屏视野指南**）。
- **桌面端操作**：左键点击收集阳光、种植或使用铲子；右键或 `Esc` 取消当前手持物品；`Space` 暂停游戏。
- **移动端操作**：点击阳光收集，点击植物卡槽后再点击草坪种植；再次点击原植物卡片或铲子槽即可取消当前手持的植物或铲子。建议横屏游玩。

### 测试与进阶工具

- **运行后端单元测试与 API 测试：**

  ```bash
  cd server && npm test
  ```

- **运行 Playwright 端到端验收测试**（需先准备好 `dist-assets/` 与 `uv`；除非传入 `--no-build`，脚本会自动构建 `web/` 与 `server/`）：

  ```bash
  ./scripts/test-e2e.sh fast   # 快速模式（pytest，不启动 WASM）
  ./scripts/test-e2e.sh full   # 完整并行测试（pytest-xdist）
  ```

  可选环境变量：设置 `PVZ_SCREENSHOT_DIR=/path/to/dir` 可将 E2E 截图输出到指定目录（默认写入系统临时目录）。同时支持 `--no-build`、`-n <workers>`、`--webkit`、`--unittest` 等参数。

- **可选：使用 Docker + Emscripten 重新编译带补丁的 WASM 引擎：**

  ```bash
  bash tools/build-wasm-docker.sh
  ```

## 项目目录结构

```text
pvz-garden-hub/
├── web/                  # Vue 3 + TypeScript + Vite 多页前端（大厅、游玩页、沙盒页）
├── server/               # Express 5 + TypeScript + SQLite 后端与二进制存档解析器
├── scripts/              # E2E 测试运行脚本（test-e2e.sh）及构建/引擎辅助脚本
├── tools/                # Python 位图字体生成器、资源打包脚本、汉化补丁导入脚本、WASM 编译脚本
├── assets-i18n/          # 简体中文文本、XML 补丁与 Noto Sans SC 字体文件
├── assets-zh-overlay/    # 简体中文界面、菜单、便条与特效贴图叠加层
├── engine/               # 引擎扩展补丁（garden.inc）
├── vendor/               # 预编译 PvZ-Portable WASM 压缩包及 SHA-256 校验文件
├── tests/                # Playwright E2E 与浏览器兼容性测试集
├── licenses/             # 开源及第三方许可协议文本
├── Dockerfile            # 多阶段生产环境容器构建文件
└── docker-compose.yml    # 容器编排配置
```

## 中文贴图与汉化资源来源及免责声明

本项目 [assets-zh-overlay/](./assets-zh-overlay) 目录下的简体中文游戏贴图与相关汉化补丁资源来源于以下两个 Steam 社区指南：

- Steam 社区指南（植物大战僵尸汉化中文指南）：https://steamcommunity.com/sharedfiles/filedetails/?id=2779596685
- Steam 社区指南（《植物大战僵尸》Steam年度版官中移植汉化补丁）：https://steamcommunity.com/sharedfiles/filedetails/?id=3808312584

游戏内简体中文位图字体图集由 [tools/gen-zh-fonts.py](./tools/gen-zh-fonts.py) 基于 Google **Noto Sans SC** 开源字体（SIL Open Font License 1.1）自动生成。

> **非商业用途与版权声明**：本项目仅用于个人学习、技术研究与怀旧保存，严禁用于任何商业用途。《植物大战僵尸》（*Plants vs. Zombies*）的原版美术、音频、文本及商标版权均归 **PopCap Games / Electronic Arts** 所有，社区汉化补丁资源版权归各自原作者所有。如版权方对相关资源有异议，请提交 Issue，我们将及时配合移除。

## 致谢与开源许可

- 《植物大战僵尸》（*Plants vs. Zombies*）的原版美术、音频与文本版权归 **PopCap Games / Electronic Arts** 所有。
- WebAssembly 游戏引擎基于社区项目 **PvZ-Portable**（commit `2493154028b8542a58bc2caed14fda83b1b7c57e`），采用 **LGPL-3.0-or-later** 协议分发（详见 [PvZ-Portable-LGPL.txt](./licenses/PvZ-Portable-LGPL.txt) 与 [GPL.txt](./licenses/GPL.txt)），并在 [engine/garden.inc](./engine/garden.inc) 中添加了花园控制扩展。
- 本项目包含部分 **PopCap Games Framework**（[PopCap-Framework.txt](./licenses/PopCap-Framework.txt)）与 **fcaseopen**（[fcaseopen.txt](./licenses/fcaseopen.txt)）代码。
- 简体中文字体采用 Google **Noto Sans SC**，遵循 **SIL Open Font License 1.1** 协议（[OFL.txt](./assets-i18n/fonts/OFL.txt)）。
