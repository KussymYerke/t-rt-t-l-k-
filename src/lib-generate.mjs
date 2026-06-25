// lib-generate.mjs
// Core synthetic-data + fraud-injection logic, shared by generate-dataset.mjs
// (writes files) and exp1-multiseed.mjs (runs in memory across seeds).

import { FRAUD_CATEGORIES } from './reference-gate.mjs';

// 5 structurally-checkable categories + 1 out-of-scope (forged document with
// otherwise-valid fields, undetectable from structured data => realistic FN).
export const FRAUD_TAXONOMY = [...FRAUD_CATEGORIES, 'FORGED_DOCUMENT'];

export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

const SPECIES = ['cattle', 'sheep', 'goat', 'horse'];
const BREEDS = {
  cattle: ['Angus', 'Hereford', 'Holstein'],
  sheep: ['Merino', 'Suffolk', 'Romney'],
  goat: ['Boer', 'Saanen', 'Nubian'],
  horse: ['Arabian', 'Thoroughbred', 'Akhal-Teke'],
};
const REGIONS = ['Almaty', 'Astana', 'Shymkent', 'Karaganda', 'Kostanay'];
const daysFromNow = (d) => new Date(Date.now() + d * 86400000).toISOString();

export function makeBuilders(rng) {
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const int = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

  function genuineAnimal(i, ownerId) {
    const species = pick(SPECIES);
    const breed = pick(BREEDS[species]);
    return {
      externalId: `A-${String(100000 + i)}`,
      species, breed, sex: pick(['male', 'female']),
      dob: daysFromNow(-int(200, 2000)), ownerId,
      parentage: { sireBreed: breed, damBreed: breed },
      documents: [
        { type: 'ownership', present: true, issuedAt: daysFromNow(-int(30, 400)) },
        { type: 'veterinary', present: true, issuedAt: daysFromNow(-int(10, 200)) },
      ],
      healthRecords: [
        { type: 'vaccination', issuedAt: daysFromNow(-int(10, 100)), expiresAt: daysFromNow(int(30, 365)) },
      ],
      provenance: [
        { event: 'birth', ownerId, at: daysFromNow(-int(200, 2000)) },
        { event: 'transfer', ownerId, at: daysFromNow(-int(1, 199)) },
      ],
      region: pick(REGIONS),
    };
  }

  function injectFraud(animal, category, genuineExternalIds) {
    const a = structuredClone(animal);
    switch (category) {
      case 'MISSING_DOCUMENTS':
        a.documents = a.documents.filter((d) => d.type !== 'veterinary');
        break;
      case 'PEDIGREE_MISMATCH': {
        const other = BREEDS[a.species].filter((b) => b !== a.breed);
        a.parentage = { sireBreed: other[0], damBreed: other[1] ?? other[0] };
        break;
      }
      case 'OWNERSHIP_CONFLICT':
        a.provenance[a.provenance.length - 1].ownerId = a.ownerId + 9999;
        break;
      case 'DUPLICATE_IDENTITY':
        a.externalId = pick(genuineExternalIds);
        break;
      case 'STALE_HEALTH_RECORD':
        a.healthRecords = [
          { type: 'vaccination', issuedAt: daysFromNow(-700), expiresAt: daysFromNow(-int(1, 300)) },
        ];
        break;
      case 'FORGED_DOCUMENT':
        // valid-looking fields, content forged: out of scope for the gate.
        break;
      default:
        throw new Error(`unknown category ${category}`);
    }
    return a;
  }

  return { pick, int, genuineAnimal, injectFraud };
}

// Build the ordered labelled set (genuines first, then frauds), reproducibly.
// randomMix=true allocates the F fraudulent items across categories via a
// seeded random split (realistic: fraud composition is not uniform), which
// produces genuine run-to-run variance for confidence intervals.
export function buildLabelledSet({ genuine = 200, fraud = 120, seed = 42, ownerIds = [1, 2, 3], randomMix = false } = {}) {
  const rng = makeRng(seed);
  const { pick, genuineAnimal, injectFraud } = makeBuilders(rng);
  const labelled = [];
  const genuineExternalIds = [];
  for (let i = 0; i < genuine; i++) {
    const a = genuineAnimal(900000 + i, pick(ownerIds));
    genuineExternalIds.push(a.externalId);
    labelled.push({ id: `gen-${i}`, label: 'genuine', category: null, animal: a });
  }

  // per-category counts: equal split, or a seeded random multinomial split
  const K = FRAUD_TAXONOMY.length;
  let counts;
  if (randomMix) {
    const w = Array.from({ length: K }, () => 0.3 + rng()); // avoid zero-weight
    const sum = w.reduce((a, b) => a + b, 0);
    counts = w.map((x) => Math.round((x / sum) * fraud));
    let diff = fraud - counts.reduce((a, b) => a + b, 0);
    for (let i = 0; diff !== 0; i = (i + 1) % K) { counts[i] += Math.sign(diff); diff -= Math.sign(diff); }
  } else {
    const per = Math.floor(fraud / K);
    counts = Array.from({ length: K }, (_, i) => (i === K - 1 ? fraud - per * (K - 1) : per));
  }

  let made = 0;
  FRAUD_TAXONOMY.forEach((cat, ci) => {
    for (let i = 0; i < counts[ci]; i++) {
      const base = genuineAnimal(800000 + made, pick(ownerIds));
      labelled.push({ id: `fraud-${cat}-${i}`, label: 'fraud', category: cat, animal: injectFraud(base, cat, genuineExternalIds) });
      made++;
    }
  });
  return labelled;
}
