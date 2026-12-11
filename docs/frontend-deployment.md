# EvakuAksi Frontend Deployment Runbook

## 1. Release status

Foundation preview: LIVE.
This is not the final integrated application.

Frontend source: d06d53b
Backend source baseline: 4af84e6
PWA cache version: bf8fff02066f7bac

Public frontend: https://evakuaksi.my.id
Public API: https://api.evakuaksi.my.id

## 2. Runtime architecture

Cloudflare Tunnel forwards both public hostnames
to the dedicated Nginx gateway.

Nginx: 127.0.0.1:8280
Express backend: 127.0.0.1:3200
Tunnel metrics: 127.0.0.1:20261

Static frontend and relative /api requests share
the existing gateway.

No Vite server is exposed to production.

## 3. Filesystem inventory

Runtime root:
    /home/evakuaksi/runtime/evakuaksi

Active frontend:
    web/current -> releases/d06d53b

Versioned release:
    web/releases/d06d53b

Active Nginx configuration:
    nginx/evakuaksi.conf

Original configuration backup:
    nginx/evakuaksi.baseline.conf

Systemd override:
    /etc/systemd/system/evakuaksi-nginx.service.d/50-runtime-config.conf

Repository configuration snapshots:
    infra/nginx/evakuaksi.runtime.conf
    infra/systemd/evakuaksi-nginx.service.d/50-runtime-config.conf

These snapshots contain deployment configuration,
not production credentials.

## 4. Build and verification

Build from a reviewed, clean source commit.

    npm ci
    npm run verify --workspace=@evakuaksi/frontend
    npm audit
    npm audit --omit=dev

Do not inherit live MAGMA credentials into fixture tests.

Validate generated service worker syntax:

    node --check frontend/dist/sw.js

Verify all precache entries exist in the build artifact.

Reject unexpected files, secrets, databases, source maps
and symbolic links in release artifacts.

Record source commit, file inventory and SHA-256 checksums.

## 5. Release staging

Stage the verified dist directory under a new release ID.

Do not overwrite an existing release.

Runtime owner: evakuaksi
Directory permission: 700
File permission: 600

Compare staged contents against the build artifact
before activation.

Nginx reads these files as the same dedicated user.

## 6. Activation policy

The current deployment uses an atomic symlink switch.

Before switching:
- Verify release checksums.
- Record the currently active release.
- Verify backend and gateway health.
- Verify service worker and asset compatibility.
- Preserve rollback targets.

A normal static release switch does not require a
backend restart or a new Cloudflare Tunnel.

Nginx restart is not normally required for a static
release switch when configuration remains unchanged.

Retain old hashed assets at their public URLs before
activating subsequent releases.

Retaining old release directories alone is insufficient
because the active root points only to web/current.

Cross-release asset retention must be implemented and
tested before the next production release.

## 7. Nginx configuration migration

The original Nginx service used a configuration inside
the frozen backend repository.

The active configuration was moved to the runtime
directory using a systemd drop-in override.

The original backend repository remains unchanged.

The first migration required a controlled Nginx restart.

Service dependency chain:

    Cloudflare Tunnel
        Requires + After Nginx
    Nginx
        Requires + After Express backend

Restarting Nginx may restart the tunnel.

Do not require an unchanged tunnel PID during such
maintenance. Require restored public connectivity.

Backend PID continuity remains a deployment gate.

## 8. Deployment incident and recovery

Initial activation:
- Nginx configuration syntax passed.
- systemd reported the service started.
- Immediate HTTP smoke test failed to connect.
- Automatic rollback restored the original configuration.
- Immediate rollback smoke also ran too early.

Subsequent recovery audit:
- All three services active.
- Backend PID unchanged.
- Both public API health endpoints returned HTTP 200.

Likely cause: startup readiness race.
The exact timing-related cause was not proven definitively.

Corrective actions:
- Isolated Nginx candidate test on loopback port 8281.
- Separate PID and runtime directories.
- Service dependency audit.
- Bounded HTTP readiness probes.
- Public HTTPS readiness verification.

Controlled activation retry R4 passed.

Do not use systemd active status as the sole readiness gate.

## 9. HTTP caching policy

HTML:
    Cache-Control: no-cache

Service worker:
    Cache-Control: no-cache, no-store, must-revalidate

Manifest:
    Cache-Control: no-cache

Hashed JS and CSS:
    Cache-Control: public, max-age=31536000, immutable

API:
    Cache-Control: no-store

Observed Cloudflare status:
- HTML: DYNAMIC
- Service worker: BYPASS
- Manifest: DYNAMIC
- JavaScript and CSS: HIT
- API health: DYNAMIC

These are observed responses, not proof of every edge
cache rule or every possible API response.

## 10. Verification evidence

- Backend regression: 219/219, last separate run.
- Frontend regression: 93/93.
- Combined evidence: 312 passing tests.
- Dependency audit: zero reported vulnerabilities.
- Backend dependency audit: 140 nodes, zero changes.
- Release artifact size: 356 KiB.
- Public artifact byte comparisons: 7/7.
- Public SPA HTTP routing: 7/7.
- Missing resource HTTP 404 checks: 3/3.
- Backend process continuity: PASS.
- Backend source integrity: PASS.
- Production HTTPS and API health: PASS.

Browser evidence:
- Secure context and service worker activation.
- Production cache bf8fff02066f7bac.
- Five precached shell assets.
- Mobile viewport emulation, 360 x 800.
- Offline emergency-card route shell.
- Offline notice rendering.
- No API responses in inspected Cache Storage.
- Offline health request rejected.
- Online connectivity restored with HTTP 200.

## 11. Rollback policy

For subsequent static releases:
- Restore the previously recorded current symlink.
- Verify local and public HTTP readiness.
- Verify static artifact identity and API health.
- Consider clients already controlled by newer workers.

For initial configuration migration:
- Remove only the migration-specific systemd override.
- Reload systemd.
- Restart the original Nginx service.
- Ensure the dependent tunnel is active.
- Verify both public API health endpoints.

Rollback restores server-side configuration and artifacts.
It does not automatically replace service workers already
installed on users' devices.

## 12. Remaining release gates

- Cross-release hashed asset retention: implemented and accepted.
- Clean-profile automatic worker registration.
- Physical-device installation and offline QA.
- Browser persistence and deletion acceptance.
- Integrated P02-P04 business features.
- Full browser user journey and route acceptance.
- Final security and privacy review.
- Final application release and submission.

The emergency card currently contains a placeholder.
Offline shell acceptance is not functional emergency-card QA.

API health does not establish live upstream MAGMA availability.
Do not perform unnecessary protected requests during deployment.

## Current integration readiness

See [Integration Readiness](integration-readiness.md) for current verification evidence, production status and outstanding release gates.
