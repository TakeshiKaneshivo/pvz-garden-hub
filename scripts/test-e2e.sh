#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

MODE="fast"
MODE_SET=0
NO_BUILD=0
WORKERS="4"
USE_UNITTEST=0
EXTRA_ARGS=()

usage() {
  cat <<'EOF'
Usage: scripts/test-e2e.sh [fast|full] [OPTIONS] [-- EXTRA_ARGS...]

Run PvZ Garden Hub Playwright E2E tests.

Modes:
  fast              Run PvzHubFastE2ETests via pytest (default, zero WASM)
  full              Run all tests in tests/test_hub.py in parallel via pytest-xdist

Options:
  --no-build        Skip web and server rebuilds (still builds server if server/dist/index.js is missing)
  -n, --workers N   Parallel worker count for full mode (default: 4)
  --webkit          Enable WebKit mobile viewport test (exports PVZ_RUN_WEBKIT=1)
  --unittest        Run via python3 -m unittest instead of pytest
  -h, --help        Show this help message and exit

Any unrecognized flags, extra -k filters, or arguments after -- are passed
through to pytest or unittest.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help)
      usage
      exit 0
      ;;
    --no-build)
      NO_BUILD=1
      shift
      ;;
    -n|--workers)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "Error: $1 requires a value" >&2
        exit 2
      fi
      WORKERS="$2"
      shift 2
      ;;
    --workers=*)
      WORKERS="${1#--workers=}"
      if [[ -z "$WORKERS" ]]; then
        echo "Error: --workers requires a value" >&2
        exit 2
      fi
      shift
      ;;
    -n*)
      WORKERS="${1#-n}"
      if [[ -z "$WORKERS" ]]; then
        echo "Error: -n requires a value" >&2
        exit 2
      fi
      shift
      ;;
    --webkit)
      export PVZ_RUN_WEBKIT=1
      shift
      ;;
    --unittest)
      USE_UNITTEST=1
      shift
      ;;
    --)
      shift
      EXTRA_ARGS+=("$@")
      break
      ;;
    -k)
      if [[ $# -ge 2 ]]; then
        EXTRA_ARGS+=("$1" "$2")
        shift 2
      else
        EXTRA_ARGS+=("$1")
        shift
      fi
      ;;
    fast|full)
      if [[ "$MODE_SET" -eq 0 ]]; then
        MODE="$1"
        MODE_SET=1
      else
        EXTRA_ARGS+=("$1")
      fi
      shift
      ;;
    *)
      EXTRA_ARGS+=("$1")
      shift
      ;;
  esac
done

if ! command -v uv >/dev/null 2>&1; then
  echo "Error: 'uv' is required to run E2E tests (https://docs.astral.sh/uv/)." >&2
  exit 1
fi

START_TS="$(python3 -c 'import time; print(f"{time.monotonic():.6f}")' 2>/dev/null || echo "$SECONDS")"
print_elapsed() {
  local end_ts elapsed
  if [[ "$START_TS" == *.* ]]; then
    end_ts="$(python3 -c 'import time; print(f"{time.monotonic():.6f}")' 2>/dev/null || true)"
    if [[ -n "$end_ts" ]]; then
      elapsed="$(python3 -c "print(f'{float(${end_ts}) - float(${START_TS}):.2f}')")"
    else
      elapsed="$SECONDS"
    fi
  else
    elapsed="$SECONDS"
  fi
  echo "Elapsed: ${elapsed}s"
}
trap print_elapsed EXIT

if [[ "$NO_BUILD" -eq 0 ]]; then
  (cd "$ROOT/server" && npm run build)
  (cd "$ROOT/web" && npm run build)
elif [[ ! -f "$ROOT/server/dist/index.js" ]]; then
  (cd "$ROOT/server" && npm run build)
fi

cd "$ROOT"

if [[ "$USE_UNITTEST" -eq 1 ]]; then
  if [[ "$MODE" == "fast" ]]; then
    uv run --with playwright python3 -m unittest tests.test_hub.PvzHubFastE2ETests ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}
  else
    uv run --with playwright python3 -m unittest tests/test_hub.py ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}
  fi
else
  if [[ "$MODE" == "fast" ]]; then
    uv run --with playwright --with pytest pytest -p no:cacheprovider tests/test_hub.py::PvzHubFastE2ETests ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}
  else
    uv run --with playwright --with pytest --with pytest-xdist pytest -p no:cacheprovider -n "$WORKERS" tests/test_hub.py ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}
  fi
fi
