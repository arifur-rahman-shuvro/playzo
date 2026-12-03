# Game 02 — Mini Cricket (plan · roadmap · design)

Same rules as every PLAYZO game: static site, no backend/login/paid API, gameplay data **only in memory** (no localStorage etc.), no online multiplayer,
all assets and code made by us (nothing uploaded by the owner), and nothing is called "done" until it is tested — untested parts are listed honestly.

## 1. Product scope ("Mini" = short, readable, mobile-friendly)
| | |
|---|---|
| Modes | **vs AI** (you bat and bowl against a computer team) · **Local** (2 people, one device, innings alternate; no hidden info is needed because only one side acts at a time) |
| Format | One innings each, **1 / 2 / 3 / 5 overs** (default 2), **2 / 3 / 5 wickets** (default 3). Chase: the 2nd team wins by passing the target; tie = draw ("Super over" is out of scope) |
| Toss | Random, shown as a banner; the winner of the toss bats first (AI) / the host chooses (local: P1 bats first if they win the toss) |
| Difficulty | Easy · Medium · Hard · Expert (bowling pace/accuracy/variations, batting timing/shot choice, fielding reaction/catching/throwing) |
| Roles | **You bat:** timing + aim. **You bowl:** choose type, field setting, line/length, pace, timed release. **Fielding is automatic** (the computer team's fielders chase, catch and throw) — you do not control fielders (explicitly *not* in v1) |
| Camera | Behind the batter (batting) / behind the bowler's arm (bowling), smooth follow-cam after contact, plus a **2D radar** (top-down ground map with fielders + ball) so you can read where the ball went |

### Rules implemented (ICC-style, simplified where marked)
- 6 legal balls per over; wide (+1, re-bowl) and no-ball (+1, re-bowl, **free hit**: only run-out can dismiss).
- Dismissals: **bowled**, **caught** (batter or keeper/fielder, ball not bounced after bat), **LBW** (ball hits pad without touching bat, pitched not outside leg, would hit stumps — decided by the real trajectory), **run out**. *Not in v1:* stumped, hit-wicket, obstructing, timed-out, retired, DRS, bye/leg-bye, powerplay field restrictions, Duckworth–Lewis, super over.
- Runs: batter runs are **automatic** (you cannot call a run in v1): they run when the fielding side is slow, with a real chance of being run out when the call is tight. 4 = ball reaches the rope after bouncing, 6 = over the rope on the full.
- Win / loss / tie summary on the end screen; scorecard (runs/wkts/overs/balls this over/target/required rate) always on screen.

## 2. Physics (pure TypeScript, headless, 240 Hz fixed step, unit-tested)
- Units: m, kg, s. Pitch 20.12 m between stumps, popping crease 1.22 m, ball 0.156 kg / r 35.5 mm, stumps 71.1 cm high, 3 stumps 22.86 cm wide, boundary rope at 62 m (a "mini" ground: easier to clear than 70–80 m real grounds, still needs a proper strike).
- Ball flight: gravity, quadratic drag, **Magnus force** from spin (backspin/topspin/sidespin), and a **swing** term (seam/shine asymmetry as a side force that scales with v² and fades after ~14 m) for new-ball fast bowling.
- Bounce on pitch (e≈0.55, μ≈0.5: **spin turns, seam deviates, bouncers rise, yorkers dip**), on outfield (e≈0.45 first bounce, rolling resistance → ball slows, grass friction), stumps/bails (swept test, bails fly off).
- Bat contact: **timing-driven contact solver** (not a rigid-body bat simulation — honest scope note): when you click, the bat is committed to arrive after a fixed swing time; the ball's real position/velocity at that instant, the distance to the ideal hitting point, the lateral/vertical offset and your aim determine the face normal, bat speed, sweet-spot factor, then a **real contact impulse** (restitution + friction → spin) gives the exit velocity. Early/late = face angle error (square cut / leg-glance direction), big error = **edge** (to keeper/slips), miss = ball continues (bowled/LBW/keeper). Top-edges loft the ball (catches).
- Fielding: runners move at 6–7.5 m/s with reaction delay; catch roll depends on ball speed/height/difficulty; ground pickup radius; throws are real ball flight to the end stumps; the *hit-or-miss* of a throw is decided by an accuracy roll (so tight run-outs are probabilistic, deterministic given the seed).

## 3. AI
- **Bowling AI:** per ball picks type (fast/medium/off-spin/leg-spin by team composition), line/length mix by personality (attacking = fuller/stumps, defensive = wide/short, balanced), pace per difficulty (Easy 75–95 km/h … Expert 125–145 km/h), accuracy noise per difficulty, variations (yorker, bouncer, slower ball, wide yorker), adapts to the field setting it chose.
- **Batting AI:** reads the delivery after release with reaction delay + perception noise, chooses shot (defend / drive / cut / pull / loft / glance) from length+line+match situation (required rate in a chase, wickets in hand), timing error distribution per difficulty, mistakes.
- **Field AI:** field placement presets (attacking / balanced / defensive) chosen by the bowling side; chase, catch, throw, back-up.
- All AI uses the **same physics and the same contact solver** as humans; no hidden information (it perceives the ball with delay + noise).

## 4. Controls
| | Desktop | Touch |
|---|---|---|
| Bat — aim | move the mouse (left/right = leg/off side, up = lofted) or A/D + W/S | drag a finger (the aim cone is drawn on the ground) |
| Bat — swing | click / Space (timing is everything) | tap (release of the aim finger) |
| Bat — defend | right-click / Shift / S held with swing | "Block" button |
| Bowl — pitch map | mouse over the pitch sets the target spot | drag on the pitch map |
| Bowl — type / field | 1–4 type, F cycles field | buttons |
| Bowl — release | Space/click to run-up, click again in the green window | tap, tap |
Latency: input handled in the same RAF frame; swing starts immediately (the bat animation begins on click, contact resolves 0.12 s later).

## 5. Visual design (original, no licensed material)
Dusk-lit stadium: striped mown outfield, light-brown worn pitch with creases, 3-stump sets with bails, rope, ad-less boards in team colours, stands as instanced crowd, 6 floodlight towers with additive glow, sky gradient. Players are stylised low-poly humans (two team colours, helmets/caps, pads on batters) with procedural run / throw / bowl / bat animation — no real people, no real brands. Palette is the PLAYZO dark theme + team colours (violet #8B7CFF vs amber #F5A524). HUD: scoreboard strip, this-over dots, required-run chip, shot feedback ("Perfect · Cover drive · 4"), radar, pause, mute. Graphics presets Auto/Low/Medium/High (same governor as Ping Pong).
Audio: procedural (bat crack by timing quality, ball-on-pitch thud, stumps clatter, crowd swell via filtered noise, appeal).

## 6. Architecture (`src/games/mini-cricket/`)
`physics/{constants,engine,sim,ai}.ts` pure TS · `render/{GameRenderer,world,people,quality}.ts` Three.js · `input.ts` · `audio.ts` · `app.ts` controller · `index.tsx` React UI · `manifest.ts`. Registered in `src/registry/games.ts`; `tests/cricket.test.ts` added to `npm test`; e2e `scripts/e2e-cricket.cjs`.

## 7. Roadmap (each step is committed only when its tests pass)
1. Physics engine + rules + scoring + innings flow (headless tests: flight/bounce/swing/spin, stumps, LBW, catch, boundary 4/6, runs, run-out, over/innings/win logic).
2. Bat contact solver + human batting stroke pipeline + tests (timing windows, edges, misses, aims).
3. Bowling pipeline (types, line/length, pace, accuracy, spin/seam).
4. AI (bowler/batter/fielders) + AI-vs-AI soak sims for balance (score/over per difficulty, wickets, no-ball/wide rates, no stuck states).
5. Renderer + world + people + camera + radar.
6. Input, HUD, setup options, audio.
7. Browser e2e (Playwright, software GL): loads, bats a ball, concludes an innings and match, rematch, pause, no page errors, no storage use.
8. Polish pass, docs, deploy, honest report.

## 8. Risks / honest limits
- No real-device test is possible here (touch feel, GPU FPS, sound on phones): listed as untested until the owner plays.
- Photoreal stadium via procedural three.js (not a Blender-baked scene) in v1; player models are stylised.
- Bat contact is a timing solver rather than a full rigid bat; this is a deliberate trade for reliable, fair control on mouse/touch.
- Fielders are not user-controlled in v1; run calls are automatic.

---
## 9. Build status (what exists and what was actually tested)
**Built:** physics (`physics/engine,bowling,bat,play,field,sim,ai`), 3D renderer (`render/world,people,GameRenderer`: procedural stadium, striped outfield, pitch with creases, wickets with flying bails, stylised players with run/bowl/bat/throw/catch animation, follow camera, 2D radar), input (mouse/keyboard/touch), HUD, procedural audio, setup options (overs/wickets/opponent style/graphics), two modes (vs AI, local).

**Tested (automated):** `tests/cricket.test.ts` (22 tests: pitching accuracy, pace, swing, spin direction, bounce/roll, stumps, six-vs-four, bat timing windows/edges/misses/aerial, wides/no-balls/free hit, bowled/LBW, over/innings/target/win logic, AI-vs-AI soak with no stuck states, AI skill ordering, wide-avoidance) — `npm run check` 63/63. `scripts/e2e-cricket.cjs` (Playwright, software GL, 12 checks): loads, plays a full 2-innings AI match with real input, result + end screen, rematch, local mode with keyboard, pause, no page errors. `scripts/cricket-sim.ts` is the balance soak (`npx tsx scripts/cricket-sim.ts 12`): ~7–12 runs/over (easy→expert), extras ≈ 5 %, dots ≈ 30–37 %.

**Honest limits / NOT tested:** real phone/desktop-GPU feel and FPS (only software GL was available), touch ergonomics, audio on real devices, human balance (the bots hit more perfectly timed shots than most people will), fielders are not user-controlled, runs are automatic, no stumped/bye/leg-bye/DRS/super over, bat contact is a timing solver (not rigid-body), caught dismissals are over-represented in AI-vs-AI (≈2/3 of wickets).

---
## 10. "WCC3-style" roadmap (owner request, Dec 2)
Owner asked for the mechanics/system/graphics feel of the mobile game WCC3. We cannot copy that game's art, logos, UI or files (copyright, and we have none of them); we build **original** equivalents of the genre features. No commentary (owner said so).
- **Round 1 (done, pushed):** toss choice (bat/bowl) vs AI, 10/20 overs and 10 wickets, front/back-foot choice (Z/X, wrong foot costs timing and power), bowling variations (yorker, bouncer, slower ball, wide yorker; keys 5–8), in-match scorecard (Tab).
- **Round 2 (done, pushed):** manual run calls for the batter (Space/click = run, X/S = stay or turn back; Run/Stay buttons on touch; the fielding side can run you out). Human fielding when you bowl vs AI: steer the nearest fielder with the mouse/drag, **C** switches fielder, **Space** dives (bigger pickup/catch radius, small catch penalty), **Q/E** (or buttons) throw to bowler end / keeper end; throwing to the wrong end cannot run anyone out; no throw in 1.2 s = auto throw. Tests: unit (29 in cricket.test.ts). NOT tested: human-feel on real devices; the e2e bot does not drive the fielding buttons yet.
- **Round 3 (done, pushed):** *Match format* option: single match or best-of-3 / best-of-5 series (in memory only, nothing saved; the next match starts automatically, first-bat alternates, series result goes to the platform end screen); original broadcast-style scoreboard (team-colour bar, LIVE tag, overs, this-over dots, batters, CRR/target/RRR, series score); **instant replays** after every wicket and boundary (records the delivery in memory; stump/side camera on the ball being bowled, then a chase camera; slow motion 0.55x; Space / click / Skip button skips; option *Instant replays* on/off); player models polished (shoulders, neck, eyes, hair, belt, shoes with soles, wrist bands, batting gloves, helmet peak + grille bars, bat spine/grip). Tests: `scripts/e2e-cricket-r3.cjs` (6 browser checks: board, replay shown, skip, series match 1 recorded, match 2 starts, no errors).
  - Models v2 (Dec 3): players rebuilt as smooth organic figures (lathed torso, capsule limbs with elbow/knee bend, face with nose/ears/eyes/brows, hair, caps/helmets, gloves, pads, shoes) with varied skin tones/hair/height. Checked in close-up software-GL screenshots only.
  - Human motion v3 (Dec 3): pose model with joint smoothing; running gait with knee/elbow flexion, arm drive, torso counter-rotation and foot-grounded hips (hips follow the lowest foot); cadence scales with real speed; fielders turn towards their running direction (turn-rate limited); heads track the ball; bowler run-up + bound + braced front leg + full overarm circle; throw with hip/shoulder rotation and step; low pick-up, dive (human fielder), keeper crouch; batter side-on stance with head to the bowler, front/back-foot shot footwork and trunk rotation. Checked in software-GL contact sheets only (bowler run-up, batting shot); not mocap, no IK.
  - Honest limits: models are still stylised, not photoreal/motion-captured (not WCC3-quality, only checked in software GL screenshots at small size); the replay has only two camera styles and does not show the bowler run-up in detail; no tournament table/league (series only); everything untested on real phones.
