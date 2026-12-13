# Final acceptance — 13 Desember 2026

Application baseline: `e2c90e81fc4f8f4b0a815a62615e45e1a8afa361`; tree `c6132fead889eb2322b9a62ab5f01758556197fb`. Active release `e2c90e8`, rollback `cacc23a`, JS `index-Ko8StGN7.js`, CSS `index-Bhrplw3D.css`, PWA cache `185b428bc4ad04b4`.

| Evidence | Result | Scope |
|---|---|---|
| Frontend regression | 196/196 | Exact Dashboard candidate build, operator terminal output |
| Remote CI #12 | 1/1 job, 11/11 steps success | Exact commit, independently retrieved GitHub Actions |
| Backend regression | 219/219 | Earlier accepted baseline, backend unchanged |
| Publisher and Nginx regression | 13/13 and 15/15 | Earlier accepted baseline, implementation unchanged |
| Native Leaflet manual QA | 43/43 | Earlier remediation candidate and production |
| P01–P04 integrated production QA | 23/23 | cacc23a, operator-reported |
| Dashboard fixture browser QA | 14/14 | Final candidate, operator-reported |
| Dashboard production QA | 10/10 | Final release, operator-reported |
| Local and public artifact parity | 7/7 each | Final deployment |
| Public SPA HTTP routes | 7/7 | Final deployment, not by itself functional QA |
| Cache policy | 6/6 | Final deployment |
| Shared assets | 14/14 | Final deployment inventory |
| Health endpoints | 3/3 | Final deployment |
| Source/artifact secret scans | 0 findings | Final staged source and build artifacts |

CI: https://github.com/AsterisXxX/evakuaksi/actions/runs/49095224494 (job 151020578351).

Production smoke verifies final JS and worker, one authorized MAGMA lookup reflected in dashboard, freshness/source/timestamp, saved checklist, family plan and card summaries, offline reload, deletion, and no uncaught application exception. Integrated QA verifies family plan CRUD, interoperability, emergency card, scenarios, offline and privacy.

Native Leaflet replacement removed two Hippocratic-2.1 dependency records (`react-leaflet`, `@react-leaflet/core`) without adding or upgrading packages. P04 and Dashboard did not modify manifests or lockfile.

No combined local regression log for all 443 expected cases on exact final commit has been provided; do not present 443/443 as an independently verified local run. Manual checks are operator reports, not independent browser automation. Physical-device coverage and formal safety certification are not established. Final application history, source, artifact scan summaries and fresh audit outputs are attached in `docs/evidence/`. Git reported 27 reachable commits; Gitleaks reported 26 scanned commits. Both npm audit reports returned zero reported vulnerabilities.
