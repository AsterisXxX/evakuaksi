# EvakuAksi Frontend Foundation
## Development Handoff Guide

Status: Foundation ready for parallel feature development.
Backend baseline: 4af84e6
Foundation branch: feat/frontend-foundation
Production deployment of frontend: Foundation preview live.

## 1. Technology Stack

- React 19
- Vite 7
- TypeScript
- Tailwind CSS 4
- React Router 7
- Lucide React
- Vitest 5.1.2
- Native localStorage
- Native generated service worker
- npm workspaces
- Node.js 22.12+ within the Node 22 release line

Use the committed package-lock.json.
Do not independently upgrade shared dependencies.

## 2. Developer Setup

Run from repository root:

    npm ci
    npm run verify --workspace=@evakuaksi/frontend

The verify command performs:

1. TypeScript verification
2. ESLint verification
3. Production build
4. Service worker generation and syntax validation
5. Automated regression testing

Run build before standalone test execution because PWA
runtime tests consume the generated dist/sw.js file.

Ports 3201 and 3202 must be available for fixture tests.
Do not run fixture integration tests against production.

## 3. Development Environments

### Fixture mode (default development)

Terminal A:

    NODE_ENV=development \
    MAGMA_MODE=fixture \
    FIXTURE_REVISION=v1 \
    HOST=127.0.0.1 \
    PORT=3201 \
    npm run dev --workspace=@evakuaksi/backend

Terminal B:

    npm run dev:fixture --workspace=@evakuaksi/frontend

Frontend: http://127.0.0.1:5183
Backend: http://127.0.0.1:3201

Fixture data is synthetic.
Never present fixture output as official disaster information.

Stop the manually started fixture server before running
the complete frontend regression suite.

Use FIXTURE_REVISION=v2 to exercise the changed report
revision. Fixture timestamps may be expired.

### Local live mode

    npm run dev:local --workspace=@evakuaksi/frontend

Requires an authorized live backend on port 3200.
Do not start another live runtime independently.

### Remote live mode

    npm run dev:remote --workspace=@evakuaksi/frontend

Remote upstream:
https://api.evakuaksi.my.id

Remote live mode consumes the shared production backend.
Avoid polling, repeated requests, and load testing.
Coordinate live acceptance with P01.

### Production preview

    npm run build --workspace=@evakuaksi/frontend
    npm run preview --workspace=@evakuaksi/frontend

Preview: http://127.0.0.1:4183

Preview is intended for app-shell and offline testing.
It is not a live API integration environment.

## 4. Folder Ownership

P01:
- src/services/api/
- src/services/pwa/
- scripts/generate-sw.mjs
- Integration and deployment configuration

P02:
- src/features/dashboard/
- src/features/disasters/
- Location input and hazard information
- Official report rendering and map integration

P03:
- src/features/preparedness/
- Deterministic preparedness rule engine
- Checklist generation and revision review
- Preparedness plan mutation coordination

P04:
- src/features/family-plan/
- src/features/simulation/
- src/features/emergency-card/
- Offline emergency experience

Shared:
- src/components/ui/
- src/components/layout/
- src/services/storage/
- src/hooks/
- src/app/
- public/
- tests/

Coordinate changes to shared files before editing them.

## 5. Application Routes

/                Dashboard
/informasi       Hazard information
/persiapan       Preparedness checklist
/keluarga        Family plan
/simulasi        Decision simulation
/kartu-darurat   Emergency card
/tentang         About and disclaimer

The service worker navigation allowlist must be updated
if application routes are changed.

## 6. API Integration

Public module:

    frontend/src/services/api/index.ts

Use magmaClient rather than creating separate fetch clients.

Available operations:

    magmaClient.location({ lat, lng })
    magmaClient.volcanoes()
    magmaClient.activity(volcanoCode)

Canonical endpoints:

    GET /api/health
    GET /api/hazards/location?lat=...&lng=...
    GET /api/volcanoes
    GET /api/volcanoes/:code/activity

Use relative /api URLs.

The transport provides:
- Runtime envelope validation
- Payload validation
- Timeout handling
- HTTP status validation
- Retry-After preservation
- Request identity checks
- Network error classification

No automatic retries are performed.

## 7. Freshness and Safety Rules

Envelope states:
- fresh
- stale
- unavailable

Use getEffectiveFreshness() or normalizeFreshness()
when consuming previously retrieved information.

Fresh means within the cache validity period.
It does not mean that a location is safe.

Unknown coverage must never be interpreted as no hazard.

Unavailable or stale information must not generate new
hazard-specific recommendations.

Do not use report timestamps alone to trigger a revision.

Compare revision keys only when eligible official report
data is fresh and the required recommendation is available.

Never fabricate official recommendations, hazard levels,
publication timestamps, or evacuation instructions.

EvakuAksi supports preparedness and does not replace
instructions issued by disaster management authorities.

## 8. Location Privacy

Location access must be explicitly initiated by the user.

Support manual location input.

Do not implement background GPS tracking.

Disclose that submitted coordinates are transmitted through
the application gateway to the MAGMA-backed lookup service.

Do not persist raw location lookup responses.

Do not log precise user coordinates.

Only a location deliberately saved as part of a preparedness
plan may be persisted locally.

## 9. Local Persistence

Public module:

    frontend/src/services/storage/index.ts

Use:

    localStorageAdapter.getPlan()
    localStorageAdapter.savePlan(plan)
    localStorageAdapter.clearPersonalData()

Storage key:

    evakuaksi:preparedness-plan:v1

Canonical schema:

    PreparednessPlan
    schemaVersion: 1

The adapter validates and projects canonical fields.

Do not store raw MAGMA responses, authentication credentials,
or unrelated private properties in the preparedness plan.

Family information remains on the user's device.
The current localStorage implementation is not encrypted.

Handle LocalPersistenceError explicitly.
Do not claim a plan has been saved if persistence fails.

Coordinate plan updates between P03 and P04 to prevent
overwriting unrelated changes.

If additional personal-data keys are introduced, extend
the personal-data deletion workflow accordingly.

## 10. Offline Infrastructure

The service worker is generated during production build.

Precache is restricted to application shell and approved
static build assets.

API requests remain network-only and no-store.

External resources are not dynamically cached.

Offline access must not imply access to fresh official
disaster information.

The emergency card must use deliberately saved local data.

The current emergency card route is a placeholder.
Its operational content remains part of P04 implementation.

Do not introduce automatic caching of API responses.

## 11. Git Workflow

Create feature branches from the published foundation:

    feat/p02-hazard-information
    feat/p03-preparedness-engine
    feat/p04-family-offline

Keep commits scoped to assigned ownership.

Do not directly modify feat/backend-magma.

Do not directly push feature work to main.

Changes to backend, canonical contracts, shared dependencies,
or service worker policy require coordination with P01.

Before integration:

    npm run verify --workspace=@evakuaksi/frontend

## 12. Verification Evidence

Latest verified frontend regression:
- API regression: 58/58
- Real fixture HTTP integration: 8/8
- Local persistence: 17/17
- Service worker runtime: 10/10
- Total: 93/93

Latest verified backend regression:
- 219/219

Combined verified tests across latest respective runs: 312

Backend lockfile audit:
- 140 dependency nodes examined
- 0 resolution changes detected

Latest dependency audit:
- Full tree: 0 reported vulnerabilities
- Production tree: 0 reported vulnerabilities

Browser acceptance evidence:
- Desktop and mobile layout inspected
- Service worker activated
- Offline app shell demonstrated
- Hardened cache version detected
- Obsolete cache removed
- Offline API request failed as expected
- No API entries in inspected Cache Storage

## 13. Open Acceptance Items

- Complete all-route browser acceptance
- Clean-browser automatic service worker registration
- Actual browser persistence and deletion acceptance
- PNG and maskable icon compatibility
- Cross-device PWA installation acceptance
- Fixture/live response identity verification
- Integrated feature acceptance for P02-P04
- Fresh-clone verification on another developer environment
- Final integrated frontend deployment
- Final end-to-end application acceptance

The frontend foundation is not the completed application.
A healthy backend does not prove upstream data availability.

## Current integration readiness

See [Integration Readiness](integration-readiness.md) for current verification evidence, production status and outstanding release gates.
