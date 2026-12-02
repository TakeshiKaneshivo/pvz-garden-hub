# PvZ Garden Hub

**English** · [简体中文](./README.zh-CN.md)

## About

PvZ Garden Hub is an unofficial browser version of the original *Plants vs. Zombies: Game of the Year Edition*. It uses PvZ-Portable to recreate the classic gameplay with the original artwork, music, and sound effects.

**[Play online](https://pvz.jingge.space/)**

## Features

- **Classic GOTY experience** — Play Adventure, Mini-Games, Puzzle, Survival, and Zen Garden. Choose **From Zero** to start Adventure at 1-1 and unlock content through normal progression.
- **Desktop controls** — Desktop play keeps the original game's core mouse and keyboard controls, including left-click to plant and right-click to cancel. In supported battles, press `1`–`9` to select the corresponding card slot or `0` for the tenth slot, when available.
- **Mobile touch controls** — Tap to collect sun, or tap a seed packet and then a lawn tile to plant. Tap the selected seed packet or shovel slot again to cancel. Landscape gives you a clearer view of the lawn. [See mobile controls](./docs/guide.md#playing-the-game)
- **Guest play** — Play without an account. Guest progress is cleared when you refresh or close the page.
- **Cloud saves** — Sign in to save your progress, keep versioned backups, and restore an earlier version.
- **Two starting modes** — Play as a guest or create an account save with **From Zero** for normal progression or **Full Unlock** for immediate access to plants and modes.
- **Endless leaderboards** — Compare records across seven Endless modes and submit scores from your cloud saves.
- **Practice sandbox** — Jump to a level and adjust sun or game speed in a separate practice session.
- **English and Simplified Chinese** — Switch the lobby and in-game language on desktop or mobile. In-game Simplified Chinese textures and some localization patches come from Steam Community guides. [View localization sources](./docs/third-party.md#simplified-chinese-localization)

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/login.webp"><img src="./docs/screenshots/login.webp" width="100%" alt="Login screen with guest play and sandbox links"></a><br>
      Login page
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/cloud-saves.webp"><img src="./docs/screenshots/cloud-saves.webp" width="100%" alt="Two synced cloud saves, From Zero and Full Unlock"></a><br>
      Cloud saves
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/game-loading.webp"><img src="./docs/screenshots/game-loading.webp" width="100%" alt="Game loading screen with engine startup progress"></a><br>
      Game loading screen
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/endless-leaderboard.webp"><img src="./docs/screenshots/endless-leaderboard.webp" width="100%" alt="Endless leaderboard with mode filters and a ranked score"></a><br>
      Endless leader&shy;board
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="./docs/screenshots/game-menu.webp"><img src="./docs/screenshots/game-menu.webp" width="100%" alt="Classic game menu with Adventure, Mini-Games, Puzzle, and Survival"></a><br>
      Game main menu
    </td>
    <td width="50%" align="center">
      <a href="./docs/screenshots/zomboss-gameplay.webp"><img src="./docs/screenshots/zomboss-gameplay.webp" width="100%" alt="Plants battle Dr. Zomboss on the rooftop"></a><br>
      Dr. Zomboss's Revenge
    </td>
  </tr>
</table>

## Tech stack

| Area | Technologies |
| --- | --- |
| Frontend | Vue 3, TypeScript, Vite |
| Backend | Node.js 22, Express 5, SQLite |
| Game engine | PvZ-Portable (C++20 compiled to WebAssembly with Emscripten) |
| Asset builds and deployment | Python for asset generation, Docker Compose for deployment |

**How the engine runs.** PvZ-Portable is a community C++20 reimplementation of the GOTY engine. Emscripten compiles it to WebAssembly so the game runs in your browser, with WebGL for rendering and Web Audio for playback. [Game engine and the classic experience](./docs/guide.md#game-engine-and-the-classic-experience)

## Repository structure

| Directory | Purpose |
| --- | --- |
| [`web/`](./web) | Lobby, game player, and sandbox frontend |
| [`server/`](./server) | Accounts, cloud saves, backups, and leaderboards |
| [`engine/`](./engine) | Game engine patches and extensions |
| [`tools/`](./tools) | Font generation, asset bundling, and WASM build tools |
| [`scripts/`](./scripts), [`tests/`](./tests) | Test runners, test suites, and engine helper scripts |
| [`assets-i18n/`](./assets-i18n), [`assets-zh-overlay/`](./assets-zh-overlay) | Localized text, fonts, and Simplified Chinese textures |
| [`vendor/`](./vendor), [`modern/`](./modern) | Prebuilt WASM archives, original game resources, and legacy runtime files |

## Deployment

Install Git and Docker with the Docker Compose plugin, then run:

```bash
git clone https://github.com/TakeshiKaneshivo/pvz-garden-hub.git
cd pvz-garden-hub
docker compose up -d --build
```

Open [http://localhost:3000](http://localhost:3000). The [health check](http://localhost:3000/api/health) returns `{"ok":true}` when the server is ready. The `pvz_hub_data` Compose volume stores the SQLite database and save backups.

## Documentation and credits

The [detailed guide](./docs/guide.md) covers gameplay controls, development, deployment settings, tests, and engine builds.

PvZ Garden Hub is a fork of the [leonardoscheitz/pvz-browser](https://github.com/leonardoscheitz/pvz-browser) site and builds on its [PvZ-Portable](https://github.com/wszqkzqk/PvZ-Portable) engine setup. Garden Hub applies its engine patches before compiling to WebAssembly. See [third-party sources and licenses](./docs/third-party.md) for game assets, localization credits, and component licenses.
