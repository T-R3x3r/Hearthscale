#!/usr/bin/env bash
# Turn the certificate Apple issues into something that can actually sign:
# a .p12 holding the key, the leaf and Apple's intermediate, imported into the
# login keychain and printed as base64 for the GitHub secret.
#
# The intermediate matters. A .p12 with only the leaf imports fine and then
# `codesign` fails with "unable to build chain to self-signed root", which
# reads like a broken certificate rather than a missing one — and CI runners
# have no Apple certificates preinstalled beyond the roots.
#
# Usage: ./import-cert.sh ~/Downloads/developerID_application.cer
set -euo pipefail

CER="${1:-}"
if [[ -z "$CER" || ! -f "$CER" ]]; then
  echo "usage: $0 /path/to/developerID_application.cer" >&2
  exit 2
fi

DIR="${HEARTH_SIGNING_DIR:-$HOME/.hearthscale/signing}"
KEY="$DIR/developer-id.key"
P12="$DIR/developer-id.p12"
LEAF="$DIR/developer-id.pem"
INTERMEDIATE="$DIR/DeveloperIDG2CA.pem"

[[ -f "$KEY" ]] || { echo "no private key at $KEY — run make-csr.sh first" >&2; exit 1; }

# Apple serves the certificate DER-encoded whatever the extension says.
openssl x509 -inform DER -in "$CER" -out "$LEAF" 2>/dev/null \
  || openssl x509 -inform PEM -in "$CER" -out "$LEAF"

# Refuse early if the key and certificate are not a pair — otherwise the .p12
# builds happily and only fails at the first signature.
key_mod=$(openssl rsa -in "$KEY" -noout -modulus | openssl sha256)
crt_mod=$(openssl x509 -in "$LEAF" -noout -modulus | openssl sha256)
if [[ "$key_mod" != "$crt_mod" ]]; then
  echo "this certificate was not issued for $KEY" >&2
  echo "Re-download it, or regenerate the CSR and request a new one." >&2
  exit 1
fi

subject=$(openssl x509 -in "$LEAF" -noout -subject)
case "$subject" in
  *"Developer ID Application"*) ;;
  *)
    echo "this is not a Developer ID Application certificate:" >&2
    echo "  $subject" >&2
    echo "Apple Distribution and Mac App Store certificates cannot sign a" >&2
    echo "self-distributed app. Request the right type." >&2
    exit 1
    ;;
esac

if [[ ! -f "$INTERMEDIATE" ]]; then
  echo "fetching Apple's Developer ID intermediate…"
  curl -fsSL https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer \
    -o "$DIR/DeveloperIDG2CA.cer"
  openssl x509 -inform DER -in "$DIR/DeveloperIDG2CA.cer" -out "$INTERMEDIATE"
fi

read -r -s -p "password to protect the .p12 (you will need it in CI): " P12_PASS
echo

openssl pkcs12 -export \
  -inkey "$KEY" \
  -in "$LEAF" \
  -certfile "$INTERMEDIATE" \
  -out "$P12" \
  -name "Hearth Developer ID" \
  -passout "pass:$P12_PASS"
chmod 600 "$P12"

security import "$P12" -k ~/Library/Keychains/login.keychain-db \
  -T /usr/bin/codesign -T /usr/bin/productsign -P "$P12_PASS"

# Without this, the first signature pops a "codesign wants to use your
# confidential information" modal — which in CI is an indefinite hang.
security set-key-partition-list -S apple-tool:,apple: \
  -k "" ~/Library/Keychains/login.keychain-db >/dev/null 2>&1 || true

echo
echo "identities now available:"
security find-identity -v -p codesigning

echo
echo "Team ID: $(openssl x509 -in "$LEAF" -noout -subject | sed -n 's/.*OU=\([A-Z0-9]*\).*/\1/p')"
echo
echo "GitHub secrets for .github/workflows/release.yml:"
echo "  APPLE_CERTIFICATE_P12       base64 -i $P12 | pbcopy"
echo "  APPLE_CERTIFICATE_PASSWORD  the password you just typed"
echo "  APPLE_SIGNING_IDENTITY      the 'Developer ID Application: …' line above"
