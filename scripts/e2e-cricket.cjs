// Mini Cricket browser checks (Playwright, software WebGL). Usage: node scripts/e2e-cricket.cjs [baseUrl]
// Needs `npm run build && npx vite preview --port 4173`. Exits non-zero on any failed check.
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:4173/playzo';
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

async function start(page, mode, diff, shot) {
  await page.goto(`${base}/play/mini-cricket?e2e=1`);
  await page.getByRole('button', { name: mode === 'ai' ? /play with ai/i : /local/i }).first().click();
  if (mode === 'ai' && diff) await page.getByRole('button', { name: new RegExp(`^${diff}$`, 'i') }).first().click();
  await page.getByRole('button', { name: /^low$/i }).first().click().catch(() => {});
  await page.getByRole('button', { name: /^start/i }).first().click();
  await page.waitForFunction(() => window.__cricket && document.querySelector('[data-testid=cricket-root]')?.getAttribute('data-phase') !== 'loading', null, { timeout: 120000 });
  await page.getByRole('button', { name: /^start/i }).first().click().catch(() => {});
  await page.getByRole('button', { name: /^bat$/i }).click({ timeout: 1500 }).catch(() => {});
  await page.evaluate(() => { window.__cricket.timeScale = 4; window.__cricket.replayOn = false; });
  await page.waitForTimeout(2500);
  if (shot) await page.screenshot({ path: shot });
  await page.getByRole('button', { name: /got it/i }).click().catch(() => {});
}

(async () => {
  const b = await chromium.launch({ args: GL });
  const ctx = await b.newContext({ viewport: { width: 640, height: 380 } });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await start(p, 'ai', 'easy');
  check('game loads (stadium renders, HUD visible)', await p.evaluate(() => !!document.querySelector('canvas') && !!document.querySelector('[data-testid=cricket-score]')));
  check('registered and the toss gives a role', ['bat', 'bowl'].includes(await p.getAttribute('[data-testid=cricket-root]', 'data-role')));
  // play a whole match with a real-input bot (key presses + pointer), whatever the role is
  await p.evaluate(() => {
    const a = window.__cricket; const host = document.querySelector('[data-testid=cricket-root] > div');
    window.__moves = { swings: 0, bowls: 0 };
    window.__bot = setInterval(() => {
      const s = a.sim;
      if (a.humanBowls() && s.canBowl()) { a.setAimTarget(0.15, 5.5); a.bowlPress(); window.__moves.bowls++; }
      else if (a.humanBowls() && s.phase === 'runup' && s.phaseT > 0.93 && !a.released) a.bowlPress();
      if (a.humanBats() && s.phase === 'flight' && !s.swing) {
        const lead = s.predictIdeal() - s.time;
        if (lead < 0.17 + (Math.random() - 0.5) * 0.04 && lead > 0) {
          const rc = host.getBoundingClientRect();
          host.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: rc.left + rc.width * (0.35 + Math.random() * 0.4), clientY: rc.top + rc.height * (0.55 + Math.random() * 0.25), pointerId: 1, pointerType: 'mouse', button: 0 }));
          window.__moves.swings++;
        }
      }
    }, 16);
  });
  await p.waitForFunction(() => window.__cricket.sim.cur === 1, null, { timeout: 170000 }).catch(() => {});
  const mid = await p.evaluate(() => { const s = window.__cricket.sim; return { cur: s.cur, balls: s.innings[0].legalBalls, runs: s.innings[0].runs, wk: s.innings[0].wickets, done: s.innings[0].done, mv: window.__moves }; });
  check('first innings completes (overs or wickets) and the second starts', mid.cur === 1 && mid.done, JSON.stringify(mid));
  await p.screenshot({ path: '/tmp/e2e_cricket_mid.png' });
  await p.keyboard.press('Tab'); await p.waitForTimeout(400);
  check('scorecard opens (Tab) and lists both innings', await p.evaluate(() => { const t = document.querySelector('[data-testid=cricket-scorecard]'); return !!t && /\(\d+(\.\d)? ov\)/.test(t.textContent || ''); }));
  await p.keyboard.press('Tab');

  await p.waitForFunction(() => window.__cricket.sim.phase === 'over', null, { timeout: 170000 }).catch(() => {});
  const end = await p.evaluate(() => { const s = window.__cricket.sim; return { phase: s.phase, r: s.innings.map((i) => `${i.runs}/${i.wickets}`) }; });
  check('match reaches a result', end.phase === 'over', JSON.stringify(end));
  await p.waitForTimeout(3000);
  check('end-of-match screen appears (platform)', await p.evaluate(() => /play again|rematch|won|wins|tied/i.test(document.body.innerText)));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await p.evaluate(() => clearInterval(window.__bot));
  // rematch
  await p.getByRole('button', { name: /rematch|play again/i }).first().click().catch(() => {});
  await p.waitForTimeout(4000);
  const re = await p.evaluate(() => ({ canvas: document.querySelectorAll('canvas').length, phase: document.querySelector('[data-testid=cricket-root]')?.getAttribute('data-phase') }));
  check('rematch renders a fresh match (no black screen)', re.canvas >= 1 && !!re.phase && re.phase !== 'loading', JSON.stringify(re));
  check('no page errors after rematch', errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close();

  // local mode
  {
    const c2 = await b.newContext({ viewport: { width: 560, height: 340 } }); const q = await c2.newPage(); const e2 = [];
    q.on('pageerror', (e) => e2.push(e.message)); q.on('console', (m) => { if (m.type() === 'error') e2.push(m.text()); });
    await start(q, 'local');
    check('local mode: both roles on one device', (await q.getAttribute('[data-testid=cricket-root]', 'data-role')) === 'both');
    await q.keyboard.press('Enter'); await q.waitForFunction(() => window.__cricket.sim.phaseT > 0.95); await q.keyboard.press('Enter');
    await q.waitForFunction(() => window.__cricket.sim.phase === 'flight');
    await q.waitForFunction(() => { const s = window.__cricket.sim; return s.phase !== 'flight' || s.predictIdeal() - s.time < 0.14; }, null, { polling: 5 });
    await q.keyboard.press('Space');
    await q.waitForTimeout(2500);
    const st = await q.evaluate(() => { const s = window.__cricket.sim; return { balls: s.inn.log.length, swings: s.swingsMade }; });
    check('local mode: a ball was bowled and played with keyboard', st.balls >= 1 && st.swings >= 1, JSON.stringify(st));
    // pause freezes the sim
    await q.getByRole('button', { name: /pause/i }).first().click().catch(() => {});
    const t1 = await q.evaluate(() => window.__cricket.sim.time); await q.waitForTimeout(800);
    const t2 = await q.evaluate(() => window.__cricket.sim.time);
    check('pause freezes game time', Math.abs(t2 - t1) < 0.05, `${t1.toFixed(2)} -> ${t2.toFixed(2)}`);
    check('no page errors in local mode', e2.length === 0, e2.slice(0, 3).join(' | '));
    await c2.close();
  }
  await b.close();
  const ok = results.every(Boolean);
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
  process.exit(ok ? 0 : 1);
})();
