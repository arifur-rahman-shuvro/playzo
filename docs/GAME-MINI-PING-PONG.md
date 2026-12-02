# Game 01 — Mini Ping Pong

Two modes: **vs AI** (player-side 3D perspective, photoreal hall) and **local 2-player** (true overhead camera, one device).
Everything runs in the browser: no backend, no storage, no network at play time. All assets are built from scripts in
`scripts/blender/` (Blender via `pip install bpy`) and shipped as glTF + WebP + one HDR.

## Controls
| | Mouse / keyboard | Touch |
|---|---|---|
| Move | mouse, or WASD / arrows | drag |
| Toss / swing | click or Space (first press tosses on serve, second hits it) | tap |
| Backspin push | right-click, Shift+click, Q | second finger, or the on-screen **Push** button |
| Aim | move sideways while you swing | swipe sideways while you swing |
| Local P1 / P2 | WASD+Space (Q push) / arrows+Enter (`.` push) | each player's touch is bound to the half it first touches |

## Architecture (`src/games/mini-ping-pong/`)
- `physics/` — pure TypeScript, no Three.js, unit-tested headless.
  - `engine.ts` 240 Hz fixed step, swept collisions (no tunnelling), quadratic drag, Magnus lift, unified contact impulse (restitution + stick/Coulomb friction on the slip velocity, hollow-sphere inertia) for table, paddle, floor; thin net with cord deflection.
  - `rules.ts` ITTF rule state machine (serve legality, let, volley, double hit, own-side, double bounce, 11 pts win-by-2, serve every 2 pts / every point from 10-10, best of N).
  - `stroke.ts` predicts the ball with the *same* engine, picks the contact moment, and solves paddle speed/tilt/brush for a landing target by simulating the real contact. Humans and the AI share this pipeline, so skill comes from positioning, timing and execution error, not from different physics.
  - `ai.ts` four profiles (easy/medium/hard/expert: reaction delay, perception noise, speed limits, execution error, shot power) × three personalities (defensive/balanced/aggressive).
  - `sim.ts` match flow: serve (toss → timed hit), rally, point pause, game break, match over.
- `render/` Three.js scene, 2 cameras (behind-player with damping and portrait FOV widening; overhead perspective with orientation-aware up vector), quality presets.
- `input.ts` mouse, keyboard, multi-touch with per-pointer player ownership.
- `audio.ts` procedural paddle/table/net/floor voices through `sdk.audio.playVoice` (velocity-scaled gain and pitch).
- `index.tsx` / `app.ts` React shell + imperative game controller (RAF loop, HUD state, lifecycle, cleanup).

Platform additions made for this game (all additive): `GameManifest.options` + `GameProps.settings` (setup-screen choices), `sdk.audio.playVoice`, touch/scroll lock on the game viewport, iOS "immersive" fullscreen fallback.

## Quality presets
| | pixel ratio | shadow map | table maps | trail |
|---|---|---|---|---|
| Low | 1 | blob shadow only | 576×1024 | off |
| Medium | ≤1.5 | 1024 | full | on |
| High | ≤2 | 2048 | full | on |
| Auto | starts High (desktop) / Medium (touch), steps down after ~3 s of >24 ms frames, never flaps back up | | | |

Download: ≈2.8 MB assets (Low ≈1.45 MB) + a 630 KB lazy JS chunk (Three.js), loaded only when the game opens.

## Verified here
- `npm run check`: typecheck, no-storage scan, 32 unit tests (physics: ITTF 30.5→23 cm bounce, no tunnelling at 30 m/s, Magnus direction, spin-dependent bounce, paddle/net; rules: serve/let/faults/rotation/deuce/best-of; AI: deterministic seeded matches and strength ordering).
- `node scripts/e2e-pingpong.cjs` (needs `npm run build && npx vite preview --port 4173`): AI mode with real pointer handlers, pause/resume freezing game time, exit disposing the canvas, two simultaneous touches in local mode, zero page errors.
- axe-core on mode menu / setup / match, light and dark: 0 violations. Lighthouse (game detail + play routes, mobile and desktop): 98–100 performance, 100 accessibility / best practices / SEO.
- Cost: engine ≈0.6 µs/step (0.15 ms per simulated second); a stroke solve ≈10 ms once per swing; ball prediction 0.24 ms.

## NOT verified (honest limits)
- Real FPS on real GPUs/phones: the sandbox only has software WebGL (SwiftShader). Quality "Auto" is a frame-time governor, but its thresholds are untuned on hardware.
- Real touch feel, haptics and sound quality on physical devices (sound is synthesized and was only checked for scheduling/levels, not by ear).
- The stroke solver can spike one frame (~10 ms desktop; several times that on a weak phone) at the moment of a swing.
- Rally lengths between equal AIs are short (many points end with an un-returned ball); balance tuning needs human playtesting.

## Update: solid bat, swing, spin
- A human's bat is always a solid collider (the ball can no longer pass through it between clicks). Its height follows the incoming ball; the AI's bat is still live only while it swings.
- Click always swings immediately (an air swing when there is nothing to hit). Swings now have a visible wind-up that does not change the contact itself.
- Human strokes prefer brushing contacts, giving roughly 800 rpm (drive) to 1400 rpm (push) in the solver probe.
- The opponent mannequin was removed; only the opponent's bat is drawn.
- Still not verified: how this feels on a real phone/mouse.

## Update: control rework
- The bat follows the pointer almost instantly (≈14 m/s, high acceleration) and can be moved over the table right up to the net (z 0.12 m) and 2.8 m behind it. Short balls are reachable.
- Auto-return: if the bat is within 0.6 m of where the ball will be, the return is timed and angled for you without a click (high ball = drive, low ball = push). Click/Shift/Q still choose drive / push and may reach further.
- Serve: the bat drifts under the tossed ball and the hit window is forgiving, so a late click no longer drops the ball.
- After a hit the bat is intangible for 0.22 s (no double hits on the swing back).
- `scripts/human-sim.ts`: scripted pointer-user vs AI (no clicks) used by the tests. Caveat: this bot tracks the ball far better than a person, so wins against it prove the plumbing, not the balance. Real feel still needs a person on a real device.

## Update: what real play exposed (second control rework)
Found by tracing real play, not guessing:
1. The pointer was projected onto a fixed-height plane, so a cursor sitting on the ball put the bat ≈0.85 m in front of it (camera perspective). It now projects onto the ball's height and is re-projected every frame.
2. The hit search required a *future* table bounce, so once the ball had bounced on your side no return was ever planned. Fixed (`alreadyBounced`).
3. The bat was solid at all times, so it touched the ball before it bounced (volley fault) or from behind. The bat is now solid only when a touch is legal (`canTouch`), and only its front face hits.
4. Near the ball the bat slows down (a flick can't smash the ball out); serve and AI speed noise reduced.
Verified: unit/sim tests, 14 browser checks, and a browser run where the cursor sits on the ball (no clicks) won most points against the easy AI. Not verified: feel with a real hand on a real device.

## Update: full gameplay audit (findings and fixes)
Evidence-driven (instrumented simulations + real-browser runs), not guesses:
1. **AI saw stale data.** Its ball history was only recorded while the ball was incoming, so for the first ~0.15 s after every opponent shot it "saw" a ball from a previous rally and fired a premature reflex push (93% of AI strokes were reflex pushes, 7% normal logic). History is now recorded every tick; the AI now drives most balls.
2. **Solver fallback hole.** A `push` request never fell back to `drive`; when push could not land the ball it returned a failed solution (score 50) and swung anyway: many "out" shots. Now falls back drive<->push<->lob.
3. **Steep shots.** Pushes were chosen at 50-65 degrees (they "landed" but the bounce was unreturnable): double-bounce points. Elevation is now penalised for everyone (drive <= 16 deg, push <= 26 deg).
4. **Contact search** ignored balls that had already bounced (human and AI) - fixed with `alreadyBounced`.
5. **Scoreboard strip** showed games (0-0) while points were being played; it now shows the current game's points with games as secondary.
6. **AI imperfection.** With the above, experts never missed (rallies of 100+ hits); added per-level mistake rates and occasional mis-timed swings. Verified ordering: expert>easy 12/12, expert>hard 12/12, hard>medium 11/12, medium>easy 11/12 (12 seeded games each).
7. The visual ball is 1.4x (1.7x overhead) for readability; physics keeps the real 40 mm ball.
Known: before the ball has bounced on your side your bat is a ghost (touching it would be a volley fault), so a ball can visibly pass through the bat in that moment - by design, but it can look like a bug.

## Update: spin / sidespin / swing polish
- Stroke solver now searches a side-brush angle (`gam`) so a sideways pointer flick produces real sidespin; Magnus curves the ball laterally (verified ~700–800 rpm sidespin, topspin up to ~3–4k rpm in sims).
- Elevation + table-edge-margin penalties in the solver cut hit-and-fly-out shots; bigger wind-up/follow-through so the swing is visible.
- New HUD shot label after each of your hits (e.g. "Topspin 2400 rpm · 41 km/h").
- Not done yet: bat swing-trail ribbon, bolder ball markings. Real-device feel is untested.
