# EvakuAksi — MAGMA Credential Recovery Runbook

Owner: P01 Backend & DevOps
Checkpoint: CP-07
Production baseline: 00c1c01
Status: Offline rotation mechanism verified

## 1. Normal operating policy

Reuse the existing credential while locally valid
and not rejected by the official upstream.

Do not perform periodic or automatic login.

Never expose credentials in frontend code,
Git history, application logs, or screenshots.

## 2. Credential storage

Private runtime directory:

    ~/runtime/evakuaksi/secrets/

Relevant files:

- magma.env
- magma-token.json
- magma-login.lock

Credential files must be owned by the runtime
user and have permissions 0600.

The directory must have permissions 0700.

## 3. Expiry interpretation

The expired_at date is interpreted as the end
of the indicated UTC calendar day.

Upstream 401/403 rejection takes precedence
over local expiry calculations.

Local validity does not prove that an upstream
credential remains authorized.

## 4. Authentication request policy

Respect official MAGMA authentication limits.

Do not automatically retry login requests.

Respect Retry-After when supplied.

A timeout or interrupted login has an uncertain
outcome and requires operator review.

A new login requires explicit authorization
and verification of subscription eligibility.

## 5. Rotation trigger

Consider credential rotation only when:

- The credential has expired.
- The official upstream rejects the credential.
- The provider explicitly requires replacement.

Investigate the cause before acquiring a
replacement credential.

## 6. Recovery procedure

1. Restrict external API traffic.
2. Review sanitized runtime diagnostics.
3. Check subscription and credential eligibility.
4. Review previous authentication attempts.
5. Obtain operator authorization.
6. Acquire a candidate credential separately.
7. Validate candidate schema, ownership,
   permissions, expiry and rejection status.
8. Stop tunnel, gateway and backend gracefully.
9. Acquire the dedicated runtime lock.
10. Preserve the existing credential securely.
11. Promote the validated candidate using an
    atomic rename on the same filesystem.
12. Synchronize the replacement file and
    containing directory.
13. Preserve SQLite quota and rejection history.
14. Release the runtime lock.
15. Start backend, gateway and tunnel.
16. Verify local and external health.
17. Perform a controlled official-data check.
18. Restore authorized external access.

Candidate acquisition and production activation
require a separately reviewed operator command
sequence. They are not automated by this runbook.

## 7. Abort conditions

Abort credential activation if:

- Candidate validation fails.
- Candidate fingerprint is already rejected.
- Authentication limits prohibit another login.
- Credential eligibility is uncertain.
- Runtime integrity cannot be verified.
- A security quarantine marker exists.
- Credential persistence fails.

Never restore a previously rejected credential
as an availability workaround.

## 8. Security state preservation

Never delete or reset the following to bypass
authentication or request restrictions:

- magma-login.lock
- magma.sqlite
- rejected_magma_tokens registry
- upstream_cooldown state
- security-quarantine.lock

Security quarantine requires investigation
and explicit operator-controlled recovery.

## 9. Verified evidence

Offline rehearsal verified:

- Original credential validation.
- Invalid candidate rejection.
- Original credential preservation.
- Candidate validation.
- Durable old-token rejection.
- Rejected-token reuse prevention.
- Same-filesystem atomic replacement.
- Credential permissions preservation.
- Old runtime remains blocked.
- Restarted provider accepts new credential.
- Rejection history preservation.
- SQLite integrity.

Real MAGMA requests: 0.
Real login requests: 0.
Production credential modified: no.
Production database modified: no.

## 10. Known limitations

The existing magma-login.mjs script is intended
for initial credential acquisition and does not
implement complete production rotation.

Offline rehearsal does not prove issuance of a
replacement credential by MAGMA.

Actual production rotation has not been tested.

Crash consistency under simultaneous database
and filesystem failures is not guaranteed.

The hackathon MVP uses operator-controlled
credential recovery rather than automatic
credential rotation.
