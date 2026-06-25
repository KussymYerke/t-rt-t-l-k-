// exp1-multiseed.mjs
// Experiment 1 with VARIANCE: repeat the fraud-injection over many random
// seeds and report mean +/- 95% CI. This addresses the "single run, no
// variance" weakness. Offline (reference gate) so it needs no server.
//
// Env: SEEDS (default 10), GENUINE (200), FRAUD (120)
// Output: results/exp1/multiseed.json  + printed summary.

import { writeFileSync, mkdirSync } from 'node:fs';
import { buildLabelledSet, FRAUD_TAXONOMY } from './lib-generate.mjs';
import { evaluate } from './reference-gate.mjs';

const SEEDS = Number(process.env.SEEDS || 10);
const GENUINE = Number(process.env.GENUINE || 200);
const FRAUD = Number(process.env.FRAUD || 120);
const ownerIds = [1001, 1002, 1003, 1005, 1006];

// two-sided 95% t critical values by df (fallback 1.96 for large df)
const TCRIT = { 1: 12.71, 2: 4.30, 3: 3.18, 4: 2.78, 5: 2.57, 6: 2.45, 7: 2.36, 8: 2.31, 9: 2.26, 10: 2.23, 14: 2.14, 19: 2.09, 29: 2.05 };
const tcrit = (n) => {
  const df = n - 1;
  if (TCRIT[df]) return TCRIT[df];
  const keys = Object.keys(TCRIT).map(Number).filter((k) => k <= df);
  return keys.length ? TCRIT[Math.max(...keys)] : 1.96;
};
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs) => { if (xs.length < 2) return 0; const m = mean(xs); return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)); };
const ci95 = (xs) => (tcrit(xs.length) * sd(xs)) / Math.sqrt(xs.length);

function runOnce(seed) {
  const items = buildLabelledSet({ genuine: GENUINE, fraud: FRAUD, seed, ownerIds, randomMix: true });
  const known = new Set();
  let TP = 0, FN = 0, FP = 0, TN = 0;
  const perCat = Object.fromEntries(FRAUD_TAXONOMY.map((c) => [c, { total: 0, caught: 0 }]));
  for (const it of items) {
    const { status } = evaluate(it.animal, { knownExternalIds: known, now: new Date() });
    const published = status === 'verified';
    if (published && it.animal.externalId) known.add(it.animal.externalId);
    const blocked = !published;
    if (it.label === 'fraud') {
      perCat[it.category].total++;
      if (blocked) { TP++; perCat[it.category].caught++; } else FN++;
    } else { if (blocked) FP++; else TN++; }
  }
  const F = TP + FN, G = FP + TN;
  const precision = TP + FP ? TP / (TP + FP) : null;
  const recall = TP + FN ? TP / (TP + FN) : null;
  const f1 = precision && recall ? (2 * precision * recall) / (precision + recall) : null;
  return {
    leakage: (FN / F) * 100, falseReject: (FP / G) * 100,
    precision, recall, f1,
    perCatPct: Object.fromEntries(FRAUD_TAXONOMY.map((c) => [c, perCat[c].total ? (perCat[c].caught / perCat[c].total) * 100 : 0])),
  };
}

const runs = Array.from({ length: SEEDS }, (_, i) => runOnce(i + 1));
const col = (k) => runs.map((r) => r[k]).filter((v) => v != null);
const agg = (k) => ({ mean: +mean(col(k)).toFixed(2), ci95: +ci95(col(k)).toFixed(2) });

const perCat = Object.fromEntries(
  FRAUD_TAXONOMY.map((c) => {
    const xs = runs.map((r) => r.perCatPct[c]);
    return [c, { mean: +mean(xs).toFixed(1), ci95: +ci95(xs).toFixed(1) }];
  })
);

const result = {
  seeds: SEEDS, G: GENUINE, F: FRAUD,
  leakage_pct: agg('leakage'), false_rejection_pct: agg('falseReject'),
  precision: agg('precision'), recall: agg('recall'), f1: agg('f1'),
  per_category_catch_pct: perCat,
  baseline_note: 'Baseline (gate off) is deterministic: leakage 100%, recall 0, false-rejection 0%.',
};

mkdirSync('results/exp1', { recursive: true });
writeFileSync('results/exp1/multiseed.json', JSON.stringify(result, null, 2));

const pm = (a) => `${a.mean} \u00B1 ${a.ci95}`;
console.log(`\nExperiment 1 over ${SEEDS} seeds (G=${GENUINE}, F=${FRAUD}) — mean \u00B1 95% CI`);
console.log('  Fraud leakage rate (%):    ', pm(result.leakage_pct));
console.log('  False-rejection rate (%):  ', pm(result.false_rejection_pct));
console.log('  Precision:                 ', pm(result.precision));
console.log('  Recall:                    ', pm(result.recall));
console.log('  F1:                        ', pm(result.f1));
console.log('  Per-category catch rate (%):');
for (const c of FRAUD_TAXONOMY) console.log(`    ${c.padEnd(20)} ${pm(perCat[c])}`);
console.log('\nWrote results/exp1/multiseed.json');
