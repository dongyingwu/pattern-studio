/* Pattern Studio shell: navigation, language, CMYK mode, import routing. */
(() => {
  const hub = window.StudioHub;
  const $ = (id) => document.getElementById(id);

  const MODULES = {
    kaleidoscope: 'modules/kaleidoscope.html',
    marbling: 'modules/marbling.html',
    vector: 'modules/vector.html',
    seamless: 'modules/seamless.html',
    trace: 'modules/trace.html',
    rasterize: 'modules/rasterize.html'
  };

  const TX = {
    zh: {
      appName: '纹样工坊', appSub: 'Pattern Studio', cmykMode: 'CMYK 印刷色', themeDark: '深色', themeLight: '浅色', cmykTip: '打开后：取色框旁出现 CMYK 滑块，导出默认转为印刷安全色',
      navHome: '开始', grpCreate: '① 素材', grpPattern: '② 图案',
      navKaleido: '万花筒', navMarble: '浮水染纸', navSeamless: '位图无缝纹理', navVectorPat: '矢量无缝纹理', navTrace: '位图转矢量', navRasterize: '矢量转位图',
      homeTitle: '从一张图到一块无缝纹样', homeLead: '导入图片或新建一张，再把它做成可以无限平铺的图案，导出 PNG 或 SVG。',
      cardImport: '导入图片', cardImportText: 'JPG、PNG 或 SVG。也可以把文件拖到这里。', chooseFile: '选择文件…',
      cardCreate: '或者新建', cardCreateText: '用下面的工具画一张素材。',
      kaleidoHint: '矢量镜面花纹，可用你自己的矢量做元素', marbleHint: '矢量流体纹理：滴墨、针挑、梳拉', vectorHint: '形状、画笔、渐变填充',
      cardPattern: '做图案并导出',
      flow1: 'PNG / JPG → 位图无缝纹理（导出 PNG），或先转成矢量。', flow2: '浮水染纸和 SVG → 矢量无缝纹理（导出 SVG）。',
      flow3: '万花筒直接保存重复单元（六边形、方块或花环）为 SVG，可无缝铺满。', flow4: '打开右上角“CMYK 印刷色”后，取色框旁出现 CMYK 滑块，导出默认转为印刷安全色。',
      toSeamless: '位图无缝纹理', toTrace: '位图转矢量', toRasterize: '矢量转位图', toVectorSvg: '在矢量无缝纹理中编辑',
      libTitle: '万花筒元素', addToKaleido: '从 SVG 导入图案', libPopTip: '弹出为独立窗口 / 停靠回来', libEmpty: '还没有元素', del: '删除', pickVectors: '选中形状，再点工具面板里的“加入万花筒”',
      toSeamlessSvg: '当位图做无缝纹理', badFile: '只支持 JPG、PNG、SVG', sentTo: '已送到：', sendFail: '发送失败，请重试'
    },
    en: {
      appName: 'Pattern Studio', appSub: '纹样工坊', cmykMode: 'CMYK print colours', themeDark: 'Dark', themeLight: 'Light', cmykTip: 'When on: CMYK sliders appear next to colour pickers and exports convert to print-safe colours by default',
      navHome: 'Start', grpCreate: '1 Source', grpPattern: '2 Pattern',
      navKaleido: 'Kaleidoscope', navMarble: 'Marbling', navSeamless: 'Raster seamless', navVectorPat: 'Vector seamless', navTrace: 'Trace to vector', navRasterize: 'Vector to raster',
      homeTitle: 'From one image to a seamless pattern', homeLead: 'Import an image or make a new one, turn it into a pattern that tiles without seams, and export PNG or SVG.',
      cardImport: 'Import an image', cardImportText: 'JPG, PNG or SVG. You can also drop the file here.', chooseFile: 'Choose file…',
      cardCreate: 'Or make a new one', cardCreateText: 'Draw a source image with one of these tools.',
      kaleidoHint: 'Vector mirror designs; can use your own vectors as elements', marbleHint: 'Vector ink patterns: drop, stylus, comb', vectorHint: 'Shapes, pen, gradient fills',
      cardPattern: 'Make the pattern and export',
      flow1: 'PNG / JPG → Bitmap seamless (exports PNG), or trace to vector first.', flow2: 'Marbling and SVG → Vector seamless (exports SVG).',
      flow3: 'The kaleidoscope saves its repeat unit (hexagon, square or rosette) as SVG that tiles seamlessly.', flow4: 'Turn on “CMYK print colours” (top right) for CMYK sliders next to colour pickers and print-safe exports.',
      toSeamless: 'Bitmap seamless', toTrace: 'Bitmap to vector', toRasterize: 'Vector to raster', toVectorSvg: 'Edit in vector seamless',
      libTitle: 'Kaleidoscope elements', addToKaleido: 'Retrieve image from SVG', libPopTip: 'Pop out into its own window / dock back', libEmpty: 'No elements yet', del: 'Delete', pickVectors: 'Select shapes, then click “Add to kaleidoscope” in the tool panel',
      toSeamlessSvg: 'Seamless pattern as bitmap', badFile: 'Only JPG, PNG and SVG are supported', sentTo: 'Sent to: ', sendFail: 'Could not send. Try again.'
    }
  };
  const t = (k) => TX[hub.lang][k];
  const NAV_KEY = { kaleidoscope: 'navKaleido', marbling: 'navMarble', vector: 'navVectorPat', seamless: 'navSeamless', trace: 'navTrace', rasterize: 'navRasterize' };

  // ---------- Views ----------
  const frames = {};
  function ensureFrame(name) {
    if (frames[name]) return frames[name];
    const sec = document.createElement('section');
    sec.className = 'view';
    sec.dataset.view = name;
    const f = document.createElement('iframe');
    f.src = MODULES[name];
    f.title = name;
    sec.appendChild(f);
    $('stage').appendChild(sec);
    frames[name] = { sec, frame: f, ready: new Promise((res) => f.addEventListener('load', res, { once: true })) };
    return frames[name];
  }
  let current = 'home';
  const hook = (name, fn) => { const w = frames[name] && frames[name].frame.contentWindow; if (w && w.__studio && w.__studio[fn]) w.__studio[fn](); };
  function show(name) {
    if (name !== 'home') ensureFrame(name);
    if (current !== name) hook(current, 'onHide');
    current = name;
    if (frames[name]) frames[name].ready.then(() => { if (current === name) hook(name, 'onShow'); });
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.dataset.view === name));
    document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('on', b.dataset.view === name));
  }
  document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => show(b.dataset.go)));

  // ---------- Routing between modules ----------
  hub.send = async (target, payload) => {
    const fr = ensureFrame(target);
    show(target);
    await fr.ready;
    // Module scripts may set __studio after load handlers; wait briefly.
    for (let i = 0; i < 50 && !(fr.frame.contentWindow.__studio); i++) await new Promise((r) => setTimeout(r, 40));
    try {
      fr.frame.contentWindow.__studio.receive(payload);
      toast(t('sentTo') + t(NAV_KEY[target]));
    } catch (err) {
      console.error(err);
      toast(t('sendFail'));
    }
  };

  // ---------- Language and CMYK ----------
  const railEl = document.querySelector('.rail');
  const railLib = $('railLib');
  let libWin = null;
  const $lib = (id) => document.getElementById(id) || (libWin && !libWin.closed ? libWin.document.getElementById(id) : null);

  function applyLang() {
    document.documentElement.lang = hub.lang === 'zh' ? 'zh-CN' : 'en';
    document.title = hub.lang === 'zh' ? '纹样工坊 · Pattern Studio' : 'Pattern Studio · 纹样工坊';
    for (const root of [document, railLib]) {
      root.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
      root.querySelectorAll('[data-tt]').forEach((el) => { el.title = t(el.dataset.tt); });
    }
    if (libWin && !libWin.closed) libWin.document.title = t('libTitle');
    document.querySelectorAll('#langSeg button').forEach((b) => b.classList.toggle('on', b.dataset.lang === hub.lang));
    if (pending) renderRoute();
    renderLibrary();
  }
  document.querySelectorAll('#langSeg button').forEach((b) => b.addEventListener('click', () => hub.setLang(b.dataset.lang)));
  hub.on('lang', applyLang);
  const applyTheme = () => document.querySelectorAll('#themeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.themeSet === hub.theme));
  document.querySelectorAll('#themeSeg button').forEach((b) => b.addEventListener('click', () => hub.setTheme(b.dataset.themeSet)));
  hub.on('theme', applyTheme);
  applyTheme();
  $('cmykToggle').checked = hub.cmyk;
  $('cmykToggle').addEventListener('change', (e) => hub.setCmyk(e.target.checked));

  // ---------- Import ----------
  let pending = null; // { kind, name, dataUrl | svg }
  function renderRoute() {
    $('routeBox').hidden = false;
    $('routeName').textContent = pending.name;
    const opts = pending.kind === 'svg'
      ? [['vector', 'toVectorSvg'], ['rasterize', 'toRasterize'], ['seamless', 'toSeamlessSvg']]
      : [['seamless', 'toSeamless'], ['trace', 'toTrace']];
    $('routeBtns').innerHTML = '';
    for (const [target, key] of opts) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = '→ ' + t(key);
      b.addEventListener('click', () => hub.send(target, pending));
      $('routeBtns').appendChild(b);
    }
  }
  async function importFile(file) {
    if (!file) return;
    const name = file.name.replace(/\.[^.]+$/, '');
    if (/svg/i.test(file.type) || /\.svg$/i.test(file.name)) pending = { kind: 'svg', name, svg: await file.text() };
    else if (/^image\/(png|jpeg)$/.test(file.type) || /\.(png|jpe?g)$/i.test(file.name)) pending = { kind: 'raster', name, dataUrl: await Studio.blobToDataUrl(file) };
    else { toast(t('badFile')); return; }
    renderRoute();
  }
  $('importFile').addEventListener('change', (e) => { importFile(e.target.files[0]); e.target.value = ''; });
  const dz = $('dropZone');
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('drag'); importFile(e.dataTransfer.files[0]); });


  // ---------- Kaleidoscope element library (bottom of the left panel, pop-out supported) ----------
  $('addToKaleido').addEventListener('click', () => { show('vector'); toast(t('pickVectors')); });
  if (!Studio.canPopOut && $('libPopBtn')) $('libPopBtn').style.display = 'none';
  function popOutLib() {
    if (!Studio.canPopOut) return;
    if (libWin && !libWin.closed) { libWin.focus(); return; }
    const w = window.open('', 'studio-lib', 'width=250,height=520');
    if (!w) return;
    libWin = w;
    const d = w.document;
    d.open();
    d.write(`<!doctype html><html lang="${document.documentElement.lang}"><head><meta charset="utf-8"><title>${t('libTitle')}</title></head><body class="lib-window"></body></html>`);
    d.close();
    Studio.themeDoc(d);
    const st = d.createElement('style');
    for (const sheet of document.styleSheets) {
      try { for (const rule of sheet.cssRules) st.textContent += rule.cssText + '\n'; } catch { /* ignore */ }
    }
    d.head.appendChild(st);
    d.body.appendChild(d.adoptNode(railLib));
    $lib('libPopBtn').classList.add('active');
    w.addEventListener('pagehide', dockLib);
  }
  function dockLib() {
    if (railLib.ownerDocument !== document) railEl.appendChild(document.adoptNode(railLib));
    $lib('libPopBtn').classList.remove('active');
    libWin = null;
  }
  setInterval(() => { if (libWin && libWin.closed) dockLib(); }, 700);
  $('libPopBtn').addEventListener('click', () => {
    if (libWin && !libWin.closed) { libWin.close(); dockLib(); } else popOutLib();
  });
  window.addEventListener('pagehide', () => { if (libWin && !libWin.closed) libWin.close(); });

  function renderLibrary() {
    const grid = $lib('libGrid');
    if (!grid) return;
    $lib('libCount').textContent = String(hub.library.length);
    grid.innerHTML = '';
    if (!hub.library.length) {
      const e = grid.ownerDocument.createElement('div');
      e.className = 'rail-lib-empty'; e.textContent = t('libEmpty');
      grid.appendChild(e);
      return;
    }
    for (const el of hub.library) {
      const doc = grid.ownerDocument;
      const item = doc.createElement('div');
      item.className = 'rail-lib-item';
      const img = doc.createElement('img');
      img.alt = '';
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(el.svg);
      const name = doc.createElement('span');
      name.className = 'name'; name.textContent = el.name; name.title = el.name;
      const del = doc.createElement('button');
      del.type = 'button'; del.className = 'del'; del.textContent = '×'; del.title = t('del'); del.setAttribute('aria-label', `${t('del')} ${el.name}`);
      del.addEventListener('click', () => hub.removeElement(el.id));
      item.append(img, name, del);
      grid.appendChild(item);
    }
  }
  hub.on('library', renderLibrary);

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  applyLang();
  show('home');
})();
