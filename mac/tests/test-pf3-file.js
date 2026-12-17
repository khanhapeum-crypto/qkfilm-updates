// node tools/test-pf3-file.js [folder with .pf2/.pf3] — the Picture Style reader/writer (app/js/pf3-file.js).
// Real files are read, checked against their own checksum, written again and compared byte for byte.
const assert = require('assert'), fs = require('fs'), path = require('path');
global.window = global;
PF = { i18n: { t: (vi) => vi, DATA_EN: {} } };
for (const f of ['color', 'film-luts', 'added-films', 'more-films']) require(`../app/js/${f}.js`);
PF.pf3 = require('../app/js/pf3.js');
const file = require('../app/js/pf3-file.js'), { color } = PF;
let n = 0;
const ok = (m) => { n++; console.log('  ✓ ' + m); };
const eq = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

// 1. the rolls that come with their own Picture Style file
let pf3 = 0, pf2 = 0;
for (const f of PF.ADDED_FILMS.filter((x) => PF.ADDED_PF[x.id])) {
  const raw = Uint8Array.from(Buffer.from(PF.ADDED_PF[f.id], 'base64')), p = file.parse(raw);
  if (p.version === 0x30) {
    assert(eq(file.writeRecords(file.readRecords(raw).fields), raw), f.name + ' does not write back the same');
    const want = color.decodeLUT(PF.ADDED_LUTS[f.id], 33); // what the app shows for this roll
    let max = 0;
    for (let i = 0; i < want.data.length; i++) max = Math.max(max, Math.abs(want.data[i] - p.lut.data[i]));
    assert(max <= .5 / 255 + 1e-6, `${f.name}: table differs from the preview by ${max}`);
    pf3++;
  } else { assert.strictEqual(p.version, 0x20); assert.strictEqual(p.lut, null); pf2++; }
  assert(p.base && p.name, f.name);
}
ok(`${pf3} Canon .pf3 files write back byte for byte, and their tables equal the previews; ${pf2} .pf2 files read`);

// 2. a folder of real files, when given
if (process.argv[2]) {
  let good = 0; const not = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.pf[23]$/i.test(p)) { try { const raw = fs.readFileSync(p), r = file.readRecords(raw); const w = file.writeRecords(r.fields); w.set(raw.subarray(0, 4)); assert(eq(w, raw.subarray(0, w.length))); good++; } catch (x) { not.push(`${e.name}: ${x.message}`); } } });
  walk(process.argv[2]);
  ok(`${good} more files round trip; not read: ${not.length ? not.join(' | ') : 'none'}`);
}

// 3. every film becomes a .pf3 that holds the same colours
let worst = 0;
for (const id of Object.keys(PF.FILM_LUTS)) {
  const lut = color.decodeLUT(PF.FILM_LUTS[id], PF.FILM_LUT_SIZE), bytes = file.build({ name: 'Phim ' + id, base: 'Standard', look: (r, g, b) => color.sample(lut, r, g, b) }), p = file.parse(bytes);
  assert.strictEqual(bytes.length, 434511); assert.strictEqual(p.base, 'Standard'); assert.strictEqual(p.name, ('Phim ' + id).slice(0, 31));
  for (let i = 0; i < lut.data.length; i++) worst = Math.max(worst, Math.abs(lut.data[i] - p.lut.data[i]));
}
assert(worst <= .5 / 4095 + 1e-6, `worst ${worst}`);
ok(`20 films stored whole: largest difference ${(worst * 255).toFixed(3)}/255 (the fitted kind is off by up to 77/255)`);

// 4. the records follow the order, kinds and sizes of Canon's own file
{
  const canon = file.readRecords(Uint8Array.from(Buffer.from(PF.ADDED_PF.proneg, 'base64'))).fields, mine = file.readRecords(file.build({ name: 'x', base: 'Neutral', look: (...v) => v })).fields;
  assert.deepStrictEqual([...mine.keys()], [...canon.keys()]);
  for (const [id, f] of mine) { assert.strictEqual(f.kind, canon.get(id).kind, id.toString(16)); if (![0x1023, 0x102b, 0x1008].includes(id)) assert.strictEqual(f.data.length, canon.get(id).data.length, id.toString(16)); } // those three grow with the edited colour points
  ok('same records, order, kinds and sizes as a file made by Canon software');
}

// 5. the fitted kind, and what must be refused
{
  const fitted = PF.pf3.fit((r, g, b) => [r ** .9, g, b ** 1.1]), bytes = file.build({ name: 'Khớp', base: 'Neutral', fitted }), table = file.readRecords(bytes).fields.get(0x1070).data, plain = file.readRecords(file.build({ name: 'x', look: (...v) => v })).fields.get(0x1070).data;
  assert(table.every((x, i) => x === plain[i]), 'the tables must change nothing, or tools that use both apply the look twice');
  const got = file.parse(bytes).lut, want = PF.pf3.fittedLUT(fitted, 33);
  let max = 0; for (let i = 0; i < got.data.length; i++) max = Math.max(max, Math.abs(got.data[i] - want.data[i]));
  assert(max < 1 / 255, 'stored parameters give ' + max); // curves are stored in whole 1/255 steps
  ok(`fitted kind: neutral tables, and the parameters in the file give the fitted colours (largest difference ${(max * 255).toFixed(2)}/255)`);
  assert.throws(() => file.build({ name: 'x', fitted, look: (...v) => v })); assert.throws(() => file.build({ name: 'x', look: () => [NaN, 0, 0] }));
  const hit = Uint8Array.from(bytes); hit[200000] ^= 1; assert.throws(() => file.parse(hit)); assert.throws(() => file.parse(bytes.subarray(0, 5000))); assert.throws(() => file.parse(new Uint8Array(64)));
  ok('damaged, cut and foreign files are refused');
}
console.log(`pf3-file: ${n} checks passed`);
