// generate-dataset.mjs
// Writes (1) a bulk synthetic seed dataset and (2) a LABELLED listing set for
// the fraud-injection experiment. Pure local, no server. Reproducible by SEED.
//
//   data/dataset.json            bulk seed (users, products, animals)
//   data/labelled-listings.json  ordered set for Experiment 1
//
// Env (optional): USERS, PRODUCTS, ANIMALS, GENUINE, FRAUD, SEED
// Record the final G/F counts in the paper ([[FILL: G]] / [[FILL: F]]).

import { writeFileSync } from 'node:fs';
import { makeRng, makeBuilders, buildLabelledSet, FRAUD_TAXONOMY } from './lib-generate.mjs';

const num = (k, d) => Number(process.env[k] ?? d);
const USERS = num('USERS', 60);
const PRODUCTS = num('PRODUCTS', 200);
const ANIMALS = num('ANIMALS', 300);
const GENUINE = num('GENUINE', 200);
const FRAUD = num('FRAUD', 120);
const SEED = num('SEED', 42);

const rng = makeRng(SEED);
const { pick, int, genuineAnimal } = makeBuilders(rng);

const roles = ['farmer', 'breeder', 'buyer', 'validator'];
const users = Array.from({ length: USERS }, (_, i) => ({
  userId: 1000 + i, email: `user${i}@example.test`, password: 'Passw0rd!seed', role: roles[i % roles.length],
}));
const ownerIds = users.filter((u) => u.role !== 'buyer').map((u) => u.userId);

const seedAnimals = Array.from({ length: ANIMALS }, (_, i) => genuineAnimal(i, pick(ownerIds)));
const products = Array.from({ length: PRODUCTS }, (_, i) => ({
  productId: 5000 + i, ownerId: pick(ownerIds),
  title: `${pick(['Wheat', 'Barley', 'Hay', 'Wool', 'Milk'])} lot ${i}`, price: int(50, 5000), region: 'KZ',
}));

writeFileSync('data/dataset.json', JSON.stringify({ users, products, animals: seedAnimals }, null, 2));

const labelled = buildLabelledSet({ genuine: GENUINE, fraud: FRAUD, seed: SEED, ownerIds });
writeFileSync('data/labelled-listings.json', JSON.stringify(labelled, null, 2));

const made = labelled.filter((x) => x.label === 'fraud').length;
console.log(`Generated: ${users.length} users, ${products.length} products, ${seedAnimals.length} seed animals`);
console.log(`Labelled set: G=${GENUINE} genuine, F=${made} fraudulent (` +
  FRAUD_TAXONOMY.map((c) => `${c}=${labelled.filter((x) => x.category === c).length}`).join(', ') + ')');
console.log('Wrote data/dataset.json and data/labelled-listings.json');
