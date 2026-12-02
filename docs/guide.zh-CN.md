# PvZ Garden Hub 详细指南

[简体中文 README](../README.zh-CN.md) · [English guide](./guide.md)

## 游玩操作

- **开始游戏**：在首页选择登录、注册或游客试玩。游客可以选「从零开始」或「全解锁」，刷新或关闭页面后会清除游客进度。[沙盒练习](https://pvz.jingge.space/sandbox.html)与云存档和排行榜独立运行。
- **保存与恢复**：使用账号存档游玩时，在顶部工具栏打开「设置」，选择「保存进度」或「保存并返回大厅」。每个账号最多有 20 个云存档，每个存档保留最多 10 份历史备份。同步失败时，待同步的进度会暂存在浏览器，可通过「重试同步」上传。若云端版本已更新，可以保留云端、覆盖云端，或另存为冲突副本。
- **自动存档**：使用账号存档游玩时，页面在前台每隔一分钟尝试保存有变化的进度，切到后台时会补存一次，快照留在当前浏览器。冒险、迷你游戏、普通益智和普通生存最终阶段在通关结算后自动上传云端。想跨设备续玩进行中的战局或无尽模式时，可点「保存进度」。刷新或关页后，在同一浏览器的大厅再次打开存档，可以选择继续本地进度或重试上传。
- **提交无尽成绩**：从大厅或游戏内工具栏打开排行榜，可查看各模式排名和个人提交记录。保存时若检测到个人新纪录，页面会提示提交。服务端从浏览器客户端上传的 `user1.dat` 存档读取成绩。生存无尽按完成旗数排名，砸罐子无尽和我是僵尸无尽按连胜次数排名。
- **设置与全屏**：在「设置」中可切换大厅与游戏内语言，分别调节音乐和音效音量，查看操作说明或开启全屏。设备不支持网页全屏时，可打开手机全屏视野指南。
- **电脑操作**：左键点击收集阳光、种植或使用铲子。右键或 `Esc` 取消手持物品，`Space` 暂停游戏。
- **手机操作**：点击阳光收集，点击种子卡后再点击草坪种植。再次点击已选的种子卡或铲子槽即可取消。横屏时更容易看清草坪。

## 游戏引擎与原版体验

游戏通过 PvZ-Portable 在浏览器中运行。这个由社区用 C++20 重新实现的 GOTY 引擎，用原版年度版的美术、音乐和音效复原经典玩法。[PvZ-Portable 源码版本](https://github.com/wszqkzqk/PvZ-Portable/tree/2493154028b8542a58bc2caed14fda83b1b7c57e)

1. 重建脚本在固定版本的 PvZ-Portable 源码上应用 Garden Hub 的补丁，再用 Emscripten 构建 JavaScript 加载器和 WebAssembly 模块。[重新构建 WASM 引擎](#重新构建-wasm-引擎)
2. 资源构建工具将原版 GOTY 资源整理成共用的 `main.pak`，以及独立的英文和简体中文资源包。简体中文资源包加入本地化文本、位图字体和贴图。[第三方来源与许可](./third-party.zh-CN.md)
3. 浏览器并行加载引擎、共用资源和所选语言的资源包，将游戏资源写入 Emscripten 的内存文件系统（MEMFS）后启动游戏。画面由 WebGL 绘制，音乐和音效通过 Web Audio 播放。

| 玩法 | 体验 |
| --- | --- |
| **从零开始** | 从冒险 1-1 起步，沿用经典的阳光、冷却和战斗规则，随游戏进度解锁植物和模式。 |
| **全解锁** | 提前开放植物、关卡和模式，沿用同样的阳光、冷却和战斗规则。无尽纪录从零起算。 |
| **沙盒练习** | 可跳关、调速、开启无限阳光或尝试实验性融合。沙盒进度独立于云存档和排行榜。 |

Garden Hub 的引擎补丁为网页提供存档和沙盒控制接口，在生存菜单中开放五种生存无尽，并将图鉴和僵尸大头贴的资源延后到需要时加载。

## 本地开发

安装 Node.js 22 和 Python 3.12 或更新版本。在仓库根目录生成游戏资源。

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements.txt
.venv/bin/python tools/gen-zh-fonts.py
.venv/bin/python tools/build-assets.py
```

从仓库根目录启动后端。

```bash
cd server
npm ci
npm run dev
```

另开一个终端，从仓库根目录启动前端。

```bash
cd web
npm ci
npm run dev
```

打开 [http://localhost:5173](http://localhost:5173)。Vite 会把 `/api`、`/assets` 和 `/assets-manifest.json` 代理到监听 3000 端口的后端。

## 非 Docker 部署

先按上面的步骤生成游戏资源，再从仓库根目录构建前后端并启动 Express。

```bash
(cd web && npm ci && npm run build)
cd server
npm ci
npm run build
npm start
```

默认访问 [http://localhost:3000](http://localhost:3000)。后端会提供构建后的前端页面和游戏资源。

## 部署配置

本地运行时，相对路径以服务进程的工作目录为准。Compose 将配置中名为 `pvz_hub_data` 的数据卷挂载到容器内的 `/data`。

| 变量 | 本地默认值 | Docker 默认值 | 用途 |
| --- | --- | --- | --- |
| `PORT` | `3000` | `3000` | HTTP 监听端口 |
| `DATA_DIR` | `./data` | `/data` | SQLite 数据库和存档快照 |
| `STATIC_DIR` | `../web/dist` | `/app/web/dist` | 构建后的前端 |
| `ASSETS_DIR` | `../dist-assets` | `/app/dist-assets` | 游戏资源包和资源清单 |
| `DEFAULT_LANG` | `en` | `en` | 界面和游戏的默认语言，设为 `zh` 可默认使用简体中文 |
| `COOKIE_SECURE` | `false` | `false` | 使用 HTTPS 时设置为 `true`，为会话 Cookie 启用 Secure 标记 |

Compose 从 Shell 环境或 `.env` 读取 `DEFAULT_LANG`。玩家在浏览器中选过的语言优先。配置接口不可用时，前端使用构建时的默认语言。默认是英文，构建时可通过 `VITE_DEFAULT_LANG=zh` 改为简体中文。

通过 HTTPS 对外提供服务时，在 Compose 的 `pvz-hub` 服务的 `environment` 中设置 `COOKIE_SECURE: "true"`。

## 测试

从仓库根目录运行后端单元测试和 API 测试。

```bash
(cd server && npm ci && npm test)
```

运行 Playwright 端到端测试前，安装 [uv](https://docs.astral.sh/uv/)，生成 `dist-assets/`，并按本地开发步骤安装前后端 npm 依赖。然后在仓库根目录安装测试用浏览器并运行测试。

```bash
uv run --with playwright playwright install chromium
./scripts/test-e2e.sh fast
./scripts/test-e2e.sh full
```

快速测试不启动 WebAssembly 游戏，完整测试并行运行全部用例。用 `--no-build` 复用已有的前后端产物，`-n <workers>` 调整并行数，或用 `--unittest` 切换到 Python unittest。需要测试 WebKit 移动端时，用 Playwright 安装 WebKit 并传入 `--webkit`。可通过 `PVZ_SCREENSHOT_DIR` 指定截图保存位置。

## 重新构建 WASM 引擎

安装 `zip` 并启动 Docker 后，在仓库根目录运行以下命令。脚本会拉取指定版本的 PvZ-Portable 源码、应用补丁，并生成资源构建所用的 WASM 归档。

```bash
bash tools/build-wasm-docker.sh
```

引擎、游戏和汉化资源的来源见[第三方来源与许可](./third-party.zh-CN.md)。
