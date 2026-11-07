# F1 pit decision: results on the 2026 season

Date: 2026-10-06. Question: "Must this driver enter the pit lane at the end of this lap?" The label is what the team did, not the best decision.

## Setup

- Data: FastF1 3.8.3, the 16 completed races of 2026.
  - Train: rounds 1 to 10, with 10,960 driver-laps and 384 stops.
  - Tune: rounds 7 (Barcelona) and 9 (Great Britain), with 2,283 driver-laps and 104 stops.
  - Test (one run): rounds 11 to 16 (Hungary, the Netherlands, Italy, Spain in Madrid, Azerbaijan, Bahrain), with 6,839 driver-laps and 242 stops.
- Code calculates every fact for each lap: tire age against the typical stint for the compound, safety car, VSC, rain, the gap behind, the pit loss for the race, "a stop now loses a position", "a stop is still required", and the last 5 race-control messages.
- Typical completed stint in rounds 1 to 10: SOFT 11, MEDIUM 19, HARD 22 laps.
- Four methods give a pit probability for each lap:
  - `rule`: a hand-written rule.
  - `logreg`: a logistic regression on the same facts, trained on rounds 1 to 10.
  - `jev`: one Jev Noul (`jev-1.13.0`) with the same rules in ranked words.
  - `jev+s2`: Jev, and Claude Sonnet (headless Claude Code) on the uncertain laps. A lap goes to Claude when the Jev probability is from 0.35 to 0.65, when Jev fails, or when a race-control message names a safety car or a VSC.
- Threshold for each method: on the tune races, the best share of stops found, with at least half of the calls correct. No method reached half, so code took the threshold with the most correct calls: `logreg` 0.7, `jev` 0.2, `rule` 0.5 (the rule gives only 0 or 1).
- System 2 on the tune races lowered the event F1 from 0.446 to 0.436. By the plan, System 2 is not kept. The test still measured it, at the request of the user.

## Test results: rounds 11 to 16, all laps

| Method | Precision | Recall | Average precision | Brier | Calibration error | Stops found (±1 lap) | Calls correct (±1 lap) | Event F1 |
|---|---|---|---|---|---|---|---|---|
| `rule` | 0.081 | 0.554 | 0.061 | 0.237 | 0.237 | 0.558 | 0.157 | 0.245 |
| `logreg` | 0.159 | 0.372 | **0.147** | 0.170 | 0.323 | 0.459 | **0.325** | **0.381** |
| `jev` | 0.086 | 0.645 | 0.076 | 0.169 | 0.232 | **0.657** | 0.172 | 0.273 |
| `jev+s2` | 0.068 | 0.430 | 0.082 | **0.165** | **0.208** | 0.550 | 0.146 | 0.231 |

242 real stops in the test races. Calls at the threshold: `rule` 1,648, `logreg` 567, `jev` 1,805, `jev+s2` 1,535.

## Test results: safety-car and VSC laps only

632 driver-laps with 102 stops.

| Method | Precision | Recall | Average precision | Stops found | Calls correct |
|---|---|---|---|---|---|
| `rule` | 0.283 | 0.588 | 0.233 | 0.588 | 0.354 |
| `logreg` | 0.191 | 0.765 | 0.292 | **0.833** | 0.358 |
| `jev` | 0.255 | **0.804** | **0.381** | 0.824 | **0.388** |
| `jev+s2` | 0.248 | 0.314 | 0.290 | 0.373 | 0.341 |

## Cost and speed

| Item | Tune | Test |
|---|---|---|
| Jev requests | 2,283 | 6,839 |
| Jev input tokens | 1.69 million ($0.07) | about 5 million (about $0.21) |
| Jev errors | 0 | 0 |
| Claude calls | 102 | 390 |
| Claude time, median / p95 | 4,546 / 8,216 ms | 4,640 / 6,079 ms |
| Claude tokens (cache read + cache write + output) | 6.75 M + 1.03 M + 8,455 | 31.99 M + 2.14 M + 32,894 |
| Claude answers that were not yes or no | 0 | 0 |

The Claude calls used the Claude Max subscription of the user. At Sonnet API list prices, the test calls would cost about $23. Headless Claude Code adds about 76,000 tokens of its own context to each call. The prompt is about 500 tokens.

Note: the Jev answers for the test races were requested during a dry run that only counted the System 2 calls. That run did not score them. The test step read them from the cache.

## What the result means

- **On all laps, the trained model wins.** `logreg` has the best average precision (0.147 against 0.076 for Jev) and the best event F1 (0.381 against 0.273). This matches the design: when the data has labels and the facts are numbers, a trained model is the right tool.
- **Jev finds more stops but makes too many calls.** It found 66% of the stops, the highest share, but only 17% of its calls were correct. The cause is in the question: when the tires are "past" the typical stint, the rule says "yes" on every lap until the stop. Code must decide on which lap the call counts, for example only on the first "yes" lap.
- **On safety-car and VSC laps, Jev is the best of the four.** Its average precision is 0.381, against 0.292 for `logreg` and 0.233 for the rule. Those laps are a judgment with a clear written rule ("pit under a safety car when the tires are near or past their life") and race-control text. That is the kind of decision that Jev is built for. We did not test if this difference is significant: 632 laps and 102 stops in 6 races.
- **Claude as System 2 made the result worse.** It changed 270 of the 390 laps that it got. It lowered recall on all laps (0.645 to 0.430) and on safety-car laps (0.804 to 0.314). It improved only the Brier score and the calibration error a little. The tune races showed the same result before the test (0.446 to 0.436).
- **For the talk:** use this as the "when not to use Jev" example. A trained model wins on labeled numeric data. Jev did best on the narrow judgment (safety-car laps, written rule, text messages). An LLM on top did not help.

## Limits

- The label is the decision of the team, not the best decision.
- One season, 16 races. Six races in the test set. One run.
- The facts come from timing data only. No tire-wear model, no team radio, no weather forecast.
- The thresholds use a rule that no method met (half of the calls correct), so code took the most correct calls.
- Red-flag laps are removed. Italy (round 13) has only 10 stops in the table because most stops were under the red flag.
- Rounds 11 and 16 have 25 and 58 laps with no compound in the FastF1 data. These laps get "unknown" tire age.

## Changes from the plan

- The races: 2026 rounds 1 to 10 and 11 to 16, not 2023 and 2024 (decision of the user, 2026-10-06). New technical rules started in 2026.
- Pit loss uses only stops where the in-lap and the out-lap are both green. With safety-car laps only removed, VSC stops gave up to 52 s.
- Each method has its own threshold, chosen on the tune races. The plan used one threshold for all.
- The facts convert numpy values to Python values, so that the request body encodes as JSON.
- Paths are relative to `f1/`, so the commands run from `f1/`.

## Run it

```bash
cd f1 && set -a && . ../.env && set +a
.venv/bin/pytest -q                                    # 20 tests
.venv/bin/python -m f1pit.run train
.venv/bin/python -m f1pit.run tune
.venv/bin/python -m f1pit.run tune --system2 on --dry-run
.venv/bin/python -m f1pit.run test --system2 off
```

Results go to `f1/results/` (not committed).


## Continuation (2026-11-06): conditional ensemble and pit-wall replay

The frozen tune-selected ensemble improves ranking (average precision), but **does not beat the original logreg pit-call event F1**. Keep logreg as the strongest tested thresholded policy; show the ensemble as an experiment, not a proven replacement.

### Protocol and selection

- Same cached model, race tables, Jev question/version and answers as the original experiment. Train remains rounds 1–10, tune remains rounds 7 and 9, test remains rounds 11–16. No retraining, replacement race data, new Jev calls, or Claude calls.
- Search only on tune: green-track Jev weight and safety-car/VSC Jev weight independently in `{0, .25, .5, .75, 1}`, and threshold `.20` through `.90` in `.05` steps: **375 candidates**. Score = `(1 − weight) × logreg + weight × Jev`. Missing Jev uses logreg, explicitly labeled; no cached values were missing in this run.
- Objective changed from the original precision-constrained threshold rule to maximum **event F1**, using the existing metric rounded to three decimals. Ties prefer correct-call share, then smaller green and neutral Jev weights. No compound-specific search or test-set refinement.
- Frozen choice: **75% Jev on green laps, 25% Jev on SC/VSC laps, threshold 0.60**. The weights run counter to the initial safety-car routing hypothesis. Tune data, rather than that hypothesis or test feedback, selected them.
- Tune event F1: rule **0.438**, logreg **0.356**, Jev **0.446**, ensemble **0.459** (2,283 driver-laps, 104 stops). These are selection scores, not independent validation.
- The three original test baselines reproduce their published numbers. System 2 was not rerun; its original results above remain historical.
- The policy and complete candidate ledger are committed in `f1/continuation-policy.json`; exact test scores and input SHA-256 fingerprints are in `f1/continuation-results.json`. The test command verifies the frozen tune inputs and never searches.

### Test results: rounds 11 to 16, all laps (retrospective reuse)

6,839 driver-laps, 242 stops. Same ±1-lap event metric as above.

| Method | Precision | Recall | Average precision | Brier | Calibration error | Stops found (±1 lap) | Calls correct (±1 lap) | Event F1 |
|---|---|---|---|---|---|---|---|---|
| `rule` | 0.081 | 0.554 | 0.061 | 0.237 | 0.237 | 0.558 | 0.157 | 0.245 |
| `logreg` | 0.159 | 0.372 | 0.147 | 0.170 | 0.323 | 0.459 | 0.325 | 0.381 |
| `jev` | 0.086 | 0.645 | 0.076 | 0.169 | 0.232 | 0.657 | 0.172 | 0.273 |
| `ensemble` | 0.085 | 0.616 | 0.188 | 0.165 | 0.270 | 0.653 | 0.176 | 0.277 |

Calls: `rule` 1,648, `logreg` 567, `jev` 1,805, `ensemble` 1,747.

### Test results: safety-car and VSC laps only (retrospective reuse)

632 driver-laps, 102 stops.

| Method | Precision | Recall | Average precision | Stops found | Calls correct |
|---|---|---|---|---|---|
| `rule` | 0.283 | 0.588 | 0.233 | 0.588 | 0.354 |
| `logreg` | 0.191 | 0.765 | 0.292 | 0.833 | 0.358 |
| `jev` | 0.255 | 0.804 | 0.381 | 0.824 | 0.388 |
| `ensemble` | 0.221 | 0.755 | 0.392 | 0.814 | 0.378 |

The ensemble improves test AP from logreg's 0.147 to 0.188 overall, and from Jev's 0.381 to 0.392 on SC/VSC laps. At its tune-selected threshold it still calls too often: event F1 0.277, below logreg's 0.381. AP measures ranking across thresholds; it does not establish a better deployed pit call at threshold 0.60. No significance claim is made.

### Honesty limits carried into the demo

- This is a retrospective continuation on a **previously examined test set**, not a new blind test. No new policy was selected after this continuation's test result.
- Tune races are part of logreg's training set. The original split is preserved rather than presented as three disjoint sets.
- The underlying facts use end-of-lap timing, same-lap messages and a pit-loss estimate calculated from the entire race. Those can contain information unavailable before an actual pit call. The replay cannot establish real-time predictive performance. A future prospective test needs strictly pre-decision features and new races.
- The original event metric permits multiple nearby calls to count as correct around one stop; it is not one-to-one event matching. No suppression or metric changes were introduced here.
- The replay is a curated **tune** example: BEA, Barcelona, lap 39 (VSC). It shows the full available driver trace (59 recorded laps), not just successful predictions. Removed laps are not interpolated; the slider steps through available records. A team stop is a historical label, not evidence of optimal strategy.

### Five-minute walkthrough

1. Open `/f1.html`. It starts at lap 36, three recorded laps before the selected pit call. No API key or Python service is needed for the bundled replay.
2. Click **Play replay** or **Next lap →**. At lap 39 the track enters VSC, the ensemble score rises to **76.2%** (threshold **60.0%**), and the panel says **BOX THIS LAP**.
3. Read the explanation: code routes **25%** to the recorded Jev score and **75%** to logreg. The four cards show each method's score, threshold, call and origin. These are code explanations of the policy, not generated claims about model reasoning.
4. Click **Reveal team decision**: the team pitted. Advance to lap 40: the ensemble says **STAY OUT**, while logreg still says BOX. Restart or scrub to inspect the full trace, including misses.
5. Explain the result: ranking improved, thresholded event F1 did not. The next experiment should target call timing and validate on new races with pre-decision facts.

### Exact continuation commands

From this worktree root (Python dependencies installed in `f1/.venv`; cached original artifacts required for rescoring):

```bash
npm ci
python3 -m venv f1/.venv
f1/.venv/bin/pip install -r f1/requirements.txt
(cd f1 && .venv/bin/python -m f1pit.continue_experiment tune)
(cd f1 && .venv/bin/python -m f1pit.continue_experiment test)
(cd f1 && .venv/bin/pytest -q)
npx playwright install chromium
npm test
npm run dev -- --port 5174 --strictPort
# Open http://127.0.0.1:5174/f1.html
```

The replay JSON is committed, so `npm ci` and the dev command suffice for the demo on a fresh checkout. Rescoring needs the ignored original `f1/data/` model, 16 race tables and `jev-6642c33510.json`; the continuation intentionally fails if they are absent rather than silently downloading new data. The original artifacts were copied into this isolated worktree; the main checkout was not modified. No secret was copied or used. The maze Jev player remains off by default.

Verification on 2026-11-06: `npm test` **40 passed** (production build included); `(cd f1 && .venv/bin/pytest -q)` **24 passed**. The browser suite checks the recorded lap-39 call and explanation, hidden/revealed outcome, next/restart/jump/scrub controls, autoplay, final-lap boundary, mobile overflow, no F1 API calls, and the existing maze Jev-off-by-default behavior. Desktop (1280 px) and mobile (390 px) screenshots were also inspected. The first browser run could not launch because the required Chromium binary was missing; installing it and rerunning resolved that environment issue.
