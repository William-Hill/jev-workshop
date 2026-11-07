"""Offline continuation. Tune freezes policy; test never searches or changes it.

python -m f1pit.continue_experiment tune
python -m f1pit.continue_experiment test
"""
import argparse
import hashlib
import json
from pathlib import Path

from .config import DATA_DIR, TUNE_RACES, TEST_RACES, JEV_MODEL
from .jev import INSTRUCTIONS
from .ensemble import WEIGHTS, THRESHOLDS, decision
from .run import prepared_rows, frame, score, event_f1
from .metrics import event_metrics

ROOT = Path(__file__).resolve().parents[2]
POLICY = ROOT / 'f1/continuation-policy.json'
REPORT = ROOT / 'f1/continuation-results.json'
BASELINES = {'rule': 0.5, 'logreg': 0.7, 'jev': 0.2}


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def offline_rows(races):
    # Never refresh answers silently: comparison must use exactly the old question/cache.
    key = hashlib.sha1((JEV_MODEL + INSTRUCTIONS).encode()).hexdigest()[:10]
    path = Path(DATA_DIR) / f'jev-{key}.json'
    cache = json.loads(path.read_text())
    for year, rnd in races:
        if not (Path(DATA_DIR) / f'{year}-R{rnd:02d}.pkl').exists():
            raise SystemExit('Missing original race cache; refusing to fetch replacement data.')
    rows = prepared_rows(races)
    for r in rows:
        r['jev'] = cache.get(f"{r['race']}|{r['driver']}|{r['lap']}")
    if any(r['jev'] is None for r in rows):
        raise SystemExit('Incomplete original Jev cache; no API requests made.')
    return rows


def provenance(races):
    names = ['model.pkl'] + [f'{year}-R{rnd:02d}.pkl' for year, rnd in races]
    names += [f"jev-{hashlib.sha1((JEV_MODEL + INSTRUCTIONS).encode()).hexdigest()[:10]}.json"]
    return {name: digest(Path(DATA_DIR) / name) for name in names}


def tune():
    rows = offline_rows(TUNE_RACES)
    df = frame(rows)
    candidates = []
    for green in WEIGHTS:
        for neutral in WEIGHTS:
            policy = {'green_weight': green, 'neutral_weight': neutral, 'threshold': 0.5}
            df['ensemble'] = [decision(r, policy)['probability'] for r in rows]
            for threshold in THRESHOLDS:
                e = event_metrics(df, 'ensemble', threshold)
                candidates.append({**policy, 'threshold': threshold, 'event_f1': event_f1(e), **e})
    # Predeclared tie-break: event F1, then correct-call share, then fewer Jev calls.
    best = max(candidates, key=lambda c: (c['event_f1'], c['correct_call_share'] or 0,
                                         -c['green_weight'], -c['neutral_weight']))
    policy = {k: best[k] for k in ('green_weight', 'neutral_weight', 'threshold')}
    artifact = {'split': 'tune: 2026 rounds 7, 9 (overlaps train rounds 1–10)',
                'objective': 'maximum rounded event F1; ties: correct-call share, lower Jev weights',
                'policy': policy, 'provenance': provenance(TUNE_RACES), 'candidates': candidates,
                'scores': evaluate(rows, policy)}
    POLICY.write_text(json.dumps(artifact, indent=2) + '\n')
    export_replay(rows, policy)
    print(json.dumps({'policy': policy, 'tune_scores': artifact['scores']}, indent=2))


def evaluate(rows, policy):
    df = frame(rows)
    df['ensemble'] = [decision(r, policy)['probability'] for r in rows]
    return {name: score(df, name, threshold)
            for name, threshold in {**BASELINES, 'ensemble': policy['threshold']}.items()}


def test():
    frozen = json.loads(POLICY.read_text())
    if frozen['provenance'] != provenance(TUNE_RACES):
        raise SystemExit('Tune artifacts changed. Restore them before testing.')
    rows = offline_rows(TEST_RACES)
    result = {'split': 'test: 2026 rounds 11–16; retrospective reuse, not a fresh blind test',
              'policy_sha256': digest(POLICY), 'policy': frozen['policy'],
              'provenance': provenance(TEST_RACES), 'scores': evaluate(rows, frozen['policy'])}
    REPORT.write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result['scores'], indent=2))


def export_replay(rows, policy):
    # Demo curation only on tune data; one complete driver trace including misses.
    examples = [r for r in rows if (r['facts']['safety_car'] or r['facts']['virtual_safety_car'])
                and r['pitted'] and decision(r, policy)['call']]
    focus = sorted(examples or rows, key=lambda r: (r['race'], r['driver'], r['lap']))[0]
    trace = sorted([r for r in rows if r['race'] == focus['race'] and r['driver'] == focus['driver']],
                   key=lambda r: r['lap'])
    payload = {'source': 'Recorded tune data • 2026 rounds 7 / 9 • curated illustration, not evaluation',
               'race': focus['race'], 'driver': focus['driver'], 'focus_lap': focus['lap'],
               'policy': policy, 'thresholds': BASELINES, 'rows': trace}
    (ROOT / 'src/f1/replay.json').write_text(json.dumps(payload, indent=2, allow_nan=False) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('step', choices=['tune', 'test'])
    args = parser.parse_args()
    tune() if args.step == 'tune' else test()
