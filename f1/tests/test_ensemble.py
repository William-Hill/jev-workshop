import pytest
from f1pit.ensemble import decision


@pytest.mark.parametrize('neutral,jev,expected,weight,fallback', [
    (False, 0.8, 0.65, 0.75, False),
    (True, 0.8, 0.35, 0.25, False),
    (True, None, 0.2, 0.0, True),
    (True, float('nan'), 0.2, 0.0, True),
])
def test_routing_and_missing_jev_keep_calls_independent_of_team_outcome(neutral, jev, expected, weight, fallback):
    # Protect the public decision contract: route on current conditions, never the label.
    policy = {'green_weight': 0.75, 'neutral_weight': 0.25, 'threshold': 0.6}
    row = {'facts': {'safety_car': False, 'virtual_safety_car': neutral}, 'logreg': 0.2, 'jev': jev}
    before = decision({**row, 'pitted': False}, policy)
    after = decision({**row, 'pitted': True}, policy)
    assert before == after
    assert before['probability'] == pytest.approx(expected)
    assert before['call'] == (expected >= 0.6)
    assert before['jev_weight'] == weight
    assert before['fallback'] == fallback
