#!/bin/bash
# QKFilm trọn gói cho Mac chip Apple: app + kho preset + ảnh mẫu trong một file.
# Cách dùng: mở Terminal, gõ   bash ~/Downloads/QKFilm-cho-Mac.sh
set -euo pipefail
export LC_ALL=en_US.UTF-8
VERSION="@VERSION@"; APP_SHA="@APP_SHA@"; DATA_SHA="@DATA_SHA@"
URL="https://github.com/khanhapeum-crypto/qkfilm-updates/releases/download/v$VERSION/QKFilm-$VERSION-mac-arm64.dmg"
stop() { echo; echo "DỪNG: $1"; exit 1; }
[ "$(uname -s)" = Darwin ] || stop "file này chỉ dùng trên máy Mac."
[ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] || stop "máy Mac này dùng chip Intel, QKFilm cần chip Apple (M1 trở lên)."
T="$(mktemp -d)"; trap 'hdiutil detach "$T/dmg" >/dev/null 2>&1 || true; rm -rf "$T"' EXIT

echo "1/3  Giải nén preset và ảnh mẫu…"
FROM="$(LC_ALL=C awk '/^__DATA__$/ { print NR + 1; exit }' "$0")"
tail -n "+$FROM" "$0" > "$T/data.tar.xz"
echo "$DATA_SHA  $T/data.tar.xz" | shasum -a 256 -c - >/dev/null 2>&1 || stop "file tải về bị thiếu, hãy tải lại."
mkdir "$T/data"; tar -xJf "$T/data.tar.xz" -C "$T/data"
sed -i '' "s|__HOME__|$HOME|g" "$T/data/QKFilm/local-content.json"
pkill -x QKFilm 2>/dev/null && sleep 2 || true
DOCS="$HOME/Documents"; mkdir -p "$DOCS/QKFilm"
[ ! -f "$DOCS/QKFilm/local-content.json" ] || cp "$DOCS/QKFilm/local-content.json" "$DOCS/QKFilm/local-content.cu.json"
ditto "$T/data" "$DOCS"

APPS=/Applications; [ -w "$APPS" ] || { APPS="$HOME/Applications"; mkdir -p "$APPS"; }
APP="$APPS/QKFilm.app"
HAVE="$(defaults read "$APP/Contents/Info" CFBundleShortVersionString 2>/dev/null || true)"
if [ "$HAVE" = "$VERSION" ] && codesign --verify "$APP" 2>/dev/null; then echo "2/3  Đã có QKFilm $VERSION, không cần tải lại."
else
  echo "2/3  Tải QKFilm $VERSION (khoảng 200 MB)…"
  curl -fL --retry 4 --progress-bar -o "$T/app.dmg" "$URL" || stop "không tải được app. Kiểm tra mạng rồi chạy lại."
  echo "$APP_SHA  $T/app.dmg" | shasum -a 256 -c - >/dev/null 2>&1 || stop "app tải về không khớp, hãy chạy lại."
  hdiutil attach "$T/app.dmg" -nobrowse -readonly -mountpoint "$T/dmg" >/dev/null
  [ ! -d "$APP" ] || mv "$APP" "$T/QKFilm-cu.app"
  ditto "$T/dmg/QKFilm.app" "$APP"
fi
echo "3/3  Mở QKFilm… Nếu Mac hỏi quyền vào thư mục Documents, bấm Cho phép (Allow)."
open "$APP"
echo; echo "XONG. Preset: $(find "$DOCS/Preset" -type f \( -name '*.xmp' -o -name '*.cube' \) | wc -l | tr -d ' ') mục trong Kho preset, $(find "$DOCS/QKFilm/Thu vien" -type f \( -name '*.xmp' -o -name '*.cube' \) 2>/dev/null | wc -l | tr -d ' ') preset trong trang Chỉnh ảnh."
exit 0
__DATA__
