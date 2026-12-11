#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")/../.."

echo "=== EVAKUAKSI WORKSPACE VERIFICATION ==="

echo "--- TOOLCHAIN ---"

node --version
npm --version

node -e '
if (process.versions.node.split(".")[0] !== "22") {
  process.exit(1)
}
'

echo "--- SHARED CONTRACT ---"

echo "b936c4a9f400e2d2c04926e9461332d73ce471356e36ba61e42f40f121b46cf9  packages/contracts/index.ts" |
    sha256sum -c

echo "--- CLEAN DEPENDENCY INSTALLATION ---"

npm ci

echo "--- WORKSPACE TYPECHECK ---"

npm run typecheck

echo "--- FRONTEND LINT ---"

npm run lint --workspace=@evakuaksi/frontend

echo "--- PRODUCTION BUILD ---"

npm run build

echo "--- SERVICE WORKER SYNTAX ---"

node --check frontend/dist/sw.js

echo "--- AUTOMATED REGRESSION ---"

npm test

echo "--- ARTIFACT INVENTORY ---"

test -f frontend/dist/index.html
test -f frontend/dist/sw.js
test -f frontend/dist/manifest.webmanifest
test -f backend/dist/server.js

echo "--- PRODUCTION DEPENDENCY AUDIT ---"

npm audit --omit=dev --audit-level=high

echo "--- CONTRACT POST-BUILD INTEGRITY ---"

echo "b936c4a9f400e2d2c04926e9461332d73ce471356e36ba61e42f40f121b46cf9  packages/contracts/index.ts" |
    sha256sum -c

echo "WORKSPACE_VERIFICATION=PASS"
