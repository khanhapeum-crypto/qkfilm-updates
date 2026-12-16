#!/bin/bash
# Builds PF3 Studio.app for Apple silicon from a published update package. Runs on a GitHub macOS machine.
# usage: build-mac.sh <folder with update.json and pf3-studio-<version>.zip>
set -euo pipefail
IN="$1"; OUT="$PWD/out"; WORK="$(mktemp -d)"; mkdir -p "$OUT"
read_json() { python3 -c "import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])" "$IN/update.json" "$1"; }
VERSION="$(read_json version)"; ELECTRON="$(read_json electron)"; SHA="$(read_json sha256)"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$ELECTRON" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "bad version"; exit 1; }
PKG="$IN/pf3-studio-$VERSION.zip"
echo "$SHA  $PKG" | shasum -a 256 -c -

# Electron itself, checked against the checksums of its own release
E="electron-v$ELECTRON-darwin-arm64.zip"; BASE="https://github.com/electron/electron/releases/download/v$ELECTRON"
cd "$WORK"
curl -fsSL --retry 4 -o "$E" "$BASE/$E"
curl -fsSL --retry 4 -o sums.txt "$BASE/SHASUMS256.txt"
grep " \*$E\$" sums.txt | shasum -a 256 -c -
ditto -x -k "$E" electron

APP="$WORK/PF3 Studio.app"
mv electron/Electron.app "$APP"
RES="$APP/Contents/Resources"
rm -f "$RES/default_app.asar"
mkdir "$RES/app"
ditto -x -k "$PKG" "$RES/app"
mv "$APP/Contents/MacOS/Electron" "$APP/Contents/MacOS/PF3 Studio"
P="$APP/Contents/Info.plist"
for kv in "CFBundleExecutable=PF3 Studio" "CFBundleName=PF3 Studio" "CFBundleDisplayName=PF3 Studio" "CFBundleIdentifier=com.pf3studio.app" \
          "CFBundleShortVersionString=$VERSION" "CFBundleVersion=$VERSION" "LSApplicationCategoryType=public.app-category.photography"; do
  plutil -replace "${kv%%=*}" -string "${kv#*=}" "$P"
done

# No Apple Developer account: an ad-hoc signature lets it run on Apple silicon, Gatekeeper still asks once.
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"
file "$APP/Contents/MacOS/PF3 Studio" | grep -q arm64

echo "Self-test"
LOG="$WORK/smoke.txt"
PF3_SMOKE=1 ELECTRON_ENABLE_LOGGING=1 "$APP/Contents/MacOS/PF3 Studio" >"$LOG" 2>&1 & PID=$!
for _ in $(seq 1 60); do kill -0 $PID 2>/dev/null || break; sleep 1; done
kill $PID 2>/dev/null || true
python3 - "$LOG" <<'PY'
import json, re, sys
t = open(sys.argv[1], errors='replace').read()
r = re.search(r'SMOKE_REPORT (.*)', t); e = re.search(r'SMOKE_CONSOLE_ERRORS (.*)', t)
if not r or not e: sys.exit('no self-test report:\n' + t[-3000:])
d = json.loads(r.group(1)); errs = json.loads(e.group(1))
ok = d['ready'] and d['badLuts'] == 0 and d['filmLuts'] == d['films'] and not d['englishLeftovers'] and not errs
print('films', d['films'], 'ready', d['ready'], 'errors', errs)
sys.exit(0 if ok else 'self-test failed')
PY

mkdir "$WORK/dmg"
ditto "$APP" "$WORK/dmg/PF3 Studio.app"
ln -s /Applications "$WORK/dmg/Applications"
cp "$(dirname "${BASH_SOURCE[0]}")/DOC-TRUOC.txt" "$WORK/dmg/ĐỌC TRƯỚC.txt" 2>/dev/null || cp "$OLDPWD/mac/DOC-TRUOC.txt" "$WORK/dmg/ĐỌC TRƯỚC.txt"
hdiutil create -volname "PF3 Studio" -srcfolder "$WORK/dmg" -ov -format UDZO "$OUT/PF3-Studio-$VERSION-mac-arm64.dmg"
ls -la "$OUT"
