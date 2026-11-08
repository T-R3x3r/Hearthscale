#!/bin/bash
# Packs the Server's AppImage again without the Wayland libraries of the system that
# built it. Tauri's bundler has no setting that leaves a library out, and the
# linuxdeploy it runs reads no exclusion from the environment. A newer system's EGL
# needs its own Wayland libraries: with the older copies first on the library path,
# the window stays white. The tools are the bundler's own: appimagetool from the
# AppImage plugin in its cache, and the runtime the AppImage starts with.
#   server-appimage.sh <the bundle's .AppImage>
set -euo pipefail
image=$(realpath "$1")
plugin=${XDG_CACHE_HOME:-$HOME/.cache}/tauri/linuxdeploy-plugin-appimage.AppImage
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
mkdir app tool
(cd app && "$image" --appimage-extract >/dev/null)
(cd tool && "$plugin" --appimage-extract >/dev/null)
head -c "$("$image" --appimage-offset)" "$image" > runtime
rm app/squashfs-root/usr/lib/libwayland-*
ARCH=$(uname -m) tool/squashfs-root/usr/bin/appimagetool --runtime-file runtime \
  app/squashfs-root packed.AppImage
mv packed.AppImage "$image"
