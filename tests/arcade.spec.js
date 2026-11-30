import { test, expect } from "@playwright/test";

async function bootArcade(page, query = "") {
  await page.goto("/" + query);
  await page.waitForFunction(() => window.__scene && window.__scene.ui && window.__arcade, null, { timeout: 15_000 });
}

async function startPlaying(page) {
  await page.evaluate(() => {
    const s = window.__scene;
    s.startGame();
    s.readyUntil = s.time.now - 1;
    s.update(s.time.now, 16);
  });
}

test("arcade mode is off by default and classic win still ends the game", async ({ page }) => {
  await bootArcade(page);
  expect(await page.evaluate(() => window.__arcade.enabled)).toBe(false);
  await expect(page.locator('[data-mode="classic"]')).toHaveAttribute("aria-pressed", "true");
  await startPlaying(page);
  const phase = await page.evaluate(() => { const s = window.__scene; s.left = 0; s.update(s.time.now, 16); return s.phase; });
  expect(phase).toBe("won");
});

test("title-screen toggle turns arcade on; clearing the maze goes to level 2 and keeps score and lives", async ({ page }) => {
  await bootArcade(page);
  await page.locator('[data-mode="arcade"]').click();
  await expect(page.locator('[data-mode="arcade"]')).toHaveAttribute("aria-pressed", "true");
  await startPlaying(page);
  const r = await page.evaluate(() => {
    const s = window.__scene;
    s.score = 1234; s.lives = 2;
    s.left = 0;
    s.update(s.time.now, 16);
    const out = { phase: s.phase, level: window.__arcade.level, score: s.score, lives: s.lives, left: s.left };
    s.phase = "playing"; s.ui.updateHud(s);
    out.hud = s.ui.el.mode.textContent;
    return out;
  });
  expect(r).toMatchObject({ phase: "ready", level: 2, score: 1234, lives: 2, hud: "Level 2" });
  expect(r.left).toBeGreaterThan(100);
});

test("?arcade=1: bonus appears, is worth 200 x level, and level 2 power is shorter", async ({ page }) => {
  await bootArcade(page, "?arcade=1");
  expect(await page.evaluate(() => window.__arcade.enabled)).toBe(true);
  await startPlaying(page);
  const r = await page.evaluate(() => {
    const s = window.__scene;
    s.left = 100;
    s.update(s.time.now, 16);
    const bonus = window.__arcade.bonus;
    s.tiles[bonus.row][bonus.col] = " "; // count only the bonus, not a wing on the same tile
    const before = s.score;
    s.collect(bonus.row, bonus.col);
    const gained = s.score - before;
    const gone = window.__arcade.bonus === null;

    s.left = 0; s.update(s.time.now, 16); // level 2
    let power = null;
    for (let row = 0; row < s.tiles.length && power === null; row++)
      for (let col = 0; col < s.tiles[row].length; col++)
        if (s.tiles[row][col] === "o") { s.collect(row, col); power = s.powerUntil - s.time.now; break; }
    return { gained, gone, level: window.__arcade.level, power };
  });
  expect(r.gained).toBe(200);
  expect(r.gone).toBe(true);
  expect(r.level).toBe(2);
  expect(r.power).toBeGreaterThan(5800);
  expect(r.power).toBeLessThanOrEqual(5900);
});

test("?arcade=1: eating a blocker triggers a short hit-stop", async ({ page }) => {
  await bootArcade(page, "?arcade=1");
  await startPlaying(page);
  const r = await page.evaluate(() => {
    const s = window.__scene;
    s.powerUntil = s.time.now + 5000;
    s.eatChain = 0;
    s.enemies.forEach((o) => { o.eatenUntil = s.time.now + 10_000; }); // only one blocker in play
    const e = s.enemies[0];
    e.row = s.player.row; e.col = s.player.col; e.p = 0; e.eatenUntil = 0;
    const before = s.score;
    s.checkCollisions(s.time.now);
    return { gained: s.score - before, stop: window.__arcade.hitstopUntil - s.time.now };
  });
  expect(r.gained).toBe(100);
  expect(r.stop).toBeGreaterThan(0);
  expect(r.stop).toBeLessThanOrEqual(70);
});

test("arcade even levels use the second maze; odd levels and classic use the original", async ({ page }) => {
  await bootArcade(page, "?arcade=1");
  await startPlaying(page);
  const r = await page.evaluate(() => {
    const s = window.__scene;
    const rows = () => s.tiles.map((row) => row.map((t) => (t === "#" ? "#" : " ")).join(""));
    const l1 = rows();
    s.left = 0; s.update(s.time.now, 16);
    const l2 = rows(), start2 = { row: s.player.row, col: s.player.col }, level2 = window.__arcade.level;
    s.phase = "playing"; s.left = 0; s.update(s.time.now, 16);
    const l3 = rows();
    window.__arcade.enabled = false; s.startGame();
    return { level2, start2, same13: JSON.stringify(l1) === JSON.stringify(l3), differ12: JSON.stringify(l1) !== JSON.stringify(l2),
      classic: JSON.stringify(rows()) === JSON.stringify(l1), wings2: s.left };
  });
  expect(r.level2).toBe(2);
  expect(r.differ12).toBe(true);
  expect(r.start2).toEqual({ row: 13, col: 9 });
  expect(r.same13).toBe(true);
  expect(r.classic).toBe(true);
});

test("arcade blockers follow their personalities; classic keeps the old rule", async ({ page }) => {
  await bootArcade(page, "?arcade=1");
  await startPlaying(page);
  const r = await page.evaluate(() => {
    const s = window.__scene;
    s.powerUntil = 0;
    const steps = [{ row: -1, col: 0 }, { row: 0, col: -1 }, { row: 1, col: 0 }, { row: 0, col: 1 }];
    const d2 = (a, b) => (a.row - b.row) ** 2 + (a.col - b.col) ** 2;
    // true when the chosen step is (one of) the open steps closest to target
    const best = (e, target) => {
      e.dir = null;
      const dir = s.chooseDir(e);
      const opts = steps.filter((d) => s.canMove(e.row, e.col, d)).map((d) => d2({ row: e.row + d.row, col: e.col + d.col }, target));
      return d2({ row: e.row + dir.row, col: e.col + dir.col }, target) === Math.min(...opts);
    };
    const byKey = (k) => s.enemies.find((e) => e.key === "a-" + k);
    s.player.row = 9; s.player.col = 9; s.player.dir = { row: 0, col: 1 };
    const out = {};
    const place = (e, row, col) => { e.row = row; e.col = col; e.p = 0; };
    // pick open tiles far from and near the runner
    const open = []; s.tiles.forEach((row, r) => row.forEach((t, c) => { if (t !== "#") open.push({ row: r, col: c }); }));
    const far = open.find((t) => Math.abs(t.row - 9) + Math.abs(t.col - 9) > 10);
    const near = open.find((t) => { const m = Math.abs(t.row - 9) + Math.abs(t.col - 9); return m >= 2 && m <= 4; });
    const A = byKey("A"), C = byKey("C"), D = byKey("D");
    place(A, far.row, far.col); out.chase = best(A, s.player);
    place(D, far.row, far.col); out.ambush = best(D, { row: 9, col: 13 });
    place(C, near.row, near.col); out.shyFlees = best(C, { row: s.tiles.length - 2, col: 1 });
    place(C, far.row, far.col); out.shyChasesFar = best(C, s.player);
    window.__arcade.enabled = false;
    place(D, far.row, far.col); out.classicChase = best(D, s.player);
    return out;
  });
  expect(r).toEqual({ chase: true, ambush: true, shyFlees: true, shyChasesFar: true, classicChase: true });
});

test("capture with arcade logs effects and music on the game clock and renders a WAV", async ({ page }) => {
  await page.setViewportSize({ width: 540, height: 960 });
  await page.goto("/?capture=1&arcade=1&manual=1&seed=5003");
  await page.waitForFunction(() => window.__capture?.ready && window.__arcade?.ready, null, { timeout: 15_000 });
  const r = await page.evaluate(async () => {
    window.__capture.step(0);
    window.__arcade.sfx.rebase();
    const st = window.__capture.step(240);
    const ev = window.__arcade.sfx.events;
    const wav = await window.__arcade.sfx.render(2);
    return { st, level: window.__arcade.level, hud: document.querySelector(".modeval")?.textContent,
      tones: ev.filter((e) => e.tone).length, music: ev.filter((e) => e.music).map((e) => e.music.mode), riff: atob(wav.slice(0, 8)).slice(0, 4), bytes: wav.length };
  });
  expect(r.st.phase).toBe("playing");
  expect(r.level).toBe(1);
  expect(r.tones).toBeGreaterThan(5);
  expect(r.music[0]).toBe("main");
  expect(r.riff).toBe("RIFF");
  expect(r.bytes).toBeGreaterThan(2 * 44100 * 4);
});

test("capture without arcade stays classic and plays no music", async ({ page }) => {
  await page.goto("/?capture=1&manual=1&seed=5003");
  await page.waitForFunction(() => window.__capture?.ready && window.__arcade?.ready, null, { timeout: 15_000 });
  const r = await page.evaluate(() => { window.__capture.step(240); return { on: window.__arcade.enabled, music: (window.__arcade.sfx.events || []).filter((e) => e.music && e.music.mode !== "off").length }; });
  expect(r).toEqual({ on: false, music: 0 });
});
