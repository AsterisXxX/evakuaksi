# Infrastructure baseline

Date: 2026-12-11

## Host

- Windows host: ImajiwaLab-01
- Dedicated WSL distribution: EVAKUAKSI
- OS: Ubuntu 24.04 LTS
- Node.js: 22.24.0
- npm: 10.9.9

## Runtime

Native Node.js with systemd.
Nginx reverse proxy.
Dedicated Cloudflare Tunnel.
SQLite cache.

Additional Docker daemon deferred because WSL distributions
share network resources with existing workloads.

## Port allocation

- 3200: Production API, loopback only
- 3201: Development API, loopback only
- 5183: Vite, loopback only
- 8280: Nginx gateway, loopback only

Ports verified available during initial preflight.
Recheck before binding.

## Boundaries

No global WSL configuration changes.
No changes to DAYATHREE or NexusMed services.
Runtime data and secrets stored outside Git repository.
Production HTTPS deployment remains pending.
