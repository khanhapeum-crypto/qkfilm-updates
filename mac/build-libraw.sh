#!/bin/bash
# Builds LibRaw's two command line tools for Apple silicon; the result goes into studio-bin/libraw/mac.
# libraw-canon.py adds the newest Canon bodies first. build-libraw.ps1 does the same for Windows.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; OUT="$PWD/out"; mkdir -p "$OUT"; cd "$(mktemp -d)"
curl -fsSL --retry 4 -o src.zip https://github.com/LibRaw/LibRaw/archive/refs/tags/0.22.3.zip
echo "ea2f0df6ff1ce7fd4d9a21780385a8ba4b195c95173fcebe7e543d5ad7c0db5e  src.zip" | shasum -a 256 -c -
unzip -q src.zip; cd LibRaw-0.22.3
python3 "$HERE/libraw-canon.py" .
mkdir obj
ls src/*.cpp src/*/*.cpp | grep -v '_ph\.cpp$' | xargs -P 6 -I{} sh -c 'clang++ -arch arm64 -mmacosx-version-min=11.0 -std=c++17 -O3 -w -DLIBRAW_NODLL -DNO_JASPER -DNO_LCMS -DUSE_ZLIB -I. -c "$1" -o "obj/$(echo "$1" | tr / _).o"' _ {}
for t in dcraw_emu simple_dcraw; do
  clang++ -arch arm64 -mmacosx-version-min=11.0 -std=c++17 -O3 -w -DLIBRAW_NODLL -DUSE_ZLIB -I. samples/$t.cpp obj/*.o -lz -o "$OUT/$t"
  strip -x "$OUT/$t"; codesign --force --sign - "$OUT/$t"; codesign --verify --strict "$OUT/$t"; otool -L "$OUT/$t"
done
"$OUT/dcraw_emu" 2>&1 | head -2 || true
