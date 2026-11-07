"""A small, tune-only grid of conditional Jev/logreg blends. No LLM calls."""
import math

WEIGHTS = (0.0, 0.25, 0.5, 0.75, 1.0)
THRESHOLDS = tuple(i / 20 for i in range(4, 19))


def decision(row, policy):
    f = row['facts']
    neutral = f['safety_car'] or f['virtual_safety_car']
    weight = policy['neutral_weight' if neutral else 'green_weight']
    jev = row.get('jev')
    fallback = jev is None or not math.isfinite(jev)
    if fallback:
        weight = 0.0
    probability = (1 - weight) * row['logreg'] + weight * (jev if not fallback else 0)
    return {'probability': probability, 'call': probability >= policy['threshold'],
            'jev_weight': weight, 'route': 'safety car / VSC' if neutral else 'green track',
            'fallback': fallback}
