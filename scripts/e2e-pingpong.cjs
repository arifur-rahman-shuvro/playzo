// Mini Ping Pong browser checks (Playwright, software WebGL). Usage: node scripts/e2e-pingpong.cjs [baseUrl]
// Needs `npm run build && npx vite preview --port 4173`. Exits non-zero on any failed check.
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:4173/playzo';
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

async function start(page, mode, diff) {
  await page.goto(`${base}/play/mini-ping-pong?e2e=1`);
  await page.getByRole('button', { name: mode === 'ai' ? /play with ai/i : /local/i }).first().click();
  if (mode === 'ai' && diff) await page.getByRole('button', { name: new RegExp(`^${diff}$`, 'i') }).first().click();
  await page.getByRole('button', { name: /^start/i }).first().click();
  await page.waitForFunction(() => window.__pingpong && document.querySelector('[data-testid=pingpong-root]')?.getAttribute('data-phase') !== 'loading', null, { timeout: 120000 });
  await page.getByRole('button', { name: /^start/i }).first().click();
  await page.waitForTimeout(3500);
  await page.getByRole('button', { name: /got it/i }).click().catch(() => {});
}
const sim = (page) => page.evaluate(() => { const s = window.__pingpong.sim; return { t: s.time, score: [...s.rules.score], games: [...s.rules.games], state: s.state, stats: { ...s.stats } }; });

(async () => {
  const b = await chromium.launch({ args: GL });
  // ---------- AI mode, mouse
  {
    const ctx = await b.newContext({ viewport: { width: 520, height: 340 } });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await start(p, 'ai', 'easy');
    // solid bat: fire a ball straight at the idle human bat, no click -> it must be blocked, never pass through
    {
      const r = await p.evaluate(async () => {
        const s = window.__pingpong.sim; let ok = 0;
        for (let k = 0; k < 6; k++) {
          s.state = 'rally'; s.rules.phase = 'rally'; s.rules.lastHitter = 1; s.rules.bouncedOpp = true;
          const P = s.engine.paddles[0]; P.pos.x = -0.3 + k * 0.12; P.pos.y = 0.96; P.pos.z = 1.9;
          s.players[0].target.x = P.pos.x; s.players[0].target.z = 1.9;
          s.engine.ball = { p: { x: P.pos.x, y: 0.97, z: 1.25 }, v: { x: 0, y: 0, z: 5 }, w: { x: 0, y: 0, z: 0 } };
          const h0 = s.stats.hit0 || 0; let crossed = false;
          for (let i = 0; i < 200; i++) { s.update(1 / 240); if (s.engine.ball.p.z > 2.3) crossed = true; }
          if ((s.stats.hit0 || 0) > h0 && !crossed) ok++;
        }
        return ok;
      });
      check('idle bat is solid: ball never passes through (no click)', r === 6, `${r}/6 blocked`);
    }
    check('AI mode loads and reaches the serve state', (await sim(p)).state !== undefined);
    await p.evaluate(() => {
      const a = window.__pingpong, s = a.sim; const host = document.querySelector('[data-testid=pingpong-root] > div'); const rc = host.getBoundingClientRect();
      const fire = (type, x, y) => host.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: rc.left + x, clientY: rc.top + y, pointerId: 1, pointerType: 'mouse', button: 0 }));
      let last = 0;
      window.__bot = setInterval(() => {
        const b = s.engine.ball, now = performance.now(); const sc = a.renderer.worldToScreen(b.p.x, b.p.y, b.p.z), mid = a.renderer.worldToScreen(0, 0.96, 1.9);
        if (s.state === 'serve' && s.rules.server === 0) { fire('pointermove', mid.x, mid.y); if (now - last > 500) { last = now; fire('pointerdown', mid.x, mid.y); fire('pointerup', mid.x, mid.y); } return; }
        if ((s.state === 'rally' || s.state === 'serve') && s.rules.lastHitter === 1) { fire('pointermove', sc.x, sc.y); if (b.p.z > -0.3 && !s.players[0].armed && !s.players[0].stroke && now - last > 300) { last = now; fire('pointerdown', sc.x, sc.y); fire('pointerup', sc.x, sc.y); } }
      }, 40);
    });
    await p.waitForTimeout(30000);
    const s1 = await sim(p);
    check('mouse input drives the human paddle (hits registered)', (s1.stats.hit0 || 0) >= 3, JSON.stringify(s1.stats));
    check('physics events flow (table bounces, net/floor)', (s1.stats.table || 0) > 5);
    check('points are awarded by the rule engine', s1.score[0] + s1.score[1] + s1.games[0] + s1.games[1] > 0, s1.score.join('-'));
    // pause freezes the simulation
    await p.getByRole('button', { name: /pause/i }).first().click();
    await p.waitForTimeout(400); const t0 = (await sim(p)).t; await p.waitForTimeout(1500); const t1 = (await sim(p)).t;
    check('pause freezes game time', Math.abs(t1 - t0) < 0.001, `${t0.toFixed(2)} -> ${t1.toFixed(2)}`);
    await p.getByRole('button', { name: /resume|continue/i }).first().click().catch(() => {});
    await p.waitForTimeout(1500); const t2 = (await sim(p)).t;
    check('resume continues game time', t2 > t1 + 0.2, `${t1.toFixed(2)} -> ${t2.toFixed(2)}`);
    // exit cleans up
    await p.evaluate(() => clearInterval(window.__bot));
    await p.getByRole('button', { name: /exit|leave|quit/i }).first().click().catch(() => {});
    await p.waitForTimeout(800);
    const gone = await p.evaluate(() => !window.__pingpong || document.querySelectorAll('canvas').length === 0);
    check('leaving the match disposes the game (no canvas / handle left)', gone);
    check('no page errors in AI mode', errs.length === 0, errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
  // ---------- local mode, two touches at once (one per half)
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await start(p, 'local');
    const r = await p.evaluate(() => {
      const a = window.__pingpong, host = document.querySelector('[data-testid=pingpong-root] > div'); const rc = host.getBoundingClientRect();
      const lo = a.renderer.worldToScreen(0.3, 0.96, 1.8), hi = a.renderer.worldToScreen(-0.3, 0.96, -1.8);
      const fire = (type, id, x, y) => host.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: rc.left + x, clientY: rc.top + y, pointerId: id, pointerType: 'touch', button: 0 }));
      fire('pointerdown', 11, lo.x, lo.y); fire('pointerdown', 12, hi.x, hi.y);
      fire('pointermove', 11, lo.x + 10, lo.y); fire('pointermove', 12, hi.x - 10, hi.y);
      const T = a.sim.players; return { p0: [T[0].target.x, T[0].target.z], p1: [T[1].target.x, T[1].target.z] };
    });
    check('two simultaneous touches control separate paddles', r.p0[1] > 0.9 && r.p1[1] < -0.9 && Math.abs(r.p0[0] - r.p1[0]) > 0.1, JSON.stringify(r));
    check('no page errors in local touch mode', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // ---------- move-only mouse (never clicks except to serve): the bat alone must produce returns
  {
    const ctx = await b.newContext({ viewport: { width: 640, height: 400 } });
    const p = await ctx.newPage();
    await start(p, 'ai', 'easy');
    await p.evaluate(() => {
      const a = window.__pingpong, s = a.sim; const host = document.querySelector('[data-testid=pingpong-root] > div'); const rc = host.getBoundingClientRect();
      const fire = (type, x, y) => host.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: rc.left + x, clientY: rc.top + y, pointerId: 1, pointerType: 'mouse', button: 0 }));
      let last = 0;
      window.__bot2 = setInterval(() => {
        const bl = s.engine.ball, now = performance.now();
        if (s.state === 'serve' && s.rules.server === 0) { const m = a.renderer.worldToScreen(0, 0.96, 1.9); fire('pointermove', m.x, m.y); if (now - last > 600) { last = now; fire('pointerdown', m.x, m.y); fire('pointerup', m.x, m.y); } return; }
        if ((s.state === 'rally' || s.state === 'serve') && s.rules.lastHitter === 1 && (bl.v.z > 0 || bl.p.z > 0.2)) {
          const q = a.renderer.worldToScreen(bl.p.x, bl.p.y, bl.p.z); fire('pointermove', q.x, q.y); /* cursor exactly on the ball, as a person would */
        }
      }, 25);
    });
    await p.waitForTimeout(35000);
    const s2 = await sim(p);
    check('bat movement alone returns balls (no clicks)', (s2.stats.hit0 || 0) >= 4, `hits ${s2.stats.hit0 || 0}, points ${s2.score.join('-')}`);
    await ctx.close();
  }
  // ---------- rematch: finish a match, click Rematch, the new match must render and run (regression: black screen)
  {
    const ctx = await b.newContext({ viewport: { width: 700, height: 420 } });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await start(p, 'ai', 'easy');
    await p.evaluate(() => { const a = window.__pingpong; a.sim.rules.games[0] = 2; a.finishMatch(0); });
    const over = await p.getByRole('button', { name: /rematch/i }).first().waitFor({ timeout: 90000 }).then(() => true).catch(() => false);
    if (over) {
      await p.getByRole('button', { name: /rematch/i }).first().click();
      await p.waitForFunction(() => window.__pingpong && document.querySelectorAll('canvas').length === 1, null, { timeout: 120000 }).catch(() => {});
      await p.getByRole('button', { name: /^start/i }).first().click().catch(() => {});
      await p.waitForTimeout(4500);
      const st = await p.evaluate(() => ({ canvas: document.querySelectorAll('canvas').length, t: window.__pingpong ? window.__pingpong.sim.time : -1 }));
      check('rematch renders a new match (no black screen)', st.canvas === 1 && st.t > 0.5, JSON.stringify(st));
    } else check('rematch renders a new match (no black screen)', false, 'could not reach game over');
    check('no page errors across rematch', errs.length === 0, errs.join('|'));
    await ctx.close();
  }
  await b.close();
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
})();
