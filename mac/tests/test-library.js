// node tools/test-library.js — the shared library between two computers: new, changed, deleted, conflicting, damaged and
// not yet downloaded files, a lost index, older and newer formats, packages.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const L = require('../library');
const { zip } = require('../lr-profile');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qklibtest-'));
let n = 0;
const ok = (m) => { n++; console.log('  ✓ ' + m); };
const put = (dir, f, text) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const get = (dir, f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return null; } };
try {
  const root = path.join(tmp, 'cloud', L.FOLDER);
  const device = (name) => {
    const dir = path.join(tmp, name), state = {}, looks = new Map();
    fs.mkdirSync(dir, { recursive: true });
    return { name, dir, state, looks, sync: (o = {}) => { const mem = L.memorySource('look', looks, (rel, d, who) => [`copy-${rel}`, Buffer.from(d + '|' + who)]); return { ...L.sync({ root, sources: [L.folderSource('preset', dir, (f) => L.PRESET.test(f)), mem], state, device: name, ...o }), got: mem.got }; } };
  };
  const win = device('PC'), mac = device('MacBook');
  put(win.dir, 'Nàng Thơ/01 Rừng.xmp', 'A1'); put(win.dir, 'Nàng Thơ/bia.jpg', 'J'); put(win.dir, 'ghi chú.docx', 'no'); win.looks.set('u-1.json', Buffer.from('look'));
  let r = win.sync();
  assert.deepStrictEqual([r.pushed.length, r.pulled.length], [3, 0]);
  r = mac.sync();
  assert.strictEqual(r.pulled.length, 3); assert.strictEqual(get(mac.dir, 'Nàng Thơ/01 Rừng.xmp'), 'A1'); assert.strictEqual(String(r.got.get('u-1.json')), 'look');
  r = mac.sync(); assert.strictEqual(r.same, 3); assert.strictEqual(r.pushed.length + r.pulled.length, 0);
  ok('what one computer has arrives on the other; a second run changes nothing');

  put(mac.dir, 'Nàng Thơ/01 Rừng.xmp', 'A2 '); mac.sync(); r = win.sync();
  assert.strictEqual(get(win.dir, 'Nàng Thơ/01 Rừng.xmp'), 'A2 '); assert.deepStrictEqual(r.conflicts, []);
  assert(fs.readdirSync(path.join(root, 'history')).some((f) => fs.readFileSync(path.join(root, 'history', f), 'utf8') === 'A1'));
  ok('a change travels, and the version it replaced is kept in history');

  put(win.dir, 'Nàng Thơ/01 Rừng.xmp', 'from pc'); put(mac.dir, 'Nàng Thơ/01 Rừng.xmp', 'from mac!');
  win.sync(); r = mac.sync();
  assert.strictEqual(r.conflicts.length, 1); assert.strictEqual(get(mac.dir, 'Nàng Thơ/01 Rừng.xmp'), 'from mac!'); assert.strictEqual(get(mac.dir, 'Nàng Thơ/01 Rừng (PC).xmp'), 'from pc');
  win.sync(); assert.deepStrictEqual([get(win.dir, 'Nàng Thơ/01 Rừng.xmp'), get(win.dir, 'Nàng Thơ/01 Rừng (PC).xmp')], ['from mac!', 'from pc']);
  for (const d of [win, mac]) { r = d.sync(); assert.strictEqual(r.pushed.length + r.pulled.length + r.conflicts.length, 0); }
  ok('changed on both: both versions are kept on both computers, then it is quiet');

  fs.rmSync(path.join(mac.dir, 'Nàng Thơ/bia.jpg')); mac.sync(); win.sync();
  assert.strictEqual(get(mac.dir, 'Nàng Thơ/bia.jpg'), null); assert.strictEqual(get(win.dir, 'Nàng Thơ/bia.jpg'), 'J');
  ok('deleting on one computer neither deletes on the other nor brings the file back');

  const shared = path.join(root, 'files/preset/Nàng Thơ/01 Rừng.xmp'), third = device('iMac');
  const good = fs.readFileSync(shared); fs.writeFileSync(shared, 'half');
  fs.renameSync(path.join(root, 'files/preset/Nàng Thơ/01 Rừng (PC).xmp'), path.join(root, 'files/preset/Nàng Thơ/.01 Rừng (PC).xmp.icloud'));
  r = third.sync(); assert.strictEqual(r.damaged.length, 1); assert.strictEqual(r.waiting.length, 1); assert.strictEqual(get(third.dir, 'Nàng Thơ/01 Rừng.xmp'), null);
  assert.strictEqual(L.check(root).damaged.length, 1);
  fs.writeFileSync(shared, good); fs.renameSync(path.join(root, 'files/preset/Nàng Thơ/.01 Rừng (PC).xmp.icloud'), path.join(root, 'files/preset/Nàng Thơ/01 Rừng (PC).xmp'));
  r = third.sync(); assert.strictEqual(r.damaged.length + r.waiting.length, 0); assert.strictEqual(get(third.dir, 'Nàng Thơ/01 Rừng.xmp'), 'from mac!');
  ok('damaged and not yet downloaded files are left alone until they are whole');

  fs.writeFileSync(path.join(root, 'library.json'), '{ broken'); r = win.sync(); assert(r.rebuiltIndex); assert.strictEqual(r.conflicts.length, 0); assert.strictEqual(L.check(root).damaged.length, 0);
  ok('a broken index is rebuilt from the files');

  const idx = JSON.parse(get(root, 'library.json'));
  fs.writeFileSync(path.join(root, 'library.json'), JSON.stringify({ format: L.FORMAT, schema: 0, items: Object.entries(idx.items).map(([key, v]) => ({ key, sha256: v.sha256, size: v.size })) }));
  r = mac.sync(); assert.strictEqual(r.conflicts.length + r.pulled.length, 0);
  fs.writeFileSync(path.join(root, 'library.json'), JSON.stringify({ ...idx, schema: 99 })); assert.throws(() => mac.sync(), { code: 'newer' });
  fs.writeFileSync(path.join(root, 'library.json'), JSON.stringify({ format: 'other' })); assert.throws(() => mac.sync(), { code: 'format' });
  ok('an older index is migrated, a newer one or a foreign file is not touched');

  const pack = L.exportPackage([L.folderSource('preset', win.dir, (f) => L.PRESET.test(f))], 'PC'), ipad = path.join(tmp, 'other');
  put(ipad, 'Nàng Thơ/01 Rừng.xmp', 'mine'); const st = {};
  r = L.importPackage(pack.zip, { sources: [L.folderSource('preset', ipad, (f) => L.PRESET.test(f))], state: st, device: 'x' });
  assert.strictEqual(get(ipad, 'Nàng Thơ/01 Rừng.xmp'), 'mine'); assert.strictEqual(get(ipad, 'Nàng Thơ/01 Rừng (PC) (PC).xmp') || get(ipad, 'Nàng Thơ/01 Rừng (PC 2).xmp') || get(ipad, 'Nàng Thơ/01 Rừng (PC).xmp'), 'from pc'); assert.strictEqual(r.conflicts.length, 1); assert(r.pulled.length >= 2);
  const old = zip([{ name: 'Preset/Kodak/a.xmp', data: Buffer.from('k') }, { name: 'QKFilm/Anh mau/01/b.webp', data: Buffer.from('w') }, { name: 'QKFilm/local-content.json', data: Buffer.from(JSON.stringify({ samplesSource: 'RedNote', samples: [{ file: '01\\b.webp', author: '作者' }] })) }]);
  const o2 = path.join(tmp, 'old'), smp = L.sampleSource({}, path.join(tmp, 'old-samples'));
  r = L.importPackage(old, { sources: [L.folderSource('preset', o2, (f) => L.PRESET.test(f)), smp], state: {}, device: 'x' });
  assert.strictEqual(get(o2, 'Kodak/a.xmp'), 'k'); assert.deepStrictEqual(smp.list(), { source: 'RedNote', samples: [{ file: '01/b.webp', author: '作者' }] }); assert.strictEqual(get(path.join(tmp, 'old-samples'), '01/b.webp'), 'w');
  assert.throws(() => L.importPackage(zip([{ name: 'x.txt', data: Buffer.from('x') }]), { sources: [], state: {}, device: 'x' }), { code: 'format' });
  ok('packages come in without replacing anything, also the older zips; other zips are refused');

  const evil = { format: L.FORMAT, schema: 1, items: {} }, bad = path.join(tmp, 'evil'); put(bad, 'library.json', JSON.stringify({ ...evil, items: { 'preset/../../x.xmp': { sha256: L.sha('x'), size: 1, rev: 1, by: '', at: '' } } }));
  r = L.sync({ root: bad, sources: [L.folderSource('preset', path.join(tmp, 'safe'), () => true)], state: {}, device: 'x' }); assert.strictEqual(r.pulled.length, 0); assert.strictEqual(fs.existsSync(path.join(tmp, 'x.xmp')), false);
  ok('names that point outside the folder are not followed');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(`library: ${n} checks passed`);
