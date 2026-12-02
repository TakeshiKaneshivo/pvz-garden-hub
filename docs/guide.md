# PvZ Garden Hub guide

[English README](../README.md) · [简体中文指南](./guide.zh-CN.md)

## Playing the game

- **Start playing.** On the home page, sign in, register, or choose **Guest**. Guest play offers **From Zero** and **Full Unlock**. Guest progress is cleared on refresh or close. The [practice sandbox](https://pvz.jingge.space/sandbox.html) runs separately from cloud saves and leaderboards.
- **Save and restore.** When using an account save, open **Settings** in the top toolbar and choose **Save Progress** or **Save & Lobby**. Each account can have up to 20 cloud saves, and each save keeps up to 10 backup snapshots. If a sync fails, pending changes are stored in the browser and can be uploaded with **Retry Sync**. If the cloud revision has changed, choose **Keep Cloud**, **Overwrite Cloud**, or **Keep Both** as a separate copy.
- **Autosave.** While playing an account save, the game stores changed progress in this browser once a minute and when the page goes into the background. Adventure, minigames, regular puzzles, and the final stage of Survival automatically sync to the cloud after a win. For an in-progress or Endless game, use **Save Progress** to sync across devices. To recover an unsynced autosave after reloading or closing the page, open the save from the lobby in the same browser and choose to resume local progress or retry the upload.
- **Submit an Endless record.** Open the leaderboard from the lobby or in-game toolbar to view rankings and your submission history. A new personal record can trigger a submission prompt when you save. The server parses scores from the `user1.dat` save uploaded by the browser client. Survival Endless modes rank by flags completed, while Vasebreaker Endless and I, Zombie Endless rank by win streak.
- **Settings and fullscreen.** Open **Settings** to switch the lobby and game language, adjust music and effects volume separately, view the controls, or enter fullscreen. Devices without fullscreen support can open the mobile fullscreen guide.
- **Desktop controls.** Left-click to collect sun, plant, or use the shovel. Right-click or press `Esc` to cancel a held item. Press `Space` to pause.
- **Mobile controls.** Tap to collect sun. Select a seed packet and then tap the lawn to plant. Tap the selected seed packet or shovel slot again to cancel. The lawn is easier to see in landscape orientation.

## Game engine and the classic experience

The game runs in your browser through PvZ-Portable, a community C++20 reimplementation of the GOTY engine. It recreates classic gameplay with the original GOTY artwork, music, and sound effects. [Pinned PvZ-Portable source](https://github.com/wszqkzqk/PvZ-Portable/tree/2493154028b8542a58bc2caed14fda83b1b7c57e)

1. The rebuild script applies Garden Hub's patches to the pinned PvZ-Portable source and uses Emscripten to produce the JavaScript loader and WebAssembly module. [Rebuild the WASM engine](#rebuild-the-wasm-engine)
2. The asset builder packages the original GOTY resources into a shared `main.pak` and separate English and Simplified Chinese bundles. The Chinese bundle adds localized text, bitmap fonts, and textures. [Third-party sources and licenses](./third-party.md)
3. The browser loads the engine, shared resources, and selected language bundle in parallel. It writes the game resources to Emscripten's in-memory filesystem (MEMFS) before starting the game. WebGL draws the game and Web Audio plays music and sound effects.

| Mode | How it plays |
| --- | --- |
| **From Zero** | Start at Adventure 1-1 with the classic sun, recharge, and combat rules. Unlock plants and modes as you progress. |
| **Full Unlock** | Get immediate access to plants, stages, and modes with the same sun, recharge, and combat rules. Endless records start at zero. |
| **Practice sandbox** | Jump to a level, adjust game speed, enable unlimited sun, or try experimental Fusion. Sandbox progress stays separate from cloud saves and leaderboards. |

Garden Hub's engine patches connect the browser to save data and sandbox controls. They also make all five Survival Endless variants accessible from the Survival menu and defer Almanac and Zombatar resource loading until needed.

## Local development

Install Node.js 22 and Python 3.12 or newer. From the repository root, generate the assets:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements.txt
.venv/bin/python tools/gen-zh-fonts.py
.venv/bin/python tools/build-assets.py
```

Start the backend from the repository root:

```bash
cd server
npm ci
npm run dev
```

In a second terminal, start the frontend from the repository root:

```bash
cd web
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api`, `/assets`, and `/assets-manifest.json` to the backend on port 3000.

## Production deployment without Docker

Generate the assets first using the commands above. From the repository root, build both apps and start the Express server:

```bash
(cd web && npm ci && npm run build)
cd server
npm ci
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000) with the default configuration. The server serves the built frontend and game assets.

## Deployment configuration

The defaults for local runs are relative to the server process's working directory. Docker mounts the Compose volume named `pvz_hub_data` in the configuration at `/data`.

| Variable | Local default | Docker default | Purpose |
| --- | --- | --- | --- |
| `PORT` | `3000` | `3000` | HTTP listen port |
| `DATA_DIR` | `./data` | `/data` | SQLite database and save snapshots |
| `STATIC_DIR` | `../web/dist` | `/app/web/dist` | Built frontend |
| `ASSETS_DIR` | `../dist-assets` | `/app/dist-assets` | Game bundles and asset manifest |
| `DEFAULT_LANG` | `en` | `en` | Default UI and game language. Set to `zh` for Simplified Chinese. |
| `COOKIE_SECURE` | `false` | `false` | Mark session cookies as Secure by setting this to `true` when serving over HTTPS. |

Compose reads `DEFAULT_LANG` from the shell or a `.env` file. The language a player has chosen in the browser takes priority. If the configuration endpoint is unavailable, the frontend uses its build-time default, which is English unless built with `VITE_DEFAULT_LANG=zh`.

If serving the Compose deployment over HTTPS, set `COOKIE_SECURE: "true"` under the `pvz-hub` service's `environment` section.

## Tests

Run the backend unit and API tests from the repository root:

```bash
(cd server && npm ci && npm test)
```

For the Playwright end-to-end tests, install [uv](https://docs.astral.sh/uv/), generate `dist-assets/`, and install the frontend and backend npm dependencies as in the development steps. From the repository root, install the browser and run the suite:

```bash
uv run --with playwright playwright install chromium
./scripts/test-e2e.sh fast
./scripts/test-e2e.sh full
```

The fast suite skips WebAssembly gameplay. The full suite runs all cases in parallel. Pass `--no-build` to reuse existing frontend and backend builds, `-n <workers>` to adjust parallelism, or `--unittest` to use Python's unittest runner. For WebKit mobile coverage, install WebKit through Playwright and pass `--webkit`. Set `PVZ_SCREENSHOT_DIR` to choose where to save screenshots.

## Rebuild the WASM engine

Install `zip` and start Docker, then execute the rebuild script from the repository root. It fetches and patches the pinned PvZ-Portable source, then produces the WASM archive used by the asset builder.

```bash
bash tools/build-wasm-docker.sh
```

See [third-party sources and licenses](./third-party.md) for engine, game and localization credits.
