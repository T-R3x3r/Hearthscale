#!/usr/bin/env bash
#
# Fetch the pinned llama.cpp release and install the sidecar into
# client/core/sidecar-bin/.
#
# The binary is ~11 MB compressed and is deliberately NOT committed — the root
# .gitignore excludes sidecar-bin/. Run this once after cloning, and again when
# LLAMA_VERSION moves.
#
# Two things about this sidecar are easy to get wrong later:
#
#   1. It is not one file. `llama-server` links its dylibs via @rpath with an
#      LC_RPATH of @loader_path, so every .dylib must sit in the SAME directory
#      as the executable. Copying just `llama-server` into a bundle produces a
#      binary that dies at launch with a dyld error.
#   2. Because of (1), packaging must sign each dylib as well as the executable
#      (docs/mvp/04-macos-client.md, branch 3).
#
# Upgrading: change LLAMA_VERSION, run with EXPECTED_SHA256=skip once, and paste
# the printed digest back in. Never leave it on `skip`.

set -euo pipefail

LLAMA_VERSION="b10107"
ASSET="llama-${LLAMA_VERSION}-bin-macos-arm64.tar.gz"
URL="https://github.com/ggml-org/llama.cpp/releases/download/${LLAMA_VERSION}/${ASSET}"
EXPECTED_SHA256="${EXPECTED_SHA256:-b9554ab4c9f6e91199f48387cb4ab27466fb1d724881f81463ef03f6370cfa32}"

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dest="${script_dir}/../sidecar-bin"

if [[ "$(uname -sm)" != "Darwin arm64" ]]; then
  echo "error: this fetches the Apple Silicon (Metal) build; this machine is $(uname -sm)" >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "${work}"' EXIT

echo "Fetching llama.cpp ${LLAMA_VERSION}…"
curl -fL --progress-bar -o "${work}/${ASSET}" "${URL}"

actual="$(shasum -a 256 "${work}/${ASSET}" | awk '{print $1}')"
if [[ "${EXPECTED_SHA256}" == "skip" ]]; then
  echo "sha256 of ${ASSET}: ${actual}"
  echo "Paste that into EXPECTED_SHA256 in this script before committing."
elif [[ "${actual}" != "${EXPECTED_SHA256}" ]]; then
  echo "error: checksum mismatch for ${ASSET}" >&2
  echo "  expected ${EXPECTED_SHA256}" >&2
  echo "  actual   ${actual}" >&2
  exit 1
fi

tar xzf "${work}/${ASSET}" -C "${work}"
extracted="${work}/llama-${LLAMA_VERSION}"

if [[ ! -x "${extracted}/llama-server" ]]; then
  echo "error: the release layout changed — no llama-server in ${extracted}" >&2
  exit 1
fi

rm -rf "${dest}"
mkdir -p "${dest}"
cp "${extracted}/llama-server" "${dest}/"
# Everything it dlopens or links, per the @loader_path note above.
cp "${extracted}"/*.dylib "${dest}/"
cp "${extracted}/LICENSE" "${dest}/LICENSE.llama.cpp" 2>/dev/null || true

# Prove it actually runs here rather than discovering a dyld error at the
# first inference request.
if ! "${dest}/llama-server" --version >/dev/null 2>&1; then
  echo "error: the installed sidecar does not run — check the dylibs alongside it" >&2
  exit 1
fi

echo
echo "Installed $("${dest}/llama-server" --version 2>&1 | head -n 1) to ${dest}"
echo "Point the daemon at it with:"
echo "  hearthd run --engine-binary ${dest}/llama-server"
