#!/bin/bash
# Builds QKFilm.app for Apple silicon from an update package. Runs on a GitHub macOS machine.
# usage: build-mac.sh <folder with update.json, qkfilm-<version>.zip and QKFilm-<version>-windows-x64.zip>
# Screenshots of the self-tests go to shots/.
set -euo pipefail
IN="$1"; HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; OUT="$PWD/out"; SHOTS="$PWD/shots"; WORK="$(mktemp -d)"; mkdir -p "$OUT" "$SHOTS"
limit() { perl -e 'alarm shift; exec @ARGV or die' "$@"; } # macOS has no "timeout"
read_json() { python3 -c "import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])" "$IN/update.json" "$1"; }
VERSION="$(read_json version)"; ELECTRON="$(read_json electron)"; SHA="$(read_json sha256)"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$ELECTRON" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "bad version"; exit 1; }
PKG="$IN/qkfilm-$VERSION.zip"
echo "$SHA  $PKG" | shasum -a 256 -c -

# Electron itself, checked against the checksums of its own release
E="electron-v$ELECTRON-darwin-arm64.zip"; BASE="https://github.com/electron/electron/releases/download/v$ELECTRON"
cd "$WORK"
curl -fsSL --retry 4 -o "$E" "$BASE/$E"
curl -fsSL --retry 4 -o sums.txt "$BASE/SHASUMS256.txt"
grep " \*$E\$" sums.txt | shasum -a 256 -c -
ditto -x -k "$E" electron
ditto electron/Electron.app "$WORK/Plain.app" # unchanged Electron, runs the editor test below

APP="$WORK/QKFilm.app"
mv electron/Electron.app "$APP"
RES="$APP/Contents/Resources"
rm -f "$RES/default_app.asar"
mkdir "$RES/app"
ditto -x -k "$PKG" "$RES/app"
# The large face model is left out of update packages; a full download gets it, as on Windows.
unzip -q "$IN/QKFilm-$VERSION-windows-x64.zip" 'QKFilm-win32-x64/resources/app/app/studio/vendor/*' -d full
for d in faceparse ort; do ditto "full/QKFilm-win32-x64/resources/app/app/studio/vendor/$d" "$RES/app/app/studio/vendor/$d"; done
mv "$APP/Contents/MacOS/Electron" "$APP/Contents/MacOS/QKFilm"
P="$APP/Contents/Info.plist"
for kv in "CFBundleExecutable=QKFilm" "CFBundleName=QKFilm" "CFBundleDisplayName=QKFilm" "CFBundleIdentifier=com.qkfilm.app" \
          "CFBundleShortVersionString=$VERSION" "CFBundleVersion=$VERSION" "LSApplicationCategoryType=public.app-category.photography"; do
  plutil -replace "${kv%%=*}" -string "${kv#*=}" "$P"
done

# No Apple Developer account: an ad-hoc signature lets it run on Apple silicon, Gatekeeper still asks once.
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"
file "$APP/Contents/MacOS/QKFilm" | grep -q arm64

echo "Self-test"
LOG="$WORK/smoke.txt"
PF3_SMOKE=1 PF3_SHOT="$SHOTS/app.png" ELECTRON_ENABLE_LOGGING=1 "$APP/Contents/MacOS/QKFilm" >"$LOG" 2>&1 & PID=$!
for _ in $(seq 1 100); do kill -0 $PID 2>/dev/null || break; sleep 1; done
kill $PID 2>/dev/null || true
python3 - "$LOG" <<'PY'
import json, re, sys
t = open(sys.argv[1], errors='replace').read()
r = re.search(r'SMOKE_REPORT (.*)', t); e = re.search(r'SMOKE_CONSOLE_ERRORS (.*)', t)
if not r or not e: sys.exit('no self-test report:\n' + t[-3000:])
d = json.loads(r.group(1)); errs = json.loads(e.group(1))
ok = d['ready'] and d['badLuts'] == 0 and d['filmLuts'] == d['films'] and d['cameraFiles'] == d['films'] and d['lookTrip'] and not d['englishLeftovers'] and not errs
print('films', d['films'], 'Picture Style files', d['cameraFiles'], 'ready', d['ready'], 'errors', errs)
sys.exit(0 if ok else 'self-test failed')
PY

PLAIN="$WORK/Plain.app/Contents/MacOS/Electron"; export QK_ROOT="$RES/app"
echo "Picture Style files, shared library and camera detection on this macOS"
ditto "$RES/app" "$WORK/check"; mkdir -p "$WORK/check/tools"; cp "$HERE"/tests/*.js "$WORK/check/tools/"
for t in test-pf3-file test-library test-camera-detect; do ELECTRON_RUN_AS_NODE=1 limit 300 "$PLAIN" "$WORK/check/tools/$t.js"; done
echo "Photo editor: open, film roll, skin, export"
python3 - "$RES/app/app/js/sample-photos.js" "$WORK/portrait.jpg" <<'PY'
import base64, re, sys # a portrait facing the camera, from the app's own sample photos
open(sys.argv[2], 'wb').write(base64.b64decode(re.findall(r'data:image/jpeg;base64,([A-Za-z0-9+/=]+)', open(sys.argv[1], encoding='utf8').read())[4]))
PY
limit 300 "$PLAIN" "$HERE/try-studio.js" "$SHOTS/editor" "$WORK/portrait.jpg"

# Canon RAW files from raw.pixls.us (CC0). Reported only: the site may be down, and new cameras depend on the macOS version.
echo "Canon RAW"
python3 - "$WORK/raw" <<'PY' || echo "RAW samples not available"
import json, os, re, sys, urllib.request
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=120).read()
urls = re.findall(r"https?://raw\.pixls\.us/getfile\.php/\d+/nice/[^'\"<>]*EOS R[^'\"<>]*\.CR3", ' '.join(str(c) for r in json.loads(get('https://raw.pixls.us/json/getrepository.php?set=all'))['data'] for c in r), re.I)
picked = {}
for u in urls:
    m = re.search(r'EOS (R\w*(?: Mark II+| V)?)', u.replace('%20', ' '))
    if m: picked.setdefault(m.group(1), u)
print('cameras:', sorted(picked))
for cam in [c for c in ('R6 V', 'R6 Mark III', 'R50 V', 'R5 Mark II', 'R6 Mark II', 'R6', 'R5', 'R8') if c in picked][:4]:
    data = get(picked[cam].replace(' ', '%20')); name = cam.replace(' ', '-') + '.CR3'
    open(os.path.join(out, name), 'wb').write(data); print(name, len(data))
PY
for f in "$WORK"/raw/*.CR3; do
  [ -f "$f" ] || continue
  limit 300 "$PLAIN" "$HERE/try-studio.js" "$SHOTS/raw" "$f" || echo "RAW CHECK FAILED: $(basename "$f")"
done

chmod +x "$RES/app/studio-bin/libraw/mac/"* # the editor also does this itself after an update

# The finished app the way a person starts it
open "$APP" && sleep 20 && screencapture -x "$SHOTS/desktop.png" || echo "no desktop picture"
pgrep -x QKFilm >/dev/null && echo "app is running" || { echo "app did not stay open"; exit 1; }
pkill -x QKFilm || true; sleep 2
codesign --verify --deep --strict "$APP"

mkdir "$WORK/dmg"
ditto "$APP" "$WORK/dmg/QKFilm.app"
ln -s /Applications "$WORK/dmg/Applications"
cp "$HERE/DOC-TRUOC.txt" "$WORK/dmg/ĐỌC TRƯỚC.txt"
hdiutil create -volname "QKFilm" -srcfolder "$WORK/dmg" -ov -format UDZO "$OUT/QKFilm-$VERSION-mac-arm64.dmg"
ls -la "$OUT"
