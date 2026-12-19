# AGENTS.md — BombSquad / Ballistica Development Reference

## Purpose

Reference for coding agents working on BombSquad, Ballistica, plugins, custom servers, and related asset pipelines.

## Project Identity

- **BombSquad** is a physics-driven multiplayer party game created by Eric Froemling.
- **Ballistica** is the engine and infrastructure behind BombSquad.
- Upstream repository: https://github.com/efroemling/ballistica
- Official portal: https://ballistica.net/
- Modding docs: https://github.com/efroemling/ballistica/wiki
- Python API docs: https://ballistica.net/docs

## Licensing

- Code in `efroemling/ballistica` is MIT licensed.
- Official assets (models, textures, sounds) are proprietary.
- Do not redistribute official assets without permission.

## Version Compatibility

- Plugin Manager main branch: BombSquad 1.7.37+ / API 9
- API 8 branch: BombSquad 1.7.20–1.7.36
- API 7 branch: BombSquad 1.7.0–1.7.19
- Modern imports: `babase`, `bascenev1`, `bauiv1`

## Plugin Manager

- Repo: https://github.com/bombsquad-community/plugin-manager
- Supports custom GitHub sources: `owner/repo@branch`
- Install via Dev Console one-liner (see bombSquad_complete_guide.md)

## Multiplayer Input

- PC/Mac/Linux supports mixed input: keyboard + gamepads + BombSquad Remote (phones)
- BombSquad Remote: up to 8 devices
- All must be on same local Wi-Fi/network

## Asset Pipeline

- `.bob`: character models
- `.cob`: collision meshes
- Blender addon: https://github.com/bombsquad02420/blender-addon
- File spec tools: https://github.com/bombsquad02420/bombsquad-filespec

## Useful Repos

- Engine: https://github.com/efroemling/ballistica
- Plugin Manager: https://github.com/bombsquad-community/plugin-manager
- Sample plugin source: https://github.com/bombsquad-community/sample-plugin-source
- Server scripts: https://github.com/bombsquad-community/server-scripts
- Community hub: https://bombsquad-community.web.app/

## Agent Rules

- Preserve API compatibility unless breaking change is requested.
- State target BombSquad build/API version in README.
- Do not bundle proprietary assets.
- Keep plugins readable and unobfuscated.

## Links

- https://ballistica.net/
- https://github.com/efroemling/ballistica
- https://github.com/bombsquad-community/plugin-manager
- https://bombsquad-community.web.app/

## UI Guidelines (apply to every UI change)

Source: https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb ("LLM UI Smells").
Rule: if a design choice only exists to look designed, delete it. Every pixel must orient the user, show state, or reduce friction.

**Naming:** the product is **BombStation** (never "BombStation Studio"). Use one name per concept everywhere. Navigation has two groups: **Mods** (sub-tabs Plugins, Code, Levels, AI) and **Server** (Console, Settings). Code is the mod editor, Levels is the level designer. New pages go into an existing group, not the sidebar.

**Never:**
- Eyebrows: tiny uppercase/tracked/monospace labels above headings or cards (`WORKSPACE`, `// STATUS`). Section names are plain text or absent.
- Context leakage: no copy about ports, versions, build tools, the backend, or "how it works" unless the user needs it to act.
- Fake telemetry: no badges/pills/dots for normal, permanent states (`LIVE`, `ACTIVE`, `Configured`, `Ready`). Badges appear only for exceptional state (error, offline, unsaved, N problems). Animate only in-flight work (spinner).
- Marketing/explainer copy: no taglines, no paragraph under a title that restates the title, no hint that repeats its button. Labels are literal nouns and verbs. Prefer no sentence at all.
- Card inception / uniform card grids: structure with spacing, type size and dividers. No card inside a card.
- Emoji or arrow characters in UI. One icon set only (lucide-react, single stroke weight). Do not hand-draw SVG logos/icons.
- Decorative gradients, glow, glass/blur, aurora blobs, indigo/violet defaults, "tasteful" cream/serif/terracotta. A gradient is allowed only as a material (clay sheen), never as decoration.

**Always:**
- Audit every string from the user's point of view; delete what they do not need to act.
- Check each element: does it communicate state or guide the next action? If not, remove it.
- Empty states: icon or nothing, not a pep talk.
- Tooltips (`title`) for icon-only controls; do not add visible help text.

**Theme: BombSquad "clay".** The game UI is plasticine buttons set in slate-purple stone panels with carved-in (sunken) wells; palette sampled from the game. Tokens and material recipes (`--clay-raised`, `--clay-sunken`, `--clay-noise`) live in `src/styles/theme.css`. Primary action = green clay, secondary = slate clay, danger = brick red, selection = purple clay, info = blue. Headings mint green, body cream. Font: Fredoka (UI), JetBrains Mono (code only). Reuse the tokens; do not hard-code colors.
