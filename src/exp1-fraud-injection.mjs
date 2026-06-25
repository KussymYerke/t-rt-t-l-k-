// exp1-fraud-injection.mjs
// Experiment 1 (RQ2): run the labelled listing set through the gate and
// compute the Table III confusion matrix + metrics.
//
// Two modes:
//   MODE=offline  -> evaluate with the reference gate locally (no server).
//                    Valid for the paper IF you deploy that same gate.
//   MODE=http     -> submit to your running API (real system).
//
// Common env:
//   CONFIG=baseline|integrated   (labels the output; in http mode you must
//                                 start the server with VERIFICATION_GATE
//                                 off|on to match)
// http-mode env:
//   BASE_URL (e.g. http://localhost:8080)
//
// Positive class = "fraud" (a listing that SHOULD be blocked).
//   TP: fraud blocked     FN: fraud published (leakage)
//   FP: genuine blocked   TN: genuine published
//
// Output: results/exp1/<CONFIG>.json  + a printed table.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { evaluate } from './reference-gate.mjs';

const MODE = process.env.MODE || 'offline';
const CONFIG = process.env.CONFIG || (MODE === 'offline' ? 'integrated' : 'integrated');
const BASE_URL = process.env.BASE_URL || 'http://localhost:8080';
const gateOn = CONFIG === 'integrated';

const items = JSON.parse(readFileSync('data/labelled-listings.json', 'utf8'));

// ---- outcome resolvers -------------------------------------------------
const known = new Set(); // verified externalIds, for duplicate detection (offline)

async function outcomeOffline(animal) {
  if (!gateOn) return 'published'; // baseline: no gate
  const { status } = evaluate(animal, { knownExternalIds: known, now: new Date() });
  if (status === 'verified') {
    if (animal.externalId) known.add(animal.externalId);
    return 'published';
  }
  return 'blocked';
}

let token = null;
async function httpRegisterOnce() {
  const r = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `exp1_${Date.now()}@example.test`,
      password: 'Passw0rd!exp1',
      role: 'breeder',
    }),
  });
  if (!r.ok) throw new Error(`register failed: ${r.status}`);
  token = (await r.json()).token;
}

async function outcomeHttp(animal) {
  // create the animal profile
  const ra = await fetch(`${BASE_URL}/api/animals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(animal),
  });
  if (!ra.ok) return 'blocked';
  const { animalId } = await ra.json();
  // attempt to publish a listing referencing it
  const rl = await fetch(`${BASE_URL}/api/listings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ animalId, price: 1000, currency: 'USD' }),
  });
  if (!rl.ok) return 'blocked'; // e.g. 422 because animal not verified
  const body = await rl.json();
  return body.status === 'published' ? 'published' : 'blocked';
}

// ---- run ---------------------------------------------------------------
if (MODE === 'http') await httpRegisterOnce();

let TP = 0, FN = 0, FP = 0, TN = 0;
const categories = [...new Set(items.filter((x) => x.label === 'fraud').map((x) => x.category))];
const perCat = Object.fromEntries(categories.map((c) => [c, { total: 0, caught: 0 }]));

for (const it of items) {
  const outcome =
    MODE === 'http' ? await outcomeHttp(it.animal) : await outcomeOffline(it.animal);
  const blocked = outcome === 'blocked';
  if (it.label === 'fraud') {
    perCat[it.category].total++;
    if (blocked) { TP++; perCat[it.category].caught++; } else { FN++; }
  } else {
    if (blocked) FP++; else TN++;
  }
}

const F = TP + FN;
const G = FP + TN;
const leakage = F ? (FN / F) * 100 : 0;
const falseReject = G ? (FP / G) * 100 : 0;
const precision = TP + FP ? TP / (TP + FP) : null;
const recall = TP + FN ? TP / (TP + FN) : null;
const f1 = precision && recall ? (2 * precision * recall) / (precision + recall) : null;
const fmt = (x, d = 1) => (x === null ? '—' : Number(x).toFixed(d));

const result = {
  config: CONFIG, mode: MODE, G, F,
  confusion: { TP, FN, FP, TN },
  leakage_pct: +leakage.toFixed(2),
  false_rejection_pct: +falseReject.toFixed(2),
  precision, recall, f1,
  per_category: perCat,
};

mkdirSync('results/exp1', { recursive: true });
writeFileSync(`results/exp1/${CONFIG}.json`, JSON.stringify(result, null, 2));

console.log(`\nExperiment 1 — config=${CONFIG} mode=${MODE}  (G=${G}, F=${F})`);
console.log('  Fraud leakage rate (%):    ', fmt(leakage, 2));
console.log('  False-rejection rate (%):  ', fmt(falseReject, 2));
console.log('  Precision:                 ', fmt(precision, 3));
console.log('  Recall:                    ', fmt(recall, 3));
console.log('  F1:                        ', fmt(f1, 3));
console.log('  Per-category catch rate:');
for (const c of categories) {
  const { total, caught } = perCat[c];
  console.log(`    ${c.padEnd(20)} ${caught}/${total} (${total ? ((caught / total) * 100).toFixed(0) : 0}%)`);
}
console.log(`\nWrote results/exp1/${CONFIG}.json`);
