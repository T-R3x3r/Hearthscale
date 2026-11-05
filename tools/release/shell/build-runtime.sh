#!/bin/bash
# Builds, in MSYS2, what the shell that ships with Hearthscale replaces in Git
# for Windows: `msys-2.0.dll` from its runtime with the patch that lets it start
# in a container, and `gawk.exe` with relocations, which address space
# randomization needs. Both are written to the folder the one argument names.
#
# The MSYS2 packages:
#   msys2-devel base-devel autotools cocom diffutils gcc gettext-devel
#   libiconv-devel make mingw-w64-cross-crt mingw-w64-cross-gcc
#   mingw-w64-cross-zlib perl zlib-devel xmlto docbook-xsl libzstd-devel git
#
# The patch is xoviat's, from https://github.com/xoviat/cygwin at 2e6b50247c.
set -eu

RUNTIME_REF=710e5275eb86d54b45b5f4d71ecc4e1cac1b9302
GAWK=gawk-5.4.1
GAWK_SHA256=07f6f7342b7febe4313fc2c2542ad93d64fe20ad8717200109f105a826f5fd37

HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(mkdir -p "${1:?usage: build-runtime.sh <out>}" && cd "$1" && pwd)"
WORK="$OUT/work"
JOBS="${JOBS:-$(nproc)}"
mkdir -p "$WORK"

cd "$WORK"
if [ ! -d msys2-runtime/.git ]; then
  git clone --filter=blob:none https://github.com/git-for-windows/msys2-runtime.git msys2-runtime
fi
git -C msys2-runtime checkout -f "$RUNTIME_REF"
git -C msys2-runtime clean -fdxq
git -C msys2-runtime apply --whitespace=nowarn "$HERE/cygwin-winsup.patch" ||
  patch -d msys2-runtime -p1 --forward --no-backup-if-mismatch --fuzz=3 < "$HERE/cygwin-winsup.patch"

cd msys2-runtime
(cd winsup && ./autogen.sh)
mkdir -p build && cd build
../configure --build=x86_64-pc-cygwin --prefix=/usr --sysconfdir=/etc \
  --disable-dependency-tracking build_alias=x86_64-pc-cygwin
make -j"$JOBS" all-target-newlib

# Winsup is configured by hand with the exports the top-level rule would pass:
# that rule is skipped in a build outside the source tree.
R="$(pwd -P)/x86_64-pc-cygwin"
S="$(cd ../winsup && pwd -P)"
N="$(cd ../newlib && pwd -P)"
INC="-L$R/winsup/cygwin -isystem $S/cygwin/include -B$R/newlib/ -isystem $R/newlib/targ-include -isystem $N/libc/include"
mkdir -p x86_64-pc-cygwin/winsup && cd x86_64-pc-cygwin/winsup
CC="gcc $INC" CXX="g++ $INC" CFLAGS="-g -O2" CXXFLAGS="-g -O2" \
CONFIG_SITE=no-such-file sh ../../../winsup/configure \
  --srcdir=../../../winsup --cache-file=./config.cache \
  --with-newlib --enable-multilib --prefix=/usr --sysconfdir=/etc \
  --disable-dependency-tracking "--program-transform-name=s,y,y," \
  --disable-option-checking --with-target-subdir=x86_64-pc-cygwin \
  --build=x86_64-pc-cygwin --host=x86_64-pc-cygwin --target=x86_64-pc-cygwin
cd ../..
make -j"$JOBS" -C x86_64-pc-cygwin/winsup/cygwin \
  child_info_magic.h shared_info_magic.h globals.h localtime.patched.c
# The code of this runtime predates C++20's comparison rewrites.
make -j"$JOBS" -C x86_64-pc-cygwin/winsup/cygwin new-msys-2.0.dll \
  CXXFLAGS="-g -O2 -std=gnu++17 -Wno-error"
cp "$(find . -name new-msys-2.0.dll | head -1)" "$OUT/msys-2.0.dll"
strip --strip-debug "$OUT/msys-2.0.dll"

cd "$WORK"
curl -fsSL -o "$GAWK.tar.xz" "https://ftp.gnu.org/gnu/gawk/$GAWK.tar.xz"
echo "$GAWK_SHA256  $GAWK.tar.xz" | sha256sum -c -
rm -rf "$GAWK"
tar xf "$GAWK.tar.xz"
cd "$GAWK"
./configure --disable-nls --disable-extensions --disable-pma LDFLAGS="-Wl,--dynamicbase -Wl,--enable-reloc-section"
make -j"$JOBS" -C support
make -j"$JOBS" gawk.exe
cp gawk.exe "$OUT/gawk.exe"
strip --strip-all "$OUT/gawk.exe"
echo "built: $OUT/msys-2.0.dll $OUT/gawk.exe"
