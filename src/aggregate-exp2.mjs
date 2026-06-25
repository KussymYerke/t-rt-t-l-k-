// aggregate-exp2.mjs
// Reads results/exp2/*.json and produces mean +/- SD across repeats per
// (config, vus). Prints the rows you need for the scalability table and the
// Baseline-vs-Integrated overhead row at a chosen comparison level.
//
// Env: COMPARE_LEVEL (default 100) — concurrency level at which to report
//      the Integrated-minus-Baseline overhead used in Table IV / abstract.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const COMPARE_LEVEL = Number(process.env.COMPARE_LEVEL || 100);
const dir = 'results/exp2';
let files;
try { files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'summary.json'); }
catch { console.error(`No ${dir}/ directory. Run the load test first.`); process.exit(1); }
if (!files.length) { console.error(`No result files in ${dir}/.`); process.exit(1); }

const runs = files.map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')));

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};

// group by config -> vus
const groups = {};
for (const r of runs) {
  (groups[r.config] ??= {});
  (groups[r.config][r.vus] ??= []).push(r);
}

const agg = {}; // config -> vus -> {p50,p95,p99,thr} stats
for (const cfg of Object.keys(groups)) {
  agg[cfg] = {};
  for (const vus of Object.keys(groups[cfg]).map(Number).sort((a, b) => a - b)) {
    const rs = groups[cfg][vus];
    const col = (k) => rs.map((x) => x[k]).filter((v) => v != null);
    agg[cfg][vus] = {
      n: rs.length,
      p50: { m: mean(col('p50_ms')), s: sd(col('p50_ms')) },
      p95: { m: mean(col('p95_ms')), s: sd(col('p95_ms')) },
      p99: { m: mean(col('p99_ms')), s: sd(col('p99_ms')) },
      thr: { m: mean(col('throughput_rps')), s: sd(col('throughput_rps')) },
    };
  }
}

const pm = (st) => `${st.m.toFixed(1)}\u00B1${st.s.toFixed(1)}`;

console.log('\n=== Experiment 2: scalability (mean \u00B1 SD across repeats) ===');
for (const cfg of Object.keys(agg)) {
  console.log(`\n[${cfg}]`);
  console.log('  VUs |   p50 (ms)   |   p95 (ms)   |   p99 (ms)   | throughput (req/s)');
  for (const vus of Object.keys(agg[cfg]).map(Number).sort((a, b) => a - b)) {
    const a = agg[cfg][vus];
    console.log(
      `  ${String(vus).padStart(3)} | ${pm(a.p50).padStart(12)} | ${pm(a.p95).padStart(12)} | ${pm(a.p99).padStart(12)} | ${pm(a.thr)}`
    );
  }
}

// overhead at COMPARE_LEVEL
const b = agg.baseline?.[COMPARE_LEVEL];
const i = agg.integrated?.[COMPARE_LEVEL];
if (b && i) {
  console.log(`\n=== Overhead at ${COMPARE_LEVEL} VUs (Integrated - Baseline) ===`);
  console.log(`  delta p95 latency: ${(i.p95.m - b.p95.m).toFixed(1)} ms`);
  console.log(`  delta throughput:  ${(i.thr.m - b.thr.m).toFixed(1)} req/s ` +
    `(${(((i.thr.m - b.thr.m) / b.thr.m) * 100).toFixed(1)}%)`);
  console.log('  -> these fill the latency/throughput overhead in Table IV and the abstract.');
} else {
  console.log(`\n(For the overhead row, run BOTH configs and ensure level ${COMPARE_LEVEL} exists.)`);
}

writeFileSync(`${dir}/summary.json`, JSON.stringify(agg, null, 2));
console.log(`\nWrote ${dir}/summary.json`);
