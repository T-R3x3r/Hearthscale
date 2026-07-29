#!/usr/bin/env bash
# Sign Hearth.app inside-out.
#
# Why this exists rather than letting Tauri do it: the bundler builds its list
# of things to sign from frameworks and `externalBin` sidecars only. Our engine
# is a bundle *resource* — `llama-server` needs its 35 dylibs beside it, which
# `externalBin` cannot express — and `copy_resources` output never reaches that
# list. Set a signing identity in tauri.conf.json and you get an app whose
# outer signature is valid and whose engine is unsigned: broken, but broken in
# a way that looks finished.
#
# Two rules, both learned the hard way (docs/mvp/04-macos-client.md branch 3):
#
#   - 37 Mach-O files need signing, not one. Deepest first, bundle last.
#     `--deep` is deprecated and does not reliably reach binaries in
#     Resources/, so we walk them ourselves.
#   - Hardened runtime is mandatory for notarization and turns on Library
#     Validation, which requires every loaded dylib to share the main
#     executable's Team ID. That is exactly why all 37 get the same identity.
#
# Usage:
#   ./sign-app.sh --identity "Developer ID Application: Name (TEAMID)" Hearth.app
#   ./sign-app.sh --adhoc Hearth.app      # structure check, no certificate
set -euo pipefail

IDENTITY="${APPLE_SIGNING_IDENTITY:-}"
ADHOC=0
RELAX_SIDECAR=0
APP=""

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENTITLEMENTS="$HERE/../entitlements/hearth.entitlements"
SIDECAR_ENTITLEMENTS="$HERE/../entitlements/llama-server.entitlements"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --identity) IDENTITY="$2"; shift 2 ;;
    --adhoc) ADHOC=1; IDENTITY="-"; shift ;;
    # Only if same-team signing turns out not to satisfy Library Validation.
    --relax-sidecar) RELAX_SIDECAR=1; shift ;;
    -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
    -*) echo "unknown flag: $1" >&2; exit 2 ;;
    *) APP="$1"; shift ;;
  esac
done

if [[ -z "$APP" || ! -d "$APP" ]]; then
  echo "usage: $0 [--identity ID | --adhoc] [--relax-sidecar] path/to/Hearth.app" >&2
  exit 2
fi
if [[ -z "$IDENTITY" ]]; then
  echo "no signing identity. Pass --identity, set APPLE_SIGNING_IDENTITY, or" >&2
  echo "use --adhoc to check the bundle's structure without a certificate." >&2
  echo >&2
  echo "Available:" >&2
  security find-identity -v -p codesigning >&2
  exit 2
fi

# Hardened runtime is required for notarization. Under an ad-hoc signature it
# also guarantees the engine will not start — no Team ID means Library
# Validation rejects every dylib — so the certificate-free path deliberately
# signs without it. That path checks structure and ordering, not runtime.
OPTS=(--force --sign "$IDENTITY")
if [[ $ADHOC -eq 1 ]]; then
  OPTS+=(--timestamp=none)
  echo "ad-hoc: no hardened runtime, no Team ID. Structure check only —"
  echo "this bundle is not distributable and Gatekeeper will refuse it."
else
  OPTS+=(--options runtime --timestamp)
fi

# Extended attributes (quarantine flags, Finder metadata) make codesign fail
# with a resource-fork error that names no useful cause.
xattr -cr "$APP"

MAIN_EXEC="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP/Contents/Info.plist")"

# Everything Mach-O inside the bundle, except the main executable — that one is
# signed as part of the bundle itself, and signing it separately first would
# just be overwritten.
#
# Asking `file` one path at a time is slower than batching, but a universal
# binary answers on several lines and a batched run gives no reliable way to
# tell which path each belongs to. 37 files; the difference is not worth a bug.
MACHO=()
while IFS= read -r -d '' f; do
  case "$(file -b "$f" 2>/dev/null)" in
    Mach-O*) MACHO+=("$f") ;;
  esac
done < <(find "$APP" -type f ! -path "*/Contents/MacOS/$MAIN_EXEC" -print0)

if [[ ${#MACHO[@]} -eq 0 ]]; then
  echo "no nested Mach-O files found in $APP." >&2
  echo "The engine is missing from the bundle — see SHORTCUTS.md §8.22, where" >&2
  echo "exactly this went unnoticed for an afternoon. Run" >&2
  echo "client/core/scripts/fetch-llama-server.sh and rebuild." >&2
  exit 1
fi

# Deepest path first: a nested binary must be signed before whatever contains
# it, or sealing the container invalidates the signature you just made.
ORDERED=()
while IFS= read -r f; do
  ORDERED+=("$f")
done < <(printf '%s\n' "${MACHO[@]}" | awk -F/ '{print NF"\t"$0}' | sort -rn | cut -f2-)

echo "signing ${#ORDERED[@]} nested Mach-O files as: $IDENTITY"
for f in "${ORDERED[@]}"; do
  if [[ $RELAX_SIDECAR -eq 1 && "$(basename "$f")" == "llama-server" ]]; then
    echo "  $(basename "$f")  [library validation disabled]"
    codesign "${OPTS[@]}" --entitlements "$SIDECAR_ENTITLEMENTS" "$f"
  else
    codesign "${OPTS[@]}" "$f"
  fi
done

echo "signing the bundle"
codesign "${OPTS[@]}" --entitlements "$ENTITLEMENTS" "$APP"

echo
echo "verifying"
codesign --verify --deep --strict --verbose=2 "$APP"
codesign --display --entitlements - --verbose=2 "$APP" 2>&1 | sed 's/^/  /'

# The check that actually settles the open question. A signature that verifies
# on disk says nothing about whether the engine still runs under Library
# Validation — that failure only appears at launch, and would otherwise be
# found by a user whose app never comes online.
ENGINE="$APP/Contents/Resources/sidecar-bin/llama-server"
if [[ $ADHOC -eq 0 && -x "$ENGINE" ]]; then
  echo
  echo "starting the signed engine (Library Validation check)"
  if out=$("$ENGINE" --version 2>&1); then
    echo "  engine runs: $(printf '%s' "$out" | head -1)"
  else
    echo "  THE ENGINE DOES NOT START UNDER ITS OWN SIGNATURE:" >&2
    printf '%s\n' "$out" | sed 's/^/    /' >&2
    echo >&2
    echo "  If this is 'Library not loaded: @rpath/...', same-team signing did" >&2
    echo "  not satisfy Library Validation. Re-run with --relax-sidecar, and" >&2
    echo "  record it — it is a documented weakening, not a free fix." >&2
    exit 1
  fi
fi

echo
echo "signed: $APP"
