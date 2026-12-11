# EvakuAksi HTTP API Contract v0.1

Status: Proposed baseline from Notion.
Canonical after review and Git commit.

## Endpoints

| Method | Path | Response | Priority |
|---|---|---|---|
| GET | /api/health | { ok: boolean } | P0 |
| GET | /api/hazards/location?lat=&lng= | Envelope<HazardContext> | P0 |
| GET | /api/volcanoes | Envelope<VolcanoSummary[]> | P0 |
| GET | /api/volcanoes/:code/activity | Envelope<OfficialDisasterReport> | P0 |
| GET | /api/earthquakes | Envelope<HistoricalEvent[]> | P1 |
| GET | /api/ground-movements | Envelope<HistoricalEvent[]> | P1 |

## Upstream mapping (pending live validation)

Base: https://vsi.esdm.go.id/data

- Authentication: POST /api/login/stakeholder
- Location: /api/public/geohazard/my-location
- Volcano list: /api/v2/volcano/list
- Volcano activity: /api/v2/volcano/var/:code
- Earthquake: /api/v2/earthquake-tsunami/latest
- Ground movement: /api/v2/ground-movement/latest

## HTTP semantics

- 200: Valid fresh or stale response
- 400: Invalid input
- 404: Genuinely unknown resource
- 429: Local quota exceeded
- 503: Upstream unavailable without usable cache
- 500: Unexpected internal error

All endpoints except health return Envelope<T>.
Unavailable responses contain null data and source.

## Validation

- Latitude: finite number between -90 and 90
- Longitude: finite number between -180 and 180
- Volcano code: verified official code
- Dates: ISO 8601 UTC
- Missing official data: null or unknown
- Never interpret unknown as safe

## Authentication and quota

Provisional limits from Notion, pending live verification:

- Server-only app_id and secret_key
- Single-flight token acquisition and renewal
- Successful login limit: one per hour
- Protected API quota: at most 60/min and 5000/day
- Respect Retry-After and bounded backoff
- No repeated login on HTTP 401
- No continuous polling

## Cache

Proposed TTL:

- Location: 300 seconds
- Volcano activity: 300 seconds
- Volcano list: 3600 seconds
- Historical feeds: 900 seconds

Use exact validated coordinates, never rounded coordinates.
Coalesce duplicate requests.
Fresh represents cache age, not current hazard safety.
Preserve source and retrieval timestamps.
Stale responses must be clearly labeled.

## Adaptive revision

SHA-256 canonical tuple:
(volcano code, exact official status, exact recommendation)

A changed retrieval timestamp alone is not a revision.
Null recommendations cannot establish a valid comparison.
Only fresh changed reports may trigger hazard-specific review.
Never infer or generate official recommendations.

## Privacy and deployment

- Same-origin HTTPS
- No backend personal profiles or family contacts
- Coordinates sent only after explicit user action
- No precise coordinates or credentials in logs
- Production never substitutes synthetic fixtures
- No official hazard reinterpretation or prediction

## Source

Notion: Technical Contracts v0.1
https://app.notion.com/p/4336a2b0c93081d48f7fc5f33f6a8de3

Actual upstream response schemas must be validated separately.
