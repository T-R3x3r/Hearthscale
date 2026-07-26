#!/usr/bin/env bash
# Generate the private key and certificate signing request for a Developer ID
# Application certificate.
#
# Run this once. The key it writes is the thing that actually signs Hearth —
# Apple never sees it and cannot reissue it. Lose it and every certificate
# derived from it is dead, so back up the whole directory somewhere safe.
#
# Keychain Access can do the same job through its GUI, but this way the key
# lands in a file we can turn into the .p12 that CI needs, rather than in the
# login keychain where it would have to be exported by hand.
#
# Usage: ./make-csr.sh "Legal Name" you@example.com
set -euo pipefail

NAME="${1:-}"
EMAIL="${2:-}"
if [[ -z "$NAME" || -z "$EMAIL" ]]; then
  echo "usage: $0 \"Legal Name\" apple-id@example.com" >&2
  echo >&2
  echo "The name should be the one on the Apple Developer account. On an" >&2
  echo "Individual account it is what Gatekeeper shows a stranger on first" >&2
  echo "launch." >&2
  exit 2
fi

# Outside the repo: a signing key in a working tree is one `git add -A` away
# from being published.
DIR="${HEARTH_SIGNING_DIR:-$HOME/.hearthscale/signing}"
mkdir -p "$DIR"
chmod 700 "$DIR"

KEY="$DIR/developer-id.key"
CSR="$DIR/developer-id.csr"

if [[ -e "$KEY" ]]; then
  echo "refusing to overwrite an existing key: $KEY" >&2
  echo "Delete it deliberately if you really mean to start over — any" >&2
  echo "certificate issued against it stops being usable." >&2
  exit 1
fi

# Apple requires RSA 2048. Anything else is rejected at upload with an error
# that does not say which constraint was missed.
openssl req -new \
  -newkey rsa:2048 \
  -nodes \
  -keyout "$KEY" \
  -out "$CSR" \
  -sha256 \
  -subj "/CN=$NAME/emailAddress=$EMAIL/C=DE"

chmod 600 "$KEY"

echo
echo "key: $KEY   (back this up; Apple cannot reissue it)"
echo "csr: $CSR   (upload this)"
