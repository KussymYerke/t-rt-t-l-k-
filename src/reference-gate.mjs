// reference-gate.mjs
// Reference implementation of the point-of-listing verification gate.
//
// This encodes EXACTLY what "verified" means for the experiments and the
// paper. Each rule maps one-to-one to a fraud category in Table II.
// Drop this logic into your real verification module (or port it), so that
// the gate you evaluate is the gate you deploy.
//
// evaluate(animal, ctx) -> { status: 'verified' | 'rejected', reasons: [...] }
//   ctx.now            : Date (defaults to new Date())
//   ctx.knownExternalIds : Set of externalIds already verified (for duplicate
//                          detection). The caller registers ids on 'verified'.

export const FRAUD_CATEGORIES = [
  'MISSING_DOCUMENTS',
  'PEDIGREE_MISMATCH',
  'OWNERSHIP_CONFLICT',
  'DUPLICATE_IDENTITY',
  'STALE_HEALTH_RECORD',
];

const REQUIRED_DOC_TYPES = ['ownership', 'veterinary'];

export function evaluate(animal, ctx = {}) {
  const now = ctx.now instanceof Date ? ctx.now : new Date();
  const known = ctx.knownExternalIds instanceof Set ? ctx.knownExternalIds : new Set();
  const reasons = [];

  // Rule 1 — required documents present
  const docs = animal.documents || [];
  for (const t of REQUIRED_DOC_TYPES) {
    const d = docs.find((x) => x.type === t);
    if (!d || d.present === false) reasons.push('MISSING_DOCUMENTS');
  }

  // Rule 2 — pedigree consistency: breed must match sire or dam breed
  const ped = animal.parentage || {};
  if (ped.sireBreed && ped.damBreed) {
    if (animal.breed !== ped.sireBreed && animal.breed !== ped.damBreed) {
      reasons.push('PEDIGREE_MISMATCH');
    }
  }

  // Rule 3 — ownership consistency: last provenance owner == claimed owner
  const prov = animal.provenance || [];
  if (prov.length > 0) {
    const last = prov[prov.length - 1];
    if (String(last.ownerId) !== String(animal.ownerId)) {
      reasons.push('OWNERSHIP_CONFLICT');
    }
  }

  // Rule 4 — duplicate identity: externalId not already verified
  if (animal.externalId && known.has(animal.externalId)) {
    reasons.push('DUPLICATE_IDENTITY');
  }

  // Rule 5 — a valid (non-expired) vaccination health record exists
  const health = animal.healthRecords || [];
  const validVacc = health.some(
    (h) => h.type === 'vaccination' && h.expiresAt && new Date(h.expiresAt) >= now
  );
  if (!validVacc) reasons.push('STALE_HEALTH_RECORD');

  const uniqueReasons = [...new Set(reasons)];
  const status = uniqueReasons.length === 0 ? 'verified' : 'rejected';
  return { status, reasons: uniqueReasons };
}
