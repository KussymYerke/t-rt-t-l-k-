# Livestock Marketplace — Evaluation Harness

Reproduces **Experiment 1** (fraud-injection, Table III) and **Experiment 2**
(performance overhead + scalability, Table IV) from the paper *"Verification at
the Point of Listing."*

Requirements: Node.js >= 18. For Experiment 2 also install
[k6](https://k6.io/docs/get-started/installation/). No npm dependencies.

```
src/
  reference-gate.mjs       the verification rules (== what "verified" means)
  lib-generate.mjs         shared synthetic + fraud-injection core
  generate-dataset.mjs     synthetic seed + LABELLED fraud set (single run)
  exp1-fraud-injection.mjs  Experiment 1 runner (offline or http, one run)
  exp1-multiseed.mjs       Experiment 1 over many seeds -> mean +/- 95% CI
  exp2-load.js             k6 load script (warmup-discarded steady-state)
  run-exp2.sh              runs k6 over levels x repeats
  aggregate-exp2.mjs       mean +/- SD across repeats -> Table IV rows
  prepare-loadtest.mjs     seeds verified animals for the load test
  make-figures.mjs         results -> figures/*.tex (pgfplots) for the paper
  mock-server.mjs          in-memory server to validate the pipeline today
paper/
  Kussym_Yerkebulan_RM_v3.tex   the paper (compiles; \input's figures/)
  export-additions.bib          3 verified refs to append to your export.bib
API_CONTRACT.md            endpoints the scripts assume
```

## 0. Validate everything now (no real backend needed)
```
npm run demo
```
Generates the dataset, runs Experiment 1 over 10 seeds (mean +/- 95% CI via the
reference gate), and writes the per-category figure. These Exp-1 numbers are
valid for the paper **if you deploy the same gate** (`reference-gate.mjs`).

## 1. Experiment 1 — fraud injection (Table III)

### Offline (uses the reference gate, no server)
```
npm run generate                 # set sizes via env, e.g. GENUINE=200 FRAUD=100
npm run exp1:offline             # CONFIG=integrated -> results/exp1/integrated.json
npm run exp1:offline:baseline    # CONFIG=baseline   -> results/exp1/baseline.json
```

### Against your real server (or the mock)
```
# terminal A — integrated:
VERIFICATION_GATE=on node src/mock-server.mjs          # or start your backend (gate on)
# terminal B:
MODE=http CONFIG=integrated BASE_URL=http://localhost:8080 node src/exp1-fraud-injection.mjs

# then restart server with the gate OFF and rerun with CONFIG=baseline
```
Fill Table III with `leakage_pct`, `false_rejection_pct`, `precision`,
`recall`, `f1` from `results/exp1/*.json`. The per-category catch rates support
the Discussion sentence about which fraud the gate misses.

## 2. Experiment 2 — performance overhead + scalability (Table IV)

Requires a **running server** (your real one for paper numbers; the mock only
validates the harness — its latency is not your system's latency).

```
# A) start server in integrated mode, then seed verified animals:
VERIFICATION_GATE=on node src/mock-server.mjs &
node src/prepare-loadtest.mjs                  # writes data/loadtest-context.json

# B) load test, integrated:
BASE_URL=http://localhost:8080 CONFIG=integrated ./src/run-exp2.sh

# C) restart server with gate OFF, then load test baseline (reuse same context):
BASE_URL=http://localhost:8080 CONFIG=baseline   ./src/run-exp2.sh

# D) aggregate to mean +/- SD and the overhead row:
COMPARE_LEVEL=100 node src/aggregate-exp2.mjs
```
Defaults: levels `10 50 100 200 500`, 5 repeats, 10 s warmup (discarded),
60 s measurement. Override with `LEVELS`, `REPEATS`, `WARMUP_MS`, `MEASURE_S`.
The aggregator prints per-level `p50/p95/p99/throughput` and the
Integrated-minus-Baseline overhead used in Table IV and the abstract.

## What is valid for the paper
- **Exp 1 (offline/multiseed or http):** valid, provided the deployed gate equals
  `reference-gate.mjs`. Absolute leakage is protocol-dependent; the paper claims
  the **relative** baseline-vs-integrated difference (stated in Threats to Validity).
- **Exp 2:** valid only against your **real** deployment. The mock server is for
  pipeline validation, not performance results.
- **Exp 3 (usability/SUS):** needs real participants; not scripted here.

## 3. Confidence intervals (Experiment 1) and figures
```
SEEDS=10 npm run exp1:multiseed     # mean +/- 95% CI over seeds -> results/exp1/multiseed.json
npm run figures                     # writes figures/exp1_percat.tex, figures/exp2_scalability.tex
```
The multi-seed run varies the fraud composition each seed, so the CIs reflect
real run-to-run variation. Per-category catch rates are deterministic by design.

## 4. Building the paper
The paper lives in `paper/Kussym_Yerkebulan_RM_v3.tex` and `\input`s the
generated figures from `figures/` (a placeholder box shows until you run
`npm run figures`). Before submitting:
1. Append the three entries in `export-additions.bib` to your `export.bib`.
2. Fix two existing entries: author **Debauche** (not "Debouche"); Smidt & Jokonya
   year **2022**.
3. Replace every `[[FILL: ...]]` with a real measured value.
4. Use your conference's official `IEEEtran.cls`; mind the 6-page budget.
