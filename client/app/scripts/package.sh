#!/usr/bin/env bash
# Build, sign, notarize and staple a distributable Hearth.dmg.
#
# The whole point of this file is that `cargo tauri build` cannot do it. The
# bundler would sign the app without its engine (see sign-app.sh) and would
# then wrap that broken app in a DMG, so we build the app alone, sign it
# ourselves, and make the disk image afterwards.
#
# Notarization runs twice on purpose: once on the app, once on the finished
# DMG. Stapling only the DMG leaves an app that has to reach Apple over the
# network the first time someone opens it after copying it to /Applications —
# which is exactly the moment a demo is least likely to have good wifi. Two
# submissions, a few minutes each, buys a first launch that works offline.
#
# Credentials, either form:
#   NOTARY_KEY, NOTARY_KEY_ID, NOTARY_ISSUER_ID   App Store Connect API key
#   NOTARY_PROFILE                                a stored notarytool profile
#
# Usage:
#   ./package.sh --identity "Developer ID Application: Name (TEAMID)"
#   ./package.sh --adhoc --skip-notarize          # structure check, no Apple
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$HERE/.." && pwd)"
CLIENT_DIR="$(cd "$APP_DIR/.." && pwd)"

IDENTITY="${APPLE_SIGNING_IDENTITY:-}"
SIGN_ARGS=()
SKIP_NOTARIZE=0
SKIP_BUILD=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --identity) IDENTITY="$2"; SIGN_ARGS+=(--identity "$2"); shift 2 ;;
    --adhoc) SIGN_ARGS+=(--adhoc); IDENTITY="-"; shift ;;
    --relax-sidecar) SIGN_ARGS+=(--relax-sidecar); shift ;;
    --skip-notarize) SKIP_NOTARIZE=1; shift ;;
    --skip-build) SKIP_BUILD=1; shift ;;
    -h|--help) sed -n '2,25p' "$0"; exit 0 ;;
    *) echo "unknown flag: $1" >&2; exit 2 ;;
  esac
done

if [[ ${#SIGN_ARGS[@]} -eq 0 ]]; then
  if [[ -n "$IDENTITY" ]]; then
    SIGN_ARGS+=(--identity "$IDENTITY")
  else
    echo "no signing identity — pass --identity, set APPLE_SIGNING_IDENTITY," >&2
    echo "or use --adhoc --skip-notarize for a structure check." >&2
    exit 2
  fi
fi

read -r PRODUCT VERSION <<<"$(python3 -c '
import json, pathlib
c = json.loads(pathlib.Path("'"$APP_DIR"'/tauri.conf.json").read_text())
print(c["productName"], c["version"])
')"

BUNDLE_DIR="$CLIENT_DIR/target/release/bundle/macos"
APP="$BUNDLE_DIR/$PRODUCT.app"
DIST="$CLIENT_DIR/target/release/dist"
DMG="$DIST/$PRODUCT-$VERSION.dmg"

# The engine is not committed, and a bundle missing it looks completely normal
# until someone tries to chat — SHORTCUTS.md §8.22.
if [[ ! -x "$CLIENT_DIR/core/sidecar-bin/llama-server" ]]; then
  echo "no engine at client/core/sidecar-bin/llama-server." >&2
  echo "Run client/core/scripts/fetch-llama-server.sh first, or you will ship" >&2
  echo "an app that pairs, comes online, and cannot answer anything." >&2
  exit 1
fi

NOTARY_ARGS=()
notary_args() {
  if [[ ${#NOTARY_ARGS[@]} -gt 0 ]]; then return; fi
  if [[ -n "${NOTARY_PROFILE:-}" ]]; then
    NOTARY_ARGS=(--keychain-profile "$NOTARY_PROFILE")
  elif [[ -n "${NOTARY_KEY:-}" && -n "${NOTARY_KEY_ID:-}" && -n "${NOTARY_ISSUER_ID:-}" ]]; then
    NOTARY_ARGS=(--key "$NOTARY_KEY" --key-id "$NOTARY_KEY_ID" --issuer "$NOTARY_ISSUER_ID")
  # An app-specific password is the fallback, not the default: it is tied to a
  # person's Apple ID rather than to the team, cannot be scoped, and takes the
  # whole account down with it if it leaks. It earns its place because it has
  # exactly three inputs and none of them is an issuer UUID, so it is the
  # quickest way to prove the pipeline works when an API key is being awkward.
  elif [[ -n "${NOTARY_APPLE_ID:-}" && -n "${NOTARY_PASSWORD:-}" && -n "${NOTARY_TEAM_ID:-}" ]]; then
    NOTARY_ARGS=(--apple-id "$NOTARY_APPLE_ID" --password "$NOTARY_PASSWORD" --team-id "$NOTARY_TEAM_ID")
  else
    echo "no notarization credentials. Set one of:" >&2
    echo "  NOTARY_KEY + NOTARY_KEY_ID + NOTARY_ISSUER_ID   (API key; CI uses this)" >&2
    echo "  NOTARY_APPLE_ID + NOTARY_PASSWORD + NOTARY_TEAM_ID  (app-specific password)" >&2
    echo "  NOTARY_PROFILE                                  (stored notarytool profile)" >&2
    exit 2
  fi
}

# Ask Apple whether the credentials work at all before building and signing
# anything. `notarytool history` is a cheap read that authenticates exactly the
# same way a submit does, so a bad key costs seconds here instead of a full
# build, a full sign and an upload — which on a 10x-billed macOS runner is the
# difference between a typo and ten wasted minutes.
notary_preflight() {
  notary_args
  local out
  if ! out="$(xcrun notarytool history "${NOTARY_ARGS[@]}" 2>&1 | head -5)"; then
    echo "the notarization credentials are not accepted by Apple:" >&2
    printf '%s\n' "$out" | sed 's/^/  /' >&2
    echo >&2
    echo "On '401 Unauthenticated' check, in this order:" >&2
    echo "  - the issuer ID is the UUID from App Store Connect > Users and" >&2
    echo "    Access > Integrations > Keys, above the key list. It is per" >&2
    echo "    account, and the one in Apple's docs is a sample." >&2
    echo "  - the key ID matches the .p8 you are passing (it is in the" >&2
    echo "    filename: AuthKey_<KEYID>.p8)." >&2
    echo "  - the key is an App Store Connect API key, not an APNs key. Both" >&2
    echo "    are 256-bit EC .p8 files and look identical on disk." >&2
    echo "  - the key's role is Developer or better, and it is not revoked." >&2
    exit 2
  fi
}

notarize() {
  local path="$1" what="$2"
  notary_args

  echo "==> notarizing the $what (Apple's queue; usually minutes)"
  local out status rc
  # Capture rather than stream so the status can be read, but never let a
  # failure exit through `set -e` before the output is printed — that turns a
  # plain "401 Unauthenticated" into a script that stops with no explanation.
  set +e
  out="$(xcrun notarytool submit "$path" "${NOTARY_ARGS[@]}" --wait 2>&1)"
  rc=$?
  set -e
  printf '%s\n' "$out" | sed 's/^/  /'
  if [[ $rc -ne 0 ]]; then
    echo "notarytool failed before reaching a verdict (exit $rc)." >&2
    exit 1
  fi

  # `--wait` exits 0 on "Invalid" as happily as on "Accepted": it reports on
  # the submission, not the verdict. Read the status out and fail on it, or a
  # rejected build sails through and staple fails later with something opaque.
  status="$(printf '%s\n' "$out" | awk '/^ *status:/ {print $2; exit}')"
  if [[ "$status" != "Accepted" ]]; then
    local id
    id="$(printf '%s\n' "$out" | awk '/^ *id:/ {print $2; exit}')"
    echo >&2
    echo "notarization was $status. The reasons are not in the output above:" >&2
    echo "  xcrun notarytool log $id ${NOTARY_ARGS[*]}" >&2
    exit 1
  fi
}

[[ $SKIP_NOTARIZE -eq 1 ]] || notary_preflight

if [[ $SKIP_BUILD -eq 0 ]]; then
  echo "==> building (unsigned; we sign it ourselves)"
  # --no-sign matters even with no identity configured: it stops the bundler
  # reading APPLE_SIGNING_IDENTITY out of the environment and half-signing the
  # bundle behind our back.
  (cd "$APP_DIR" && cargo tauri build --no-sign --bundles app)
fi

[[ -d "$APP" ]] || { echo "no app at $APP" >&2; exit 1; }

echo "==> signing"
"$HERE/sign-app.sh" "${SIGN_ARGS[@]}" "$APP"

if [[ $SKIP_NOTARIZE -eq 0 ]]; then
  # The notary service takes an archive, not a bundle. ditto rather than zip:
  # zip flattens symlinks and drops resource forks, and the ticket is issued
  # against what was uploaded.
  ZIP="$CLIENT_DIR/target/release/$PRODUCT.zip"
  /usr/bin/ditto -c -k --keepParent "$APP" "$ZIP"
  notarize "$ZIP" "app"
  xcrun stapler staple "$APP"
  rm -f "$ZIP"
fi

echo "==> building the disk image"
# The whole directory, not just this build's filename.
#
# `dist/` lives under `client/target`, which CI caches, so a DMG built by an
# earlier run is restored into it — with a different version in its name, since
# the version now comes from the tag. Removing only "$DMG" left the old one
# sitting there, and `gh release create dist/*.dmg` duly published both:
# release client-v0.1.1 shipped Hearth-0.1.0.dmg alongside Hearth-0.1.1.dmg.
#
# Treating this as a build output directory that is emptied first also fixes
# the same accumulation locally, where nothing ever cleans it.
rm -rf "$DIST"
mkdir -p "$DIST"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"

# ⚠️ **`hdiutil create` is flaky on a CI runner and the retry is not optional.**
#
# It builds the image by attaching it and copying `-srcfolder` in, so it loses
# to anything else touching the disk at that moment — Spotlight indexing the
# staging directory, or a volume of the same name that a previous attempt left
# mounted. It fails with "Resource busy", which says nothing about the app and
# everything about the machine.
#
# Release client-v0.4.2 died here: a signed, *notarized*, stapled app thrown
# away on the last step before the disk image. Unmount a stale volume, then
# give it three goes.
for attempt in 1 2 3; do
  [ -d "/Volumes/$PRODUCT" ] && hdiutil detach "/Volumes/$PRODUCT" -force >/dev/null 2>&1 || true
  if hdiutil create \
    -volname "$PRODUCT" \
    -srcfolder "$STAGE" \
    -ov -format UDZO \
    "$DMG" >/dev/null 2>"$STAGE.err"; then
    break
  fi
  cat "$STAGE.err" >&2
  if [ "$attempt" = 3 ]; then
    echo "::error::hdiutil create failed three times; the app built and notarized fine" >&2
    exit 1
  fi
  echo "  hdiutil create failed (attempt $attempt/3), retrying in 10s" >&2
  sleep 10
done
rm -f "$STAGE.err"

# A DMG is signed too, so Gatekeeper can vouch for the container the user
# actually double-clicks rather than only for what is inside it.
if [[ "$IDENTITY" != "-" ]]; then
  codesign --force --sign "$IDENTITY" --timestamp "$DMG"
fi

if [[ $SKIP_NOTARIZE -eq 0 ]]; then
  notarize "$DMG" "disk image"
  xcrun stapler staple "$DMG"
fi

echo
echo "==> verifying what a stranger's Mac will check"
# `codesign --verify` only says the signature is intact. `spctl` is the one
# that answers the question that matters: will Gatekeeper open this.
spctl --assess --type exec --verbose=4 "$APP" || true
spctl --assess --type open --context context:primary-signature --verbose=4 "$DMG" || true
xcrun stapler validate "$DMG" || true

echo
echo "$DMG"
ls -lh "$DMG" | awk '{print "  " $5}'
