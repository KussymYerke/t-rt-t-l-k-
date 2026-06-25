// exp2-load.js  (k6 script — run with `k6 run`, NOT node)
// Experiment 2 (RQ3a): measure the listing-publish path under constant load.
// Warmup samples are discarded so only the steady-state window is reported.
//
// Env (set by run-exp2.sh):
//   BASE_URL, CONTEXT_FILE, CONFIG (baseline|integrated), VUS, REPEAT,
//   WARMUP_MS (default 10000), MEASURE_S (default 60), OUT_FILE
//
// CONTEXT_FILE is JSON: { "token": "...", "animalIds": [ ... ] }
// produced by prepare-loadtest.mjs against the SAME running server.

import http from 'k6/http';
import { check } from 'k6';
import { Trend, Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL;
const WARMUP_MS = Number(__ENV.WARMUP_MS || 10000);
const MEASURE_S = Number(__ENV.MEASURE_S || 60);
const VUS = Number(__ENV.VUS || 10);
const ctx = JSON.parse(open(__ENV.CONTEXT_FILE));

const publishLatency = new Trend('publish_latency_ms', true);
const publishOk = new Counter('publish_ok_post_warmup');

export const options = {
  scenarios: {
    publish: {
      executor: 'constant-vus',
      vus: VUS,
      duration: `${WARMUP_MS / 1000 + MEASURE_S}s`,
      gracefulStop: '5s',
    },
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(50)', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  return { start: Date.now() };
}

export default function (data) {
  const animalId = ctx.animalIds[Math.floor(Math.random() * ctx.animalIds.length)];
  const res = http.post(
    `${BASE_URL}/api/listings`,
    JSON.stringify({ animalId, price: 1000, currency: 'USD' }),
    { headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.token}` } }
  );
  const ok = res.status === 200 || res.status === 201;
  // discard warmup: only record once the steady-state window has begun
  if (Date.now() - data.start >= WARMUP_MS) {
    publishLatency.add(res.timings.duration);
    if (ok) publishOk.add(1);
  }
  check(res, { 'listing created (2xx)': () => ok });
}

export function handleSummary(data) {
  const t = (data.metrics.publish_latency_ms && data.metrics.publish_latency_ms.values) || {};
  const okCount =
    (data.metrics.publish_ok_post_warmup && data.metrics.publish_ok_post_warmup.values.count) || 0;
  const out = {
    config: __ENV.CONFIG,
    vus: VUS,
    repeat: Number(__ENV.REPEAT || 1),
    p50_ms: t['p(50)'] ?? t.med ?? null,
    p95_ms: t['p(95)'] ?? null,
    p99_ms: t['p(99)'] ?? null,
    throughput_rps: +(okCount / MEASURE_S).toFixed(2),
    samples_post_warmup: okCount,
  };
  const file = __ENV.OUT_FILE || 'results/exp2/run.json';
  return { [file]: JSON.stringify(out, null, 2), stdout: JSON.stringify(out) + '\n' };
}
