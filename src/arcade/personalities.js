// Arcade-only blocker personalities. Classic keeps the chase / patrol / wander rules in src/main.js.
// Each blocker letter gets a target tile; the blocker takes the open, non-reversing step closest to it.
// A null target falls back to the classic rule. Power mode always uses the classic flee rule.
export const PERSONALITY = { A: "chase", B: "drift", C: "shy", D: "ambush", E: "random" };
export const TAG = { chase: "CHASER", drift: "DRIFTER", shy: "SHY", ambush: "AMBUSH", random: "RANDOM" };

const AMBUSH_AHEAD = 4; // tiles in front of the runner
const DRIFT_RANGE = 6;  // patrols until the runner is this close, then chases
const SHY_RANGE = 5;    // chases until this close, then runs to its corner

const STEPS = [{ row: -1, col: 0 }, { row: 0, col: -1 }, { row: 1, col: 0 }, { row: 0, col: 1 }];
const manhattan = (a, b) => Math.abs(a.row - b.row) + Math.abs(a.col - b.col);

export const personalityOf = (e) => PERSONALITY[e.key.slice(-1)];

export function targetFor(scene, e) {
  const pl = scene.player;
  switch (personalityOf(e)) {
    case "chase": return pl;
    case "ambush": {
      const d = pl.dir || scene.heldDir;
      return d ? { row: pl.row + d.row * AMBUSH_AHEAD, col: pl.col + d.col * AMBUSH_AHEAD } : pl;
    }
    case "drift": return manhattan(e, pl) <= DRIFT_RANGE ? pl : null;
    case "shy": return manhattan(e, pl) > SHY_RANGE ? pl : { row: scene.tiles.length - 2, col: 1 };
    default: return null;
  }
}

export function stepToward(scene, e, target) {
  const opts = STEPS.filter((d) => scene.canMove(e.row, e.col, d));
  if (!opts.length) return null;
  const nonRev = opts.filter((o) => !(e.dir && o.row === -e.dir.row && o.col === -e.dir.col));
  const cand = nonRev.length ? nonRev : opts;
  const d2 = (d) => (e.row + d.row - target.row) ** 2 + (e.col + d.col - target.col) ** 2;
  return cand.reduce((best, d) => (d2(d) < d2(best) ? d : best));
}
