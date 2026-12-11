# EvakuAksi — Backend Integration Guide

Owner: P01 Backend & DevOps
Status: Backend MVP frozen for integration
Verified: 2026-12-11
Source baseline: e366f73
Production backend build: 00c1c01

## 1. Production endpoints

Main application:
https://evakuaksi.my.id

Direct API hostname:
https://api.evakuaksi.my.id

Frontend production must use relative /api URLs.
Cross-origin browser access is not guaranteed.

## 2. Available routes

GET /api/health
GET /api/volcanoes
GET /api/hazards/location?lat=...&lng=...
GET /api/volcanoes/:code/activity

The health endpoint reports service liveness.
It does not guarantee upstream availability.

Dedicated historical earthquake and ground
movement routes are not implemented.

## 3. Shared contracts

Canonical source:

    packages/contracts/index.ts

Do not modify shared contracts unilaterally.

Expected SHA-256:

    b936c4a9f400e2d2c04926e9461332d73ce471356e36ba61e42f40f121b46cf9

## 4. Response handling

Fresh and stale envelopes return HTTP 200.

Unavailable envelopes may return:

- 400 INVALID_INPUT
- 404 NOT_FOUND
- 429 RATE_LIMITED
- 503 UPSTREAM_UNAVAILABLE
- 500 INTERNAL_ERROR

Handle transport errors, timeouts and non-JSON
gateway responses separately.

Respect Retry-After when available.

Do not classify unavailable or unknown hazard
information as safe.

Freshness refers to cache age, not a guarantee
of current physical safety.

Do not generate new hazard-specific advice
from stale or unavailable official information.

## 5. Local development

Use Node.js 22 and npm 10.

The backend source is available in:

    feat/backend-magma

Install workspace dependencies:

    npm ci

Start the local fixture backend using Bash:

    NODE_ENV=development \
    MAGMA_MODE=fixture \
    FIXTURE_REVISION=v1 \
    HOST=127.0.0.1 \
    PORT=3201 \
    npm run dev --workspace=@evakuaksi/backend

Frontend Vite development settings:

    host: 127.0.0.1
    port: 5183
    strictPort: true
    /api proxy: http://127.0.0.1:3201

Fixture responses are synthetic.

Use FIXTURE_REVISION=v2 to exercise the
recommendation revision workflow.

Do not present fixture information as live
official disaster information.

## 6. Integration responsibilities

P01:
Backend API, official data normalization,
caching, quota protection and deployment.

P02:
Location input, hazard dashboard,
map presentation and official information UI.

P03:
Deterministic preparedness rule engine,
checklist generation and revision handling.

P04:
Application shell, browser-local persistence,
offline emergency card and simulator.

P03 owns preparedness plan mutation logic.
Coordinate shared frontend changes before merge.

## 7. Privacy requirements

Request location only after explicit user action
and provide manual location input.

Explain that coordinates are transmitted
through Cloudflare and MAGMA.

Do not transmit family profiles, emergency
contacts or personal preparedness plans
to the backend.

Do not implement background GPS tracking.

Do not persist exact location requests in
the service worker or backend database.

Location lookup cache is memory-only.

Cloudflare request processing and telemetry
remain a third-party privacy consideration.

## 8. Availability and offline behavior

The frontend service worker must not cache
live /api responses.

Offline emergency cards and saved plans
must remain distinguishable from live data.

Display official data provenance and retrieval
timestamps where relevant.

Never invent hazard classifications or claim
to predict disaster occurrence.

Official authorities remain the primary
source of emergency instructions.

## 9. Public API usage

Authentication is intentionally not required
for the hackathon MVP.

Shared quota and admission limits remain active.

Do not perform aggressive polling or
unapproved production load testing.

Use local fixtures for repetitive testing.

## 10. Verified backend baseline

- 219 automated regression tests passed.
- 8 infrastructure persistence gates passed.
- 12 offline credential rehearsal checks passed.
- 6 production HTTPS data requests succeeded.
- SQLite integrity passed.
- Production artifact integrity passed.
- Shared contract integrity passed.
- Both production hostnames available.

The latest production smoke test consumed
zero additional protected upstream quota.

## 11. Remaining integration gates

- Team frontend branch publication.
- Frontend development proxy: foundation configured.
- Integrated production frontend build.
- Static hosting configuration: foundation live.
- End-to-end browser acceptance.
- Offline PWA acceptance.
- Final privacy disclosure.
- Final release freeze and submission.

## 12. Known limitations

Actual production credential rotation has
not been exercised.

A new protected upstream retrieval was not
proven by the latest cached smoke test.

Windows startup depends on user logon.

Public endpoints can receive unauthorized
traffic despite quota and rate controls.

Frontend integration is not yet complete.

The backend is a preparedness information
service, not an emergency warning authority.

## Current integration readiness

See [Integration Readiness](integration-readiness.md) for current verification evidence, production status and outstanding release gates.
