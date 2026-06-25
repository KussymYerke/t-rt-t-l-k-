# API Contract

The experiment scripts assume the following REST endpoints. Either build your
backend to match, or change the URLs/field names in `src/*.mjs` and
`src/exp2-load.js` to match your real API. The included `mock-server.mjs`
implements this contract exactly.

The verification gate is selected **server-side** by an environment variable
(`VERIFICATION_GATE=on|off`). The scripts do not toggle it; you restart the
server in each mode. `CONFIG=baseline` must correspond to gate `off`,
`CONFIG=integrated` to gate `on`.

## Auth
```
POST /api/auth/register
  body: { email, password, role }            role: farmer|breeder|buyer|validator
  201 : { userId, token }

POST /api/auth/login
  body: { email, password }
  200 : { token }
```
All later requests send `Authorization: Bearer <token>`.

## Animal profiles
```
POST /api/animals
  body: {
    externalId, species, breed, sex, dob, ownerId,
    parentage:    { sireBreed, damBreed },
    documents:    [ { type: "ownership"|"veterinary", present: bool, issuedAt } ],
    healthRecords:[ { type: "vaccination", issuedAt, expiresAt } ],
    provenance:   [ { event: "birth"|"transfer", ownerId, at } ]
  }
  201 : { animalId, verificationStatus, reasons:[...] }
        verificationStatus is computed by the gate when it is ON:
        "verified" | "rejected"  (and "unverified" when the gate is OFF)

GET  /api/animals/:id
  200 : { animalId, ..., verificationStatus }
```

## Listings (the publish path measured in Experiment 2)
```
POST /api/listings
  body: { animalId, price, currency }         (or { productId, ... } for produce)
  201 : { listingId, status: "published" }    gate ON + animal verified, or gate OFF
  422 : { listingId, status: "blocked"   }    gate ON + animal not verified

GET  /api/listings?status=published
  200 : { listings: [ ... ] }
```

## Gate semantics (see `src/reference-gate.mjs`)
A listing is **published** iff its animal is `verified`. An animal is `verified`
iff it passes all five checks (one per fraud category in Table II):
required documents present, pedigree consistent with parentage, provenance owner
matches the claimed owner, externalId not a duplicate of an already-verified
animal, and a non-expired vaccination record exists.
