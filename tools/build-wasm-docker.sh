#!/usr/bin/env bash
set -euo pipefail

for cmd in docker zip; do
    if ! command -v "${cmd}" >/dev/null 2>&1; then
        echo "Error: '${cmd}' is required but not installed or not in PATH." >&2
        exit 1
    fi
done

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UPSTREAM_URL="https://github.com/wszqkzqk/PvZ-Portable.git"
UPSTREAM_COMMIT="2493154028b8542a58bc2caed14fda83b1b7c57e"
CACHE_DIR="${ROOT_DIR}/.build-cache"
UPSTREAM_DIR="${CACHE_DIR}/PvZ-Portable"
EMSDK_IMAGE="${EMSDK_IMAGE:-emscripten/emsdk:latest}"
OUT_ZIP="${ROOT_DIR}/vendor/pvz-garden.zip"
OUT_SHA="${ROOT_DIR}/vendor/pvz-garden.sha256"

mkdir -p "${CACHE_DIR}"

if [ -d "${UPSTREAM_DIR}/.git" ]; then
    CURRENT_COMMIT="$(git -C "${UPSTREAM_DIR}" rev-parse HEAD 2>/dev/null || true)"
    if [ "${CURRENT_COMMIT}" != "${UPSTREAM_COMMIT}" ]; then
        git -C "${UPSTREAM_DIR}" fetch --depth 1 origin "${UPSTREAM_COMMIT}"
        git -C "${UPSTREAM_DIR}" checkout --detach FETCH_HEAD
    fi
    git -C "${UPSTREAM_DIR}" reset --hard "${UPSTREAM_COMMIT}"
    git -C "${UPSTREAM_DIR}" clean -fd --exclude=build-wasm
else
    rm -rf "${UPSTREAM_DIR}"
    git init "${UPSTREAM_DIR}"
    git -C "${UPSTREAM_DIR}" remote add origin "${UPSTREAM_URL}"
    git -C "${UPSTREAM_DIR}" fetch --depth 1 origin "${UPSTREAM_COMMIT}"
    git -C "${UPSTREAM_DIR}" checkout --detach FETCH_HEAD
fi

docker run --rm \
    -e PYTHONDONTWRITEBYTECODE=1 \
    -v "${ROOT_DIR}:/work" \
    -w /work/.build-cache/PvZ-Portable \
    "${EMSDK_IMAGE}" \
    bash -lc '
        set -euo pipefail
        if ! command -v ninja >/dev/null 2>&1; then
            apt-get update -qq
            DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ninja-build
        fi
        command -v cmake >/dev/null
        command -v ninja >/dev/null
        python3 -c '\''import py_compile; py_compile.compile("/work/scripts/patch_garden_engine.py", cfile="/tmp/patch_garden_engine.pyc", doraise=True)'\''
        python3 /work/scripts/patch_garden_engine.py /work/.build-cache/PvZ-Portable
        bash wasm/build-wasm.sh --deps
    '

BUILD_WASM_DIR="${UPSTREAM_DIR}/build-wasm"
test -f "${BUILD_WASM_DIR}/pvz-portable.js"
test -f "${BUILD_WASM_DIR}/pvz-portable.wasm"

rm -f "${OUT_ZIP}"
(cd "${BUILD_WASM_DIR}" && zip -X "${OUT_ZIP}" pvz-portable.js pvz-portable.wasm)

if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "${OUT_ZIP}" | awk '{print $1}' > "${OUT_SHA}"
else
    shasum -a 256 "${OUT_ZIP}" | awk '{print $1}' > "${OUT_SHA}"
fi

echo "Built ${OUT_ZIP}"
echo "SHA-256: $(cat "${OUT_SHA}")"
