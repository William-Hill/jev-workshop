// Arcade audio: procedural sound effects (Web Audio oscillators) plus looping background music.
// The music loops are ACE-Step 1.5 generations (see assets/audio/README.md). The context starts on the first user gesture.
// In capture mode every sound is logged on the game clock, so render() can rebuild the same mix offline for a video.
const MUSIC = {
  atlanta: new URL("../../assets/audio/atlanta-loop.mp3", import.meta.url).href,
  workshop: new URL("../../assets/audio/workshop-loop.mp3", import.meta.url).href,
  power: new URL("../../assets/audio/power-loop.mp3", import.meta.url).href,
};
const SFX_GAIN = 0.22;
const MUSIC_GAIN = 0.32;
const DUCK = 0.3; // music level while paused
const FADE = 0.08; // seconds, time constant for music fades

let live = null;
let muted = false;
let clock = () => 0; // game time in ms
let log = null;      // recorded events while capturing
let t0 = 0;
let quiet = false;   // record without live playback
let want = { theme: null, mode: "off" };
const liveBufs = {};

function graph(c) {
  const master = c.createGain();
  master.connect(c.destination);
  const fx = c.createGain(); fx.gain.value = SFX_GAIN; fx.connect(master);
  const music = c.createGain(); music.gain.value = MUSIC_GAIN; music.connect(master);
  return { c, master, fx, music };
}

function audio() {
  if (quiet) return null;
  if (!live) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    live = graph(new AC());
    live.master.gain.value = muted ? 0 : 1;
    live.player = musicPlayer(live, (n) => liveBufs[n]);
    for (const [name, url] of Object.entries(MUSIC)) {
      fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((b) => live.c.decodeAudioData(b))
        .then((buf) => { liveBufs[name] = buf; live.player.set(want.theme, want.mode, live.c.currentTime, true); })
        .catch(() => {}); // no music file: effects still play
    }
  }
  if (live.c.state === "suspended") live.c.resume();
  return live;
}

// One oscillator note with a pitch glide and a fast decay, at time t on graph g.
function toneAt(g, { type = "square", from, to = from, dur = 0.08, gain = 0.5 }, t) {
  const osc = g.c.createOscillator();
  const env = g.c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  env.gain.setValueAtTime(gain, t);
  env.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(env).connect(g.fx);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function tone(spec) {
  const delay = spec.delay || 0;
  if (log) log.push({ t: (clock() - t0) / 1000 + delay, tone: spec });
  const g = audio();
  if (g && !muted) toneAt(g, spec, g.c.currentTime + delay);
}

// Looping music on graph g: a main track per theme, and a power track that restarts on each power wing.
function musicPlayer(g, getBuf) {
  let cur = { theme: null, mode: "off" };
  const src = {};
  const fade = (name, v, t) => { const s = src[name]; if (s) { s.gain.gain.cancelScheduledValues(t); s.gain.gain.setTargetAtTime(v, t, FADE); } };
  const stop = (name, t) => { const s = src[name]; if (!s) return; fade(name, 0, t); s.node.stop(t + 0.6); delete src[name]; };
  const start = (name, t) => {
    const buf = getBuf(name);
    if (!buf || src[name]) return;
    const gain = g.c.createGain(); gain.gain.setValueAtTime(0, t); gain.connect(g.music);
    const node = g.c.createBufferSource(); node.buffer = buf; node.loop = true; node.connect(gain); node.start(t);
    src[name] = { node, gain };
  };
  return {
    set(theme, mode, t, force = false) {
      if (!force && theme === cur.theme && mode === cur.mode) return;
      if (theme !== cur.theme || mode === "off") Object.keys(src).forEach((n) => stop(n, t));
      if (mode === "main") { start(theme, t); fade(theme, 1, t); stop("power", t); }
      if (mode === "power") { start(theme, t); start("power", t); fade(theme, 0, t); fade("power", 1, t); }
      if (mode === "duck") Object.keys(src).forEach((n) => fade(n, n === "power" || !src.power ? DUCK : 0, t));
      cur = { theme, mode };
    },
  };
}

function toWav(buf) {
  const ch = buf.numberOfChannels, n = buf.length, rate = buf.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); str(8, "WAVEfmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  str(36, "data"); out.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, i) => buf.getChannelData(i));
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 0x7fff, true);
  let bin = "";
  const bytes = new Uint8Array(out.buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

let chompFlip = false;
export const sfx = {
  unlock: () => audio(),
  setClock(fn) { clock = fn; },
  setMuted(m) { muted = m; if (live) live.master.gain.value = m ? 0 : 1; },
  get muted() { return muted; },
  // Background music state: mode is "off", "main", "power" or "duck".
  music(theme, mode) {
    if (mode === want.mode && (theme === want.theme || mode === "off")) return;
    want = { theme, mode };
    if (log) log.push({ t: (clock() - t0) / 1000, music: want });
    if (live) live.player.set(theme, mode, live.c.currentTime);
    else if (mode !== "off") audio();
  },
  // Capture: log every sound on the game clock. rebase() makes the current game time t = 0.
  record({ playLive = true } = {}) { log = []; t0 = clock(); quiet = !playLive; },
  rebase() {
    const now = (clock() - t0) / 1000;
    t0 = clock();
    log = log.filter((e) => e.music || e.t >= now).map((e) => ({ ...e, t: Math.max(0, e.t - now) }));
  },
  get events() { return log; },
  // Mix the logged sounds offline into a WAV (base64) of the given length.
  async render(seconds) {
    const rate = 44100;
    const oc = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
    const g = graph(oc);
    const bufs = {};
    await Promise.all(Object.entries(MUSIC).map(async ([name, url]) => {
      try { bufs[name] = await oc.decodeAudioData(await (await fetch(url)).arrayBuffer()); } catch {}
    }));
    const player = musicPlayer(g, (n) => bufs[n]);
    for (const e of log || []) {
      if (e.t >= seconds) continue;
      if (e.music) player.set(e.music.theme, e.music.mode, e.t);
      else toneAt(g, e.tone, e.t);
    }
    return toWav(await oc.startRendering());
  },
  chomp() {
    chompFlip = !chompFlip;
    const base = chompFlip ? 520 : 400;
    tone({ type: "triangle", from: base * (0.97 + Math.random() * 0.06), to: base * 0.6, dur: 0.06, gain: 0.35 });
  },
  power() {
    tone({ type: "sawtooth", from: 220, to: 880, dur: 0.28, gain: 0.3 });
    tone({ type: "square", from: 440, to: 1320, dur: 0.22, gain: 0.18, delay: 0.06 });
  },
  eat(chain) {
    const f = 330 * Math.pow(1.26, chain);
    tone({ type: "square", from: f, to: f * 2, dur: 0.12, gain: 0.35 });
    tone({ type: "triangle", from: f * 1.5, to: f * 3, dur: 0.14, gain: 0.25, delay: 0.05 });
  },
  bonus() {
    [660, 880, 1100, 1320].forEach((f, i) => tone({ type: "square", from: f, dur: 0.07, gain: 0.25, delay: i * 0.05 }));
  },
  bonusSpawn() {
    tone({ type: "triangle", from: 990, to: 1480, dur: 0.12, gain: 0.2 });
    tone({ type: "triangle", from: 1480, to: 990, dur: 0.12, gain: 0.2, delay: 0.12 });
  },
  death() {
    tone({ type: "sawtooth", from: 600, to: 60, dur: 0.7, gain: 0.35 });
  },
  levelUp() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ type: "square", from: f, dur: 0.12, gain: 0.28, delay: i * 0.1 }));
  },
  gameOver() {
    [392, 330, 262, 196].forEach((f, i) => tone({ type: "triangle", from: f, dur: 0.22, gain: 0.3, delay: i * 0.16 }));
  },
};
