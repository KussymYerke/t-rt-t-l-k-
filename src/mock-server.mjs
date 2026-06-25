// mock-server.mjs
// A minimal in-memory server implementing the API contract, used ONLY to
// validate the experiment harness end-to-end before your real backend is
// ready. It honors VERIFICATION_GATE=off|on (default on).
//
//   VERIFICATION_GATE=on  node src/mock-server.mjs   # integrated
//   VERIFICATION_GATE=off node src/mock-server.mjs   # baseline
//
// IMPORTANT: Experiment 1 (fraud) numbers from this mock ARE valid for the
// paper IF you deploy the same reference gate. Experiment 2 (performance)
// numbers from this mock are NOT valid for the paper — the mock is not your
// real system. Use the mock to prove the pipeline runs; report performance
// only from your real deployment.

import { createServer } from 'node:http';
import { evaluate } from './reference-gate.mjs';

const PORT = Number(process.env.PORT || 8080);
const GATE_ON = (process.env.VERIFICATION_GATE || 'on') !== 'off';

const db = { users: new Map(), animals: new Map(), listings: new Map(), verifiedExternalIds: new Set() };
let ids = { user: 1, animal: 1, listing: 1 };

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => (d += c));
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch { resolve({}); } });
  });
}
const tokenFor = (uid) => Buffer.from(`u:${uid}`).toString('base64');
const uidFromAuth = (req) => {
  const h = req.headers['authorization'] || '';
  const t = h.replace(/^Bearer\s+/i, '');
  try { const s = Buffer.from(t, 'base64').toString(); return s.startsWith('u:') ? Number(s.slice(2)) : null; }
  catch { return null; }
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;
  const body = req.method === 'POST' ? await readBody(req) : {};

  if (p === '/api/auth/register' && req.method === 'POST') {
    const userId = ids.user++;
    db.users.set(userId, { userId, ...body });
    return send(res, 201, { userId, token: tokenFor(userId) });
  }
  if (p === '/api/auth/login' && req.method === 'POST') {
    return send(res, 200, { token: tokenFor(1) });
  }

  if (p === '/api/animals' && req.method === 'POST') {
    if (uidFromAuth(req) == null) return send(res, 401, { error: 'unauthorized' });
    const animalId = ids.animal++;
    let verificationStatus = 'unverified', reasons = [];
    if (GATE_ON) {
      const r = evaluate(body, { knownExternalIds: db.verifiedExternalIds, now: new Date() });
      verificationStatus = r.status; reasons = r.reasons;
      if (r.status === 'verified' && body.externalId) db.verifiedExternalIds.add(body.externalId);
    }
    db.animals.set(animalId, { animalId, ...body, verificationStatus });
    return send(res, 201, { animalId, verificationStatus, reasons });
  }
  const am = p.match(/^\/api\/animals\/(\d+)$/);
  if (am && req.method === 'GET') {
    const a = db.animals.get(Number(am[1]));
    return a ? send(res, 200, a) : send(res, 404, { error: 'not found' });
  }

  if (p === '/api/listings' && req.method === 'POST') {
    if (uidFromAuth(req) == null) return send(res, 401, { error: 'unauthorized' });
    const animal = db.animals.get(Number(body.animalId));
    if (!animal) return send(res, 404, { error: 'animal not found' });
    let status = 'published';
    if (GATE_ON && animal.verificationStatus !== 'verified') status = 'blocked';
    const listingId = ids.listing++;
    db.listings.set(listingId, { listingId, animalId: animal.animalId, status, price: body.price });
    return send(res, status === 'published' ? 201 : 422, { listingId, status });
  }
  if (p === '/api/listings' && req.method === 'GET') {
    const wanted = url.searchParams.get('status');
    const all = [...db.listings.values()].filter((l) => !wanted || l.status === wanted);
    return send(res, 200, { listings: all });
  }

  return send(res, 404, { error: 'route not found' });
});

server.listen(PORT, () => {
  console.log(`mock-server listening on :${PORT}  (VERIFICATION_GATE=${GATE_ON ? 'on' : 'off'})`);
});
