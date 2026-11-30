# PLAYZO

**Open. Play. Enjoy.** A free, static, instant browser gaming platform. No accounts, no backend, no database,
no tracking. Play solo, with friends on the same device, or against client-side AI.

## Status

Platform shell is built. Games are added one at a time after their requirements are approved; **Game 01, Mini Ping Pong,
is in the registry.**

## Stack

React 18 · TypeScript (strict) · Vite · Tailwind CSS 3 · React Router 6 · Framer Motion. Self-hosted Inter font.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173/playzo/
npm run check      # typecheck + storage-policy check + unit tests
npm run build
```

`vite.config.ts` uses base `/playzo/` (GitHub Pages project site). For a custom domain or root hosting, build with
`VITE_BASE=/ npm run build`.

## Deploy (GitHub Pages)

`.github/workflows/deploy.yml` builds on every push to `main` and publishes `dist/`. One-time setup: in the repo go to
**Settings → Pages → Build and deployment → Source: GitHub Actions**. The workflow copies `index.html` to `404.html`
so deep links (`/playzo/games/...`) work on a static host.

Free-tier notes: GitHub Pages has a ~1 GB site limit, a ~100 GB/month soft bandwidth limit, and no uptime guarantee.
The repository must be public on the free plan.

## Session-only data policy

Gameplay data (names, scores, difficulty, match history, preferences) lives in runtime memory only and resets on
refresh or when leaving a game. Nothing is written to localStorage, sessionStorage, IndexedDB or cookies.
`npm run check:storage` fails the build if source code touches them.

## Structure

```
public/assets/{brand,hero,placeholders,ui,games}   static assets
public/icons                                       app icons
design-src/                                        SVG sources of the raster assets
scripts/generate-assets.mjs                        regenerates brand/hero/icon assets (needs sharp)
src/app           router + providers (theme)
src/components    common, layout, navigation, game, ui
src/features      home, library, game-details, gameplay (shell + setup screens)
src/games         one folder per game (mini-ping-pong)
src/registry      game manifests + validation + search (games.ts lists the approved games)
src/sdk           session lifecycle, cleanup registry, audio, AIPlayer contract
src/styles        design tokens (dark + light) and Tailwind entry
```

## Adding a game

1. Create `src/games/<slug>/index.tsx` with a default export component that takes `GameProps` (`src/types/game.ts`).
2. Put game rules, rendering, scoring and AI inside that folder. The platform never contains game mechanics.
3. Register it in `src/registry/games.ts` with a lazy `loader: () => import('@/games/<slug>')`.
   Only declare `ai` mode if a working opponent exists and list its `difficulties`; the validator enforces this.
4. Put assets under `public/assets/games/<slug>/` and point `thumbnail` at them.

### Game contract

- `paused` is `true` until the match is running: **do not advance game state while it is true**.
- Call `onReady()` when loaded; the platform shows a Start overlay and begins the match (or call `onStart()` yourself).
- Report scores with `onScoreUpdate(playerId, score)` and finish with `onGameEnd({ winnerId, scores, summary? })`.
- Register every timer, animation frame and listener through `sdk.cleanup` (`setTimeout`, `setInterval`,
  `requestFrame`, `addListener`, `add`). They are all disposed automatically on unmount, restart and rematch.
- Sound: `sdk.audio.play('click' | 'hover' | 'tick' | 'score' | 'win' | 'lose' | 'error' | 'countdown' | 'powerup', { pitch?, gain? })`
  (or `sdk.audio.sfx.score()`). Procedural Web Audio, no files. `setMuted` / `setVolume` are in memory only; `beep(...)` still works.
  `countdown` with `pitch: 2` is the "go" beep. Playback is throttled per effect and capped in polyphony.
- Game over: `onGameEnd({ winnerId, scores, outcome? })`. The shell derives win / lose / draw (human winner = win, AI winner = lose,
  none = draw); solo games can pass `outcome` explicitly. The shell plays the matching sound and animation (confetti on win).
- AI opponents implement `AIPlayer` (`src/sdk/ai.ts`) inside the game folder, with algorithms that suit that game.

## Lifecycle

`menu → setup → loading → ready → playing ⇄ paused → gameOver → rematch | exit` (reducer in `src/sdk/session.ts`).

## Motion and sound

Page transitions, card hover/tap, score pop (+N), 3-2-1 countdown, win/lose sequence, confetti and loading ring are in the shell.
Everything respects `prefers-reduced-motion` (no slide/scale, no confetti, static loader). Sound is procedural Web Audio with mute and a
volume slider in the match header; nothing is stored.

## Photoreal assets

`hero-playzo.webp`, `og-cover.png` (background + code-drawn text) and `empty-library.webp` come from Blender Cycles renders:
`pip install bpy`, then `python3 scripts/blender/render_assets.py <hero|og|empty> raw.png [width] [samples]` and
`python3 scripts/blender/post_process.py <kind> raw.png design-src/photoreal/<file>.webp`, then
`NODE_PATH=$(npm root -g) node scripts/generate-assets.mjs`. Lighting is procedural (no HDRI is bundled). Logo, mark and app icons stay vector.
You can still replace any of them with image-model output using `docs/ASSET-PROMPTS.md`.

## Games
- **Mini Ping Pong** (`mini-ping-pong`) — vs AI + local 2-player, custom physics. See [docs/GAME-MINI-PING-PONG.md](docs/GAME-MINI-PING-PONG.md). Browser checks: `node scripts/e2e-pingpong.cjs`; AI harness: `npx tsx scripts/ai-sim.ts`.

## Not included on purpose

Online multiplayer (needs servers; would be proposed with costs and security notes first), accounts, analytics,
persistent leaderboards, paid or external AI APIs.
