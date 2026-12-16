// node tools/try-studio.js <out folder> [photo …] — opens the photo editor in a hidden window, runs it on real files and
// saves screenshots. A wider check than smoke.js; not part of npm test because it needs photos.
// QK_ROOT = another app folder to test (the Mac build tests the packaged one with it).
const { spawn } = require('child_process');
const path = require('path');
if (!process.versions.electron) {
  const c = spawn(require('electron'), [__filename, ...process.argv.slice(2).map((p) => path.resolve(p))], { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } });
  c.on('exit', (code) => process.exit(code));
} else {
  const { app, BrowserWindow, protocol } = require('electron');
  const fs = require('fs');
  const root = process.env.QK_ROOT ? path.resolve(process.env.QK_ROOT) : path.join(__dirname, '..');
  const { createStudio, SCHEME } = require(path.join(root, 'studio.js'));
  protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
  const [out, ...files] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  app.setPath('userData', path.join(out, 'data'));
  app.whenReady().then(async () => {
    const studio = createStudio({ appDir: root, installDir: root, userData: path.join(out, 'data'), documents: path.join(out, 'docs'), pictures: path.join(out, 'pics'), presetDir: () => process.env.QK_PRESETS || null, extraLibraries: [], openPath() {}, pickFolder: async () => null });
    protocol.handle(SCHEME, studio.handle);
    const phone = process.env.QK_PHONE === '1';
    const win = new BrowserWindow({ width: phone ? 412 : 1440, height: phone ? 860 : 840, show: false, useContentSize: true, webPreferences: { backgroundThrottling: false } });
    const errors = [];
    win.webContents.on('console-message', (_e, level, m) => { if (level >= 2 && !/INFO: Created TensorFlow|OpenGL error checking|landmark_projection|face_landmarker_graph|reusable_pool|onnxruntime|inference_feedback_manager/.test(m)) { errors.push(m); console.log(`[${level}] ${m}`); } });
    await win.loadURL(`${SCHEME}://app/?fresh&lang=${process.env.QK_LANG || 'vi'}${phone ? '&phone' : ''}`);
    const js = (s) => win.webContents.executeJavaScript(s, true);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let failed = 0;
    const until = async (s, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(s)) return true; await wait(200); } failed++; return false; };
    const shot = async (name) => { await wait(400); fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
    const tool = (t) => js(`document.querySelector('[data-tool-tab="${t}"]').click()`);
    console.log('library', await until('window.__studio && window.__studio.library().length > 30'), await js('window.__studio.library().length'));
    await wait(1500); await shot('0-empty');
    await js("window.QKStudio.act({ film: 'trix400' })"); await wait(800);
    let first = true;
    for (const f of files) {
      const t0 = Date.now(), size = fs.statSync(f).size, n = path.basename(f).replace(/\W+/g, '-');
      await js(`window.QKStudio.act(${JSON.stringify({ paths: [{ path: f, name: path.basename(f), size }] })})`);
      console.log(path.basename(f), 'opened', await until(`window.__studio.state.img && window.__studio.state.img.name === ${JSON.stringify(path.basename(f).replace(/\.[^.]+$/, ''))} && document.querySelector('#busy').hidden`), Date.now() - t0, 'ms', await js(`document.querySelector('#info').textContent`));
      if (first) console.log('  roll picked first is kept:', await js("(window.__studio.state.preset || {}).name")); first = false;
      await wait(1500); await tool('auto'); await shot(`${n}-1-auto`);
      await js(`window.QKStudio.act({ film: 'portra400' })`); await wait(1500); await tool('film'); await shot(`${n}-2-film`);
      await tool('color'); await shot(`${n}-3-color`);
      await tool('skin'); await js(`(() => { const c = document.querySelector('#skinOn'); if (!c.checked) c.click(); })()`);
      console.log('  faces', await until('window.__studio.state.srcFaces !== undefined', 30000), JSON.stringify(await js('window.__studio.state.srcFaces')));
      await wait(9000); await js(`document.querySelector('#healOn').checked || document.querySelector('#healOn').click()`); await wait(7000); await shot(`${n}-4-skin`);
      console.log('  skin:', await js(`document.querySelector('#skinInfo').textContent + ' | ' + document.querySelector('#healInfo').textContent`));
      const t1 = Date.now(); await js(`document.querySelector('#btnExport').click()`);
      console.log('  exported', await until(`/Đã lưu|Saved|Lỗi/.test(document.querySelector('#toast').textContent)`, 90000), Date.now() - t1, 'ms', await js(`document.querySelector('#toast').textContent`));
      if (/Lỗi|Error/.test(await js(`document.querySelector('#toast').textContent`))) failed++;
    }
    if (process.env.QK_LANG === 'en') console.log('not translated:', await js(`(() => { const o = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const n = w.currentNode; if (!n.parentElement.closest('script,style,.tile,.asset') && /[À-ỹĐđ]/.test(n.data)) o.add(n.data.trim()); } document.querySelectorAll('[title],[placeholder],[aria-label]').forEach((e) => { if (e.closest('.tile,.asset')) return; for (const a of ['title','placeholder','aria-label']) if (/[À-ỹĐđ]/.test(e.getAttribute(a) || '')) o.add(a + ': ' + e.getAttribute(a)); }); return [...o]; })()`));
    console.log('errors', errors.length, 'failed steps', failed);
    app.exit(errors.length || failed ? 1 : 0);
  }).catch((e) => { console.error(e); app.exit(2); });
}
