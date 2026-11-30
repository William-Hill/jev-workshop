// Renders a repeatable RenderMaze take for vertical social video, frame by frame.
//   node scripts/capture-maze.mjs [seconds=20] [seed=5003] [theme=atlanta] [mode=classic|arcade]
// The page runs in capture mode (?capture=1&manual=1): fixed 60 Hz clock, seeded effects,
// and a code autopilot (not Jev). The same arguments give the same frames on each run.
// mode=arcade turns on Arcade mode and muxes its effects and music into the videos (audio.wav).
// Output in recordings/capture/<theme>-<seed>[-arcade]/:
//   rendermaze-9x16.mp4   1080x1920, the Reels / TikTok / LinkedIn vertical layout
//   rendermaze-4x5.mp4    1080x1350, a crop of the same frames for a feed post
//   rendermaze-board.mp4  1080x1080, the board only, for a plate in an edit
//   still-*.png           the first frame and the frames at 1 s and 3 s
//   timeline.json         the score, pickups, power and lives for each second
import { chromium } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";

const [seconds = "20", seed = "5003", theme = "atlanta", mode = "classic"] = process.argv.slice(2);
const arcade = mode === "arcade";
const PORT = 5192;
const FPS = 30;
const STEPS = 60 / FPS;
const TAIL_FRAMES = 3 * FPS; // frames after a win or a loss, for the result screen
const OUT = `recordings/capture/${theme}-${seed}${arcade ? "-arcade" : ""}`;
const FRAMES = `${OUT}/frames`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
const server = spawn("node", ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
const browser = await chromium.launch();
const ffmpeg = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);
let board;
try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) break; } catch {} await sleep(250); }
  const page = await (await browser.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 })).newPage();
  page.on("pageerror", (e) => console.error("page error:", String(e)));
  await page.goto(`http://127.0.0.1:${PORT}/?capture=1&manual=1&seed=${seed}&theme=${theme}${arcade ? "&arcade=1" : ""}`);
  await page.waitForFunction(() => window.__capture?.ready, null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  const box = await page.locator("#game").boundingBox();
  board = { x: Math.round(box.x * 2), y: Math.round(box.y * 2), size: Math.round(box.width * 2) };

  const timeline = [];
  let state = await page.evaluate(() => window.__capture.step(0));
  if (arcade) await page.evaluate(() => window.__arcade.sfx.rebase());
  let frames = 0;
  let tail = -1;
  const total = Number(seconds) * FPS;
  for (let f = 0; f < total && tail !== 0; f++) {
    frames++;
    await page.screenshot({ path: `${FRAMES}/${String(f).padStart(5, "0")}.jpg`, type: "jpeg", quality: 92 });
    if (f % FPS === 0) timeline.push({ t: f / FPS, ...state });
    state = await page.evaluate((n) => window.__capture.step(n), STEPS);
    if (tail > 0) tail--;
    else if (tail < 0 && (state.phase === "won" || state.phase === "lost")) tail = TAIL_FRAMES;
  }
  fs.writeFileSync(`${OUT}/timeline.json`, JSON.stringify(timeline, null, 1));
  if (arcade) fs.writeFileSync(`${OUT}/audio.wav`, Buffer.from(await page.evaluate((s) => window.__arcade.sfx.render(s), frames / FPS), "base64"));
} finally {
  await browser.close();
  server.kill();
}

const input = ["-framerate", String(FPS), "-i", `${FRAMES}/%05d.jpg`, ...(arcade ? ["-i", `${OUT}/audio.wav`] : [])];
const encode = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", ...(arcade ? ["-c:a", "aac", "-b:a", "192k", "-shortest"] : [])];
ffmpeg([...input, ...encode, `${OUT}/rendermaze-9x16.mp4`]);
const feedY = Math.max(0, Math.min(1920 - 1350, board.y + board.size / 2 - 1350 / 2 - 40));
ffmpeg([...input, "-vf", `crop=1080:1350:0:${feedY}`, ...encode, `${OUT}/rendermaze-4x5.mp4`]);
ffmpeg([...input, "-vf", `crop=${board.size}:${board.size}:${board.x}:${board.y},scale=1080:1080:flags=lanczos`, ...encode, `${OUT}/rendermaze-board.mp4`]);
for (const [name, frame] of [["0s", 0], ["1s", FPS], ["3s", 3 * FPS]]) {
  const src = `${FRAMES}/${String(frame).padStart(5, "0")}.jpg`;
  if (fs.existsSync(src)) ffmpeg(["-i", src, `${OUT}/still-${name}.png`]);
}
fs.rmSync(FRAMES, { recursive: true, force: true });
console.log(`Videos and stills: ${OUT}/ (board at x ${board.x}, y ${board.y}, ${board.size} px)`);
