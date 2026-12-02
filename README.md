# PvZ Garden Hub

*Plants vs. Zombies GOTY Web Edition — Multi-Account Cloud Saves, Versioned Backups & Endless Leaderboard*

**English** | [简体中文](./README.zh-CN.md)

---

**PvZ Garden Hub** is a full-stack web application that runs *Plants vs. Zombies: Game of the Year Edition* natively in the browser via WebAssembly, paired with multi-account cloud saves, versioned backups, conflict resolution, offline save queuing, a server-authoritative Endless leaderboard, an isolated Sandbox practice mode, and bilingual (English / Simplified Chinese) UI & in-game localization.

## Features

- **Browser-Native PvZ GOTY Engine**
  - Powered by the community `PvZ-Portable` C++ engine compiled to WebAssembly via Emscripten, rendering with WebGL and playing music & SFX through the Web Audio API.
  - Supports **Adventure**, **Mini-Games**, **Puzzle**, **Survival**, **Zen Garden**, **Almanac**, **Zombatar**, and all Endless modes.
- **Multi-Account System & Cloud Saves**
  - Register and log in with username/password (`scrypt` salted password hashing + `HttpOnly`, `SameSite=Lax` session cookies with a 30-day TTL).
  - Store up to **20 cloud saves** per account, each initialized with an immutable starting mode:
    - **From Zero** (`from_zero`): Starts at Adventure 1-1 with standard progression and unlocks.
    - **Full Unlock** (`full_unlock`): Unlocks all plants, stages, Crazy Dave shop upgrades, and all Endless modes while preserving authentic sun, cooldown, and combat rules (starting with 0 Endless records).
- **Versioned Backups, Conflict Resolution & Offline Queue**
  - Automatically retains up to **10 backup snapshots** per save with one-click restore (creates a new revision).
  - Optimistic concurrency control using save revisions with **3-way `409` conflict resolution** (*Keep Cloud*, *Overwrite Cloud*, or *Keep Both* as a conflict copy).
  - **IndexedDB offline queue** (`pvz-hub-offline-v1`) stores unsynced local edits on network errors and lets you retry upload or choose how to resolve pending edits on next load or logout.
- **Server-Authoritative Endless Leaderboard**
  - Tracks **7 Endless modes**:
    - *Survival: Pool (Endless)*, *Survival: Day (Endless)*, *Survival: Night (Endless)*, *Survival: Fog (Endless)*, and *Survival: Roof (Endless)* (ranked by **Flags Completed**)
    - *Vasebreaker Endless* and *I, Zombie Endless* (ranked by **Win Streak**)
  - Scores are parsed and validated on the server from binary `user1.dat` saves rather than trusting raw client-submitted numbers. *(Note: because the game engine runs locally in the browser, leaderboard scores are still derived from client-uploaded `user1.dat` saves.)*
  - Includes automatic new-record detection & submission prompts on save, a personal submission history tab, and save origin badges (`From Zero` / `Full Unlock`).
- **Guest Mode & Isolated Sandbox Mode**
  - **Guest Play**: Play immediately without an account using either *From Zero* or *Full Unlock* in ephemeral browser memory (cleared on refresh or close).
  - **Sandbox Practice Mode** (`/sandbox.html`): Completely isolated from cloud saves and leaderboards. Provides level jump (`1-1` to `5-10`), sun/coins editors, game speed control (Slow / Normal / Fast), free planting, infinite sun, instant recharge, heal plants, clear zombies, chill zombies, and an experimental Fusion mode toggle.
- **Bilingual UI & In-Game Simplified Chinese Localization**
  - Switch between **English** and **Simplified Chinese** for both the web hub and in-game engine assets.
  - Builds language-split asset packs using custom UTF-8 bitmap font atlases generated from Google `Noto Sans SC`, localized `LawnStrings.txt` / `pvz-portable.xml`, and Simplified Chinese UI/menu/note/particle textures.
- **Desktop & Mobile Friendly**
  - Responsive PvZ-themed interface, minimalist collapsible icon-only in-game toolbar, independent Music & SFX volume sliders, page fullscreen toggle (plus a mobile fullscreen guide), soft keyboard input bridge for player names, and a dismissible landscape orientation suggestion.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Game Engine & Runtime** | `PvZ-Portable` (C++ → WebAssembly via Emscripten, CMake, Ninja), WebGL, Web Audio API, Emscripten MEMFS |
| **Frontend (`web/`)** | Vue 3 (`^3.5.13`), TypeScript (`^5.7.3`), Vite 6 (`^6.0.11`) Multi-Page App (`index.html`, `play.html`, `sandbox.html`), IndexedDB, LocalStorage |
| **Backend (`server/`)** | Node.js 22, Express 5 (`^5.1.0`), TypeScript (`^5.8.3`), `better-sqlite3` (`^11.9.1`, SQLite WAL mode), `cookie-parser`, Node `crypto` (`scrypt` + SHA-256), custom PopCap binary save parser/validator (`users.dat` v14, `user1.dat` v12, `game*.v4`) |
| **Asset & i18n Pipeline (`tools/`)** | Python 3.12+, Pillow (`>=10.0.0`), Google `Noto Sans SC` (SIL OFL 1.1) bitmap font atlas generator, PopCap XOR-0xF7 `.pak` extractor & chunked gzipped asset bundler |
| **Testing & Deployment** | Vitest + Supertest (server tests), Playwright + Python `unittest` (E2E acceptance tests), Multi-stage Docker & Docker Compose |

## How to Use

### Option A: Docker Compose (Recommended)

Build and start the full-stack application (asset pipeline + frontend + backend) in one command:

```bash
docker compose up -d --build
```

Then open **http://localhost:3000** in your browser.
- Persistent SQLite database (`hub.sqlite`) and save snapshots are stored in the `pvz_hub_data` volume mounted at `/data`.
- Health check endpoint: `GET /api/health`.

### Option B: Local Development

**Prerequisites:** Node.js 22+ and Python 3.12+ (with `pip`).

1. **Generate Chinese bitmap fonts and split game asset bundles (`dist-assets/`):**

   ```bash
   pip install -r tools/requirements.txt
   python3 tools/gen-zh-fonts.py
   python3 tools/build-assets.py
   ```

2. **Start the backend server (port `3000`):**

   ```bash
   cd server
   npm ci
   npm run dev
   ```

3. **Start the frontend dev server (port `5173`):**

   ```bash
   cd web
   npm ci
   npm run dev
   ```

   Vite automatically proxies `/api`, `/assets`, and `/assets-manifest.json` to `http://localhost:3000`. Open **http://localhost:5173**.

#### Production Build (Without Docker)

```bash
cd web && npm ci && npm run build
cd ../server && npm ci && npm run build && npm start
```

### Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server listen port |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory for `hub.sqlite` and save snapshot files |
| `STATIC_DIR` | `../web/dist` (`/app/web/dist` in Docker) | Built Vite frontend directory |
| `ASSETS_DIR` | `../dist-assets` (`/app/dist-assets` in Docker) | Built game asset bundles & `assets-manifest.json` |
| `DEFAULT_LANG` | `zh` | Default UI & game language (`zh` \| `en`) |
| `COOKIE_SECURE` | `false` | Set to `true` when serving behind HTTPS / a TLS reverse proxy so session cookies are marked `Secure` |

### Gameplay & Controls

- **Getting Started**: The home screen shows the **Log In** form directly, with links to switch to **Register** or **Guest** (ephemeral *From Zero* / *Full Unlock* play), plus a bottom link to **Sandbox Practice Mode** (`/sandbox.html`).
- **In-Game Toolbar & Cloud Saving**: The in-game top toolbar is minimalist and icon-only (`🏆` leaderboard, `⚙` settings hub, `▲` collapse). While playing an account save, open **Settings** (`⚙`) to access **Save Progress**, **Save & Lobby**, or **Retry Sync** (when offline changes are pending).
- **Leaderboard**: Open **Endless Leaderboard** (`🏆`) from the lobby or in-game toolbar to view rankings, check submission history, or submit scores from your cloud saves. When a new personal Endless record is detected on save, a toast lets you submit immediately. *(Note: scores are parsed on the server from uploaded `user1.dat` saves rather than trusting raw score fields, though saves themselves originate from the browser client.)*
- **Settings & Fullscreen**: Open **Settings** (`⚙`) to switch UI & game language (`English` / `简体中文`), adjust independent Music & SFX volumes, view the controls guide, or toggle **Fullscreen** (or open the **Mobile Fullscreen Guide** on iOS / devices without the Fullscreen API) in the Settings header.
- **Desktop Controls**: Left-click to collect sun, plant seeds, or use the shovel; Right-click or `Esc` to cancel the held item; `Space` to pause.
- **Mobile Controls**: Tap sun to collect, tap a seed packet then tap the lawn to plant; re-tap the original seed packet or shovel slot to cancel a held seed or shovel. Landscape orientation is recommended.

### Testing & Advanced Tooling

- **Server unit & API tests:**

  ```bash
  cd server && npm test
  ```

- **Playwright E2E acceptance suite** (requires `dist-assets/` and `uv`; builds `web/` and `server/` automatically unless `--no-build` is passed):

  ```bash
  ./scripts/test-e2e.sh fast   # Fast suite via pytest (zero WASM)
  ./scripts/test-e2e.sh full   # Full parallel suite via pytest-xdist
  ```

  Optional environment variable: set `PVZ_SCREENSHOT_DIR=/path/to/dir` to save E2E screenshots to a custom directory (defaults to a temporary directory). Extra flags such as `--no-build`, `-n <workers>`, `--webkit`, or `--unittest` are also supported.

- **Rebuild the patched WASM engine (optional, requires Docker):**

  ```bash
  bash tools/build-wasm-docker.sh
  ```

## Project Structure

```text
pvz-garden-hub/
├── web/                  # Vue 3 + TypeScript + Vite MPA frontend (lobby, player, sandbox)
├── server/               # Express 5 + TypeScript + SQLite backend & binary save parser
├── scripts/              # E2E test runner (test-e2e.sh) and legacy/engine helper scripts
├── tools/                # Python font atlas generator, asset bundler, ZH patch importer, WASM build script
├── assets-i18n/          # Simplified Chinese strings, XML patches, and Noto Sans SC font
├── assets-zh-overlay/    # Simplified Chinese UI, menu, note, and particle textures
├── engine/               # Engine patches/extensions (garden.inc)
├── vendor/               # Prebuilt PvZ-Portable WASM archive & SHA-256 checksum
├── tests/                # Playwright E2E and browser compatibility test suites
├── licenses/             # Open-source & third-party license texts
├── Dockerfile            # Multi-stage production container build
└── docker-compose.yml    # One-command container orchestration
```

## Simplified Chinese Localization Assets & Disclaimer

The Simplified Chinese game textures in [assets-zh-overlay/](./assets-zh-overlay) and related localization patch resources are derived from the following two Steam Community Guides:

- Steam Community Guide (*Plants vs. Zombies* Chinese Localization Guide): https://steamcommunity.com/sharedfiles/filedetails/?id=2779596685
- Steam Community Guide (*Plants vs. Zombies* Steam GOTY Official Chinese Port Localization Patch): https://steamcommunity.com/sharedfiles/filedetails/?id=3808312584

In-game Simplified Chinese bitmap font atlases are automatically generated by [tools/gen-zh-fonts.py](./tools/gen-zh-fonts.py) from Google **Noto Sans SC** (SIL Open Font License 1.1).

> **Non-Commercial & Copyright Disclaimer**: This project is strictly non-commercial and intended for personal learning, technical research, and preservation only. *Plants vs. Zombies* and all original game assets, audio, and trademarks remain the exclusive property of **PopCap Games / Electronic Arts**, and community localization patches remain the work of their respective authors. If you are a rights holder and have any concerns regarding redistributed assets, please open an issue for prompt removal.

## Credits & Licenses

- *Plants vs. Zombies*, its artwork, audio, and original texts are the property of **PopCap Games / Electronic Arts**.
- The WebAssembly game engine is based on **PvZ-Portable** (commit `2493154028b8542a58bc2caed14fda83b1b7c57e`), licensed under **LGPL-3.0-or-later** ([PvZ-Portable-LGPL.txt](./licenses/PvZ-Portable-LGPL.txt), [GPL.txt](./licenses/GPL.txt)), with garden control extensions in [engine/garden.inc](./engine/garden.inc).
- Includes portions of the **PopCap Games Framework** ([PopCap-Framework.txt](./licenses/PopCap-Framework.txt)) and **fcaseopen** ([fcaseopen.txt](./licenses/fcaseopen.txt)).
- Simplified Chinese bitmap font atlases are generated from Google **Noto Sans SC**, licensed under the **SIL Open Font License 1.1** ([OFL.txt](./assets-i18n/fonts/OFL.txt)).
