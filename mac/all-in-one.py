# Builds the one-file Mac installer with somebody's own presets and photos in it. The result is private: never publish it.
# usage: all-in-one.py <content folder> <output .sh> <version> <sha256 of the .dmg> [other .sh to put in front]
import hashlib, io, lzma, os, sys, tarfile
root, out, version, app_sha = sys.argv[1:5]
files = sorted((os.path.relpath(os.path.join(d, f), root).replace('\\', '/') for d, _, fs in os.walk(root) for f in fs), key=lambda p: (os.path.splitext(p)[1].lower(), os.path.basename(p)))
raw = io.BytesIO()
with tarfile.open(fileobj=raw, mode='w', format=tarfile.PAX_FORMAT) as t:
    for f in files:
        data = open(os.path.join(root, f), 'rb').read()
        i = tarfile.TarInfo(f); i.size = len(data); i.mode = 0o644; i.mtime = 1797400000
        t.addfile(i, io.BytesIO(data))
packed = lzma.compress(raw.getvalue(), format=lzma.FORMAT_XZ, filters=[{'id': lzma.FILTER_LZMA2, 'preset': 9 | lzma.PRESET_EXTREME, 'dict_size': 128 << 20}])
head = open(sys.argv[5] if len(sys.argv) > 5 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'all-in-one.sh'), 'rb').read().replace(b'\r\n', b'\n').decode('utf-8')
for k, v in (('@VERSION@', version), ('@APP_SHA@', app_sha), ('@DATA_SHA@', hashlib.sha256(packed).hexdigest())): head = head.replace(k, v)
open(out, 'wb').write(head.encode('utf-8') + packed)
print(len(files), 'files,', round(os.path.getsize(out) / 1048576, 1), 'MB')