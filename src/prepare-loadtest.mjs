// prepare-loadtest.mjs
// Seeds the RUNNING server with verified animals and writes
// data/loadtest-context.json = { token, animalIds } for the k6 script.
// Run this against the server in INTEGRATED mode (so the animals are verified
// and listings can actually publish). The same context is reused for the
// baseline load run.
//
// Env: BASE_URL (default http://localhost:8080), N (default 50)

import { writeFileSync } from 'node:fs';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8080';
const N = Number(process.env.N || 50);

function daysFromNow(d) { return new Date(Date.now() + d * 86400000).toISOString(); }

async function main() {
  const reg = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `loadtest_${Date.now()}@example.test`, password: 'Passw0rd!load', role: 'breeder' }),
  });
  if (!reg.ok) throw new Error(`register failed: ${reg.status}`);
  const { token, userId } = await reg.json();

  const animalIds = [];
  for (let i = 0; i < N; i++) {
    const animal = {
      externalId: `LT-${Date.now()}-${i}`,
      species: 'cattle', breed: 'Angus', sex: 'female', dob: daysFromNow(-500),
      ownerId: userId ?? 1,
      parentage: { sireBreed: 'Angus', damBreed: 'Angus' },
      documents: [
        { type: 'ownership', present: true, issuedAt: daysFromNow(-100) },
        { type: 'veterinary', present: true, issuedAt: daysFromNow(-30) },
      ],
      healthRecords: [{ type: 'vaccination', issuedAt: daysFromNow(-30), expiresAt: daysFromNow(200) }],
      provenance: [{ event: 'birth', ownerId: userId ?? 1, at: daysFromNow(-500) }],
    };
    const r = await fetch(`${BASE_URL}/api/animals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(animal),
    });
    if (!r.ok) throw new Error(`create animal ${i} failed: ${r.status}`);
    const body = await r.json();
    animalIds.push(body.animalId);
  }

  writeFileSync('data/loadtest-context.json', JSON.stringify({ token, animalIds }, null, 2));
  console.log(`Seeded ${animalIds.length} animals. Wrote data/loadtest-context.json`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
