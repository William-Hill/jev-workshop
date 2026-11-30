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
