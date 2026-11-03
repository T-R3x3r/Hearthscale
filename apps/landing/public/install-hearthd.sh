#!/bin/sh
# Hearthscale Server on a computer with no screen.
#
#   curl -fsSL https://hearthscale.com/install-hearthd.sh | sh
#
# It installs for the person who runs it and asks for no root: the Server
# reads that person's models, keychain and data root, and starts with
# their session. Running it again installs the current release over the
# one that is there.
set -eu

FEED=https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download

say() { printf '%s\n' "$*" >&2; }
die() { printf 'hearthd: %s\n' "$*" >&2; exit 1; }

for tool in curl tar; do
  command -v "$tool" >/dev/null 2>&1 || die "$tool is needed and is not installed"
done
if command -v sha256sum >/dev/null 2>&1; then
  sha256() { sha256sum "$1" | cut -d' ' -f1; }
elif command -v shasum >/dev/null 2>&1; then
  sha256() { shasum -a 256 "$1" | cut -d' ' -f1; }
else
  die "sha256sum or shasum is needed and neither is installed"
fi

case "$(uname -s)" in
  Linux) os=linux; home="${XDG_DATA_HOME:-$HOME/.local/share}/hearthscale" ;;
  Darwin) os=macos; home="$HOME/Library/Application Support/Hearthscale" ;;
  *) die "$(uname -s) is not one of the systems Hearthscale Server runs on" ;;
esac

case "$(uname -m)" in
  x86_64 | amd64) arch=x64 ;;
  arm64 | aarch64) arch=arm64 ;;
  *) die "$(uname -m) is not one of the architectures Hearthscale Server runs on" ;;
esac
if [ "$os-$arch" = linux-arm64 ]; then
  die "Hearthscale Server runs on x64 Linux computers, not on ARM"
fi

archive="hearthd-$os-$arch.tar.gz"
bin="$home/bin"
link="$HOME/.local/bin"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT INT TERM

say "Downloading $archive"
curl -fsSL "$FEED/$archive" -o "$work/$archive" ||
  die "no release carries $archive"
curl -fsSL "$FEED/SHA256SUMS" -o "$work/SHA256SUMS" ||
  die "the release publishes no checksums"

# The release states what each archive should weigh out to; anything else
# is not the release, and nothing of it is unpacked.
published=$(grep " $archive\$" "$work/SHA256SUMS" | cut -d' ' -f1)
[ -n "$published" ] || die "the release's checksums name no $archive"
[ "$published" = "$(sha256 "$work/$archive")" ] ||
  die "the download does not match its published checksum"

say "Installing into $bin"
mkdir -p "$bin" "$link"
# The setup page's files carry their build in their names, so the old page
# goes before the new one arrives.
rm -rf "$bin/setup"
tar -xzf "$work/$archive" -C "$bin"
chmod +x "$bin/hearthd"
ln -sf "$bin/hearthd" "$link/hearthd"

say ""
say "Hearthscale Server is installed."
case ":$PATH:" in
  *":$link:"*) ;;
  *) say "Add $link to your PATH: export PATH=\"$link:\$PATH\"" ;;
esac
say ""
say "  hearthd                             the dashboard, with the arrow keys"
say "  hearthd run                         serve, in this terminal"
say "  hearthd service install             serve from now on, with your session"
say "  hearthd models install <owner/repo> install a model"
say "  hearthd status                      what it is doing"
