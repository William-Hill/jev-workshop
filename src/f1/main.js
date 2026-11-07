import replay from './replay.json';
import './style.css';

const $ = (id) => document.getElementById(id);
const pct = (n) => `${(n * 100).toFixed(1)}%`;
const policy = replay.policy;
let index = 0;
let timer = null;
const focusIndex = replay.rows.findIndex((r) => r.lap === replay.focus_lap);
const startIndex = Math.max(0, focusIndex - 3);
$('race').textContent = replay.race;
$('driver').textContent = `Driver ${replay.driver} / complete recorded trace`;
$('source').textContent = replay.source;
$('scrub').max = replay.rows.length - 1;
$('policy').textContent = `Code blends Jev and logistic regression: Jev weight ${pct(policy.green_weight)} on green laps, ${pct(policy.neutral_weight)} under safety car / VSC. BOX at score ≥ ${pct(policy.threshold)}. Selected from 375 candidates by tune event F1 (±1 lap). No Claude escalation.`;

function pause() {
  clearInterval(timer);
  timer = null;
  $('play').textContent = 'Play replay';
}
function render() {
  const r = replay.rows[index];
  const f = r.facts;
  const neutral = f.safety_car || f.virtual_safety_car;
  const missing = !Number.isFinite(r.jev);
  const weight = missing ? 0 : policy[neutral ? 'neutral_weight' : 'green_weight'];
  const score = (1 - weight) * r.logreg + weight * (missing ? 0 : r.jev);
  const box = score >= policy.threshold;
  $('scrub').value = index;
  $('lap').textContent = `${r.lap} / ${r.lap + f.laps_remaining}`;
  $('status').textContent = f.safety_car ? 'SAFETY CAR · REDUCED PACE' : f.virtual_safety_car ? 'VIRTUAL SAFETY CAR · REDUCED PACE' : 'GREEN TRACK · RACING';
  $('call').textContent = box ? 'BOX THIS LAP' : 'STAY OUT';
  document.body.dataset.call = box ? 'box' : 'stay';
  $('margin').textContent = `Ensemble score ${pct(score)} / call threshold ${pct(policy.threshold)}`;
  $('car').style.left = `${5 + 85 * index / (replay.rows.length - 1)}%`;
  $('why').textContent = `${missing ? 'Jev score unavailable: code falls back to logistic regression.' : `${neutral ? 'Safety-car conditions' : 'Green-track conditions'} route ${pct(weight)} of the score to Jev and ${pct(1 - weight)} to logistic regression.`} The blended score is ${score >= policy.threshold ? 'at or above' : 'below'} the ${pct(policy.threshold)} threshold, so code calls ${box ? 'BOX' : 'STAY OUT'}.`;
  const entries = [
    ['Tyres', `${f.compound} · ${f.tyre_age_laps ?? 'unknown'} laps old`],
    ['Typical stint', `${f.typical_stint_laps ?? 'unknown'} laps · age ${f.tyre_age_vs_typical}`],
    ['Race remaining', `${f.laps_remaining} laps`],
    ['Gap behind / pit loss', `${f.gap_behind_s ?? 'unknown'} s / ${f.pit_loss_s} s`],
    ['Stops completed', `${f.stops_done} · ${f.stop_still_required ? 'stop still required (heuristic)' : 'no required stop flagged'}`],
  ];
  $('facts').replaceChildren(...entries.flatMap(([label, value]) => {
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); dd.textContent = value;
    return [dt, dd];
  }));
  $('messages').textContent = f.race_control_messages.join(' • ') || 'No message on this lap.';
  $('methods').replaceChildren(...[
    ['Rule', r.rule, replay.thresholds.rule, 'Code / written rules'],
    ['Logistic regression', r.logreg, replay.thresholds.logreg, 'Trained numeric model'],
    ['Jev', r.jev, replay.thresholds.jev, 'Recorded Jev answer'],
    ['Ensemble', score, policy.threshold, 'Code / tuned blend'],
  ].map(([name, probability, threshold, source]) => {
    const card = document.createElement('article');
    const title = document.createElement('h3'); title.textContent = name;
    const result = document.createElement('strong'); result.textContent = !Number.isFinite(probability) ? 'UNAVAILABLE' : probability >= threshold ? 'BOX' : 'STAY OUT';
    const bar = document.createElement('progress'); bar.max = 1; bar.value = probability ?? 0; bar.setAttribute('aria-label', `${name} score`);
    const detail = document.createElement('p'); detail.textContent = `${Number.isFinite(probability) ? pct(probability) : 'Missing'} / threshold ${pct(threshold)}`;
    const credit = document.createElement('small'); credit.textContent = source;
    card.append(title, result, bar, detail, credit); return card;
  }));
  $('actual').textContent = 'Make your call, then reveal the recorded outcome.';
  $('reveal').disabled = false;
  $('next').disabled = index === replay.rows.length - 1;
  if ($('next').disabled) pause();
}
$('play').onclick = () => {
  if (timer) return pause();
  if (index === replay.rows.length - 1) { index = 0; render(); }
  $('play').textContent = 'Pause replay';
  timer = setInterval(() => { index++; render(); }, 2500);
};
$('next').onclick = () => { pause(); index = Math.min(index + 1, replay.rows.length - 1); render(); };
$('moment').onclick = () => { pause(); index = startIndex; render(); };
$('reset').onclick = () => { pause(); index = 0; render(); };
$('scrub').oninput = (event) => { pause(); index = Number(event.target.value); render(); };
$('reveal').onclick = () => {
  pause();
  $('actual').textContent = replay.rows[index].pitted ? 'The team PITTED on this lap.' : 'The team STAYED OUT on this lap.';
  $('reveal').disabled = true;
};
index = startIndex;
render();
