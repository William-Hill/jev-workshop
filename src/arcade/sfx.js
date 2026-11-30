// Procedural arcade sounds (Web Audio, no files). The context starts on the first user gesture.
let ctx = null;
let master = null;
let muted = false;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.22;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

// One oscillator note with a pitch glide and a fast decay.
function tone({ type = "square", from, to = from, dur = 0.08, gain = 0.5, delay = 0 }) {
  if (muted || !audio()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

let chompFlip = false;
export const sfx = {
  unlock: () => audio(),
  setMuted(m) { muted = m; },
  get muted() { return muted; },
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
