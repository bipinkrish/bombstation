# BombStation 💣

**BombStation** is an all-in-one desktop developer suite and modding toolkit for **BombSquad** and the **Ballistica** game engine. Built natively as a desktop application using **React 19, TypeScript, Three.js, Monaco Editor, and Tauri v2 (Rust)**, coupled with an integrated Python Ballistica engine.

![Level Maker](docs/images/level-maker.png)

![Code](docs/images/mod-maker.png)

---

## 📁 Repository Structure

```text
bombstation/
├── src/                         # React 19 + TypeScript + Vite Frontend
│   ├── components/
│   │   ├── Sidebar.tsx          # Two groups: Mods and Server
│   │   ├── Header.tsx           # Group title and its sub-tabs
│   │   ├── ServerOps.tsx        # Start/Stop, paths, console stream & command input
│   │   ├── ConfigStudio.tsx     # Visual form & raw TOML config editor with presets
│   │   ├── PluginsManager.tsx   # Plugin catalog & local mods directory installer
│   │   ├── modmaker/            # Code tab: template picker, Monaco editor, live validation, Save & Export
│   │   ├── levelmaker/          # Level Maker: block builder, 3D scene, inspector, install
│   │   └── McpHub.tsx           # Ballistica MCP Hub status & tools
│   ├── services/
│   │   └── api.ts               # Typed client for studio REST endpoints
│   ├── navigation.ts            # Groups and sub-tabs
│   ├── App.tsx                  # Main layout & active tab state
│   ├── App.css                  # Layout & shared components
│   ├── styles/theme.css         # Clay theme tokens, fonts & material recipes
│   └── main.tsx                 # React DOM bootstrapper
├── src-tauri/                   # Tauri v2 Rust Desktop Shell
│   ├── Cargo.toml               # Rust dependencies (tauri, tokio, etc.)
│   ├── tauri.conf.json          # Window configuration, metadata & permissions
│   └── src/
│       ├── main.rs              # Tauri runner
│       └── lib.rs               # App setup, Python backend lifecycle supervisor
├── studio/                      # Python backend engine (server, validator, process manager, assets)
│   ├── asset_parser.py          # .bob / .cob reader and writer (matches the engine's formats)
│   ├── level_export.py          # Level Maker design -> map plugin + meshes
│   ├── config_manager.py        # TOML config parser & generator
│   ├── process_manager.py       # Thread-safe server process supervisor & REPL
│   ├── server.py                # REST API endpoints & static server
│   └── validator.py             # Python AST syntax & API 9 validator
├── tests/                       # Python unit tests (python3 -m unittest)
├── scripts/
│   └── build_export.py          # Mod build, validation, asset bundling & packaging pipeline
├── assets/models/               # Sample .bob and .cob 3D visual & collision meshes
├── plugins/                     # Verified BombSquad plugins
│   ├── unlock_max_players.py    # Unlocks lobby ceiling to 999 players
│   └── unlock_all_characters.py # Unlocks all characters
└── docs/                        # Complete architecture & MCP guides
```

---

## 🚀 Running the Desktop App

### 1. Development Mode (with Hot Reloading)
```bash
npm run tauri dev
```

### 2. Production Build (Native macOS `.app`)
```bash
npm run tauri build
```
The compiled native application bundle is generated at:
```text
src-tauri/target/release/bundle/macos/BombStation.app
```

To launch the compiled desktop app directly:
```bash
open "src-tauri/target/release/bundle/macos/BombStation.app"
```

---

## ⚡ Core Features

- 🖥️ **Native Desktop Window:** Real standalone window application powered by Tauri v2 and WebKit (no browser tabs).
- ⚡ **Server Console & Operations:** Start, Stop, and Restart dedicated Ballistica servers with real-time log streaming, severity filtering, and interactive stdin REPL.
- ⚙️ **Config Studio:** Full visual form and raw TOML editor for all 25+ `config.toml` settings with 1-click presets (Classic FFA, 999 Players, LAN Tourney).
- 🧩 **Plugin Manager:** 1-click install/uninstall for verified repository plugins and local custom mods directory scanning.
- 💣 **Code:** Start from a template, edit in a bundled (offline) Monaco editor with live Ballistica API 9 validation, save straight to your mods folder (`Ctrl/⌘+S`) and export a distributable ZIP. Repo plugins are listed too and install in one click.
- 🎮 **One-click game install:** **Install game** (Server → Console, or the game-files button in Levels) downloads the official server and game builds from ballistica.net onto your machine, checks their checksums, and on Linux fetches a private Python if the engine needs one. Nothing is bundled. **Play** starts the installed game, and Install also fetches the game's maps (the game opens briefly to download them). Levels then shows the real maps as a reference backdrop and draws spawns, TNT and powerup boxes with the game's own characters and props, read from your install. Files go in `bin/`.
- 🗺️ **Level Maker:** Build a playable map in 3D: drag out blocks and ramps, drop spawns, flags, powerups and TNT, pick a material and time of day. With the game installed, blocks are textured with patches of the game's own wood, clay and stone photos (referenced by name, never copied), in the editor and in the exported map. Pick a game type (Free for all, Capture the flag, King of the hill, Goals, End zone; the goal types add resizable score zones, and the icy floor is a separate switch) and missing flags, goals and spawns are placed for you; Install is blocked until the level is complete. Auto fill adds spawns and cycling powerup spots wherever there is room, and in the game players start on the spawn with the most space around it, rotating through all of a team's spawns. The panel on the right sorts everything into categories you drag from: Game, Powerups (Cycle, which steps through the types by itself, Random, the game's nine types, plus your own mixes: pick what it looks like and what it gives, and it respawns on a timer), Shapes, Platforms and Pillars. Blocks snap to the edges of their neighbours (hold Alt to turn it off), and New level can start from a real map's own pieces, spawns, flags and powerups. The strip also holds real chunks of the game's maps (platforms, pillars); drag any of them into the level or click one and click the level; exporting copies their geometry into your own mods folder, so keep exported maps to yourself. **Install** writes a map plugin plus generated `.bob`/`.cob` meshes into your mods folder (`<mods>/meshes/`); restart the game to play it. Shortcuts: `V B R S F P T X` tools, `Q` rotate ramp, arrows nudge, `Ctrl+Z` undo, `Home` frame.
- 📦 **Mod Build & Export Pipeline:** Automated CLI and in-app packaging of distribution ZIPs via `scripts/build_export.py`.
- 🤖 **Ballistica MCP Hub:** Integrated inspection for local AI coding assistant integration.
