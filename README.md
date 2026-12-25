# You Will Type (TypeScript + Vite.js)

A faithful, responsive, 10-inch-tablet-optimized web re-implementation of **[You Will Type](https://github.com/w84death/you-will-type)** by Krzysztof Jankowski (**P1X**), rebuilt from the original Godot Engine project using **TypeScript**, **Vite.js**, and HTML5 Canvas 2D.

## Features

- **Complete Re-Implementation of `w84death/you-will-type`**:
  - **All Original Scenes & Flow**: Intro logo splash & credits sequence (`intro.tscn`), animated hex-island main menu with top-9 High Scores (`menu.tscn`), How-to-Play & Snakes briefing pan, `READY...` keycap countdown, core hex-grid exploration (`game.tscn`), Snake **War Room** word-duel combat (`war_room.tscn`), and Victory / Defeat Game Over screens (`game_over.tscn`) with 4-letter arcade nickname entry.
  - **Exact Hex Grid & Original Maps**: Decodes the exact Godot `TileMap` hex data (`20×22` odd-r hexes, `16×16` pixel entities) for both **Island I** (`levels/level1.tscn`, 3 cities · 4 snakes · 8 shrooms) and the bonus **Island II** (`levels/level2.tscn`, 3 cities · 8 snakes · 16 shrooms).
  - **Progressive Typing Modes**: Visit all 3 city tiles to advance from **Letters** (`a`–`z` minus `q`) → **Numbers** (`0`–`9`) → **Hardcore** (mixed safe alphanumerics) → **Victory**.
  - **Scoring & Reaction Timers**: Faithful scoring (`+1000` perfect move, `+100` post-typo recovery, `-250` per fail, `+100` per shroom with a **4× no-fail multiplier**, and reaction speed bonus `10 × (1000 - bestMs)`), live reaction/last/best `ms` HUD with bounce animation, and `localStorage` Top-9 high scores seeded with the original `P1X` table.
  - **Snakes & War Room**: Stepping near a snake triggers a 3-HP vs 3-HP typing duel using the original word bank. Includes a configurable **Snake Pressure (Move on Typo)** toggle so typing mistakes cause nearby snakes to creep closer.
  - **Original Pixel Art & Universal Audio**: Bundles the MIT-licensed DB32 pixel sprites, `04B_03` pixel font, zero-latency Web Audio API `.wav` sound effects, and `.m4a` (AAC) music tracks compatible with iPadOS Safari, Android Chrome, and desktop browsers.

- **10-Inch Tablet & Multi-Modal Responsive Design**:
  - **Built-in Tactile On-Screen Game Keyboard**: Automatically activates on touch/tablet devices (and is 1-tap toggleable via `KB: AUTO / ON / OFF`) so players never fight the native OS soft keyboard. Dynamically adapts between **QWERTY Letters**, an oversized **Numbers Pad**, **Hardcore Alphanumerics**, **War Room** (`SPACE`, `⌫`, `ATTACK ↵`), and **Nickname Entry** (`SAVE ↵`).
  - **Ergonomic Split-Thumb Mode**: Toggle `SPLIT: ON` on 10" landscape tablets for effortless two-thumb reach.
  - **Physical Keyboard Support**: Full zero-latency physical keyboard support across all scenes (desktop, laptop, or tablet with Bluetooth/folio keyboard).
  - **Off-Screen City Compass**: Subtle directional arrows along the playfield edge point toward remaining off-screen city tiles on any viewport size or orientation.

## Development

```bash
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit test suite
npm run build    # Type-check & build production bundle to dist/
npm run preview  # Preview production build locally
```

## GitHub Pages Deployment

The included workflow at [.github/workflows/deploy.yml](.github/workflows/deploy.yml) runs the Vitest suite, builds the production Vite bundle (configured with `base: './'` for repository subpath hosting), and deploys `dist/` to GitHub Pages automatically on every push to `main`.

To enable deployment on GitHub:
1. Open your repository **Settings → Pages**.
2. Set **Source** to **GitHub Actions**.
3. Push to `main` (or trigger **Deploy You Will Type to GitHub Pages** manually via `workflow_dispatch`).

## Attribution & License

Original game design, pixel art, audio assets, and maps from [w84death/you-will-type](https://github.com/w84death/you-will-type) by **Krzysztof Jankowski (P1X)**, licensed under the **MIT License**.
