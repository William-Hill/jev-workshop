// Capture mode: a repeatable RenderMaze take for social video.
// The game rules do not change. Capture mode only:
//   - lays the page out for a 9:16 frame (540 x 960 CSS px = 1080 x 1920 at 2x),
//   - skips the title screen and the READY countdown, so frame 1 is gameplay,
//   - runs the game on a fixed 60 Hz virtual clock with a seeded Math.random,
//   - plays with a scripted code autopilot (not Jev): nearest wing, avoid blockers,
//     take the power wing when a blocker is close, then chase the blockers.
//
// URL parameters:
//   capture=1          load capture mode
//   seed=N             the take (enemy wander + effects). The default is 5003.
//   theme=atlanta      or workshop
//   difficulty=normal  or chill, spicy
//   manual=1           do not run the clock. Call window.__capture.step(n) (scripts/capture-maze.mjs)
import "./capture.css";

const params = new URLSearchParams(window.location.search);
const STEP_MS = 1000 / 60;
const DIRS = { up: { row: -1, col: 0 }, down: { row: 1, col: 0 }, left: { row: 0, col: -1 }, right: { row: 0, col: 1 } };
const NAMES = Object.keys(DIRS);
const OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };
const PLAYER_SPEED = 6.7; // tiles each second (src/main.js)
const ENEMY_SPEED = 3.15;
const SPEED_UP = { chill: 0.82, normal: 1, spicy: 1.2 };
const MARGIN = 1; // tiles of slack that the autopilot keeps between it and a blocker
const PELLET_ALERT = 7; // a blocker this close sends the autopilot to the power wing
const CREAM = 0xfcf9ee;

const SEED = Number(params.get("seed")) || 5003;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
Math.random = mulberry32(SEED);

const dirName = (d) => (d ? NAMES.find((n) => DIRS[n].row === d.row && DIRS[n].col === d.col) : null);

// Steps from `from` to each tile. With `unsafe`, skip a tile that a blocker reaches first.
function bfs(scene, from, unsafe) {
  const dist = new Map([[from.row + "," + from.col, 0]]);
  const first = new Map();
  const queue = [from];
  while (queue.length) {
    const t = queue.shift();
    const k = t.row + "," + t.col;
    for (const n of NAMES) {
      if (!scene.canMove(t.row, t.col, DIRS[n])) continue;
      const nt = { row: t.row + DIRS[n].row, col: t.col + DIRS[n].col };
      const nk = nt.row + "," + nt.col;
      const d = dist.get(k) + 1;
      if (dist.has(nk) || (unsafe && unsafe(nk, d))) continue;
      dist.set(nk, d);
      first.set(nk, first.get(k) || n);
      queue.push(nt);
    }
  }
  return { dist, first };
}

const isPickup = (scene, k) => { const [r, c] = k.split(",").map(Number); const t = scene.tiles[r][c]; return t === "." || t === "o"; };
const isPellet = (scene, k) => { const [r, c] = k.split(",").map(Number); return scene.tiles[r][c] === "o"; };

// The direction to hold for the tile that the runner reaches next.
function choose(scene) {
  const pl = scene.player;
  const at = pl.dir ? { row: pl.row + pl.dir.row, col: pl.col + pl.dir.col } : { row: pl.row, col: pl.col };
  const atKey = at.row + "," + at.col;
  const now = scene.time.now;
  const hunting = scene.powerUntil - now > 1500;
  const live = scene.enemies.filter((e) => !(e.eatenUntil > now));
  const ratio = PLAYER_SPEED / (ENEMY_SPEED * (SPEED_UP[scene.difficulty] || 1));

  let unsafe = null, threat = Infinity;
  if (!hunting && live.length) {
    const enemyDist = new Map();
    for (const e of live) {
      for (const [k, d] of bfs(scene, e, null).dist) if (!(enemyDist.get(k) <= d)) enemyDist.set(k, d);
    }
    threat = enemyDist.get(atKey) ?? Infinity;
    unsafe = (k, d) => (enemyDist.get(k) ?? Infinity) * ratio <= d + MARGIN * ratio;
    // A blocker is about to take the tile ahead: turn around now.
    if (pl.dir && threat <= 1) return { name: OPPOSITE[dirName(pl.dir)], reverse: true };
  }

  const { dist, first } = bfs(scene, at, unsafe);
  const want = hunting
    ? (k) => live.some((e) => e.row + "," + e.col === k)
    : threat <= PELLET_ALERT ? (k) => isPellet(scene, k) : (k) => isPickup(scene, k);
  for (const pick of [want, (k) => isPickup(scene, k)]) {
    let goal = null;
    for (const [k, d] of dist) if (d > 0 && pick(k) && (!goal || d < goal.d)) goal = { k, d };
    if (goal) return { name: first.get(goal.k) };
  }
  // No safe pickup: take the open neighbour that a blocker reaches last.
  let best = null;
  for (const n of NAMES) {
    if (!scene.canMove(at.row, at.col, DIRS[n])) continue;
    const room = bfs(scene, { row: at.row + DIRS[n].row, col: at.col + DIRS[n].col }, unsafe).dist.size;
    if (!best || room > best.room) best = { name: n, room };
  }
  return best ? { name: best.name } : null;
}

function drive(scene) {
  if (scene.phase !== "playing") return;
  const move = choose(scene);
  if (!move) return;
  const pl = scene.player;
  if (!pl.dir || move.reverse) scene.press(move.name);
  else scene.heldDir = DIRS[move.name];
}

// A cream disc behind the runner, so the dark sprite reads on the dark board.
// Power mode keeps the pulsing pink halo of the game.
function spotlightRunner(scene) {
  const sync = scene.syncSprites.bind(scene);
  scene.syncSprites = (time) => {
    sync(time);
    if (scene.playerHalo && !(scene.powerUntil > time)) scene.playerHalo.setRadius(19).setFillStyle(CREAM, 0.92);
  };
}

export function startCapture() {
  const wait = () => {
    const scene = window.__scene;
    if (!scene || !scene.sys.isActive()) return requestAnimationFrame(wait);
    if (params.has("arcade") && !window.__arcade?.ready) return requestAnimationFrame(wait); // Arcade wraps startGame first
    const game = scene.game;
    game.loop.sleep();
    let vt = game.loop.time || performance.now();
    let frame = 0;

    const theme = params.get("theme") === "workshop" ? "workshop" : "atlanta";
    if (theme !== scene.selTheme) { scene.ui.setTheme(theme); scene.pickTheme(theme); }
    scene.setDifficulty(params.get("difficulty") || "normal");
    spotlightRunner(scene);
    document.querySelector("h1.title").textContent = "Render Maze";

    const begin = () => {
      scene.startGame();
      scene.readyUntil = scene.time.now;
      scene.phase = "playing";
      scene.enemies.forEach((e, i) => { e.seed = ((SEED * 2654435761) ^ (i * 40503 + 7)) & 0x7fffffff; });
    };
    const step = (n = 1) => {
      for (let i = 0; i < n; i++) {
        drive(scene);
        vt += STEP_MS;
        game.step(vt, STEP_MS);
        frame++;
      }
      return { frame, phase: scene.phase, score: scene.score, left: scene.left, lives: scene.lives, powered: scene.powerUntil > scene.time.now };
    };
    game.step(vt, STEP_MS); // set scene.time.now to the virtual clock before the game starts
    begin();

    window.__capture = { seed: SEED, step, restart: begin, get frame() { return frame; }, ready: true };
    if (params.get("manual") !== "1") {
      const tick = () => { step(1); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }
  };
  wait();
}
