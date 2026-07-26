#!/usr/bin/env bash
#
# Re-copy the design tokens from the web app into the shell.
#
# The shell has no JS toolchain (`client/` is a Cargo workspace, deliberately not
# a pnpm member), so it cannot import `design-system.css`. It vendors the `:root`
# block instead. That is a drift risk, recorded as `docs/mvp/SHORTCUTS.md` §8.20;
# this script is what keeps the drift mechanical rather than manual.
#
# Run it after any change to the palette or type in the web app, then look at the
# diff — a token that disappeared upstream will disappear here too, and the shell
# will fall back to whatever the CSS says next.
#
#   ./scripts/sync-design-tokens.sh          # rewrite ui/tokens.css
#   ./scripts/sync-design-tokens.sh --check  # fail if out of date (for CI)

set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "${script_dir}/../../.." && pwd)"
source_css="${repo_root}/apps/web/src/styles/design-system.css"
target="${script_dir}/../ui/tokens.css"

if [[ ! -f "${source_css}" ]]; then
  echo "error: cannot find ${source_css}" >&2
  exit 1
fi

header='/* Design tokens, vendored from apps/web/src/styles/design-system.css.
 *
 * The shell is a separate Cargo workspace with no JS toolchain, so it cannot
 * import the web app'"'"'s stylesheet — see docs/mvp/SHORTCUTS.md §8.20. This file
 * is the `:root` block copied verbatim; regenerate it with
 * `client/macos/scripts/sync-design-tokens.sh` rather than editing by hand.
 *
 * Only tokens are vendored. Components are NOT copied: the shell'"'"'s four
 * onboarding screens are built from these variables directly, so there is one
 * place to look when a colour or a typeface changes.
 */
'

extracted="$(awk '/^:root \{/{flag=1} flag{print} /^\}/{if(flag) exit}' "${source_css}")"

if [[ -z "${extracted}" ]]; then
  echo "error: no :root block found in ${source_css}" >&2
  exit 1
fi

rendered="${header}
${extracted}"

if [[ "${1:-}" == "--check" ]]; then
  if ! diff -q <(printf '%s\n' "${rendered}") "${target}" >/dev/null 2>&1; then
    echo "error: ${target} is out of date — run ${0##*/}" >&2
    diff <(printf '%s\n' "${rendered}") "${target}" || true
    exit 1
  fi
  echo "tokens are in sync"
  exit 0
fi

printf '%s\n' "${rendered}" >"${target}"
echo "wrote ${target}"
