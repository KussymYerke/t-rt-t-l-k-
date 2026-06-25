#!/usr/bin/env bash
# run-exp2.sh — runs the k6 load test across all concurrency levels x repeats.
# Run ONCE per configuration:
#   1) start your server with the gate OFF, then:  CONFIG=baseline   ./src/run-exp2.sh
#   2) restart with the gate ON, then:             CONFIG=integrated ./src/run-exp2.sh
# Then aggregate:  node src/aggregate-exp2.mjs
set -euo pipefail

BASE_URL="${BASE_URL:?set BASE_URL, e.g. http://localhost:8080}"
CONFIG="${CONFIG:?set CONFIG=baseline|integrated}"
CONTEXT_FILE="${CONTEXT_FILE:-data/loadtest-context.json}"
LEVELS="${LEVELS:-10 50 100 200 500}"
REPEATS="${REPEATS:-5}"
WARMUP_MS="${WARMUP_MS:-10000}"
MEASURE_S="${MEASURE_S:-60}"

if ! command -v k6 >/dev/null 2>&1; then
  echo "ERROR: k6 not found. Install from https://k6.io/docs/get-started/installation/" >&2
  exit 1
fi
[ -f "$CONTEXT_FILE" ] || { echo "ERROR: $CONTEXT_FILE missing. Run: node src/prepare-loadtest.mjs" >&2; exit 1; }

mkdir -p results/exp2
echo "Config=$CONFIG  levels=[$LEVELS]  repeats=$REPEATS  warmup=${WARMUP_MS}ms  measure=${MEASURE_S}s"

for vus in $LEVELS; do
  for r in $(seq 1 "$REPEATS"); do
    out="results/exp2/${CONFIG}_vus${vus}_run${r}.json"
    echo "  -> config=$CONFIG vus=$vus run=$r"
    BASE_URL="$BASE_URL" CONTEXT_FILE="$CONTEXT_FILE" CONFIG="$CONFIG" \
      VUS="$vus" REPEAT="$r" WARMUP_MS="$WARMUP_MS" MEASURE_S="$MEASURE_S" OUT_FILE="$out" \
      k6 run --quiet src/exp2-load.js
  done
done

echo "Done. Aggregate with: node src/aggregate-exp2.mjs"
