// Arcade mode: an opt-in layer over the classic game. Classic is the default and its rules do not change.
// Pick "Arcade" on the title screen or open /?arcade=1. Arcade mode adds:
//   - levels: a cleared maze refills, blockers get faster and power gets shorter; score and lives carry over
//   - a bonus pickup (peach / ship-it badge) twice per level, worth 200 x level
//   - a second maze on even levels, and a personality per blocker (chaser, drifter, shy, ambush, random)
//   - procedural sound effects, ACE-Step background music (M mutes), a short hit-stop and big combo text
// It wraps scene methods at runtime, like src/jev/clock.js. The only change in src/main.js is a
// maze argument on buildBoard that defaults to the classic maze.
// With ?capture=1&arcade=1 every sound is logged on the game clock so the capture script can mux audio.
import { sfx } from "./sfx.js";
import { mazeFor } from "./mazes.js";
import { TAG, personalityOf, targetFor, stepToward } from "./personalities.js";

const BONUS_AT = [100, 40]; // wings left when a bonus appears
const BONUS_MS = 9000;
const HITSTOP_MS = 70;
const LEVEL_SPEED_STEP = 0.08;
const LEVEL_SPEED_MAX = 1.4;
const POWER_BASE_MS = 6500; // POWER_MS in src/main.js
const POWER_STEP_MS = 600;
const POWER_MIN_MS = 3000;

export const levelSpeed = (level) => Math.min(LEVEL_SPEED_MAX, 1 + LEVEL_SPEED_STEP * (level - 1));
export const levelPowerMs = (level) => Math.max(POWER_MIN_MS, POWER_BASE_MS - POWER_STEP_MS * (level - 1));

const params = new URLSearchParams(window.location.search);
const arcade = { enabled: params.has("arcade"), level: 1, bonus: null, bonusesLeft: [], hitstopUntil: 0 };

function bindModeButtons() {
  const buttons = document.querySelectorAll("[data-mode]");
  const show = () => buttons.forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.mode === "arcade") === arcade.enabled)));
  buttons.forEach((b) => { b.onclick = () => { arcade.enabled = b.dataset.mode === "arcade"; show(); }; });
  show();
}

function drawBonus(scene, x, y) {
  const parts = [];
  if (scene.theme === "workshop") {
    parts.push(scene.add.rectangle(0, 0, 30, 18, 0xff88df).setStrokeStyle(2, 0x2b292d));
    parts.push(scene.add.text(0, 0, "SHIP", { fontFamily: "'Archivo Black'", fontSize: "10px", color: "#2b292d" }).setOrigin(0.5));
  } else {
    parts.push(scene.add.circle(0, 2, 10, 0xffa36c).setStrokeStyle(2, 0x2b292d));
    parts.push(scene.add.circle(-3, -1, 3, 0xffd2b0));
    parts.push(scene.add.ellipse(5, -9, 9, 5, 0x3fa34d).setStrokeStyle(1, 0x2b292d));
  }
  return scene.add.container(x, y, parts).setDepth(5);
}

// Bonus spot: the open tile nearest a point just below the board center, away from the player start.
function bonusTile(scene) {
  const rows = scene.tiles.length, cols = scene.tiles[0].length;
  const tr = Math.floor(rows * 0.6), tc = Math.floor(cols / 2);
  let best = null, bestD = Infinity;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (scene.tiles[r][c] === "#") continue;
    const d = (r - tr) ** 2 + (c - tc) ** 2;
    if (d < bestD) { bestD = d; best = { row: r, col: c }; }
  }
  return best;
}

function spawnBonus(scene) {
  const { row, col } = bonusTile(scene);
  const x = scene.cx(col), y = scene.cy(row);
  const sprite = drawBonus(scene, x, y);
  scene.tweens.add({ targets: sprite, scale: { from: 0, to: 1.2 }, duration: 260, ease: "Back.easeOut",
    onComplete: () => scene.tweens.add({ targets: sprite, scale: 1.45, duration: 420, yoyo: true, repeat: -1, ease: "Sine.easeInOut" }) });
  arcade.bonus = { row, col, until: scene.time.now + BONUS_MS, sprite };
  sfx.bonusSpawn();
}

function clearBonus() {
  if (arcade.bonus) arcade.bonus.sprite.destroy();
  arcade.bonus = null;
}

function banner(scene, text, color = "#fcf9ee") {
  const { width, height } = scene.scale;
  const t = scene.add.text(width / 2, height / 2 - 56, text, { fontFamily: "'Archivo Black'", fontSize: "44px", color })
    .setOrigin(0.5).setDepth(40).setStroke("#2b292d", 8).setScale(0.4);
  scene.tweens.add({ targets: t, scale: 1, duration: 260, ease: "Back.easeOut" });
  scene.tweens.add({ targets: t, alpha: 0, delay: 1300, duration: 400, onComplete: () => t.destroy() });
}

// Name each blocker's personality above it while the level starts.
let tags = [];
function tagBlockers(scene) {
  tags.forEach((t) => t.destroy());
  tags = scene.enemies.map((e) => {
    const t = scene.add.text(scene.ex(e), scene.ey(e) - 20, TAG[personalityOf(e)], { fontFamily: "'Archivo Black'", fontSize: "11px", color: "#fcf9ee" })
      .setOrigin(0.5).setDepth(32).setStroke("#2b292d", 4);
    scene.tweens.add({ targets: t, alpha: 0, delay: 1500, duration: 350, onComplete: () => t.destroy() });
    return t;
  });
}

function resetLevel(scene) {
  clearBonus();
  tagBlockers(scene);
  arcade.bonusesLeft = [...BONUS_AT];
  arcade.hitstopUntil = 0;
}

function nextLevel(scene) {
  const keep = { score: scene.score, lives: scene.lives };
  arcade.level += 1;
  scene.buildBoard(scene.selTheme);
  scene.score = keep.score; scene.displayScore = keep.score; scene.lives = keep.lives;
  resetLevel(scene);
  scene.phase = "ready";
  scene.readyUntil = scene.time.now + 1800;
  banner(scene, "LEVEL " + arcade.level, "#df9718");
  sfx.levelUp();
  scene.ui.updateHud(scene);
}

function install(scene) {
  const orig = {
    startGame: scene.startGame.bind(scene),
    update: scene.update.bind(scene),
    moveEnemy: scene.moveEnemy.bind(scene),
    collect: scene.collect.bind(scene),
    checkCollisions: scene.checkCollisions.bind(scene),
    endGame: scene.endGame.bind(scene),
    buildBoard: scene.buildBoard.bind(scene),
    chooseDir: scene.chooseDir.bind(scene),
    quitToTitle: scene.quitToTitle.bind(scene),
    updateHud: scene.ui.updateHud.bind(scene.ui),
    showResult: scene.ui.showResult.bind(scene.ui),
  };
  const on = () => arcade.enabled;

  scene.startGame = () => {
    if (on()) { sfx.unlock(); arcade.level = 1; }
    orig.startGame();
    if (on()) { resetLevel(scene); banner(scene, "LEVEL 1", "#df9718"); }
  };
  scene.buildBoard = (theme) => { clearBonus(); orig.buildBoard(theme, on() ? mazeFor(arcade.level) : undefined); };
  scene.quitToTitle = () => { arcade.level = 1; orig.quitToTitle(); };

  scene.chooseDir = (e) => {
    if (!on() || scene.powerUntil > scene.time.now) return orig.chooseDir(e);
    const target = targetFor(scene, e);
    return target ? stepToward(scene, e, target) : orig.chooseDir(e);
  };

  const musicMode = (time) => {
    if (!on()) return "off";
    if (scene.phase === "paused") return "duck";
    if (scene.phase !== "playing" && scene.phase !== "ready") return "off";
    return scene.powerUntil > time ? "power" : "main";
  };

  // Phaser calls scene.sys.sceneUpdate each frame; tests call scene.update. Wrap both.
  const step = (inner) => (time, delta) => {
    if (!on()) { sfx.music(null, "off"); return inner.call(scene, time, delta); }
    if (time < arcade.hitstopUntil) { scene.syncSprites(time); return; }
    inner.call(scene, time, delta);
    sfx.music(scene.theme, musicMode(time));
    const b = arcade.bonus;
    if (b) {
      const leftMs = b.until - time;
      if (leftMs <= 0) clearBonus();
      else b.sprite.setVisible(leftMs > 2000 || Math.floor(leftMs / 120) % 2 === 0);
    }
    if (scene.phase === "playing" && !arcade.bonus && arcade.bonusesLeft.length && scene.left <= arcade.bonusesLeft[0]) {
      arcade.bonusesLeft.shift();
      spawnBonus(scene);
    }
  };
  scene.sys.sceneUpdate = step(scene.sys.sceneUpdate);
  scene.update = step(orig.update);

  scene.moveEnemy = (e, speed, dt) => orig.moveEnemy(e, on() ? speed * levelSpeed(arcade.level) : speed, dt);

  scene.collect = (row, col) => {
    if (!on()) return orig.collect(row, col);
    const tile = scene.tiles[row][col];
    orig.collect(row, col);
    if (tile === ".") sfx.chomp();
    if (tile === "o") { scene.powerUntil = scene.time.now + levelPowerMs(arcade.level); sfx.power(); }
    const b = arcade.bonus;
    if (b && b.row === row && b.col === col) {
      const val = 200 * arcade.level;
      scene.score += val;
      scene.popCollect(scene.cx(col), scene.cy(row), "player-idle", 26, 26, 0xffa36c, true);
      scene.floatText(scene.cx(col), scene.cy(row), "+" + val, "#ffa36c");
      clearBonus();
      sfx.bonus();
    }
  };

  scene.checkCollisions = (time) => {
    if (!on()) return orig.checkCollisions(time);
    const before = { chain: scene.eatChain, lives: scene.lives, score: scene.score };
    orig.checkCollisions(time);
    if (scene.lives < before.lives) { sfx.death(); clearBonus(); return; }
    if (scene.score > before.score) {
      const val = scene.score - before.score;
      sfx.eat(scene.eatChain);
      arcade.hitstopUntil = time + HITSTOP_MS;
      const pl = scene.player;
      const t = scene.add.text(scene.ex(pl), scene.ey(pl) - 10, val + "!", { fontFamily: "'Archivo Black'", fontSize: (22 + 6 * scene.eatChain) + "px", color: "#ff88df" })
        .setOrigin(0.5).setDepth(31).setStroke("#2b292d", 6);
      scene.tweens.add({ targets: t, y: t.y - 34, alpha: 0, delay: 250, duration: 700, ease: "Quad.easeOut", onComplete: () => t.destroy() });
    }
  };

  scene.endGame = (won) => {
    if (on() && won) return nextLevel(scene);
    if (on()) { sfx.gameOver(); clearBonus(); }
    orig.endGame(won);
  };

  scene.ui.updateHud = (s) => {
    orig.updateHud(s);
    if (!on()) return;
    const ui = scene.ui;
    if (ui.last.mode === "Normal") ui.el.mode.textContent = "Level " + arcade.level;
    const now = s.time ? s.time.now : 0;
    if (s.powerUntil > now) ui.el.powerBar.style.width = Math.min(100, (s.powerUntil - now) / levelPowerMs(arcade.level) * 100) + "%";
  };

  scene.ui.showResult = (s, won) => {
    orig.showResult(s, won);
    if (on()) scene.ui.el.resultKicker.textContent = "Reached Level " + arcade.level;
  };

  window.addEventListener("keydown", (ev) => {
    if (ev.code === "KeyM" && on()) sfx.setMuted(!sfx.muted);
  });

  window.__arcade = {
    get enabled() { return arcade.enabled; },
    set enabled(v) { arcade.enabled = !!v; document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.mode === "arcade") === arcade.enabled))); },
    get level() { return arcade.level; },
    get bonus() { return arcade.bonus && { row: arcade.bonus.row, col: arcade.bonus.col, until: arcade.bonus.until }; },
    get hitstopUntil() { return arcade.hitstopUntil; },
    sfx,
    ready: true,
  };
  sfx.setClock(() => scene.time.now);
  if (params.get("capture") === "1") sfx.record({ playLive: params.get("manual") !== "1" });
}

bindModeButtons();
const wait = () => {
  const scene = window.__scene;
  if (!scene || !scene.ui) return requestAnimationFrame(wait);
  install(scene);
};
wait();
