# EvakuAksi Integration Readiness

Verification date: 2026-12-12 WIB
Owner: P01 Backend and DevOps

Status: Foundation readiness verified.
Final integrated application acceptance remains pending.

## 1. Reviewed baselines

- Backend MVP freeze: 4af84e6
- Production backend implementation: 00c1c01
- Frontend foundation: d06d53b
- Frontend deployment: 8ff0b58
- CI foundation: b893d5d
- Immutable asset deployment: 2f1cfc6

## 2. Production endpoints

Application:
https://evakuaksi.my.id

API:
https://api.evakuaksi.my.id

Frontend production uses relative /api URLs.

## 3. Verification evidence

Consolidated local regression:

- Backend: 219/219
- Frontend: 93/93
- Asset publisher: 13/13
- Exact Nginx candidate: 15/15
- Total: 340/340

Additional evidence:

- Frontend artifact parity: 7/7
- Public artifact parity: 7/7
- Local SPA HTTP routing: 7/7
- Missing asset rejection: 4/4
- Production dependency audit: zero reported vulnerabilities
- Atomic upgrade and rollback rehearsal: passed
- Production immutable asset routing: active
- All three production services enabled and active
- Database integrity: passed
- Security quarantine marker: absent

Local regression success does not establish remote CI success.

## 4. Frontend delivery

Active release: d06d53b
PWA cache version: bf8fff02066f7bac

Observed JavaScript and CSS transfer:

- Uncompressed: 326422 bytes
- Zstandard compressed: 106427 bytes
- Transfer reduction: approximately 67.4 percent

These measurements exclude API responses, maps,
external resources and future integrated features.

Hashed assets are retained in web/shared-assets.
Publish required assets before switching release pointers.

## 5. Integration responsibilities

P02:
feat/p02-hazard-information

P03:
feat/p03-preparedness-engine

P04:
feat/p04-family-offline

P01:
feat/integration-readiness

Feature branches originate from the published
frontend foundation.

Coordinate changes to shared files and dependencies.
Do not independently modify backend or canonical contracts.

P03 owns preparedness plan mutation logic.
P03 and P04 must coordinate personal-data updates.

Use local fixtures for repeated development testing.
Do not perform production load testing.

## 6. Development verification

From repository root:

    npm ci
    npm run verify --workspace=@evakuaksi/frontend

For consolidated workspace verification:

    bash scripts/qa/verify-workspace.sh

Deployment regression:

    python3 scripts/release/test_publish_assets.py
    python3 scripts/release/test_nginx_assets.py

Deployment tests require Python, Nginx and an available
isolated loopback port 8281.

Build before standalone frontend regression because
service worker tests consume generated artifacts.

## 7. Browser acceptance

Verified in Chrome Guest Profile:

- Secure context
- Active service worker and browser controller
- Five precached shell assets
- No API entries in inspected Cache Storage
- Offline status notice
- Offline API rejection
- Online recovery with HTTP 200

Outstanding:

- Complete visual acceptance of all seven application routes
- Offline emergency-card refresh in the latest guest session
- Physical-device installation
- Functional personal-data persistence and deletion
- Browser migration between distinct integrated releases

The emergency card remains a foundation placeholder.

## 8. Security and privacy boundaries

- Public API access is intentional for the MVP.
- Quota and admission controls remain active.
- API responses must not be cached by the service worker.
- Local Nginx access logging is disabled.
- Location lookup cache is memory-only.
- Family information remains in browser-local storage.
- Browser-local storage is not encrypted.
- Coordinates are transmitted through Cloudflare and MAGMA.
- Cloudflare telemetry and retention remain privacy considerations.
- Unknown or unavailable information must not imply safety.
- The application does not predict disaster occurrence.
- Official authorities remain the source of emergency instructions.

## 9. Operational limitations

- Windows automatic startup requires user logon.
- Host sleep, power loss and network failure can interrupt availability.
- Actual production credential rotation has not been exercised.
- Nominal token expiry: 2026-12-14 07:00 WIB.
- Nominal expiration does not establish upstream token validity.
- API health reports liveness, not MAGMA upstream availability.
- Production configuration rollback has not been exercised.
- Shared asset garbage collection is not implemented.

## 10. Final release gates

Before final hackathon submission:

- Publish and review P02-P04 feature branches.
- Integrate features with the frozen canonical contracts.
- Verify remote CI results.
- Perform functional browser and physical-device QA.
- Complete privacy disclosure and personal-data deletion.
- Perform controlled live MAGMA acceptance.
- Build, publish and activate the final reviewed release.
- Verify the final public deployment.
- Preserve Git history for submission.

Foundation readiness must not be represented as
completed application functionality.
