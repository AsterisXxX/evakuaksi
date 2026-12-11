#!/usr/bin/env bash

set -euo pipefail

umask 077

if [[ "${WSL_DISTRO_NAME:-}" != "EVAKUAKSI" ]]; then
    echo "INVALID_WSL_DISTRO" >&2
    exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

DATA_DIR="$HOME/runtime/evakuaksi/data"

test -d "$DATA_DIR"

test "$(stat -c '%a' "$DATA_DIR")" = "700"

test -f "$DATA_DIR/magma.sqlite"

test -f "$ROOT/backend/dist/server.js"

export NODE_ENV=development
export HOST=127.0.0.1
export PORT=3201
export MAGMA_MODE=live

unset NODE_OPTIONS
unset NODE_PATH

echo "Starting managed EvakuAksi live backend"

exec flock \
    --exclusive \
    --nonblock \
    --no-fork \
    "$DATA_DIR/live-runtime.lock" \
    "$(command -v node)" \
    "$ROOT/backend/dist/server.js"
