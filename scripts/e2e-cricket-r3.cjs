// Mini Cricket round-3 browser checks: series mode, instant replay, broadcast board. Usage: node scripts/e2e-cricket-r3.cjs [baseUrl]
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:4173/playzo';
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

(async () => {
  const b = await chromium.launch({ args: GL });
  const ctx = await b.newContext({ viewport: { width: 640, height: 380 } });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`${base}/play/mini-cricket?e2e=1`);
  await p.getByRole('button', { name: /play with ai/i }).first().click();
  await p.getByRole('button', { name: /^easy$/i }).first().click();
  await p.getByRole('button', { name: /^1 over$/i }).first().click().catch(() => {});
  await p.getByRole('button', { name: /^2 wickets$/i }).first().click().catch(() => {});
  await p.getByRole('button', { name: /best of 3/i }).first().click().catch(() => {});
  await p.getByRole('button', { name: /^low$/i }).first().click().catch(() => {});
  await p.getByRole('button', { name: /^start/i }).first().click();
  await p.waitForFunction(() => window.__cricket && document.querySelector('[data-testid=cricket-root]')?.getAttribute('data-phase') !== 'loading', null, { timeout: 120000 });
  await p.waitForSelector('text=Ready?', { timeout: 30000 }).catch(() => {});
  await p.getByRole('button', { name: /^start$/i }).last().click({ timeout: 5000 }).catch((e) => console.log('start2 failed', e.message.slice(0, 80)));
  await p.getByRole('button', { name: /^bat$/i }).click({ timeout: 1500 }).catch(() => {});
  await p.evaluate(() => { window.__cricket.timeScale = 4; });
  await p.waitForTimeout(1500);
  await p.getByRole('button', { name: /got it/i }).click().catch(() => {});
  check('broadcast board renders', await p.evaluate(() => !!document.querySelector('[data-testid=cricket-board]') && /Bo3/.test(document.querySelector('[data-testid=cricket-board]').textContent || '')));
  await p.screenshot({ path: '/tmp/r3_board.png' });
  // bot (same as the main e2e)
  await p.evaluate(() => {
    const a = window.__cricket; const host = document.querySelector('[data-testid=cricket-root] > div');
    window.__bot = setInterval(() => {
      const s = a.sim;
      if (a.replay) return;
      if (a.humanBowls() && s.canBowl()) { a.setAimTarget(0.15, 5.5); a.bowlPress(); }
      else if (a.humanBowls() && s.phase === 'runup' && s.phaseT > 0.93 && !a.released) a.bowlPress();
      if (a.humanBats() && s.phase === 'flight' && !s.swing) {
        const lead = s.predictIdeal() - s.time;
        if (lead < 0.17 + (Math.random() - 0.5) * 0.04 && lead > 0) {
          const rc = host.getBoundingClientRect();
          host.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: rc.left + rc.width * (0.35 + Math.random() * 0.4), clientY: rc.top + rc.height * (0.55 + Math.random() * 0.25), pointerId: 1, pointerType: 'mouse', button: 0 }));
        }
      }
    }, 16);
  });
  // an automatic replay should appear after a wicket/boundary (replayOn default) — or force one after the first ball
  await p.waitForFunction(() => window.__cricket.sim.inn.log.length >= 2 || window.__cricket.replay, null, { timeout: 120000 }).catch(() => {});
  let sawAuto = await p.evaluate(() => !!document.querySelector('[data-testid=cricket-replay]'));
  if (!sawAuto) {
    // stop the bot between balls, force a replay of what was recorded
    await p.evaluate(() => { const a = window.__cricket; window.__forced = a.startReplay('boundary'); });
  }
  const forced = await p.evaluate(() => window.__forced);
  await p.waitForTimeout(600);
  const shown = await p.evaluate(() => ({ badge: !!document.querySelector('[data-testid=cricket-replay]'), replaying: !!window.__cricket.replay }));
  check('instant replay plays (badge shown)', shown.badge && shown.replaying, JSON.stringify({ sawAuto, forced }));
  await p.screenshot({ path: '/tmp/r3_replay.png' });
  await p.getByRole('button', { name: /skip replay/i }).click().catch(() => {});
  await p.waitForTimeout(500);
  check('skipping the replay returns to the match', await p.evaluate(() => !window.__cricket.replay && !document.querySelector('[data-testid=cricket-replay]')));
  // play match 1 to its end, the series should start match 2 without leaving the game
  await p.evaluate(() => { window.__cricket.replayOn = false; });
  await p.waitForFunction(() => window.__cricket.series.played >= 1, null, { timeout: 170000 }).catch(() => {});
  const m1 = await p.evaluate(() => ({ played: window.__cricket.series.played, wins: window.__cricket.series.wins }));
  check('match 1 ends and is recorded in the series', m1.played === 1, JSON.stringify(m1));
  await p.waitForFunction(() => window.__cricket.sim.cur === 0 && window.__cricket.sim.inn.legalBalls === 0 && !window.__cricket.sim.matchOver && window.__cricket.series.played === 1 && window.__cricket.sim.phase !== 'over', null, { timeout: 20000 }).catch(() => {});
  const m2 = await p.evaluate(() => ({ phase: window.__cricket.sim.phase, cur: window.__cricket.sim.cur, text: document.querySelector('[data-testid=cricket-board]')?.textContent || '', ended: !!document.querySelector('[data-testid=game-end], [data-testid=end-screen]') }));
  check('match 2 starts automatically (series continues, no end screen)', m2.cur === 0 && m2.phase !== 'over' && !m2.ended && /Series \d.\d/.test(m2.text), JSON.stringify(m2));
  await p.screenshot({ path: '/tmp/r3_match2.png' });
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
  const ok = results.every(Boolean); console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
