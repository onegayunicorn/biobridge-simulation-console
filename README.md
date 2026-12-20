# BioBridge Simulation Console

A modular BCI reference console for exploring a synthetic EEG/EMG pipeline, plus a
computational mirror of the Sovereign DNA Lab. It is a simulation, not a medical device.

## What it does

- Synthetic EEG/EMG signal simulation with a quality gate and a fail-closed virtual output
- Sensor kernel with webapp-native drivers (virtual bench, microphone, motion, battery, ambient light)
- SG1–SG5 interlock validator with an evidence chain
- Repo bridge: observed facts about the Bio repositories and a signed telemetry.v1 request built from a real kernel window
- Deploy page: GitHub token login, commit + push, and GitHub Pages publish
- DNA lab: an independent browser port of the Sovereign DNA Lab algorithms, with an ethics
  gate, a dry-run candidate bundle builder, and an independent bundle validator

## Sovereign DNA Lab integration

The DNA lab page is a **local computational mirror**, not a client of the lab service.

- The curated specimen index (DS-001 … DS-006) was read once from the lab's public
  datasets endpoint and is stored in `dna_vectors.js`.
- All analysis — ORFs, restriction map, primer design, CRISPR guide scan, point-mutation
  diff, bioethics gate — runs in this browser. No sequence is uploaded, and the page
  performs no network calls at all.
- The candidate bundle uses the lab's published `sovereign-ops.biobridge.candidate` shape.
  Its seal is `SHA-256(record_id \n refSha \n sampleSha \n guide \n start)`, recomputed locally.
- The validator treats every bundle as an untrusted source assertion and re-derives each
  claim from the specimen sequences instead of trusting the bundle's own fields.
- The **Run self-test** button on that page compares the browser engine against
  reference values computed independently in Python (hashlib), including tamper detection
  and the unconditional germline block.

`hardware_authorized`, `command_authorized`, `biological_execution`, and `germline_allowed`
are always `false`; `req004` is always `NOT EVALUATED`.

## Boundary

Synthetic data only. No hardware, no diagnosis, no physical control, no medical claims.
Germline edits are always blocked. BIO-002 (somatic therapeutic) and BIO-004 (research
plane isolation) are the only policies that may permit a dry-run candidate bundle.

Export rule (confirmed by Sovereign DNA Lab, `buildBioBridgeBundle`): enhancement (BIO-003)
may be simulated under SOVEREIGN consent in the lab, but Bio-Bridge bundles are never
exported for it. The DNA page refuses export for any policy outside BIO-002/BIO-004,
including a denied germline request. The self-test checks both cases.

Crypto: seals and digests use Web Crypto (`crypto.subtle`) only. No Node `require("crypto")`
fallback exists in the workspace.

## Run

Open `index.html` in a browser. No build step is required.

## Sovereign DNA Lab integration audit

Audited against the live upstream dataset endpoint (`https://dna-sovereign-lab.lovable.app/api/public/dna/datasets`, HTTP 200, 6 specimens) and independent SHA-256/seal recomputation (Python `hashlib`).

Confirmed: the six specimen reference sequences match upstream; DS-001 and DS-002 sample sequences match upstream; DS-006 mutation diff is a single substitution at position 43.

Corrected in this audit:
- DS-002 reference digest had a one-character typo (fixed in three places).
- DS-006 sample sequence did not match upstream; its sample digest, seal vector and mutation vector were rebuilt from the upstream sequence.
- Self-test "tamper" case previously only broke guide alignment. It now alters the record id after sealing and must fail seal verification, plus a positive control that must pass.
- Self-test now asserts bundle digests against vector digests, not just seal values.

Not verified: the upstream GitHub repository `onegayunicorn/dna-sovereign-lab` returns 404 (private or renamed), so its source could not be audited. The upstream `POST /api/public/dna/analyze` endpoint cannot be exercised from this environment. The in-browser self-test must be run from the DNA page to confirm the full pass.

## Deploy

Use the Deploy page to sign in with a fine-grained GitHub token, push this app to the
repository, and publish it to GitHub Pages. The token stays in memory and is never saved.
