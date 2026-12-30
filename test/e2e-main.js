// End-to-end check in a real Electron window. Run: npx electron test/e2e-main.js
// Drives the shell and every module, then prints a JSON report and exits 0 (all pass) or 1.
const { app, BrowserWindow, clipboard, ClipboardItem } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'pattern-studio-e2e-'));
const results = [];
const errors = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`CHECK ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ' :: ' + detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let mainSeen = false;
app.on('browser-window-created', (_e, win) => {
  if (mainSeen) return; // later windows are the vector tool pop-out
  mainSeen = true;
  win.webContents.on('console-message', (e) => {
    const level = e.level ?? e.params?.level;
    const msg = e.message ?? e.params?.message;
    if (level === 'error' || level === 3) errors.push(msg);
  });
  win.webContents.session.on('will-download', (_ev, item) => item.setSavePath(path.join(OUT, item.getFilename())));
  win.webContents.once('did-finish-load', () => run(win).catch((err) => { check('runner', false, String(err.stack || err)); finish(win); }));
});

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'pattern-studio-profile-'))); // fresh profile each run
require('../main.js');

const frameOf = (win, name) => win.webContents.mainFrame.frames.find((f) => f.url.includes(`/modules/${name}.html`));
async function inFrame(win, name, js) {
  for (let i = 0; i < 100; i++) {
    const f = frameOf(win, name);
    if (f) {
      try { return await f.executeJavaScript(js); } catch (err) { if (i > 90) throw err; }
    }
    await sleep(100);
  }
  throw new Error(`frame ${name} not found`);
}
const shell = (win, js) => win.webContents.executeJavaScript(js);
async function open(win, name) {
  await shell(win, `document.querySelector('.nav[data-view="${name}"]').click()`);
  await inFrame(win, name, `new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r))`);
  await sleep(800);
}
async function waitFile(re, ms = 8000) {
  for (let t = 0; t < ms; t += 200) {
    const f = fs.readdirSync(OUT).find((n) => re.test(n));
    if (f && fs.statSync(path.join(OUT, f)).size > 0) { await sleep(300); return path.join(OUT, f); }
    await sleep(200);
  }
  return null;
}
async function frameOrigin(win) {
  return shell(win, `(() => { const r = document.querySelector('.view.on iframe').getBoundingClientRect(); return [r.left, r.top]; })()`);
}
async function mouseClick(win, x, y, clickCount = 1) {
  const ev = { x: Math.round(x), y: Math.round(y), button: 'left', clickCount };
  win.webContents.sendInputEvent({ type: 'mouseDown', ...ev });
  win.webContents.sendInputEvent({ type: 'mouseUp', ...ev });
  await sleep(120);
}

async function run(win) {
  await sleep(1200);
  check('shell title', (await shell(win, 'document.title')).includes('Pattern Studio'));

  // Language: English everywhere
  await shell(win, `document.querySelector('#langSeg [data-lang="en"]').click()`);
  check('shell in English', (await shell(win, `document.querySelector('[data-t="navKaleido"]').textContent`)) === 'Kaleidoscope');
  check('trace is a source; one vector entry; library at the bottom of the left panel', await shell(win, `[...document.querySelectorAll('.rail > *')].findIndex((e) => e.dataset.view === 'trace') < [...document.querySelectorAll('.rail > *')].findIndex((e) => e.dataset.t === 'grpPattern') && document.querySelectorAll('.nav[data-view="vector"]').length === 1 && !document.querySelector('.home #libGrid') && !!document.querySelector('.rail #libGrid') && !!document.querySelector('.rail .add-k')`));

  // Import a PNG: two routes, bitmap seamless exports PNG only
  const routes = await shell(win, `new Promise(async (r) => {
    const c = document.createElement('canvas'); c.width = 200; c.height = 160;
    const g = c.getContext('2d'); g.fillStyle = '#2e6f8e'; g.fillRect(0, 0, 200, 160); g.fillStyle = '#e3c34a'; g.beginPath(); g.arc(80, 70, 40, 0, 7); g.fill();
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'test-img.png', { type: 'image/png' }));
    const input = document.getElementById('importFile'); input.files = dt.files; input.dispatchEvent(new Event('change'));
    setTimeout(() => r([...document.querySelectorAll('#routeBtns .btn')].map((b) => b.textContent)), 600);
  })`);
  check('PNG import offers bitmap seamless and bitmap to vector', routes.length === 2 && /Bitmap seamless/.test(routes[0]) && /Bitmap to vector/.test(routes[1]), JSON.stringify(routes));
  await shell(win, `document.querySelector('#routeBtns .btn').click()`);
  await sleep(2500);
  check('seamless got the image', await inFrame(win, 'seamless', `document.getElementById('dropOverlay').classList.contains('hidden')`));
  await inFrame(win, 'seamless', `document.getElementById('exportBtn').click()`);
  const rsel = await inFrame(win, 'seamless', `(() => { const b = document.getElementById('frameSelBtn'); const a = b.textContent; b.click(); const c = b.textContent + '|' + b.classList.contains('active'); b.click(); return a + '|' + c + '|' + b.textContent; })()`);
  check('raster seamless has Select frame / Unselect frame', rsel === 'Select frame|Unselect frame|true|Select frame', rsel);
  const pngTile = await waitFile(/^test-img-.*\.png$/, 15000);
  check('bitmap seamless saves PNG directly', pngTile && fs.readFileSync(pngTile).subarray(1, 4).toString() === 'PNG', pngTile);

  // Marbling: English text, export JPG through the shared dialog
  await open(win, 'marbling');
  const mTool = await inFrame(win, 'marbling', `window.__studio.panelDoc().querySelector('[data-tool="tine"] span').textContent`);
  check('marbling translated', mTool === 'Stylus', mTool);
  await inFrame(win, 'marbling', `(() => { const D = window.__studio.panelDoc(); D.getElementById('btnSplatter').click(); D.getElementById('btnExport').click(); })()`);
  const msvg = await waitFile(/^ebru-marble-.*\.svg$/);
  const mtext = msvg ? fs.readFileSync(msvg, 'utf8') : '';
  const fills = new Set((mtext.match(/fill="[^"]+"/g) || []));
  check('marbling saves vector SVG; random splatter uses only the selected colour', /<svg[^>]*viewBox="0 0 900 675"/.test(mtext) && (mtext.match(/<path /g) || []).length > 5 && fills.size === 2, msvg + ' ' + [...fills].join(','));
  await shell(win, `(() => { const t = document.getElementById('cmykToggle'); if (!t.checked) t.click(); })()`);
  const marble = await inFrame(win, 'marbling', `new Promise((r) => {
    const D = window.__studio.panelDoc();
    const res = { popped: D !== document, slots: D.querySelectorAll('#dropGrid .drop-slot').length, noDemo: !D.getElementById('btnPreset') };
    const empty = D.querySelector('#dropGrid .drop-slot.empty .drop-btn');
    empty.click();
    const pop = D.querySelector('.studio-cmyk-pop');
    res.cmykPicker = !!pop && [...pop.querySelectorAll('input[type=range]')].every((r) => r.style.background.includes('linear-gradient'));
    const c = pop.querySelector('[data-n="0"]'); c.value = '60'; c.dispatchEvent(new Event('input', { bubbles: true }));
    const filled = D.querySelectorAll('#dropGrid .drop-slot:not(.empty)').length;
    D.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    D.querySelector('#dropGrid .drop-slot.on .drop-del').click();
    res.addThenClear = filled === 9 && D.querySelectorAll('#dropGrid .drop-slot:not(.empty)').length === 8;
    res.paperSlots = D.querySelectorAll('#paperCustom .paper-slot').length;
    D.querySelector('#paperCustom .paper-slot.empty').click();
    const pp = D.querySelector('.studio-cmyk-pop'); const k = pp.querySelector('[data-n="3"]'); k.value = '30'; k.dispatchEvent(new Event('input', { bubbles: true }));
    res.customPaper = !!D.querySelector('#paperCustom .paper-slot.on');
    setTimeout(() => r(res), 100);
  })`);
  check('marbling panel pops out; 16 drops with CMYK picker, add and clear; 5 custom papers; no demo',
    marble.popped && marble.slots === 16 && marble.noDemo && marble.cmykPicker && marble.addThenClear && marble.paperSlots === 5 && marble.customPaper, JSON.stringify(marble));

  // Vector: tool panel pops out into its own window
  await open(win, 'vector');
  await sleep(800);
  const layout = await inFrame(win, 'vector', `(() => {
    const T = window.__studio.toolDoc();
    return { popped: T !== document, noRight: !document.querySelector('.sidebar-right'),
      noAddInSidebar: !document.querySelector('.sidebar [data-add]'), noLeaf: !T.querySelector('[data-add="leaf"]'),
      layersInPanel: !!T.querySelector('#toolPanel #layerList') };
  })()`);
  check('tool panel popped out, old panels cleaned up, leaf tool gone', Object.values(layout).every(Boolean), JSON.stringify(layout));
  const start = await inFrame(win, 'vector', `(() => {
    const T = window.__studio.toolDoc();
    return { empty: T.querySelectorAll('#layerList .layer-item').length === 0, bgNone: T.getElementById('bgTransChk').checked,
      tools: [...T.querySelectorAll('#addToolGrid [data-add]')].map(b => b.dataset.add).join(','),
      noCmykSection: !T.querySelector('[data-sec="cmyk"]') && !document.querySelector('.sidebar #bgColorInput'), convertInTools: !!T.querySelector('#addToolGrid #toPathBtn') };
  })()`);
  check('starts empty, background None; toolbox has Convert to path instead of diamond; no CMYK section', start.empty && start.bgNone && start.tools === 'circle,polygon,star' && start.noCmykSection && start.convertInTools, JSON.stringify(start));
  check('tool panel window exists', BrowserWindow.getAllWindows().length === 2, String(BrowserWindow.getAllWindows().length));

  const views = await inFrame(win, 'vector', `new Promise((r) => {
    const T = window.__studio.toolDoc();
    const s = document.getElementById('sizeSlider'); s.value = '300'; s.dispatchEvent(new Event('input', { bubbles: true }));
    const badge = document.getElementById('tileDimText').textContent;
    s.value = '240'; s.dispatchEvent(new Event('input', { bubbles: true }));
    const btns = [...document.querySelectorAll('#viewModeSeg button')].map((b) => b.dataset.view).join(',');
    const hiddenPreview = getComputedStyle(document.querySelector('.pane-preview')).display === 'none';
    T.querySelector('[data-add="star"]').click();
    T.querySelector('#fillTypeSeg [data-ftype="linear"]').click();
    T.getElementById('inpFill').click();
    const pop = T.querySelector('.studio-cmyk-pop');
    const cmykPick = !!pop && [...pop.querySelectorAll('input[type=range]')].every((r) => r.style.background.includes('linear-gradient'));
    document.querySelector('#viewModeSeg [data-view="pattern"]').click();
    setTimeout(() => {
      const pv = document.getElementById('prevSvg').innerHTML;
      const ref = (pv.match(/url\\(#(sg-\\d+)\\)/) || [])[1];
      const res = { badge, btns, hiddenPreview, cmykPick, editHidden: getComputedStyle(document.querySelector('.pane-edit')).display === 'none', tiles: pv.length > 200,
        gradient: !!ref && pv.includes('id="' + ref + '"') && !document.getElementById('editSvg').innerHTML };
      document.querySelector('#viewModeSeg [data-view="source"]').click();
      document.getElementById('newSheetBtn').click();
      res.blank = T.querySelectorAll('#layerList .layer-item').length === 0 && document.getElementById('tileDimText').textContent === '240 × 240';
      r(res);
    }, 300);
  })`);
  check('vector seamless: Source/Pattern views (gradients show in Pattern), CMYK picker for colours, badge, New blank', views.btns === 'source,pattern' && views.hiddenPreview && views.editHidden && views.tiles && views.gradient && views.cmykPick && views.badge === '300 × 300' && views.blank, JSON.stringify(views));

  // Frame rotation: the frame and the repeat turn, the artwork stays still
  const rot = await inFrame(win, 'vector', `(() => {
    const T = window.__studio.toolDoc();
    T.querySelector('[data-add="star"]').click();
    const lastTf = () => [...document.querySelectorAll('#editSvg [data-obj-id]')].pop().getAttribute('transform');
    const tf0 = lastTf();
    document.querySelector('[data-frot="45"]').click();
    const ed = document.getElementById('editSvg').innerHTML;
    const r = { frame: /rotate\\(45\\)/.test(ed), still: lastTf() === tf0, label: document.getElementById('frameRotVal').textContent };
    document.querySelector('[data-frot="0"]').click();
    T.getElementById('delObjBtn').click();
    return r;
  })()`);
  check('frame rotates like raster seamless; artwork stays still', rot.frame && rot.still && rot.label === '45°', JSON.stringify(rot));

  // Select frame: the frame turns yellow and its handle works; unselected it is dim and fixed
  const dragHandle = async () => {
    const h = await inFrame(win, 'vector', `(() => { const b = document.querySelector('[data-frame-rot]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
    const o = await frameOrigin(win);
    const sx = o[0] + h[0], sy = o[1] + h[1];
    win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(sx), y: Math.round(sy), button: 'left', clickCount: 1 });
    for (let i = 1; i <= 6; i++) { win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(sx + i * 20), y: Math.round(sy + i * 6), button: 'left', modifiers: ['leftButtonDown'] }); await sleep(20); }
    win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(sx + 120), y: Math.round(sy + 36), button: 'left', clickCount: 1 });
    await sleep(200);
    return inFrame(win, 'vector', `document.getElementById('frameRotVal').textContent`);
  };
  const op = () => inFrame(win, 'vector', `document.querySelector('[data-frame-rot]').parentNode.getAttribute('opacity') + '|' + document.querySelector('[data-frame-rot]').getAttribute('stroke')`);
  const dimState = await op();
  const fixedRot = await dragHandle();
  await inFrame(win, 'vector', `document.getElementById('moveFrameBtn').click()`);
  const selState = await op();
  const selLabel = await inFrame(win, 'vector', `document.getElementById('moveFrameBtn').textContent`);
  const turnedRot = await dragHandle();
  await inFrame(win, 'vector', `(() => { document.getElementById('moveFrameBtn').click(); document.querySelector('[data-frot="0"]').click(); })()`);
  const backLabel = await inFrame(win, 'vector', `document.getElementById('moveFrameBtn').textContent`);
  // Size handle: drag the corner outwards while the frame is selected
  await inFrame(win, 'vector', `document.getElementById('moveFrameBtn').click()`);
  const sizeBefore = await inFrame(win, 'vector', `document.getElementById('sizeSlider').value`);
  {
    const c = await inFrame(win, 'vector', `(() => { const b = document.querySelector('[data-frame-handle="size-br"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
    const o = await frameOrigin(win);
    const sx = o[0] + c[0], sy = o[1] + c[1];
    win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(sx), y: Math.round(sy), button: 'left', clickCount: 1 });
    for (let i = 1; i <= 5; i++) { win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(sx + i * 8), y: Math.round(sy + i * 8), button: 'left', modifiers: ['leftButtonDown'] }); await sleep(20); }
    win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(sx + 40), y: Math.round(sy + 40), button: 'left', clickCount: 1 });
    await sleep(200);
  }
  const sizeAfter = await inFrame(win, 'vector', `document.getElementById('sizeSlider').value`);
  await inFrame(win, 'vector', `(() => { document.getElementById('moveFrameBtn').click(); const s = document.getElementById('sizeSlider'); s.value = '240'; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('selected vector frame resizes with its corner handle', +sizeAfter >= +sizeBefore + 30, `${sizeBefore} -> ${sizeAfter}`);
  check('Select frame: yellow and draggable when selected, dim and fixed when not',
    dimState === '0.35|#7c8496' && fixedRot === '0°' && selState === '1|#facc15' && selLabel === 'Unselect frame' && turnedRot !== '0°' && backLabel === 'Select frame',
    JSON.stringify({ dimState, fixedRot, selState, selLabel, turnedRot, backLabel }));

  // Gradient with explicit start and end colours
  const grad = await inFrame(win, 'vector', `(() => {
    const T = window.__studio.toolDoc();
    T.querySelector('[data-add="circle"]').click();
    T.querySelector('#fillTypeSeg [data-ftype="linear"]').click();
    const set = (id, v) => { const el = T.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    const bar = T.querySelector('#gradEditor .sge-bar'), r = bar.getBoundingClientRect();
    bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + 5 }));
    const c = T.querySelector('#gradEditor input[type=color]');
    c.value = '#7a9e8c'; c.dispatchEvent(new Event('input', { bubbles: true }));
    const svg = document.getElementById('editSvg').innerHTML;
    const lg = (svg.match(/<linearGradient[^>]*>(.*?)<\\/linearGradient>/) || [])[1] || '';
    return { lin: /<linearGradient id="sg-\\d+"/.test(svg), threeStops: (lg.match(/<stop /g) || []).length === 3,
      inner: /offset="0\\.5" stop-color="#7a9e8c"/.test(lg) };
  })()`);
  check('gradient gets an inner colour stop', Object.values(grad).every(Boolean), JSON.stringify(grad));
  check('vector UI in English', (await inFrame(win, 'vector', `window.__studio.toolDoc().querySelector('[data-ftype="radial"]').textContent`)) === 'Elliptical');
  await inFrame(win, 'vector', `window.__studio.toolDoc().getElementById('toLibBtn').click()`);
  check('element saved to library', (await shell(win, 'StudioHub.library.length')) >= 1);
  await inFrame(win, 'vector', `document.getElementById('exportBtn').click()`);
  const vsvg = await waitFile(/^vector-.*\.svg$/);
  check('vector seamless saves SVG directly, keeping the gradient', vsvg && /linearGradient/.test(fs.readFileSync(vsvg, 'utf8')), vsvg);
  check('Add to kaleidoscope button is the coloured one', await inFrame(win, 'vector', `window.__studio.toolDoc().getElementById('toLibBtn').classList.contains('studio-add-k')`));

  // Freehand pen with real mouse input, then node editing
  const origin = await shell(win, `(() => { const r = document.querySelector('.view.on iframe').getBoundingClientRect(); return [r.left, r.top]; })()`);
  const wrap = await inFrame(win, 'vector', `(() => { const r = document.getElementById('editWrap').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const cx = origin[0] + wrap[0] + wrap[2] * 0.3, cy = origin[1] + wrap[1] + wrap[3] * 0.3;
  const drag = async (pts) => {
    const send = (type, [x, y]) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] });
    send('mouseDown', pts[0]);
    for (const p of pts.slice(1)) { send('mouseMove', p); await sleep(16); }
    send('mouseUp', pts[pts.length - 1]);
    await sleep(300);
  };
  await inFrame(win, 'vector', `window.__studio.toolDoc().getElementById('drawModeBtn').click()`);
  const loop = Array.from({ length: 26 }, (_, i) => [cx + 40 * Math.cos(i / 25 * 2 * Math.PI), cy + 30 * Math.sin(i / 25 * 2 * Math.PI)]);
  await drag(loop);
  const pen = await inFrame(win, 'vector', `(() => {
    const T = window.__studio.toolDoc();
    const last = [...document.querySelectorAll('#editSvg [data-obj-id] path')].pop();
    return { path: !!last, closed: last && / Z$/.test(last.getAttribute('d')), nodesBtn: !T.getElementById('editNodesBtn').disabled };
  })()`);
  check('pen draws a closed freehand path', pen.path && pen.closed && pen.nodesBtn, JSON.stringify(pen));
  await inFrame(win, 'vector', `(() => { const T = window.__studio.toolDoc(); T.getElementById('editNodesBtn').click(); })()`);
  await sleep(200);
  const node = await inFrame(win, 'vector', `(() => { const c = document.querySelector('#editSvg [data-node="0"]'); if (!c) return null; const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, [...document.querySelectorAll('#editSvg [data-obj-id] path')].pop().getAttribute('d')]; })()`);
  if (node) {
    const nx = origin[0] + node[0], ny = origin[1] + node[1];
    await drag([[nx, ny], [nx + 10, ny + 8], [nx + 25, ny + 20], [nx + 35, ny + 28]]);
  }
  const dAfter = await inFrame(win, 'vector', `[...document.querySelectorAll('#editSvg [data-obj-id] path')].pop().getAttribute('d')`);
  check('dragging a node reshapes the path', node && dAfter !== node[2], node ? 'changed' : 'no node handles');

  // Shape counts, convert to path, sharp and smooth nodes, shape operations
  const shapes = await inFrame(win, 'vector', `(() => {
    const T = window.__studio.toolDoc();
    const n = T.getElementById('newPolySides'); n.value = '8'; n.dispatchEvent(new Event('input', { bubbles: true }));
    T.querySelector('[data-add="polygon"]').click();
    const polyEl = [...document.querySelectorAll('#editSvg [data-obj-id] polygon')].pop();
    const sides8 = !!polyEl && polyEl.getAttribute('points').trim().split(/\s+/).length === 8;
    const noRect = !T.querySelector('[data-add="rect"]') && !T.querySelector('[data-add="diamond"]');
    T.getElementById('toPathBtn').click();
    const sq = document.querySelectorAll('#editSvg rect[data-node]').length;
    T.getElementById('nodeSmoothBtn').click();
    const round = document.querySelectorAll('#editSvg circle[data-node]').length;
    T.getElementById('tpSelect').click();
    T.querySelector('[data-add="circle"]').click();
    const rows = () => [...T.querySelectorAll('#layerList .layer-item')];
    const before = rows().length;
    rows()[1].querySelector('.layer-name').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    T.getElementById('opIntersectBtn').click();
    const after = rows().length;
    const top = document.querySelectorAll('#editSvg [data-obj-id]');
    const d = top[top.length - 1].querySelector('path')?.getAttribute('d') || '';
    return { noRect, sides8, sq, round, merged: after === before - 1, isPath: / Z$/.test(d) };
  })()`);
  check('shape counts, convert to path, sharp/smooth nodes, intersect', shapes.noRect && shapes.sq === 8 && shapes.round === 8 && shapes.merged && shapes.isPath, JSON.stringify(shapes));

  // Straight-line pen: click nodes, click the first node to close
  const o2 = await frameOrigin(win);
  const wr = await inFrame(win, 'vector', `(() => { const r = document.getElementById('editWrap').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const at = (fx, fy) => [o2[0] + wr[0] + wr[2] * fx, o2[1] + wr[1] + wr[3] * fy];
  await inFrame(win, 'vector', `window.__studio.toolDoc().getElementById('lineToolBtn').click()`);
  for (const [fx, fy] of [[0.15, 0.7], [0.3, 0.7], [0.22, 0.85], [0.15, 0.7]]) await mouseClick(win, ...at(fx, fy));
  const lastD = () => inFrame(win, 'vector', `[...document.querySelectorAll('#editSvg [data-obj-id] path')].pop().getAttribute('d')`);
  const closedLine = await lastD();
  check('pen draws a closed straight-line shape', / Z$/.test(closedLine) && (closedLine.match(/C/g) || []).length === 3, closedLine);
  // An open line, finished with a double-click, then closed with the Close shape action
  await inFrame(win, 'vector', `window.__studio.toolDoc().getElementById('lineToolBtn').click()`);
  for (const [fx, fy, n] of [[0.6, 0.15, 1], [0.8, 0.2, 1], [0.7, 0.35, 1], [0.7, 0.35, 2]]) await mouseClick(win, ...at(fx, fy), n);
  await inFrame(win, 'vector', `new Promise((r) => { document.getElementById('editWrap').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); setTimeout(r, 100); })`);
  const openLine = await lastD();
  const closeBtn = await inFrame(win, 'vector', `(() => { const T = window.__studio.toolDoc(); const off = T.getElementById('closePathBtn').disabled && T.getElementById('propPathWrap').classList.contains('off'); T.getElementById('editNodesBtn').click(); const b = T.getElementById('closePathBtn'); const en = !b.disabled; b.click(); return off && en; })()`);
  const nowClosed = await lastD();
  check('node menu greyed out until node mode; Close shape closes an open line', !/ Z$/.test(openLine) && closeBtn && / Z$/.test(nowClosed), `${openLine} | ${nowClosed}`);
  // Node mode (still on): clicking on the line adds a node
  await sleep(200);
  const seg = await inFrame(win, 'vector', `(() => { const n = [...document.querySelectorAll('#editSvg [data-node]')].map((e) => e.getBoundingClientRect()); const a = n[0], b = n[1]; return { count: n.length, x: (a.left + a.width / 2 + b.left + b.width / 2) / 2, y: (a.top + a.height / 2 + b.top + b.height / 2) / 2 }; })()`);
  await mouseClick(win, o2[0] + seg.x, o2[1] + seg.y);
  const nodesAfter = await inFrame(win, 'vector', `document.querySelectorAll('#editSvg [data-node]').length`);
  check('clicking a line in node mode adds a node', nodesAfter === seg.count + 1, `${seg.count} -> ${nodesAfter}`);
  await inFrame(win, 'vector', `window.__studio.toolDoc().getElementById('tpSelect').click()`);

  // Clipboard: paste Inkscape's SVG format at its real size, copy shapes out as SVG, paste plain-text SVG
  const inkSvg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="20mm" height="10mm" viewBox="0 0 20 10"><rect width="20" height="10" fill="#4b7365"/></svg>';
  const RAW = (f) => `electron application/osclipboard;format="${f}"`;
  await clipboard.write([new ClipboardItem({ [RAW('image/x-inkscape-svg')]: new Blob([inkSvg]) })]);
  const layerCount = () => inFrame(win, 'vector', `window.__studio.toolDoc().querySelectorAll('#layerList .layer-item').length`);
  const n0 = await layerCount();
  await inFrame(win, 'vector', `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true }))`);
  await sleep(500);
  const pastedW = await inFrame(win, 'vector', `String(Math.round([...document.querySelectorAll('#editSvg [data-obj-id]')].pop().getBBox().width))`);
  const n1 = await layerCount();
  await inFrame(win, 'vector', `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true }))`);
  await sleep(400);
  // (Electron on Linux reads image/svg+xml back as empty; other programs read it fine, so check Inkscape's copy here.)
  const outItem = (await clipboard.read()).find((it) => it.types.includes(RAW('image/x-inkscape-svg')));
  const copiedOut = outItem ? await (await outItem.getType(RAW('image/x-inkscape-svg'))).text() : '';
  await clipboard.writeText('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>');
  await inFrame(win, 'vector', `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true }))`);
  await sleep(500);
  const n2 = await layerCount();
  const noCopySvg = await inFrame(win, 'vector', `!document.getElementById('copySvgBtn')`);
  check('clipboard: paste Inkscape SVG at real size, copy shapes as SVG, paste SVG text; no Copy SVG button',
    n1 === n0 + 1 && pastedW === '76' && /<svg[\s>]/.test(copiedOut) && copiedOut.includes('#4b7365') && n2 === n1 + 1 && noCopySvg,
    JSON.stringify({ n0, n1, n2, pastedW, copied: copiedOut.slice(0, 80), noCopySvg }));

  // Pasted multi-object SVG (Inkscape-style layer group): Ungroup splits it, Convert to path makes a piece editable
  await clipboard.writeText('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"><defs><linearGradient id="g1"><stop offset="0" stop-color="#2a4a4e"/><stop offset="1" stop-color="#e9c46a"/></linearGradient></defs><g id="layer1"><rect x="0" y="0" width="16" height="20" fill="#b8503c"/><circle cx="30" cy="10" r="9" fill="url(#g1)"/></g></svg>');
  const split = await inFrame(win, 'vector', `new Promise(async (r) => {
    const T = window.__studio.toolDoc();
    const rows = () => T.querySelectorAll('#layerList .layer-item').length;
    document.querySelector('[data-frot="0"]').click();
    const n0 = rows();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true }));
    await new Promise((res) => setTimeout(res, 500));
    const n1 = rows();
    const canUngroup = !T.getElementById('ungroupBtn').disabled;
    T.getElementById('ungroupBtn').click();
    const n2 = rows();
    const lastEl = [...document.querySelectorAll('#editSvg [data-obj-id]')].pop();
    const m = /translate\\(([-\\d.]+)\\s+([-\\d.]+)\\)/.exec(lastEl.getAttribute('transform') || '') || [0, 0, 0];
    const circle = { x: Math.round(+m[1]), w: Math.round(lastEl.getBBox().width) };
    // the circle piece is selected (last); keep only it selected and convert
    T.querySelector('#layerList .layer-item .layer-name').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const canConvert = !T.getElementById('toPathBtn').disabled;
    T.getElementById('toPathBtn').click();
    const ed = document.getElementById('editSvg').innerHTML;
    r({ n0, n1, n2, canUngroup, circle, canConvert, nodes: document.querySelectorAll('#editSvg [data-node]').length,
      gradient: /<linearGradient id="sg-\\d+"[^>]*>.*stop-color="#e9c46a"/.test(ed), nodeMode: T.getElementById('editNodesBtn').classList.contains('active') });
  })`);
  check('pasted SVG: Ungroup splits it into pieces in place; Convert to path makes a piece editable with its gradient',
    split.n1 === split.n0 + 1 && split.canUngroup && split.n2 === split.n0 + 2 && Math.abs(split.circle.x - 10) <= 1 && Math.abs(split.circle.w - 18) <= 1
      && split.canConvert && split.nodes >= 4 && split.gradient && split.nodeMode, JSON.stringify(split));
  await inFrame(win, 'vector', `window.__studio.toolDoc().getElementById('tpSelect').click()`);

  // Group and ungroup with multi-select in the layer list
  const grp = await inFrame(win, 'vector', `(() => {
    const T = window.__studio.toolDoc();
    T.querySelector('[data-sec="layers"] .tp-sec-h').click();
    const open = T.querySelector('[data-sec="layers"]').classList.contains('open');
    T.querySelector('[data-add="circle"]').click();
    T.querySelector('[data-add="star"]').click();
    const rows = () => [...T.querySelectorAll('#layerList .layer-item')];
    const n = rows().length;
    rows()[1].querySelector('.layer-name').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    T.getElementById('groupBtn').click();
    const grouped = rows().length === n - 1 && /Group \\(2\\)/.test(rows()[0].textContent);
    T.getElementById('ungroupBtn').click();
    const ungrouped = rows().length === n && !/Group/.test(rows()[0].textContent);
    return { open, grouped, ungrouped };
  })()`);
  check('layers expand; group and ungroup work', grp.open && grp.grouped && grp.ungrouped, JSON.stringify(grp));

  // Imported SVG is sanitised and scoped; layer names are escaped
  const evil = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>.st0{fill:#f00}</style>' +
    '<rect class="st0" width="10" height="10" onclick="window.__pwn=1"/><a href="https://example.com"><circle r="2"/></a>' +
    '<foreignObject><img xmlns="http://www.w3.org/1999/xhtml" src="x" onerror="window.__pwn=2"/></foreignObject></svg>';
  await inFrame(win, 'vector', `window.__studio.receive({ kind: 'svg', svg: ${JSON.stringify(evil)}, name: '<img src=x onerror="window.__pwn=3">' })`);
  await sleep(1200);
  const safe = await inFrame(win, 'vector', `(() => {
    const h = document.getElementById('editSvg').innerHTML;
    return { pwn: window.__pwn || 0, onclick: /onclick|onerror/.test(h), anchor: /<a[\\s>]/.test(h), fo: /foreignObject/i.test(h),
      scoped: /class="i\\d+-st0"/.test(h) && /\\.i\\d+-st0\\s*\\{/.test(h),
      label: [...window.__studio.toolDoc().querySelectorAll('#layerList .layer-name')].some(n => n.textContent.includes('<img')) };
  })()`);
  check('imported SVG sanitised and scoped', !safe.pwn && !safe.onclick && !safe.anchor && !safe.fo && safe.scoped && safe.label, JSON.stringify(safe));
  await shell(win, `StudioHub.library.filter(e => e.name === 'huge').forEach(e => StudioHub.removeElement(e.id));
    window.__setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; true`);
  const lib = await inFrame(win, 'vector', `(() => { const n = Studio.library.length; const ok = Studio.addElement({ name: 'huge', svg: '<svg/>' }); return { ok, same: Studio.library.length === n }; })()`);
  await shell(win, `Storage.prototype.setItem = window.__setItem; true`);
  check('oversized element rejected without losing library', lib.ok === false && lib.same, JSON.stringify(lib));

  // Kaleidoscope: English and user vector elements
  await open(win, 'kaleidoscope');
  check('kaleidoscope translated', (await inFrame(win, 'kaleidoscope', `document.getElementById('shakeBtn').textContent.trim()`)) === 'Shake');
  const userShards = await inFrame(win, 'kaleidoscope', `new Promise(r => {
    document.querySelector('[data-elem="user"]').click();
    setTimeout(() => r(document.getElementById('libCountVal').textContent), 1200);
  })`);
  check('kaleidoscope sees library', /Library: [1-9]/.test(userShards), userShards);
  const chips = await inFrame(win, 'kaleidoscope', `(() => { const c = [...document.querySelectorAll('.theme-chip')].map(c => c.dataset.theme).join(','); document.querySelector('.theme-chip[data-theme="custom"]').click(); return c + '|' + (getComputedStyle(document.getElementById('customGradBox')).display !== 'none'); })()`);
  check('kaleidoscope styles include Original and Custom gradient', /(^|,)original(,|$)/.test(chips.split('|')[0]) && /custom\|true$/.test(chips), chips);
  const unitFile = async (system) => {
    await inFrame(win, 'kaleidoscope', `(() => { document.querySelector('[data-system="${system}"]').click(); document.getElementById('unitSvgBtn').click(); })()`);
    const f = await waitFile(new RegExp(`^kaleidoscope-unit-${system}-.*\\.svg$`));
    return f ? fs.readFileSync(f, 'utf8') : '';
  };
  const hexUnit = await unitFile('three');
  const vb = (hexUnit.match(/viewBox="([^"]+)"/) || [])[1] || '';
  const [, , vw, vh] = vb.split(' ').map(Number);
  check('kaleidoscope saves the hexagon repeat unit with its pattern, using your elements',
    /<use href="#khex"/.test(hexUnit) && /<pattern id="kaleido-pattern"/.test(hexUnit) && /<g id="kc"/.test(hexUnit) && /<svg x=/.test(hexUnit) && Math.abs(vw / vh - 2 / Math.sqrt(3)) < 0.01, vb);
  const sqUnit = await unitFile('four');
  check('four mirrors save the mirrored square unit', /<use href="#kblock"/.test(sqUnit) && /<pattern id="kaleido-pattern"/.test(sqUnit));
  check('kaleidoscope has one output button', await inFrame(win, 'kaleidoscope', `!document.getElementById('snapBtn') && !document.getElementById('toSeamlessBtn') && !!document.getElementById('unitSvgBtn')`));
  await open(win, 'kaleidoscope');
  const railLib = await shell(win, `new Promise((r) => {
    const cells = [...document.querySelectorAll('#libGrid .rail-lib-item')].filter((r) => r.querySelector('.name').textContent).length, n = StudioHub.library.length;
    document.querySelectorAll('#libGrid .rail-lib-item .del').forEach((b) => b.click());
    setTimeout(() => r({ cells, n, after: StudioHub.library.length }), 1200);
  })`);
  const shardsLeft = await inFrame(win, 'kaleidoscope', `window.__studio.shardCount()`);
  check('library in the left panel is removable; empty My vectors shows nothing', railLib.cells === railLib.n && railLib.n > 0 && railLib.after === 0 && shardsLeft === 0, JSON.stringify({ ...railLib, shardsLeft }));
  const pixels = await inFrame(win, 'kaleidoscope', `(() => { const c = document.getElementById('kaleidoCanvas'); return c.width * c.height; })()`);
  check('kaleidoscope canvas drawn', pixels > 10000);

  // Marbling → vector seamless with a mirrored rectangle frame
  await open(win, 'marbling');
  await inFrame(win, 'marbling', `window.__studio.panelDoc().getElementById('btnToSeamless').click()`);
  await sleep(2500);
  const mv = await inFrame(win, 'vector', `(() => ({ shape: document.querySelector('#shapeGrid .active')?.dataset.shape, tiling: document.querySelector('#tilingSeg .active')?.dataset.tiling }))()`);
  check('marbling → vector seamless, mirrored rectangle', mv.shape === 'rectangle' && mv.tiling === 'mirror', JSON.stringify(mv));

  // Trace: receives a raster, sends SVG to vector
  await open(win, 'trace');
  await sleep(2500);
  const tStart = await inFrame(win, 'trace', `({ hint: !document.getElementById('emptyHint').hidden, off: document.getElementById('toVector').disabled, label: document.getElementById('toVector').textContent })`);
  check('trace starts empty and asks for an image', tStart.hint && tStart.off && tStart.label === 'Vector seamless →', JSON.stringify(tStart));
  await inFrame(win, 'trace', `(() => { const c = document.createElement('canvas'); c.width = 240; c.height = 160; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 240, 160); g.fillStyle = '#e4002b'; g.beginPath(); g.arc(90, 80, 50, 0, 7); g.fill(); window.__studio.receive({ kind: 'raster', dataUrl: c.toDataURL('image/png'), name: 'dot' }); })()`);
  const traced = await inFrame(win, 'trace', `new Promise(r => { const t0 = Date.now(); (function w(){ const b = document.getElementById('toVector'); if (!b.disabled || Date.now() - t0 > 20000) r(!b.disabled); else setTimeout(w, 300); })(); })`);
  check('trace produced SVG', traced);
  const before = await inFrame(win, 'vector', `window.__studio.toolDoc().querySelectorAll('#layerList > *').length`);
  await inFrame(win, 'trace', `document.getElementById('toVector').click()`);
  await sleep(2000);
  const after = await inFrame(win, 'vector', `window.__studio.toolDoc().querySelectorAll('#layerList > *').length`);
  check('trace → vector adds a layer', after > before, `${before} -> ${after}`);

  // Native app wrappers (Android, HarmonyOS) receive exports through window.NativeBridge
  await shell(win, `window.__saved = null; window.NativeBridge = { saveFile: (d, f) => { window.__saved = [f, d.slice(0, 22)]; } }; 0`);
  await inFrame(win, 'vector', `Studio.download(new Blob(['<svg/>'], { type: 'image/svg+xml' }), 'bridge-test.svg'); 0`);
  await sleep(500);
  const bridged = await shell(win, `window.__saved`);
  await shell(win, `delete window.NativeBridge`);
  check('exports go to window.NativeBridge when present', bridged && bridged[0] === 'bridge-test.svg' && bridged[1].startsWith('data:image/svg+xml'), JSON.stringify(bridged));

  // Theme: Dark / Light switch reaches the shell, every module and the pop-out windows
  const LUM = `const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };`;
  const probe = (sel) => `(() => { ${LUM} const el = document.querySelector('${sel}') || document.body; return { theme: document.documentElement.dataset.theme, bg: lum(getComputedStyle(el).backgroundColor), ink: lum(getComputedStyle(el).color) }; })()`;
  const PROBES = { vector: '.sidebar', seamless: '.sidebar', kaleidoscope: '.sidebar', marbling: 'body', trace: 'body', rasterize: 'body' };
  const themeState = async (want) => {
    const out = { shell: await shell(win, probe('.rail')) };
    for (const [name, sel] of Object.entries(PROBES)) { await open(win, name); out[name] = await inFrame(win, name, probe(sel)); }
    const pops = BrowserWindow.getAllWindows().filter((w) => w !== win && !w.isDestroyed());
    out.popups = await Promise.all(pops.map((w) => w.webContents.executeJavaScript(probe('body'))));
    const good = (r) => r.theme === want && (want === 'light' ? r.bg > 0.8 && r.ink < 0.35 : r.bg < 0.2 && r.ink > 0.6);
    return { ok: good(out.shell) && Object.keys(PROBES).every((k) => good(out[k])) && out.popups.length > 0 && out.popups.every(good), out };
  };
  const dark0 = await shell(win, `document.documentElement.dataset.theme`);
  check('theme defaults to dark', dark0 === 'dark', dark0);
  await shell(win, `document.querySelector('#themeSeg [data-theme-set="light"]').click()`);
  await sleep(300);
  const light = await themeState('light');
  check('light theme applies to shell, all modules and pop-outs', light.ok, JSON.stringify(light.out));
  check('theme choice is saved', (await shell(win, `localStorage.getItem('studio.theme')`)) === '"light"');
  await shell(win, `document.querySelector('#themeSeg [data-theme-set="dark"]').click()`);
  await sleep(300);
  const dark = await themeState('dark');
  check('dark theme restores every surface', dark.ok, JSON.stringify(dark.out));

  // Back to Chinese
  await shell(win, `document.querySelector('#langSeg [data-lang="zh"]').click()`);
  await sleep(300);
  check('marbling back to Chinese', (await inFrame(win, 'marbling', `document.querySelector('[data-tool="tine"] span').textContent`)) === '针挑');

  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, 'final.png'), img.toPNG());
  finish(win);
}

function finish() {
  const failed = results.filter((r) => !r.ok);
  console.log(JSON.stringify({ out: OUT, results, consoleErrors: errors }, null, 2));
  console.log(failed.length ? `E2E FAILED: ${failed.length} of ${results.length}` : `E2E PASSED: ${results.length} checks`);
  app.exit(failed.length ? 1 : 0);
}
