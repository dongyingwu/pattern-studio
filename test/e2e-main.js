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
  await shell(win, `(() => {
    const dd = document.getElementById('srcDropdown');
    const inSrc = dd && dd.querySelector('.nav[data-view="${name}"]');
    if (inSrc && dd.hidden) document.getElementById('srcMenuBtn').click();
    document.querySelector('.nav[data-view="${name}"]').click();
  })()`);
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

  // Top-bar navigation (no Start landing page, no left rail; opens straight into Kaleidoscope)
  await shell(win, `document.querySelector('#langSeg [data-lang="en"]').click()`);
  check('shell in English', (await shell(win, `document.querySelector('[data-t="navKaleido"]').textContent`)) === 'Kaleidoscope');
  const tnOk = await shell(win, `(() => {
    const noHomeOrRail = !document.querySelector('.home') && !document.querySelector('.rail');
    const activeStart = document.querySelector('.view.on')?.dataset.view === 'kaleidoscope';
    const menuBtn = document.getElementById('srcMenuBtn');
    const dd = document.getElementById('srcDropdown');
    const wOnSource = menuBtn.getBoundingClientRect().width;
    const initiallyClosed = dd && dd.hidden && menuBtn.classList.contains('on') && document.getElementById('srcActiveName').textContent === 'Kaleidoscope';
    menuBtn.click();
    const openedOk = !dd.hidden && menuBtn.getAttribute('aria-expanded') === 'true';
    const srcViews = [...document.querySelectorAll('#srcDropdown .nav')].map((e) => e.dataset.view).join(',');
    const patViews = [...document.querySelectorAll('.top-group[data-group="pattern"] .nav')].map((e) => e.dataset.view).join(',');
    menuBtn.click();
    const closedAgain = dd.hidden;
    const tn = document.querySelector('.top-nav');
    const allNavVisible = tn && tn.scrollWidth <= tn.clientWidth + 2;
    const shellLogoOk = !!document.querySelector('.bar .logo rect[fill="#EEF3F9"]') && document.querySelectorAll('.bar .logo path').length === 4;
    window.__srcBtnWidthOnSource = wOnSource;
    return noHomeOrRail && activeStart && initiallyClosed && openedOk && closedAgain && allNavVisible && shellLogoOk &&
      srcViews === 'kaleidoscope,music-motion,marbling,crumple,trace,rasterize' && patViews === 'seamless,vector';
  })()`);
  check('no Start page or left rail; launches straight into kaleidoscope with Source pull-down menu and direct Pattern buttons', tnOk);

  // Unified Brand Logo (logo_option1_porcelain.png across app icons & upper-left GUI, logo_option2_navy.png removed)
  const rootDir = path.join(__dirname, '..');
  const opt1Path = path.join(rootDir, 'example', 'logo_option1_porcelain.png');
  const opt2Path = path.join(rootDir, 'example', 'logo_option2_navy.png');
  const buildIconPath = path.join(rootDir, 'build', 'icon.png');
  const opt1Buf = fs.existsSync(opt1Path) ? fs.readFileSync(opt1Path) : null;
  const iconsMatchOpt1 = !fs.existsSync(opt2Path) &&
    !fs.existsSync(path.join(rootDir, 'android')) &&
    !fs.existsSync(path.join(rootDir, 'harmony')) &&
    fs.existsSync(buildIconPath) && fs.statSync(buildIconPath).size > 10000 &&
    (!opt1Buf || opt1Buf.equals(fs.readFileSync(buildIconPath)));
  check('logo_option1_porcelain.png unified across desktop app icons and mobile folders removed', iconsMatchOpt1);

  // Send a PNG to Raster Seamless: Select/Unselect frame + direct PNG export
  await shell(win, `(async () => {
    const c = document.createElement('canvas'); c.width = 200; c.height = 160;
    const g = c.getContext('2d'); g.fillStyle = '#2e6f8e'; g.fillRect(0, 0, 200, 160); g.fillStyle = '#e3c34a'; g.beginPath(); g.arc(80, 70, 40, 0, 7); g.fill();
    await StudioHub.send('seamless', { kind: 'raster', name: 'test-img', dataUrl: c.toDataURL('image/png') });
  })()`);
  await sleep(1800);
  check('seamless got the image', await inFrame(win, 'seamless', `document.getElementById('dropOverlay').classList.contains('hidden')`));
  const seamlessExpModal = await inFrame(win, 'seamless', `(() => {
    document.getElementById('exportBtn').click();
    const modalOpen = !document.getElementById('exportPngModal').classList.contains('hidden');
    const defVal = document.getElementById('exportWidthInput').value;
    // Type a custom desirable resolution (640 px) and confirm export!
    const inp = document.getElementById('exportWidthInput');
    inp.value = '640';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    const liveDims = document.getElementById('modalOutDimsVal').textContent.trim();
    document.getElementById('exportConfirmBtn').click();
    const modalClosed = document.getElementById('exportPngModal').classList.contains('hidden');
    return { modalOpen, defVal, liveDims, modalClosed };
  })()`);
  const rsel = await inFrame(win, 'seamless', `(() => { const b = document.getElementById('frameSelBtn'); const a = b.textContent; b.click(); const c = b.textContent + '|' + b.classList.contains('active'); b.click(); return a + '|' + c + '|' + b.textContent; })()`);
  check('raster seamless has Select frame / Unselect frame', rsel === 'Select frame|Unselect frame|true|Select frame', rsel);
  const pngTile = await waitFile(/^test-img-.*-640x\d+.*\.png$/, 15000);
  check('bitmap seamless Save PNG opens resolution dialog (default 1024 + custom width) and exports exact resolution',
    seamlessExpModal.modalOpen && seamlessExpModal.defVal === '1024' && seamlessExpModal.liveDims.startsWith('640 × ') &&
    seamlessExpModal.modalClosed && pngTile && fs.readFileSync(pngTile).subarray(1, 4).toString() === 'PNG',
    JSON.stringify({ seamlessExpModal, pngTile }));
  const seamlessFramed = await inFrame(win, 'seamless', `(() => {
    const cs = getComputedStyle(document.querySelector('.pane'));
    const logoOk = !!document.querySelector('.brand-logo svg rect[fill="#EEF3F9"]') && document.querySelectorAll('.brand-logo svg path').length === 4;
    return logoOk && parseFloat(cs.borderRadius) >= 12 && parseFloat(cs.borderTopWidth) >= 1;
  })()`);
  const srcPillInfo = await shell(win, `(() => {
    const pill = document.getElementById('srcActivePill');
    const wOnPattern = document.getElementById('srcMenuBtn').getBoundingClientRect().width;
    const wSrc = window.__srcBtnWidthOnSource || wOnPattern;
    return { vis: getComputedStyle(pill).display !== 'none', wOnPattern, wSrc, ok: getComputedStyle(pill).display !== 'none' && Math.abs(wOnPattern - wSrc) <= 4 };
  })()`);
  check('raster seamless canvas has studio frame, porcelain upper-left logo, and stable Source pull-down width',
    seamlessFramed && srcPillInfo.ok, JSON.stringify({ seamlessFramed, srcPillInfo }));

  // Marbling: right-docked panel (no pop-out), English text, export SVG
  await open(win, 'marbling');
  const mTool = await inFrame(win, 'marbling', `window.__studio.panelDoc().querySelector('[data-tool="tine"] span').textContent`);
  const mChangeWaterLbl = await inFrame(win, 'marbling', `window.__studio.panelDoc().querySelector('#btnClear span').textContent.trim()`);
  check('marbling translated (including Change water)', mTool === 'Stylus' && mChangeWaterLbl === 'Change water', mTool + '|' + mChangeWaterLbl);
  await inFrame(win, 'marbling', `(() => { const D = window.__studio.panelDoc(); D.getElementById('btnSplatter').click(); D.getElementById('btnExport').click(); })()`);
  const msvg = await waitFile(/^ebru-marble-.*\.svg$/);
  const mtext = msvg ? fs.readFileSync(msvg, 'utf8') : '';
  const fills = new Set((mtext.match(/fill="[^"]+"/g) || []));
  check('marbling saves vector SVG; random splatter uses only the selected colour', /<svg[^>]*viewBox="0 0 900 675"/.test(mtext) && (mtext.match(/<path /g) || []).length > 5 && fills.size === 2, msvg + ' ' + [...fills].join(','));
  await shell(win, `(() => { const t = document.getElementById('cmykToggle'); if (!t.checked) t.click(); })()`);
  const marble = await inFrame(win, 'marbling', `new Promise((r) => {
    const D = window.__studio.panelDoc();
    const asideRect = D.getElementById('marblePanel').getBoundingClientRect();
    const cvRect = D.getElementById('marblingCanvas').getBoundingClientRect();
    const res = {
      dockedRight: D === document && !D.getElementById('btnPop') && asideRect.left > cvRect.left,
      slots: D.querySelectorAll('#dropGrid .drop-slot').length,
      noDemo: !D.getElementById('btnPreset')
    };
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
  check('marbling panel docked on right (no pop-out); 16 drops with CMYK picker, add and clear; 5 custom papers; no demo',
    marble.dockedRight && BrowserWindow.getAllWindows().length === 1 && marble.slots === 16 && marble.noDemo && marble.cmykPicker && marble.addThenClear && marble.paperSlots === 5 && marble.customPaper, JSON.stringify(marble));

  // Vector: split left sidebar (upper Guide Frame, draggable divider, lower Tools) + framed canvas + poppable Tools
  await open(win, 'vector');
  await sleep(800);
  const splitDocked = await inFrame(win, 'vector', `(() => {
    const upper = document.getElementById('guideUpperPane');
    const bar = document.getElementById('sidebarSplitBar');
    const dock = document.getElementById('toolDock');
    const paneCs = getComputedStyle(document.querySelector('.pane-edit'));
    const u0 = upper.getBoundingClientRect();
    const b0 = bar.getBoundingClientRect();
    const d0 = dock.getBoundingClientRect();
    bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: b0.left + 20, clientY: b0.top + 3 }));
    bar.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: b0.left + 20, clientY: b0.top + 48 }));
    bar.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: b0.left + 20, clientY: b0.top + 48 }));
    const u1 = upper.getBoundingClientRect();
    const okSplit = window.__studio.toolDoc() === document && !dock.classList.contains('empty') &&
      !!document.querySelector('.brand-logo svg rect[fill="#EEF3F9"]') &&
      u0.bottom <= d0.top + 10 && u1.height > u0.height + 20 &&
      parseFloat(paneCs.borderRadius) >= 12 && parseFloat(paneCs.borderTopWidth) >= 1;
    // Now pop out the tool panel via #tpPopBtn to verify poppable tools!
    document.getElementById('tpPopBtn').click();
    return { okSplit, h0: Math.round(u0.height), h1: Math.round(u1.height) };
  })()`);
  await sleep(600);
  const layout = await inFrame(win, 'vector', `(() => {
    const T = window.__studio.toolDoc();
    return { splitOk: ${splitDocked.okSplit}, popped: T !== document, dockHiddenWhenPopped: document.getElementById('toolDock').classList.contains('empty'),
      noRight: !document.querySelector('.sidebar-right'),
      noAddInSidebar: !document.querySelector('.sidebar [data-add]'), noLeaf: !T.querySelector('[data-add="leaf"]'),
      layersInPanel: !!T.querySelector('#toolPanel #layerList') };
  })()`);
  check('vector split sidebar (upper Guide Frame / draggable divider / lower Tools), framed canvas, and poppable tool panel', Object.values(layout).every(Boolean), JSON.stringify({ splitDocked, layout }));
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

  // 24-slot Kaleidoscope Element Library cap in Vector ('Kaleidoscope library full' when 24/24, restores when < 24)
  const vecCapInfo = await inFrame(win, 'vector', `(async () => {
    const tick = () => new Promise((r) => setTimeout(r, 20));
    const T = window.__studio.toolDoc();
    const btn = T.getElementById('toLibBtn');
    const labelBefore = btn.textContent.trim();
    const miniSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#2e5c94"/></svg>';
    while (Studio.library.length < 24) {
      Studio.addElement({ name: 'cap-fill-' + Studio.library.length, svg: miniSvg });
    }
    await tick();
    const reject25 = Studio.addElement({ name: 'cap-fill-25', svg: miniSvg }) === false;
    const fullCount = Studio.library.length;
    const fullDisabled = btn.disabled;
    const fullLabel = btn.textContent.trim();
    Studio.library.filter((e) => e.name.startsWith('cap-fill-')).forEach((e) => Studio.removeElement(e.id));
    await tick();
    const restoredOk = !btn.disabled && btn.textContent.includes('Add to kaleidoscope');
    return { maxLib: Studio.maxLibrary, labelBefore, reject25, fullCount, fullDisabled, fullLabel, restoredOk };
  })()`);
  check('vector enforces 24-slot Kaleidoscope library limit ("Kaleidoscope library full") and restores when freed',
    vecCapInfo.maxLib === 24 && vecCapInfo.labelBefore.includes('Add to kaleidoscope') &&
    vecCapInfo.reject25 && vecCapInfo.fullCount === 24 && vecCapInfo.fullDisabled &&
    vecCapInfo.fullLabel === 'Kaleidoscope library full' && vecCapInfo.restoredOk,
    JSON.stringify(vecCapInfo));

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

  // Kaleidoscope: 4 tabs (Mode, Colour, Motion, Elements), 3x3 Default/Spot palettes, 4 backlights (no Candle), and user vector elements
  await open(win, 'kaleidoscope');
  check('kaleidoscope translated', (await inFrame(win, 'kaleidoscope', `document.getElementById('shakeBtn').textContent.trim()`)) === 'Shake');
  const userShards = await inFrame(win, 'kaleidoscope', `new Promise(r => {
    document.querySelector('[data-elem="user"]').click();
    setTimeout(() => r(document.getElementById('libCountVal').textContent), 1200);
  })`);
  check('kaleidoscope sees library', /Library: [1-9]/.test(userShards), userShards);
  const kPaletteInfo = await inFrame(win, 'kaleidoscope', `(async () => {
    const tick = () => new Promise((r) => setTimeout(r, 20));
    const tabs = [...document.querySelectorAll('#kaleidoTabs [data-ktab]')].map(b => b.dataset.ktab).join(',');
    document.querySelector('#kaleidoTabs [data-ktab="color"]').click();
    const backlights = [...document.querySelectorAll('#bgLightBtns [data-bglight]')].map(b => b.dataset.bglight).join(',');
    const spreadModes = [...document.querySelectorAll('#colorSpreadSeg [data-spread]')].map(b => b.dataset.spread).join(',');
    const c = [...document.querySelectorAll('.theme-chip')].map(e => e.dataset.theme).join(',');

    // Select Qinghua first, then click Custom: expands 24-slot Custom Palette panel WITHOUT overwriting Qinghua until New/Apply/Edit!
    document.querySelector('.theme-chip[data-theme="qinghua"]').click();
    const qinghuaBg = document.querySelector('.theme-chip[data-theme="qinghua"]').style.backgroundImage;
    const qinghuaCalibrated = qinghuaBg.includes('rgb(31, 41, 103)') || qinghuaBg.toLowerCase().includes('#1f2967');
    document.querySelector('.theme-chip[data-theme="custom"]').click();
    await tick();
    const openedFirstClick = !document.getElementById('customGradBox').classList.contains('hidden');
    // Click Custom again -> closes panel; click again -> re-opens panel!
    document.querySelector('.theme-chip[data-theme="custom"]').click();
    await tick();
    const closedSecondClick = document.getElementById('customGradBox').classList.contains('hidden');
    document.querySelector('.theme-chip[data-theme="custom"]').click();
    await tick();
    const expandKeepsActive = openedFirstClick && closedSecondClick &&
      !document.getElementById('customGradBox').classList.contains('hidden') &&
      document.querySelector('.theme-chip.active')?.dataset.theme === 'qinghua';

    // "+ New from current palette" saves Qinghua into slot #2 and opens inline stop editor
    const newBtnLbl = document.getElementById('btnNewFromCurrent').textContent.trim();
    document.getElementById('btnNewFromCurrent').click();
    await tick();
    const countAfterNew = document.getElementById('palSlotCount').textContent.trim();
    const editRow = [...document.querySelectorAll('#customPalList .pal-lib-row')].pop();
    const editOnlyHighlighted = editRow.querySelectorAll('.pal-mini-btn.active').length === 1 &&
      editRow.querySelector('[data-pal-edit]').classList.contains('active') &&
      !editRow.querySelector('[data-pal-apply]').classList.contains('active');
    const editorOpened = editOnlyHighlighted && !document.getElementById('customStopEditorBox').classList.contains('hidden') &&
      document.querySelector('.theme-chip.active')?.dataset.theme === 'custom';
    // Also verify clicking Apply highlights ONLY Apply (and closes Edit highlight!)
    editRow.querySelector('[data-pal-apply]').click();
    const applyRow = [...document.querySelectorAll('#customPalList .pal-lib-row')].pop();
    const applyOnlyHighlighted = applyRow.querySelectorAll('.pal-mini-btn.active').length === 1 &&
      applyRow.querySelector('[data-pal-apply]').classList.contains('active') &&
      !applyRow.querySelector('[data-pal-edit]').classList.contains('active');
    applyRow.querySelector('[data-pal-edit]').click();
    document.querySelector('#gradStopsList .grad-stop-swatch-btn').click();
    const swatches = [...document.querySelectorAll('.grad-swatch-opt')].map(b => b.getAttribute('title').split(' ')[0]);
    const blendBar = document.getElementById('gradPreviewBar').style.backgroundImage;
    document.querySelector('#colorSpreadSeg [data-spread="spot"]').click();
    const spotBarCss = document.getElementById('gradPreviewBar').style.backgroundImage;
    const customChipSpotCss = document.querySelector('.theme-chip[data-theme="custom"]').style.backgroundImage;
    const customChipAlwaysSmooth = customChipSpotCss.includes('135deg') && !(customChipSpotCss.match(/%/g) || []).length;
    const spotBar = (spotBarCss.match(/%/g) || []).length === (blendBar.match(/%/g) || []).length * 2 && spotBarCss !== blendBar;
    document.querySelector('#colorSpreadSeg [data-spread="blend"]').click();

    // Fill to 24/24 slots -> verify Apply/Edit/Remove fit cleanly on one row even with scrollbar active, and button shows "Palette slots full (24/24)"
    while (Studio.palettes.length < 24) Studio.addPalette(['#246468', '#de9628', '#ede6d6']);
    await tick();
    const rowEl = document.querySelector('#customPalList .pal-lib-row');
    const rowRect = rowEl.getBoundingClientRect();
    const miniBtns = [...rowEl.querySelectorAll('.pal-mini-btn')];
    const btnsFitOneRow = miniBtns.length === 3 &&
      miniBtns.every((b) => {
        const br = b.getBoundingClientRect();
        return br.right <= rowRect.right + 1 && b.scrollWidth <= b.clientWidth + 1 && Math.abs(br.top - miniBtns[0].getBoundingClientRect().top) <= 1;
      });
    const fullPalBtn = document.getElementById('btnNewFromCurrent');
    const fullSlotOk = btnsFitOneRow && fullPalBtn.disabled && fullPalBtn.textContent.trim() === 'Palette slots full (24/24)' &&
      Studio.addPalette(['#141416', '#ede6d6']) === null;
    while (Studio.palettes.length > 2) Studio.removePalette(Studio.palettes[Studio.palettes.length - 1].id);
    await tick();

    // Save & Load JSON Palette Pack (Option A clean replace)
    document.getElementById('btnSavePalLib').click();
    const packJson = JSON.stringify({
      kind: 'pattern-studio-palettes',
      version: 1,
      palettes: [
        { stops: ['#b83244', '#e2b632', '#2e5c94'] },
        { stops: ['#1f2967', '#7483be', '#eff4fa'] }
      ]
    });
    const dt = new DataTransfer();
    dt.items.add(new File([packJson], 'my-palettes.json', { type: 'application/json' }));
    const fInp = document.getElementById('palLibFileInput');
    fInp.files = dt.files;
    fInp.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 120));
    const loadedPackOk = Studio.palettes.length === 2;

    // Sticky palette across content switch until Default is clicked
    document.querySelector('.theme-chip[data-theme="qinghua"]').click();
    document.querySelector('#kaleidoTabs [data-ktab="mode"]').click();
    document.querySelector('[data-content="snowflake"]').click();
    const stickyTheme = document.querySelector('.theme-chip.active')?.dataset.theme;
    document.querySelector('#kaleidoTabs [data-ktab="color"]').click();
    document.querySelector('.theme-chip[data-theme="default"]').click();
    const resetLight = document.querySelector('#bgLightBtns .active')?.dataset.bglight;
    document.querySelector('#kaleidoTabs [data-ktab="mode"]').click();
    document.querySelector('[data-elem="user"]').click();
    return {
      tabs, backlights, spreadModes, chips: c, newBtnLbl, expandKeepsActive, countAfterNew, editorOpened: editorOpened && applyOnlyHighlighted,
      swatches, spotBar, customChipAlwaysSmooth, fullSlotOk, loadedPackOk, qinghuaCalibrated, stickyTheme, resetLight
    };
  })()`);
  const savedPalJson = await waitFile(/^pattern-studio-palettes-.*\.json$/);
  check('kaleidoscope 4 tabs, 24-slot Custom Palette library (Save/Load JSON + smooth 135deg Custom button), 4 backlights, china.jpg Qinghua & sticky Default',
    kPaletteInfo.tabs === 'mode,color,motion,elements' &&
    kPaletteInfo.backlights === 'dark,warm,cool,sun' &&
    kPaletteInfo.spreadModes === 'blend,spot' &&
    kPaletteInfo.chips === 'default,dunhuang,sancai,qinghua,jade,ruyao,crimson,random,custom' &&
    kPaletteInfo.newBtnLbl === '+ New from current palette' && kPaletteInfo.expandKeepsActive &&
    kPaletteInfo.countAfterNew === '2 / 24' && kPaletteInfo.editorOpened &&
    kPaletteInfo.spotBar && kPaletteInfo.customChipAlwaysSmooth && kPaletteInfo.fullSlotOk && kPaletteInfo.loadedPackOk &&
    savedPalJson && JSON.parse(fs.readFileSync(savedPalJson, 'utf8')).kind === 'pattern-studio-palettes' &&
    kPaletteInfo.qinghuaCalibrated && kPaletteInfo.stickyTheme === 'qinghua' && kPaletteInfo.resetLight === 'cool' &&
    kPaletteInfo.swatches.length === 32 && kPaletteInfo.swatches.includes('#141416'),
    JSON.stringify({ ...kPaletteInfo, swatches: kPaletteInfo.swatches.length, savedPalJson }));
  const unitFile = async (system) => {
    await inFrame(win, 'kaleidoscope', `(() => { document.querySelector('#kaleidoTabs [data-ktab="mode"]').click(); document.querySelector('[data-system="${system}"]').click(); document.getElementById('unitSvgBtn').click(); })()`);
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
  const kElemTab = await inFrame(win, 'kaleidoscope', `(async () => {
    document.querySelector('#kaleidoTabs [data-ktab="elements"]').click();
    const cells = [...document.querySelectorAll('#libGrid .rail-lib-item')].filter((el) => el.querySelector('.name').textContent).length;
    const n = Studio.library.length;
    // Save & Load JSON Element Pack (Option A clean replace, sanitized)
    document.getElementById('btnSaveElemLib').click();
    const elemPack = JSON.stringify({
      kind: 'pattern-studio-elements',
      version: 1,
      elements: [
        { name: 'pack-star', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#c84b36"/></svg>' },
        { name: 'pack-gem', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><polygon points="10,2 18,10 10,18 2,10" fill="#2e5c94"/></svg>' }
      ]
    });
    const dt = new DataTransfer();
    dt.items.add(new File([elemPack], 'elements-pack.json', { type: 'application/json' }));
    const fInp = document.getElementById('elemLibFileInput');
    fInp.files = dt.files;
    fInp.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 200));
    const afterLoadCount = Studio.library.length;
    const panelBadge = document.getElementById('libPanelCount').textContent.trim();
    document.querySelectorAll('#libGrid .rail-lib-item .del').forEach((b) => b.click());
    await new Promise((r) => setTimeout(r, 1000));
    return { cells, n, afterLoadCount, panelBadge, after: Studio.library.length, shardsLeft: window.__studio.shardCount() };
  })()`);
  const savedElemJson = await waitFile(/^pattern-studio-elements-.*\.json$/);
  check('kaleidoscope Elements tab Save/Load JSON packs, 24-slot counter, and clean deletion',
    kElemTab.cells === kElemTab.n && kElemTab.n > 0 && kElemTab.afterLoadCount === 2 && kElemTab.panelBadge === '2 / 24' &&
    savedElemJson && JSON.parse(fs.readFileSync(savedElemJson, 'utf8')).kind === 'pattern-studio-elements' &&
    kElemTab.after === 0 && kElemTab.shardsLeft === 0, JSON.stringify({ ...kElemTab, savedElemJson }));
  const pixels = await inFrame(win, 'kaleidoscope', `(() => { const c = document.getElementById('kaleidoCanvas'); return c.width * c.height; })()`);
  check('kaleidoscope canvas drawn', pixels > 10000);

  // Music Motion: 2-tab sidebar, 2-line transport + SeeTone stepped volume, 8 mathematical patterns, Default/Spot/Porcelain white, Mist slider, Snowflakes, Fractal canopy, closed Flow strands & clean Orchid/veins
  await open(win, 'music-motion');
  const mm = await inFrame(win, 'music-motion', `(async () => {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const playDisabledBefore = document.getElementById('btnPlayPause').disabled && !document.getElementById('demoStyleSelect');
    const noStrokeOrMistBtn = !document.getElementById('strokeWidthSlider') && !document.getElementById('btnMistGlow') && !document.getElementById('cloudSubBox');
    const twoLineTransport = !!document.querySelector('.transport-line-btns') && !!document.querySelector('.transport-line-bars');
    const seetoneVolBars = document.querySelectorAll('#volBarsTrack i').length;
    document.getElementById('btnVolMute').click();
    const mutedPct = document.getElementById('volPctLabel').textContent.trim();
    document.getElementById('btnVolMute').click();
    const restoredPct = document.getElementById('volPctLabel').textContent.trim();
    const seetoneVolOk = seetoneVolBars === 14 && mutedPct === '0%' && restoredPct === '75%';

    const tabs = [...document.querySelectorAll('#mmTabs [data-mtab]')].map((b) => b.dataset.mtab).join(',');
    const patterns = [...document.querySelectorAll('#patternBtns [data-pattern]')].map((b) => b.dataset.pattern).join(',');
    const themes = [...document.querySelectorAll('#themeGrid .theme-chip')].map((b) => b.dataset.theme).join(',');
    const transInColorTab = !!document.querySelector('[data-mpane="color"] #transparencyControlItem') && !document.querySelector('[data-mpane="mode"] #transparencyControlItem');
    const fillTransEnLabel = document.querySelector('#transparencyControlItem .control-label span')?.textContent.trim();

    // Shared 24-slot Custom Palette Library (click Custom to open, click again to close!) + exact 32 CMYK swatches + Blend/Spot toggle
    document.querySelector('#mmTabs [data-mtab="color"]').click();
    document.querySelector('.theme-chip[data-theme="custom"]').click();
    const mmOpened1 = !document.getElementById('customGradBox').classList.contains('hidden');
    document.querySelector('.theme-chip[data-theme="custom"]').click();
    const mmClosed2 = document.getElementById('customGradBox').classList.contains('hidden');
    document.querySelector('.theme-chip[data-theme="custom"]').click();
    const mmCustomToggleOk = mmOpened1 && mmClosed2 && !document.getElementById('customGradBox').classList.contains('hidden');
    const sharedPalCount = document.querySelectorAll('#customPalList .pal-lib-row').length;
    const mmRow = document.querySelector('#customPalList .pal-lib-row');
    const mmRowRect = mmRow.getBoundingClientRect();
    const mmMiniBtns = [...mmRow.querySelectorAll('.pal-mini-btn')];
    const mmBtnsFitOneRow = mmMiniBtns.length === 3 &&
      mmMiniBtns.every((b) => {
        const br = b.getBoundingClientRect();
        return br.right <= mmRowRect.right + 1 && b.scrollWidth <= b.clientWidth + 1 && Math.abs(br.top - mmMiniBtns[0].getBoundingClientRect().top) <= 1;
      });
    document.querySelector('#customPalList .pal-lib-row [data-pal-edit]').click();
    const mmActiveBtnsInRow = document.querySelector('#customPalList .pal-lib-row').querySelectorAll('.pal-mini-btn.active').length;
    // Also verify playback buttons use SVG symbols (no word text) & Load folder matches Load audio font + Dark theme black bg!
    const symBtnsOk = ['btnPrevTrack', 'btnPlayPause', 'btnNextTrack', 'btnStop', 'btnPlayMode'].every((id) => {
      const b = document.getElementById(id);
      return b && !!b.querySelector('svg') && b.textContent.trim() === '';
    });
    const csAudio = getComputedStyle(document.getElementById('btnUploadAudio'));
    const csFolder = getComputedStyle(document.getElementById('btnUploadFolder'));
    const darkFolderStyleOk = csFolder.fontFamily === csAudio.fontFamily &&
      csFolder.fontSize === csAudio.fontSize &&
      csFolder.fontWeight === csAudio.fontWeight &&
      csFolder.color === csAudio.color &&
      csFolder.backgroundColor === 'rgb(8, 11, 16)';
    const noFreeColor = mmCustomToggleOk && symBtnsOk && darkFolderStyleOk && mmActiveBtnsInRow === 1 && !document.querySelector('.grad-free-color') && !document.querySelector('input[type="color"]');
    document.querySelector('#gradStopsList .grad-stop-swatch-btn').click();
    const swatches = [...document.querySelectorAll('.grad-swatch-opt')].map((b) => b.getAttribute('title').split(' ')[0]);
    const blendBar = document.getElementById('gradPreviewBar').style.backgroundImage;
    const blendDefsStops = (document.querySelector('#svgDefs #gradFlow')?.innerHTML.match(/<stop /g) || []).length;
    document.querySelector('#colorSpreadSeg [data-spread="spot"]').click();
    const spotBarCss = document.getElementById('gradPreviewBar').style.backgroundImage;
    const mmCustomChipSpot = document.querySelector('.theme-chip[data-theme="custom"]').style.backgroundImage;
    const mmCustomChipSmooth = mmCustomChipSpot.includes('135deg') && !(mmCustomChipSpot.match(/%/g) || []).length;
    const spotDefsStops = (document.querySelector('#svgDefs #gradFlow')?.innerHTML.match(/<stop /g) || []).length;
    const spotCssOk = mmBtnsFitOneRow && mmCustomChipSmooth && sharedPalCount === 2 && fillTransEnLabel === 'Fill transparency' &&
      (spotBarCss.match(/%/g) || []).length === (blendBar.match(/%/g) || []).length * 2 && spotDefsStops === blendDefsStops * 2;
    document.querySelector('#colorSpreadSeg [data-spread="blend"]').click();

    // Porcelain (qinghua) calibrated to china.jpg (#1f2967 .. #eff4fa) and stays sticky across pattern switch until Default is clicked
    document.querySelector('.theme-chip[data-theme="qinghua"]').click();
    document.querySelector('#mmTabs [data-mtab="mode"]').click();
    document.querySelector('[data-pattern="river"]').click();
    const defsLower = document.getElementById('svgDefs').innerHTML.toLowerCase();
    const qinghuaHasWhite = defsLower.includes('#1f2967') && defsLower.includes('#eff4fa');
    const stickyTheme = document.querySelector('.theme-chip.active')?.dataset.theme;
    document.querySelector('.theme-chip[data-theme="default"]').click();

    // Mist transparency slider: 0% = bright mist, 100% = completely disappears; Default on fireworks = 82%
    document.querySelector('[data-pattern="fireworks"]').click();
    document.querySelector('.theme-chip[data-theme="default"]').click();
    await tick();
    const fwDefaultMist = document.getElementById('mistTransVal').textContent.trim();
    const mistSlider = document.getElementById('mistTransSlider');
    mistSlider.value = '0'; mistSlider.dispatchEvent(new Event('input', { bubbles: true }));
    const mistAt0 = document.querySelectorAll('#bg-mist circle').length >= 5;
    mistSlider.value = '100'; mistSlider.dispatchEvent(new Event('input', { bubbles: true }));
    const mistAt100Empty = document.getElementById('bg-mist').innerHTML === '';
    document.querySelector('.theme-chip[data-theme="default"]').click();
    const mistOk = fwDefaultMist === '82%' && mistAt0 && mistAt100Empty;

    // Check zero dashes across all 8 patterns
    let anyDash = false;
    for (const p of ['fireworks', 'contours', 'river', 'bloom', 'drifting', 'resonance', 'canopy', 'moire']) {
      document.querySelector('[data-pattern="' + p + '"]').click();
      if (document.getElementById('svgArtLayer').innerHTML.includes('stroke-dasharray')) anyDash = true;
    }

    // Fireworks: star heads + tapered ribbons
    document.querySelector('[data-pattern="fireworks"]').click();
    const fireworksOk = document.querySelectorAll('#svgArtLayer .fw-star-head').length >= 15 && document.querySelectorAll('#svgArtLayer .fw-taper-ribbon').length >= 15;

    // Fluid Contours: 3 sub-modes & Flow strands (strands) 100% closed smooth loops (Z) with zero open cuts!
    document.querySelector('[data-pattern="contours"]').click();
    const contourModes = [...document.querySelectorAll('#contourStyleBtns [data-contour]')].map((b) => b.dataset.contour).join(',');
    document.querySelector('#contourStyleBtns [data-contour="strands"]').click();
    const strandPaths = [...document.querySelectorAll('#svgArtLayer .flow-strand-loop')];
    const strandsAllClosed = contourModes === 'topo,silk,strands' && strandPaths.length >= 6 && strandPaths.every((p) => p.getAttribute('d').trim().endsWith('Z') && !/\\sL\\s/.test(p.getAttribute('d')));
    document.querySelector('#contourStyleBtns [data-contour="topo"]').click();

    // Resonance: 2 mathematical sub-modes (chladni,fibonacci)
    document.querySelector('[data-pattern="resonance"]').click();
    const resModes = [...document.querySelectorAll('#resonanceStyleBtns [data-res]')].map((b) => b.dataset.res).join(',');
    const allResOk = resModes === 'chladni,fibonacci';

    // Fractal canopy (canopy): unified woody branch color per tree + distinct tree-to-tree leaf size variety, zero straight L
    document.querySelector('[data-pattern="canopy"]').click();
    const canopyHtml = document.getElementById('svgArtLayer').innerHTML;
    const canopyTrees = [...document.querySelectorAll('#svgArtLayer .canopy-tree')];
    const leafLens = canopyTrees.map((g) => parseFloat(g.querySelector('.canopy-bud')?.getAttribute('data-leaf-len') || '0')).filter((v) => v > 0);
    const leafVarietyOk = leafLens.length >= 6 && (Math.max(...leafLens) - Math.min(...leafLens)) >= 8;
    const hexRgb = (h) => {
      const m = (h || '').replace('#', '');
      return m.length === 6 ? [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)] : [0, 0, 0];
    };
    const branchColorUnified = canopyTrees.every((g) => {
      const cols = [
        ...([...g.querySelectorAll('.canopy-root')].map((p) => p.getAttribute('fill'))),
        ...([...g.querySelectorAll('.canopy-branch')].map((p) => p.getAttribute('stroke')))
      ].filter((c) => c && c.startsWith('#'));
      if (!cols.length) return false;
      const rgbs = cols.map(hexRgb);
      const [r0, g0, b0] = rgbs[0];
      return rgbs.every(([r1, g1, b1]) => Math.hypot(r1 - r0, g1 - g0, b1 - b0) <= 68);
    });
    const viewWNow = parseFloat(document.getElementById('visualizerSvg').getAttribute('viewBox').split(' ')[2]) || 1000;
    const canopyMaxX = Math.max(...canopyTrees.map((g) => { const b = g.getBBox(); return b.x + b.width; }));
    const canopySpansFullWidth = canopyMaxX >= viewWNow * 0.78;
    const canopyOk = canopySpansFullWidth && canopyTrees.length >= 6 && leafVarietyOk && branchColorUnified &&
      document.querySelectorAll('#svgArtLayer .canopy-root').length >= 6 &&
      document.querySelectorAll('#svgArtLayer .canopy-branch').length >= 12 &&
      document.querySelectorAll('#svgArtLayer .canopy-bud').length >= 12 &&
      !/\\sL\\s/.test(canopyHtml);

    // Geo Bloom: asymmetric orchid removed (0 .bloom-orchid), no straight L, delicate leaf & petal veins (.bloom-vein), starry osmanthus >= 20, non-fading outlines
    const tr = document.getElementById('transparencySlider');
    document.querySelector('[data-pattern="bloom"]').click();
    const bloomHtml = document.getElementById('svgArtLayer').innerHTML;
    const bloomNoStraightL = !/\\sL\\s/.test(bloomHtml);
    const bloomVeins = document.querySelectorAll('#svgArtLayer .bloom-vein').length;
    const orchids = document.querySelectorAll('#svgArtLayer .bloom-orchid').length;
    const osmanthusStars = document.querySelectorAll('#svgArtLayer .bloom-osmanthus-star').length;
    tr.value = '100'; tr.dispatchEvent(new Event('input', { bubbles: true }));
    const bloomStrokesAt100 = [...document.querySelectorAll('#svgArtLayer path[stroke]:not([stroke="none"])')];
    const bloomNonFadingLines = bloomStrokesAt100.length >= 25 && bloomStrokesAt100.some((p) => parseFloat(p.getAttribute('stroke-opacity') || '1') >= 0.88);
    tr.value = '35'; tr.dispatchEvent(new Event('input', { bubbles: true }));
    const bloomOk = bloomNoStraightL && bloomVeins >= 8 && orchids === 0 && osmanthusStars >= 20 && bloomNonFadingLines;

    // Drifting fall (浮光落絮): rain (varied 3/4/5/6-point compact distant stars + greys out Fill transparency!), snow (28 unique D6 crystals!), prism (graceful scale 3/4/5/6-gons)
    document.querySelector('[data-pattern="drifting"]').click();
    const driftModes = [...document.querySelectorAll('#driftingStyleBtns [data-drift]')].map((b) => b.dataset.drift).join(',');
    document.querySelector('#driftingStyleBtns [data-drift="rain"]').click();
    const rainStars = [...document.querySelectorAll('#svgArtLayer .rain-star')];
    const starPtSet = new Set(rainStars.map((el) => Number(el.getAttribute('data-star-pts') || '0')));
    const starHas3456 = [3, 4, 5, 6].every((n) => starPtSet.has(n));
    const maxStarSpan = Math.max(...rainStars.slice(0, 40).map((el) => { const b = el.getBBox(); return Math.max(b.width, b.height); }));
    const starOps = rainStars.map((el) => parseFloat(el.getAttribute('fill-opacity') || '1'));
    const starTwinkleSpread = starOps.length >= 50 && (Math.max(...starOps) - Math.min(...starOps)) > 0.30 && starHas3456 && maxStarSpan <= 16;
    const rainGreysTrans = tr.disabled && document.getElementById('transparencyControlItem').classList.contains('ui-disabled') &&
      document.querySelectorAll('#svgArtLayer .rain-thread').length >= 15 && starTwinkleSpread;
    document.querySelector('#driftingStyleBtns [data-drift="snow"]').click();
    const snowCrystals = [...document.querySelectorAll('#svgArtLayer .snow-crystal')];
    const snowMaxX = Math.max(...snowCrystals.map((g) => {
      const part = (g.getAttribute('transform') || '').split('translate(')[1];
      return part ? parseFloat(part) : 0;
    }));
    const uniqueSnowGeoms = new Set(snowCrystals.map((g) => g.querySelector('path')?.getAttribute('d'))).size;
    const snowOk = !tr.disabled && snowCrystals.length >= 24 && uniqueSnowGeoms >= 20 && snowMaxX >= viewWNow * 0.75;
    document.querySelector('#driftingStyleBtns [data-drift="prism"]').click();
    const prismPolys = [...document.querySelectorAll('#svgArtLayer polygon')];
    const prismMaxX = Math.max(...prismPolys.map((p) => { const b = p.getBBox(); return b.x + b.width; }));
    const prismVertexCounts = new Set(prismPolys.map((p) => p.getAttribute('points').trim().split(/\\s+/).length));
    const maxPrismSpan = Math.max(...prismPolys.map((p) => { const b = p.getBBox(); return Math.max(b.width, b.height); }));
    const prismHas3456 = [3, 4, 5, 6].every((n) => prismVertexCounts.has(n)) && maxPrismSpan <= 165 && prismMaxX >= viewWNow * 0.78;
    const driftingOk = driftModes === 'rain,snow,prism' && rainGreysTrans && snowOk && prismHas3456;

    // Op-Art Moiré (moire): 2 sub-modes (zebra,stargeo — inkflow removed), ALL 9 palette buttons enabled (extracts Start & End stops!)
    document.querySelector('[data-pattern="moire"]').click();
    await tick();
    const moireSubStyles = [...document.querySelectorAll('#moireStyleBtns [data-moire]')].map((b) => b.dataset.moire).join(',');
    const allChipsEnabled = [...document.querySelectorAll('#themeGrid .theme-chip')].every((b) => !b.disabled && !b.classList.contains('ui-disabled'));
    document.querySelector('#themeGrid .theme-chip[data-theme="qinghua"]').click();
    await tick();
    const qinghuaMoireInk = document.querySelector('#svgArtLayer path')?.getAttribute('fill')?.toLowerCase();
    const qinghuaMoireBg = document.getElementById('svgBgRect').getAttribute('fill')?.toLowerCase();
    document.querySelector('#themeGrid .theme-chip[data-theme="default"]').click();
    await tick();
    const mistDisabledInMoire = document.getElementById('mistTransSlider').disabled && tr.disabled;
    const moireOk = moireSubStyles === 'zebra,stargeo' && allChipsEnabled && qinghuaMoireInk === '#1f2967' && qinghuaMoireBg === '#eff4fa' && mistDisabledInMoire;

    document.querySelector('#mmTabs [data-mtab="mode"]').click();
    const mmBody = document.querySelector('.mm-tab-body');
    const sbRight = document.querySelector('.sidebar').getBoundingClientRect().right;
    const allPatternBtnsFit = mmBody.scrollWidth <= mmBody.clientWidth + 1 && [...document.querySelectorAll('#patternBtns [data-pattern]')].every((b) => b.getBoundingClientRect().right <= sbRight);
    const colRect = document.querySelector('.stage-col').getBoundingClientRect();
    const frmRect = document.getElementById('stageFrame').getBoundingClientRect();
    const capRect = document.querySelector('.transport-capsule').getBoundingClientRect();
    const fillsStage = allPatternBtnsFit && Math.abs(frmRect.width - (colRect.width - 28)) < 6 && Math.abs((frmRect.height + capRect.height + 10) - (colRect.height - 24)) < 8;

    document.getElementById('btnExportSvg').click();
    return {
      playDisabledBefore, noStrokeOrMistBtn, twoLineTransport, seetoneVolOk, transInColorTab,
      tabs, patterns, themes, noFreeColor, swatches, spotCssOk, qinghuaHasWhite, stickyTheme,
      mistOk, anyDash, fireworksOk, strandsAllClosed, allResOk, canopyOk, bloomOk, driftingOk, moireOk, fillsStage
    };
  })()`);
  const mmsvg = await waitFile(/^music-motion-moire-.*\.svg$/);
  check('music-motion: 2-tab UI (Transparency in Colour tab), SeeTone volume, china.jpg Qinghua, starry Magnetic rain, upward Canopy, symmetric Bloom',
    mm.playDisabledBefore && mm.noStrokeOrMistBtn && mm.twoLineTransport && mm.seetoneVolOk && mm.transInColorTab &&
    mm.tabs === 'mode,color' &&
    mm.patterns === 'fireworks,contours,river,bloom,drifting,resonance,canopy,moire' &&
    mm.themes === 'default,dunhuang,sancai,qinghua,jade,ruyao,crimson,random,custom' &&
    mm.noFreeColor && JSON.stringify(mm.swatches) === JSON.stringify(kPaletteInfo.swatches) &&
    mm.spotCssOk && mm.qinghuaHasWhite && mm.stickyTheme === 'qinghua' &&
    mm.mistOk && !mm.anyDash && mm.fireworksOk && mm.strandsAllClosed && mm.allResOk &&
    mm.canopyOk && mm.bloomOk && mm.driftingOk && mm.moireOk && mm.fillsStage &&
    mmsvg && /<svg[^>]*viewBox="0 0 \d+ 1000"/.test(fs.readFileSync(mmsvg, 'utf8')),
    JSON.stringify({ ...mm, swatches: mm.swatches.length, mmsvg }));

  // SeeTone-style direct-folder playlist + seek scrubbing during Shuffle + background audio across tabs with top-bar toggle
  const bgFolderPlay = await inFrame(win, 'music-motion', `(async () => {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const sr = 8000, samples = sr * 5, buf = new ArrayBuffer(44 + samples * 2), dv = new DataView(buf);
    const wr = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    wr(0, 'RIFF'); dv.setUint32(4, 36 + samples * 2, true); wr(8, 'WAVEfmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    wr(36, 'data'); dv.setUint32(40, samples * 2, true);
    for (let i = 0; i < samples; i++) dv.setInt16(44 + i * 2, Math.sin(i * 0.15) * 8000, true);
    const mkFile = (name, rel) => { const f = new File([buf], name, { type: 'audio/wav' }); Object.defineProperty(f, 'webkitRelativePath', { value: rel }); return f; };
    const modeBtn = document.getElementById('btnPlayMode');
    const m0 = modeBtn.title.trim();
    modeBtn.click(); await tick(); const m1 = modeBtn.title.trim();
    modeBtn.click(); await tick(); const m2 = modeBtn.title.trim(); // Shuffle!
    const dt = new DataTransfer();
    dt.items.add(mkFile('02-song.wav', 'MyAlbum/02-song.wav'));
    dt.items.add(mkFile('01-song.wav', 'MyAlbum/01-song.wav'));
    dt.items.add(mkFile('nested.wav', 'MyAlbum/Sub/nested.wav'));
    const played = new Promise((resolve) => {
      document.getElementById('audioEl').addEventListener('playing', () => {
        setTimeout(() => {
          // Scrub the progress bar to 95% while in Shuffle mode — must NOT stop playback or jump layout!
          const sb = document.getElementById('seekBar');
          const capBefore = document.querySelector('.transport-capsule').getBoundingClientRect().height;
          sb.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
          sb.value = '35'; sb.dispatchEvent(new Event('input', { bubbles: true }));
          sb.dispatchEvent(new Event('change', { bubbles: true }));
          window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
          const capAfter = document.querySelector('.transport-capsule').getBoundingClientRect().height;
          setTimeout(() => {
            const stillPlayingAfterSeek = !document.getElementById('audioEl').paused;
            modeBtn.click(); // back to Folder loop
            setTimeout(() => resolve({
              counter: document.getElementById('trackCounterLabel').textContent.trim(),
              status: document.getElementById('statusBar').textContent.trim(),
              modes: [m0, m1, m2, modeBtn.title.trim()].join('|'),
              stillPlayingAfterSeek,
              noJump: Math.abs(capAfter - capBefore) < 1
            }), 15);
          }, 40);
        }, 25);
      }, { once: true });
    });
    const inp = document.getElementById('audioFolderInput');
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change'));
    return await played;
  })()`);
  await open(win, 'kaleidoscope');
  const bgAcrossTabs = await shell(win, `(() => {
    const ctl = document.getElementById('navMusicCtl');
    const visiblePlaying = !ctl.hidden && ctl.classList.contains('playing');
    ctl.click(); // pause from top bar without leaving kaleidoscope!
    const stayedInKaleido = document.querySelector('.nav.on')?.dataset.view === 'kaleidoscope';
    const pausedNow = !ctl.classList.contains('playing');
    return { visiblePlaying, stayedInKaleido, pausedNow };
  })()`);
  await open(win, 'music-motion');
  check('music-motion folder player ignores subfolders, scrubs cleanly in Shuffle without jumping/stopping, and toggles from top bar',
    /^[12] \/ 2$/.test(bgFolderPlay.counter) && /0[12]-song\.wav/.test(bgFolderPlay.status) &&
    bgFolderPlay.modes === 'Folder loop|Repeat one|Shuffle|Folder loop' &&
    bgFolderPlay.stillPlayingAfterSeek && bgFolderPlay.noJump &&
    bgAcrossTabs.visiblePlaying && bgAcrossTabs.stayedInKaleido && bgAcrossTabs.pausedNow,
    JSON.stringify({ bgFolderPlay, bgAcrossTabs }));

  // Apple Lossless (ALAC .m4a) decodes via Worker, plays, and freezes motion when stopped/ended
  const alacB64 = fs.readFileSync(path.join(__dirname, 'alac.test.js'), 'utf8').match(/ALAC_24_B64 =\s*'([^']+)'/)[1];
  const alacPlay = await inFrame(win, 'music-motion', `new Promise((resolve) => {
    const bin = Uint8Array.from(atob(${JSON.stringify(alacB64)}), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bin], 'hires-lossless.m4a', { type: 'audio/mp4' }));
    const inp = document.getElementById('audioFileInput');
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change'));
    const audio = document.getElementById('audioEl');
    let playStatus = '';
    audio.addEventListener('playing', () => {
      setTimeout(() => { playStatus = document.getElementById('statusBar').textContent; }, 10);
    }, { once: true });
    const done = () => {
      const st = playStatus || document.getElementById('statusBar').textContent;
      audio.pause();
      const frozenAfter = document.getElementById('rhythmStateVal').textContent.trim();
      resolve({ dur: audio.duration, status: st, srcBlob: audio.src.startsWith('blob:'), frozenAfter });
    };
    audio.addEventListener('ended', () => setTimeout(done, 25), { once: true });
    setTimeout(done, 4000);
  })`);
  check('music-motion decodes 24-bit ALAC (.m4a) and freezes motion when music stops',
    alacPlay.srcBlob && Math.abs(alacPlay.dur - 0.05) < 0.01 && /ALAC 24-bit|Playback finished/i.test(alacPlay.status) && alacPlay.frozenAfter === 'Frozen',
    JSON.stringify(alacPlay));

  // Marbling → vector seamless with a mirrored rectangle frame
  await open(win, 'marbling');
  await inFrame(win, 'marbling', `window.__studio.panelDoc().getElementById('btnToSeamless').click()`);
  await sleep(2500);
  const mv = await inFrame(win, 'vector', `(() => ({ shape: document.querySelector('#shapeGrid .active')?.dataset.shape, tiling: document.querySelector('#tilingSeg .active')?.dataset.tiling }))()`);
  check('marbling → vector seamless, mirrored rectangle', mv.shape === 'rectangle' && mv.tiling === 'mirror', JSON.stringify(mv));

  // Crumpled Paper Print (纸团拓印): right-docked pure raster manual craft, 3 tools (Dab/Dry rub/Blot), 2 sliders, progressive ink depletion, 3-case dirty-pad guard, PNG + Raster seamless + Trace outputs
  await open(win, 'crumple');
  const srcMenuLabel = await shell(win, `document.getElementById('srcActiveName').textContent`);
  const crumpleRes = await inFrame(win, 'crumple', `(async () => {
    const tick = () => new Promise((r) => setTimeout(r, 25));
    const D = window.__studio.panelDoc();
    const pRect = D.getElementById('crumplePanel').getBoundingClientRect();
    const cv = D.getElementById('crumpleCanvas'), r = cv.getBoundingClientRect();
    const dockedRight = D === document && !D.getElementById('btnPop') && pRect.left > r.left;
    const tools = [...D.querySelectorAll('#toolButtons [data-tool]')].map((b) => b.dataset.tool).join(',');
    const sliderIds = [...D.querySelectorAll('#crumplePanel input[type="range"]')].map((s) => s.id).join(',');
    const manualOnly = !D.getElementById('btnRandomStamp') && !!D.getElementById('btnKneadWad') && !!D.getElementById('btnNewWad');
    const rasterOnlyOutputs = !!D.getElementById('btnExportPng') && !!D.getElementById('btnToRasterSeamless') && !!D.getElementById('btnToTrace') &&
      !D.getElementById('btnExportSvg') && !D.getElementById('btnToSeamless');
    const dabTranslated = D.querySelector('[data-tool="dab"] span').textContent.trim();
    const dryTranslated = D.querySelector('[data-tool="dry"] span').textContent.trim();
    const blotTranslated = D.querySelector('[data-tool="blot"] span').textContent.trim();
    const tradCells = [...D.querySelectorAll('#tradPadGrid .ink-pad-cell')];
    const custCells = [...D.querySelectorAll('#customPadGrid .ink-pad-cell')];
    const allTradCmykSafe = tradCells.length === 5 && tradCells.every((c) => {
      const m = c.querySelector('.ink-pad-btn').title.match(/#[0-9A-Fa-f]{6}/);
      return m && window.StudioCMYK.info(m[0]).safe;
    });

    // Mix a custom ink pad in slot 0 and push CMYK sliders to 100% each -> strictSafe must clamp TIC <= 300% & keep colour CMYK-safe!
    D.querySelector('#customPadGrid .ink-pad-btn.empty').click();
    await tick();
    const pop = D.querySelector('.studio-cmyk-pop');
    for (const ch of [0, 1, 2, 3]) {
      const inp = pop.querySelector('[data-n="' + ch + '"]');
      inp.value = '100';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await tick();
    D.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await tick();
    const customHex = D.querySelector('#customPadGrid .ink-pad-cell[data-pad-key="custom-0"] .ink-pad-lbl').textContent.trim();
    const customInfo = window.StudioCMYK.info(customHex);
    const strictCmykSafeOk = /^#[0-9A-F]{6}$/i.test(customHex) && customInfo.safe && customInfo.tic <= 300;

    // Seamless colour switching: clicking Indigo (trad-1) while stained with custom-0 automatically grabs a fresh wad (new crease web, zero nagging banner)!
    const sigCustom = window.__studio.wadSignature();
    D.querySelector('#tradPadGrid .ink-pad-cell[data-pad-key="trad-1"] .ink-pad-btn').click();
    await tick();
    const sigIndigoAuto = window.__studio.wadSignature();
    const autoFreshOnColorSwitch = D.getElementById('dirtyWarnBanner').hidden &&
      sigIndigoAuto !== sigCustom &&
      !D.querySelector('#customPadGrid .ink-pad-cell[data-pad-key="custom-0"]').classList.contains('on') &&
      D.querySelector('#tradPadGrid .ink-pad-cell[data-pad-key="trad-1"]').classList.contains('on');

    // Manual "New wad" still works cleanly too, then re-dip Indigo (trad-1)
    D.getElementById('btnNewWad').click();
    await tick();
    const cleanedAfterNewWad = D.getElementById('dirtyWarnBanner').hidden && /Clean/i.test(D.getElementById('wadStatusText').textContent);
    D.querySelector('#tradPadGrid .ink-pad-cell[data-pad-key="trad-1"] .ink-pad-btn').click();
    await tick();
    const switchedToIndigo = D.querySelector('#tradPadGrid .ink-pad-cell[data-pad-key="trad-1"]').classList.contains('on');

    // Procedural 4-substrate on-the-fly background generator + "Change paper" (#btnClear) + 3 Pigment Media (Ink paste, Gouache, Acrylic)
    const changePaperLbl = D.querySelector('#btnClear span:last-child').textContent.trim();
    const mediaList = [...D.querySelectorAll('#mediumBtns [data-medium]')].map((b) => b.dataset.medium).join(',');
    // Before stamping on paper (stampCount === 0), switching medium auto-grabs a fresh wad cleanly without any warning banner!
    const sigBeforeMed = window.__studio.wadSignature();
    D.querySelector('#mediumBtns [data-medium="gouache"]').click();
    await tick();
    const switchedGouache = D.getElementById('dirtyWarnBanner').hidden &&
      D.querySelector('#mediumBtns .active')?.dataset.medium === 'gouache' &&
      window.__studio.wadSignature() !== sigBeforeMed;
    D.querySelector('#mediumBtns [data-medium="acrylic"]').click();
    const switchedAcrylic = D.querySelector('#mediumBtns .active')?.dataset.medium === 'acrylic';
    D.querySelector('#mediumBtns [data-medium="paste"]').click();
    D.querySelector('#tradPadGrid .ink-pad-cell[data-pad-key="trad-1"] .ink-pad-btn').click();
    await tick();

    const paperTypes = [...D.querySelectorAll('#paperTypeBtns [data-ptype]')].map((b) => b.dataset.ptype).join(',');
    const noTransparentOpt = !D.querySelector('[data-ptype="transparent"]') && !D.querySelector('#bgButtons [data-bg="transparent"]');
    const xuanHidesColor = D.getElementById('regularColorBox').hidden;
    const ctx2d = cv.getContext('2d');
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const xuanSnapA = ctx2d.getImageData(40, 40, 60, 60).data;
    // Clicking "Change paper" (#btnClear) generates a brand-new procedural sheet on the fly AND keeps held wad!
    D.getElementById('btnClear').click();
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const xuanSnapB = ctx2d.getImageData(40, 40, 60, 60).data;
    let pDiff = 0, pMin = 255, pMax = 0;
    for (let i = 0; i < xuanSnapA.length; i += 4) {
      pDiff += Math.abs(xuanSnapA[i] - xuanSnapB[i]);
      if (xuanSnapB[i] < pMin) pMin = xuanSnapB[i];
      if (xuanSnapB[i] > pMax) pMax = xuanSnapB[i];
    }
    D.querySelector('#paperTypeBtns [data-ptype="watercolor"]').click();
    const wcHidesColor = D.getElementById('regularColorBox').hidden;
    D.querySelector('#paperTypeBtns [data-ptype="canvas"]').click();
    const canvasHidesColor = D.getElementById('regularColorBox').hidden;
    D.querySelector('#paperTypeBtns [data-ptype="regular"]').click();
    const regularShowsColor = !D.getElementById('regularColorBox').hidden && D.querySelectorAll('#bgButtons .bg-btn').length === 8;
    D.querySelector('#paperTypeBtns [data-ptype="xuan"]').click();
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const proceduralPaperOk = changePaperLbl === 'Change paper' && mediaList === 'paste,gouache,acrylic' &&
      switchedGouache && switchedAcrylic &&
      paperTypes === 'xuan,watercolor,canvas,regular' && noTransparentOpt &&
      xuanHidesColor && wcHidesColor && canvasHidesColor && regularShowsColor && pDiff > 500 && (pMax - pMin) >= 6;

    // >=10x ink capacity + dry-rough paper crease web + auto wad deformation + natural small random wrist rotation on EVERY dab!
    const litBars = () => D.querySelectorAll('#inkMeter i.on').length;
    const barsFull = litBars();
    const sig0 = window.__studio.wadSignature();
    const pt = (fx, fy) => ({ bubbles: true, pointerId: 1, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy });
    const sx0 = Math.max(0, Math.round(cv.width * 0.20) - 105), sy0 = Math.max(0, Math.round(cv.height * 0.25) - 105);
    const beforePatch = ctx2d.getImageData(sx0, sy0, 210, 210).data;
    cv.dispatchEvent(new PointerEvent('pointerdown', pt(0.20, 0.25)));
    cv.dispatchEvent(new PointerEvent('pointerup', pt(0.20, 0.25)));
    const sig1 = window.__studio.wadSignature();
    const ang1 = window.__studio.lastStampAngle();
    cv.dispatchEvent(new PointerEvent('pointerdown', pt(0.38, 0.25)));
    cv.dispatchEvent(new PointerEvent('pointerup', pt(0.38, 0.25)));
    const sig2 = window.__studio.wadSignature();
    const ang2 = window.__studio.lastStampAngle();
    const dAng12 = Math.abs(Math.atan2(Math.sin(ang2 - ang1), Math.cos(ang2 - ang1)));
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const dabPatch = ctx2d.getImageData(sx0, sy0, 210, 210).data;
    let richCorePx = 0, dryRoughGrainPx = 0, airyWhitePx = 0;
    const totalPatchPx = dabPatch.length / 4;
    for (let p = 0; p < dabPatch.length; p += 4) {
      const inkness = Math.abs(beforePatch[p] - dabPatch[p]) + Math.abs(beforePatch[p + 1] - dabPatch[p + 1]) + Math.abs(beforePatch[p + 2] - dabPatch[p + 2]);
      if (inkness >= 200) richCorePx++;
      else if (inkness >= 32) dryRoughGrainPx++;
      else airyWhitePx++;
    }
    // Verify procedural substrates + dry-rough paper crease web + auto deformation + small random wrist rotation (5°..45°, never 0° or 222°)!
    const organicTextureAndDeformOk = proceduralPaperOk && richCorePx >= 40 && dryRoughGrainPx >= 35 && airyWhitePx >= totalPatchPx * 0.40 &&
      sig0 !== sig1 && sig1 !== sig2 && sig0 !== sig2 && dAng12 >= 0.08 && dAng12 <= 0.78;
    // Verify post-stamp pigment medium lock: once stamped on paper (stampCount > 0), other medium buttons are disabled until "Change paper"!
    D.getElementById('btnNewWad').click();
    await tick();
    const otherMedBtnsLocked = D.querySelector('#mediumBtns [data-medium="gouache"]').disabled &&
      D.querySelector('#mediumBtns [data-medium="acrylic"]').disabled;
    D.querySelector('#mediumBtns [data-medium="gouache"]').click();
    await tick();
    const postStampLocksMedium = otherMedBtnsLocked && D.getElementById('dirtyWarnBanner').hidden &&
      D.querySelector('#mediumBtns .active')?.dataset.medium === 'paste';
    D.querySelector('#tradPadGrid .ink-pad-cell[data-pad-key="trad-1"] .ink-pad-btn').click();
    await tick();

    const dabAngles = [];
    for (let i = 2; i < 10; i++) {
      cv.dispatchEvent(new PointerEvent('pointerdown', pt(0.24 + (i % 5) * 0.04, 0.36 + Math.floor(i / 5) * 0.06)));
      cv.dispatchEvent(new PointerEvent('pointerup', pt(0.24 + (i % 5) * 0.04, 0.36 + Math.floor(i / 5) * 0.06)));
      dabAngles.push(window.__studio.lastStampAngle());
    }
    const allSmallRandomRot = dabAngles.every((a, idx) => idx === 0 || (() => {
      const da = Math.abs(Math.atan2(Math.sin(a - dabAngles[idx - 1]), Math.cos(a - dabAngles[idx - 1])));
      return da >= 0.08 && da <= 0.78;
    })());
    const barsAfter10 = litBars();
    for (let i = 0; i < 35; i++) {
      cv.dispatchEvent(new PointerEvent('pointerdown', pt(0.22 + (i % 7) * 0.04, 0.54 + Math.floor(i / 7) * 0.05)));
      cv.dispatchEvent(new PointerEvent('pointerup', pt(0.22 + (i % 7) * 0.04, 0.54 + Math.floor(i / 7) * 0.05)));
    }
    const barsDepleted = litBars();
    const meterEls = [...D.querySelectorAll('#inkMeter i')];
    // Verify ink meter depletes LEFT-TO-RIGHT (leftmost bar OFF, rightmost bar ON)!
    const leftToRightMeterOk = barsDepleted > 0 && barsDepleted < 5 && !meterEls[0].classList.contains('on') && meterEls[4].classList.contains('on');
    D.getElementById('btnKneadWad').click();
    D.querySelector('#tradPadGrid .ink-pad-cell[data-pad-key="trad-1"] .ink-pad-btn').click();
    const barsRefilledSamePad = litBars();
    const depletionOk = postStampLocksMedium && organicTextureAndDeformOk && allSmallRandomRot && leftToRightMeterOk &&
      barsFull === 5 && barsAfter10 >= 4 && barsDepleted < barsFull && barsRefilledSamePad === 5 && D.getElementById('dirtyWarnBanner').hidden;

    // Stamp Cinnabar (trad-0) next to Indigo (auto-switching wad!), then Dry rub across inked area -> MUST reliably pick up pigment without false "no pigment"!
    D.querySelector('#tradPadGrid .ink-pad-cell[data-pad-key="trad-0"] .ink-pad-btn').click();
    cv.dispatchEvent(new PointerEvent('pointerdown', pt(0.56, 0.44)));
    cv.dispatchEvent(new PointerEvent('pointerup', pt(0.56, 0.44)));
    const stampsBeforeDry = D.getElementById('stampCountBadge').textContent.trim();
    D.querySelector('[data-tool="dry"]').click();
    cv.dispatchEvent(new PointerEvent('pointerdown', pt(0.24, 0.36)));
    for (let k = 1; k <= 8; k++) cv.dispatchEvent(new PointerEvent('pointermove', pt(0.24 + k * 0.05, 0.36 + k * 0.015)));
    cv.dispatchEvent(new PointerEvent('pointerup', pt(0.64, 0.48)));
    await tick();
    const stampsAfterDry = D.getElementById('stampCountBadge').textContent.trim();
    const sigMixed = window.__studio.wadSignature();
    // Clicking Cinnabar (trad-0) after mixed Dry rub automatically grabs a fresh wad (no dirty-pad complaint!)
    D.querySelector('#tradPadGrid .ink-pad-cell[data-pad-key="trad-0"] .ink-pad-btn').click();
    await tick();
    const dryRubAndAutoFreshOk = stampsAfterDry !== stampsBeforeDry && D.getElementById('dirtyWarnBanner').hidden &&
      window.__studio.wadSignature() !== sigMixed && litBars() === 5;

    // Verify Dry rub over blank paper (no pigment) does NOTHING silently — zero toast or warning message!
    D.getElementById('toast').classList.remove('show');
    const stampsBeforeBlankRub = D.getElementById('stampCountBadge').textContent.trim();
    cv.dispatchEvent(new PointerEvent('pointerdown', pt(0.88, 0.12)));
    for (let k = 1; k <= 5; k++) cv.dispatchEvent(new PointerEvent('pointermove', pt(0.88 + k * 0.02, 0.12)));
    cv.dispatchEvent(new PointerEvent('pointerup', pt(0.98, 0.12)));
    await tick();
    const blankDryRubSilentOk = !D.getElementById('toast').classList.contains('show') &&
      D.getElementById('dirtyWarnBanner').hidden &&
      D.getElementById('stampCountBadge').textContent.trim() === stampsBeforeBlankRub;

    // Blot tool + Interactive Canvas Resolution ("Canvas 1200 × 900 ▾" -> 1600 × 1200) + Save PNG Resolution Modal!
    D.querySelector('[data-tool="blot"]').click();
    cv.dispatchEvent(new PointerEvent('pointerdown', pt(0.45, 0.44)));
    cv.dispatchEvent(new PointerEvent('pointerup', pt(0.45, 0.44)));
    // Click "Canvas 1200 × 900 ▾" (#canvasSizeLabel) -> change canvas resolution to 1600 × 1200!
    D.getElementById('canvasSizeLabel').click();
    const resModalOpen = !D.getElementById('canvasResModal').classList.contains('hidden');
    D.getElementById('canvasWInput').value = '1600';
    D.getElementById('canvasHInput').value = '1200';
    D.getElementById('canvasWInput').dispatchEvent(new Event('input', { bubbles: true }));
    D.getElementById('canvasResApplyBtn').click();
    await tick();
    const updatedCanvasLbl = D.getElementById('canvasSizeLabel').textContent.trim();
    // Test Zoom & Pan on the custom 1600×1200 canvas!
    D.getElementById('btnZoomIn').click();
    D.getElementById('btnZoomIn').click();
    const zoomedPct = D.getElementById('zoomPctLabel').textContent.trim();
    const wrapEl = D.getElementById('canvasContainer');
    const wr0 = wrapEl.getBoundingClientRect();
    D.getElementById('btnPanMode').click();
    const panBtnOn = D.getElementById('btnPanMode').classList.contains('active');
    const cvLeftBeforePan = cv.getBoundingClientRect().left;
    wrapEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 2, clientX: wr0.left + 200, clientY: wr0.top + 200 }));
    wrapEl.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 0, pointerId: 2, clientX: wr0.left + 275, clientY: wr0.top + 240 }));
    wrapEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 2, clientX: wr0.left + 275, clientY: wr0.top + 240 }));
    const cvLeftAfterPan = cv.getBoundingClientRect().left;
    // Clicking Dab auto-exits Pan mode; stamp while zoomed & panned, then click Fit -> resets to 100%!
    D.querySelector('[data-tool="dab"]').click();
    const panAutoExited = !D.getElementById('btnPanMode').classList.contains('active');
    const rZoomed = cv.getBoundingClientRect();
    cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 3, clientX: rZoomed.left + rZoomed.width * 0.5, clientY: rZoomed.top + rZoomed.height * 0.5 }));
    cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 3, clientX: rZoomed.left + rZoomed.width * 0.5, clientY: rZoomed.top + rZoomed.height * 0.5 }));
    D.getElementById('btnZoomFit').click();
    const fitPctAfter = D.getElementById('zoomPctLabel').textContent.trim();
    const zoomPanOk = zoomedPct === '156%' && panBtnOn && Math.abs((cvLeftAfterPan - cvLeftBeforePan) - 75) <= 2 && panAutoExited && fitPctAfter === '100%';
    // Click Save PNG -> verify default is now 1600×1200, and custom 800×600 also works!
    D.getElementById('btnExportPng').click();
    const pngModalOpen = !D.getElementById('pngExportModal').classList.contains('hidden');
    const pngDefaultVal = D.getElementById('pngWidthInput').value;
    const pngDefaultDims = D.getElementById('pngDimsVal').textContent.trim();
    const pInp = D.getElementById('pngWidthInput');
    pInp.value = '800';
    pInp.dispatchEvent(new Event('input', { bubbles: true }));
    const pngCustomDims = D.getElementById('pngDimsVal').textContent.trim();
    D.getElementById('pngConfirmSaveBtn').click();
    const pngModalResOk = blankDryRubSilentOk && resModalOpen && updatedCanvasLbl === 'Canvas 1600 × 1200 ▾' &&
      zoomPanOk && pngModalOpen && pngDefaultVal === '1600' &&
      pngDefaultDims === '1600 × 1200 px' && pngCustomDims === '800 × 600 px' &&
      D.getElementById('pngExportModal').classList.contains('hidden');

    return {
      dockedRight, tools, sliderIds, manualOnly, rasterOnlyOutputs,
      dabTranslated, dryTranslated, blotTranslated, custCount: custCells.length,
      allTradCmykSafe, strictCmykSafeOk, blockedDirtySwitch: autoFreshOnColorSwitch, cleanedAfterNewWad,
      switchedToIndigo, depletionOk, mixedBlocksSamePad: dryRubAndAutoFreshOk && pngModalResOk
    };
  })()`);
  const cpng = await waitFile(/^crumple-print-800x600-.*\.png$/, 10000);
  check('crumple (纸团拓印): right-docked manual raster craft, 3 tools, 2 sliders, progressive ink depletion, 3-case dirty guard & PNG export',
    srcMenuLabel === 'Paper-wad print' &&
    crumpleRes.dockedRight && crumpleRes.tools === 'dab,dry,blot' &&
    crumpleRes.sliderIds === 'wadSize,pressForce' &&
    crumpleRes.manualOnly && crumpleRes.rasterOnlyOutputs &&
    crumpleRes.dabTranslated === 'Dab' && crumpleRes.dryTranslated === 'Dry rub' && crumpleRes.blotTranslated === 'Blot' &&
    crumpleRes.custCount === 3 && crumpleRes.allTradCmykSafe && crumpleRes.strictCmykSafeOk &&
    crumpleRes.blockedDirtySwitch && crumpleRes.cleanedAfterNewWad && crumpleRes.switchedToIndigo &&
    crumpleRes.depletionOk && crumpleRes.mixedBlocksSamePad &&
    cpng && fs.readFileSync(cpng).subarray(1, 4).toString() === 'PNG',
    JSON.stringify({ srcMenuLabel, ...crumpleRes, cpng }));
  await inFrame(win, 'crumple', `(() => { document.getElementById('btnToRasterSeamless').click(); document.getElementById('rasterSendBtn').click(); })()`);
  await sleep(1800);
  const crSeamless = await inFrame(win, 'seamless', `(() => ({
    activeView: window.parent.document.querySelector('.view.on')?.dataset.view,
    hasImg: document.getElementById('dropOverlay').classList.contains('hidden'),
    shape: document.querySelector('#shapeGrid .active')?.dataset.shape,
    seam: document.querySelector('#seamSeg .active')?.dataset.seam
  }))()`);
  check('crumple → raster seamless, mirrored rectangle', crSeamless.activeView === 'seamless' && crSeamless.hasImg && crSeamless.shape === 'rectangle' && crSeamless.seam === 'mirror', JSON.stringify(crSeamless));

  // Trace: right-docked panel (no pop-out), starts empty, receives tall portrait raster, fits ENTIRE object inside viewport, sends SVG to vector
  await open(win, 'trace');
  await sleep(1500);
  const tStart = await inFrame(win, 'trace', `(() => {
    const pR = document.getElementById('toolPanel').getBoundingClientRect();
    const wR = document.getElementById('panes').getBoundingClientRect();
    const paneEl = document.getElementById('paneVec');
    const paneR = paneEl.getBoundingClientRect();
    const pcs = getComputedStyle(paneEl);
    const framed = pcs.borderRadius === '14px' && parseFloat(pcs.borderTopWidth) >= 1 && paneR.left >= wR.left + 10 && paneR.right <= wR.right - 10;
    return {
      dockedRight: !document.getElementById('btnPop') && pR.left > wR.left && framed,
      hint: !document.getElementById('emptyHint').hidden,
      off: document.getElementById('toVector').disabled,
      label: document.getElementById('toVector').textContent,
      fitLbl: document.getElementById('zFit').textContent.trim()
    };
  })()`);
  check('trace docked on right (no pop-out), starts empty and asks for an image', tStart.dockedRight && tStart.hint && tStart.off && tStart.label === 'Vector seamless →' && tStart.fitLbl === 'Fit', JSON.stringify(tStart));
  await inFrame(win, 'trace', `(() => { const c = document.createElement('canvas'); c.width = 240; c.height = 960; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 240, 960); g.fillStyle = '#e4002b'; g.beginPath(); g.arc(120, 480, 90, 0, 7); g.fill(); window.__studio.receive({ kind: 'raster', dataUrl: c.toDataURL('image/png'), name: 'tall-dot' }); })()`);
  const traced = await inFrame(win, 'trace', `new Promise(r => { const t0 = Date.now(); (function w(){ const b = document.getElementById('toVector'); if (!b.disabled || Date.now() - t0 > 20000) r(!b.disabled); else setTimeout(w, 300); })(); })`);
  const traceFit = await inFrame(win, 'trace', `(() => {
    document.getElementById('zFit').click();
    const vr = document.getElementById('v2').getBoundingClientRect();
    const ir = document.getElementById('vec').getBoundingClientRect();
    return { vw: Math.round(vr.width), vh: Math.round(vr.height), iw: Math.round(ir.width), ih: Math.round(ir.height), fitsEntire: ir.width <= vr.width + 1 && ir.height <= vr.height + 1 && ir.bottom <= vr.bottom + 1 };
  })()`);
  check('trace produced SVG and Fit scales tall object completely inside viewport height & width', traced && traceFit.fitsEntire, JSON.stringify(traceFit));
  const before = await inFrame(win, 'vector', `window.__studio.toolDoc().querySelectorAll('#layerList > *').length`);
  await inFrame(win, 'trace', `document.getElementById('toVector').click()`);
  await sleep(2000);
  const after = await inFrame(win, 'vector', `window.__studio.toolDoc().querySelectorAll('#layerList > *').length`);
  check('trace → vector adds a layer', after > before, `${before} -> ${after}`);

  // Vector to Raster: right-docked panel (no pop-out) & Fit button fits ENTIRE tall portrait SVG inside viewport
  await open(win, 'rasterize');
  await sleep(1200);
  await inFrame(win, 'rasterize', `window.__studio.receive({ kind: 'svg', name: 'tall-vec', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 1000"><rect width="200" height="1000" fill="#2e5c94"/><circle cx="100" cy="500" r="80" fill="#ede6d6"/></svg>' })`);
  const rastFit = await inFrame(win, 'rasterize', `new Promise((r) => {
    const t0 = Date.now();
    (function waitOut() {
      const outImg = document.getElementById('out');
      if (!outImg.hidden && outImg.complete && outImg.naturalHeight > 0 || Date.now() - t0 > 8000) {
        document.getElementById('zFit').click();
        const vr = document.getElementById('v2').getBoundingClientRect();
        const ir = outImg.getBoundingClientRect();
        const pR = document.getElementById('toolPanel').getBoundingClientRect();
        const wR = document.getElementById('panes').getBoundingClientRect();
        const paneEl = document.getElementById('panePng');
        const paneR = paneEl.getBoundingClientRect();
        const pcs = getComputedStyle(paneEl);
        const framed = pcs.borderRadius === '14px' && parseFloat(pcs.borderTopWidth) >= 1 && paneR.left >= wR.left + 10 && paneR.right <= wR.right - 10;
        r({ dockedRight: !document.getElementById('btnPop') && pR.left > wR.left && framed, fitLbl: document.getElementById('zFit').textContent.trim(), vw: Math.round(vr.width), vh: Math.round(vr.height), iw: Math.round(ir.width), ih: Math.round(ir.height), fitsEntire: ir.width <= vr.width + 1 && ir.height <= vr.height + 1 && ir.bottom <= vr.bottom + 1 });
      } else setTimeout(waitOut, 150);
    })();
  })`);
  check('vector-to-raster docked on right (no pop-out) and Fit scales entire tall object inside viewport', rastFit.dockedRight && rastFit.fitLbl === 'Fit' && rastFit.fitsEntire, JSON.stringify(rastFit));

  // Unified <select> dropdown styling across Source (trace) and Pattern (seamless, vector) GUIs
  const selProbe = (sel) => `(() => {
    const el = document.querySelector('${sel}');
    const cs = getComputedStyle(el);
    return { app: cs.appearance, radius: cs.borderRadius, padR: parseFloat(cs.paddingRight), hasChevron: cs.backgroundImage.includes('svg') };
  })()`;
  await open(win, 'trace');
  const selTrace = await inFrame(win, 'trace', selProbe('#mode'));
  await open(win, 'seamless');
  const selSeamless = await inFrame(win, 'seamless', selProbe('select'));
  await open(win, 'vector');
  const selVector = await inFrame(win, 'vector', selProbe('#exportModeSel'));
  check('unified <select> pull-down styling across Source (trace) and Pattern (seamless, vector) GUIs',
    [selTrace, selSeamless, selVector].every((s) => s.app === 'none' && s.radius === '7px' && s.padR >= 26 && s.hasChevron),
    JSON.stringify({ selTrace, selSeamless, selVector }));

  // Theme: SeeTone Slate-Navy Dark / SeeTone Parchment-Oxblood Light reaches shell, every module and vector pop-out
  const LUM = `const rgb = (c) => c.match(/[\\d.]+/g).map(Number); const lum = (c) => { const m = rgb(c); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };`;
  const probe = (sel) => `(() => { ${LUM} const el = document.querySelector('${sel}') || document.body; const bgC = getComputedStyle(el).backgroundColor; const inkC = getComputedStyle(el).color; const [br, , bb] = rgb(bgC); const [ir, , ib] = rgb(inkC); return { theme: document.documentElement.dataset.theme, bg: lum(bgC), ink: lum(inkC), navyBg: bb > br, oxbloodInk: ir > ib }; })()`;
  const PROBES = { seamless: '.sidebar', kaleidoscope: '.sidebar', 'music-motion': '.sidebar', marbling: '#marblePanel', crumple: '#crumplePanel', trace: '#toolPanel', rasterize: '#toolPanel', vector: '.sidebar' };
  const themeState = async (want) => {
    const out = { shell: await shell(win, probe('.bar')) };
    for (const [name, sel] of Object.entries(PROBES)) { await open(win, name); out[name] = await inFrame(win, name, probe(sel)); }
    const pops = BrowserWindow.getAllWindows().filter((w) => w !== win && !w.isDestroyed());
    out.popups = await Promise.all(pops.map((w) => w.webContents.executeJavaScript(probe('body'))));
    const good = (r) => r.theme === want && (want === 'light' ? r.bg > 0.8 && r.ink < 0.35 && r.oxbloodInk : r.bg < 0.2 && r.ink > 0.6 && r.navyBg);
    return { ok: good(out.shell) && Object.keys(PROBES).every((k) => good(out[k])) && out.popups.length === 1 && out.popups.every(good), out };
  };
  const dark0 = await shell(win, `document.documentElement.dataset.theme`);
  check('theme defaults to dark', dark0 === 'dark', dark0);
  await shell(win, `document.querySelector('#themeSeg [data-theme-set="light"]').click()`);
  await sleep(300);
  const light = await themeState('light');
  const lightFolderStyle = await inFrame(win, 'music-motion', `(() => {
    const csA = getComputedStyle(document.getElementById('btnUploadAudio'));
    const csF = getComputedStyle(document.getElementById('btnUploadFolder'));
    return {
      bg: csF.backgroundColor,
      color: csF.color,
      sameFont: csF.fontFamily === csA.fontFamily && csF.fontSize === csA.fontSize && csF.fontWeight === csA.fontWeight
    };
  })()`);
  check('light theme applies to shell, all modules and pop-outs (and Load folder pure white + dark red text)',
    light.ok && lightFolderStyle.bg === 'rgb(255, 255, 255)' && lightFolderStyle.color === 'rgb(86, 5, 5)' && lightFolderStyle.sameFont,
    JSON.stringify({ lightFolderStyle, out: light.out }));
  check('theme choice is saved', (await shell(win, `localStorage.getItem('studio.theme')`)) === '"light"');
  await shell(win, `document.querySelector('#themeSeg [data-theme-set="dark"]').click()`);
  await sleep(300);
  const dark = await themeState('dark');
  check('dark theme restores every surface', dark.ok, JSON.stringify(dark.out));

  // Back to Chinese (verify marbling + accurate "填充透明度" label in Music Motion)
  await shell(win, `document.querySelector('#langSeg [data-lang="zh"]').click()`);
  await sleep(300);
  const zhFillTrans = await inFrame(win, 'music-motion', `document.querySelector('#transparencyControlItem .control-label span').textContent.trim()`);
  check('marbling & music-motion ("填充透明度") back to Chinese',
    (await inFrame(win, 'marbling', `document.querySelector('[data-tool="tine"] span').textContent`)) === '针挑' && zhFillTrans === '填充透明度',
    zhFillTrans);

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
