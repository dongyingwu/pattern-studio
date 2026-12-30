/* Pattern Studio bridge.
 * Loaded by the shell (index.html) and by every module page in an iframe.
 * The shell owns the hub (language, CMYK mode, vector element library, module routing);
 * module pages talk to it through window.parent.Studio (same app:// origin).
 * A module page opened on its own gets a local hub, so it still works stand-alone. */
(function () {
  const isModule = window.parent !== window && (() => { try { return !!window.parent.StudioHub; } catch { return false; } })();

  // ---------------- Hub (lives in the shell, or locally when stand-alone) ----------------
  function createHub() {
    const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
    const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
    const listeners = { lang: new Set(), cmyk: new Set(), theme: new Set(), library: new Set() };
    const emit = (ev, v) => listeners[ev].forEach((fn) => { try { fn(v); } catch (e) { console.error(e); } });
    const hub = {
      lang: read('studio.lang', /^zh/i.test(navigator.language) ? 'zh' : 'en'),
      cmyk: read('studio.cmyk', false),
      theme: read('studio.theme', 'dark') === 'light' ? 'light' : 'dark',
      library: read('studio.library', []),
      on(ev, fn) { listeners[ev].add(fn); return () => listeners[ev].delete(fn); },
      setLang(l) { hub.lang = l; write('studio.lang', l); emit('lang', l); },
      setCmyk(on) { hub.cmyk = !!on; write('studio.cmyk', hub.cmyk); emit('cmyk', hub.cmyk); },
      setTheme(t) { hub.theme = t === 'light' ? 'light' : 'dark'; write('studio.theme', hub.theme); emit('theme', hub.theme); },
      /** Returns false (and keeps the old library) when storage is full. */
      addElement(el) {
        const next = [...hub.library, { id: 'el' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...el }];
        if (!write('studio.library', next)) return false;
        hub.library = next; emit('library', hub.library);
        return true;
      },
      removeElement(id) {
        hub.library = hub.library.filter((e) => e.id !== id);
        write('studio.library', hub.library); emit('library', hub.library);
      },
      // Replaced by the shell with real routing.
      send(target, payload) { console.warn('No shell to route to', target, payload); }
    };
    return hub;
  }
  const hub = isModule ? window.parent.StudioHub : (window.StudioHub = createHub());

  // ---------------- Theme ----------------
  /** Marks a document (this page or a pop-out window) with the current theme and keeps it in step.
   *  Pages style the light theme with :root[data-theme="light"] rules. */
  function themeDoc(doc) {
    const apply = (t) => { const r = doc.documentElement; if (r) { r.dataset.theme = t; r.style.colorScheme = t; } };
    apply(hub.theme);
    const off = hub.on('theme', (t) => { const w = doc.defaultView; if (!w || w.closed) off(); else apply(t); });
    return off;
  }
  themeDoc(document);

  // ---------------- Strings ----------------
  const TX = {
    zh: { cmykTitle: 'CMYK 取色', inGamut: '在印刷色域内', outGamut: '超出印刷色域', highInk: '总墨量超 300%', snap: '吸附安全色', opacity: '不透明度' },
    en: { cmykTitle: 'CMYK colour', inGamut: 'Inside print gamut', outGamut: 'Outside print gamut', highInk: 'Total ink over 300%', snap: 'Snap to safe', opacity: 'Opacity' }
  };
  const tx = (k) => TX[hub.lang][k];

  // ---------------- Helpers ----------------
  const blobToDataUrl = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
  const canvasToBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));

  // Set by the Android and HarmonyOS wrappers: NativeBridge.saveFile(dataUrl, filename).
  function getNativeBridge() {
    try { return window.NativeBridge || (window.parent && window.parent.NativeBridge) || null; } catch { return null; }
  }
  const canPopOut = !getNativeBridge();
  if (!window.__onStudioSaveResult) {
    window.__onStudioSaveResult = (_ok, msg) => { if (msg) toast(msg); };
  }

  function download(blob, filename) {
    const bridge = getNativeBridge();
    if (bridge && typeof bridge.saveFile === 'function') {
      blobToDataUrl(blob).then((dataUrl) => bridge.saveFile(dataUrl, filename));
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // ---------------- Shared styles ----------------
  function injectStyles(doc = document) {
    if (doc.getElementById('studio-shared-css')) return;
    const s = doc.createElement('style');
    s.id = 'studio-shared-css';
    s.textContent = `
      .studio-cmyk-chip{all:unset;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;margin-left:4px;padding:1px 5px;font:600 10px/1.4 "Segoe UI",system-ui,sans-serif;letter-spacing:.04em;border-radius:4px;color:#fff;background:linear-gradient(90deg,#00a0da 0 25%,#e2007a 25% 50%,#f5c800 50% 75%,#222 75%);text-shadow:0 0 2px #000;vertical-align:middle}
      .studio-cmyk-pop{position:fixed;z-index:99998;width:236px;background:#1c1d21;color:#e9e7e2;border:1px solid #3a3c42;border-radius:9px;padding:12px;box-shadow:0 12px 36px rgba(0,0,0,.5);font:12px/1.4 "Segoe UI","Microsoft YaHei",system-ui,sans-serif}
      .studio-cmyk-pop .r{display:grid;grid-template-columns:14px 1fr 40px;gap:6px;align-items:center;margin:5px 0}
      .studio-cmyk-pop .r b{text-align:center}
      .studio-cmyk-pop .r b.c{color:#38bdf8}.studio-cmyk-pop .r b.m{color:#f472b6}.studio-cmyk-pop .r b.y{color:#facc15}.studio-cmyk-pop .r b.k{color:#cbd5e1}.studio-cmyk-pop .r b.a{color:#e8c796}
      .studio-cmyk-pop input[type=range]{-webkit-appearance:none;appearance:none;height:10px;border-radius:5px;margin:0;border:1px solid rgba(255,255,255,.18);cursor:pointer}
      .studio-cmyk-pop input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:#fff;border:2px solid #1c1d21;box-shadow:0 0 0 1px rgba(255,255,255,.6)}
      .studio-cmyk-pop input[type=number]{width:40px;background:#111;color:#eee;border:1px solid #3a3c42;border-radius:4px;font:inherit;padding:1px 2px}
      .studio-cmyk-pop .sw{height:22px;border-radius:5px;border:1px solid #3a3c42;margin-bottom:6px;background:repeating-conic-gradient(#555 0 25%,#26272c 0 50%) 0 0/10px 10px;overflow:hidden}
      .studio-cmyk-pop .sw>div{width:100%;height:100%}
      .studio-cmyk-pop .st{display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:6px}
      .studio-cmyk-pop .st.warn span{color:#f0a35e}
      .studio-cmyk-pop button{all:unset;cursor:pointer;padding:2px 8px;border:1px solid #4a4c53;border-radius:5px}
      [data-theme=light] .studio-cmyk-pop{background:#fff;color:#1c1d20;border-color:#d4d2cc;box-shadow:0 12px 36px rgba(0,0,0,.18)}
      [data-theme=light] .studio-cmyk-pop .r b.c{color:#0284c7}[data-theme=light] .studio-cmyk-pop .r b.m{color:#db2777}[data-theme=light] .studio-cmyk-pop .r b.y{color:#a16207}[data-theme=light] .studio-cmyk-pop .r b.k{color:#334155}[data-theme=light] .studio-cmyk-pop .r b.a{color:#8a5a14}
      [data-theme=light] .studio-cmyk-pop input[type=range]{border-color:rgba(0,0,0,.18)}
      [data-theme=light] .studio-cmyk-pop input[type=range]::-webkit-slider-thumb{border-color:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.45)}
      [data-theme=light] .studio-cmyk-pop input[type=number]{background:#f6f5f2;color:#1c1d20;border-color:#d4d2cc}
      [data-theme=light] .studio-cmyk-pop .sw{border-color:#d4d2cc;background:repeating-conic-gradient(#d8d8d8 0 25%,#fff 0 50%) 0 0/10px 10px}
      [data-theme=light] .studio-cmyk-pop .st.warn span{color:#b45309}
      [data-theme=light] .studio-cmyk-pop button{border-color:#c4c2bb}
      [data-theme=light] .studio-cmyk-pop [data-hex]{color:#6b6963!important}
      [data-theme=light] .studio-toast{background:#1c1d20;color:#f4f3f0}
      .studio-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;background:#e9e7e2;color:#151618;padding:7px 14px;border-radius:7px;font:13px "Segoe UI","Microsoft YaHei",sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35)}
    `;
    doc.head.appendChild(s);
  }

  function toast(msg) {
    injectStyles();
    const el = document.createElement('div');
    el.className = 'studio-toast'; el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  // ---------------- Export ----------------
  /**
   * Save the module's output in its one format. With CMYK print colours on, colours are made print-safe first.
   * opts: { name, format: 'png' | 'svg', getCanvas() -> canvas (png), getSvg() -> string (svg) }
   */
  async function exportImage(opts) {
    const cmyk = hub.cmyk;
    const tag = cmyk ? '-cmyk' : '';
    if (opts.format === 'svg') {
      let svg = await opts.getSvg();
      if (cmyk) svg = window.StudioCMYK.proofSvgColors(svg);
      download(new Blob([svg], { type: 'image/svg+xml' }), `${opts.name}${tag}.svg`);
      return;
    }
    const c = await opts.getCanvas();
    if (cmyk) window.StudioCMYK.proofCanvas(c);
    download(await canvasToBlob(c, 'image/png'), `${opts.name}${tag}.png`);
  }

  // ---------------- CMYK picker attached to colour inputs ----------------
  let pop = null;
  function openCmykPicker(input, anchor, opts = {}) {
    // The anchor may sit in another window (the vector tool panel pop-out).
    const doc = anchor.ownerDocument, view = doc.defaultView;
    injectStyles(doc);
    if (pop) pop.remove();
    const C = window.StudioCMYK;
    const i0 = C.info(input.value);
    const v = [i0.c, i0.m, i0.y, i0.k];
    const showOpacity = opts.showOpacity != null ? !!opts.showOpacity : input.dataset.hasOpacity === '1';
    const rawA = opts.opacity != null ? +opts.opacity : (input.dataset.opacity != null && input.dataset.opacity !== '' ? +input.dataset.opacity : 100);
    let alpha = Math.max(0, Math.min(100, Math.round(isNaN(rawA) ? 100 : rawA)));
    pop = doc.createElement('div');
    pop.className = 'studio-cmyk-pop';
    const alphaRow = showOpacity
      ? `<div class="r" title="${tx('opacity')}"><b class="a">A</b><input type="range" min="0" max="100" data-a="1"><input type="number" min="0" max="100" data-an="1"></div>`
      : '';
    pop.innerHTML = `<div style="font-weight:650;margin-bottom:8px">${tx('cmykTitle')}</div><div class="sw"><div></div></div>` +
      ['C', 'M', 'Y', 'K'].map((ch, i) => `<div class="r"><b class="${ch.toLowerCase()}">${ch}</b><input type="range" min="0" max="100" data-i="${i}"><input type="number" min="0" max="100" data-n="${i}"></div>`).join('') +
      alphaRow +
      `<div class="st"><span></span><button data-snap>${tx('snap')}</button></div><div style="color:#9c9992;margin-top:4px" data-hex></div>`;
    doc.body.appendChild(pop);
    const estH = showOpacity ? 304 : 270;
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.min(view.innerWidth - 248, Math.max(6, r.left)) + 'px';
    pop.style.top = (r.bottom + estH > view.innerHeight ? Math.max(6, r.top - estH - 2) : r.bottom + 6) + 'px';
    const apply = (fromInput) => {
      const rgb = C.cmykToRgb(v[0] / 100, v[1] / 100, v[2] / 100, v[3] / 100);
      const hex = C.rgbToHex(...rgb);
      const rgba = (a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
      // Each track shows what its ink does to the current colour: 0% → 50% → 100% of that channel.
      const at = (i, val) => { const w = v.slice(); w[i] = val; return C.cmykToHex(w[0] / 100, w[1] / 100, w[2] / 100, w[3] / 100); };
      pop.querySelectorAll('[data-i]').forEach((s) => {
        const i = +s.dataset.i;
        s.value = v[i];
        s.style.background = `linear-gradient(90deg, ${at(i, 0)}, ${at(i, 50)}, ${at(i, 100)})`;
      });
      pop.querySelectorAll('[data-n]').forEach((s) => { s.value = v[s.dataset.n]; });
      if (showOpacity) {
        const aRange = pop.querySelector('[data-a]');
        const aNum = pop.querySelector('[data-an]');
        aRange.value = alpha;
        aNum.value = alpha;
        aRange.style.background = `linear-gradient(90deg, ${rgba(0)}, ${rgba(1)}), repeating-conic-gradient(#555 0 25%,#26272c 0 50%) 0 0/8px 8px`;
      }
      pop.querySelector('.sw>div').style.background = showOpacity && alpha < 100 ? rgba(Math.round(alpha) / 100) : hex;
      const tic = v[0] + v[1] + v[2] + v[3];
      const st = pop.querySelector('.st');
      st.classList.toggle('warn', tic > C.MAX_TIC);
      st.querySelector('span').textContent = tic > C.MAX_TIC ? `${tx('highInk')} (${tic}%)` : `${tx('inGamut')} · TIC ${tic}%`;
      pop.querySelector('[data-hex]').textContent = showOpacity && alpha < 100 ? `${hex.toUpperCase()} · ${tx('opacity')} ${alpha}%` : hex.toUpperCase();
      if (fromInput) {
        input.value = hex;
        if (showOpacity) {
          input.dataset.opacity = String(alpha);
          if (opts.onOpacity) opts.onOpacity(alpha);
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };
    pop.addEventListener('input', (e) => {
      if (e.target.dataset.a != null || e.target.dataset.an != null) {
        alpha = Math.max(0, Math.min(100, Math.round(+e.target.value || 0)));
        apply(true);
        return;
      }
      const i = e.target.dataset.i ?? e.target.dataset.n;
      if (i == null) return;
      v[i] = Math.max(0, Math.min(100, +e.target.value || 0));
      apply(true);
    });
    pop.querySelector('[data-snap]').addEventListener('click', () => {
      const lim = C.limitInk(v[0] / 100, v[1] / 100, v[2] / 100, v[3] / 100);
      lim.forEach((x, i) => { v[i] = Math.round(x * 100); });
      apply(true);
    });
    apply(false);
    const st = pop.querySelector('.st');
    if (!i0.safe) { st.classList.add('warn'); st.querySelector('span').textContent = i0.highInk ? tx('highInk') : tx('outGamut'); }
    setTimeout(() => doc.addEventListener('pointerdown', function off(e) {
      if (pop && !pop.contains(e.target)) { pop.remove(); pop = null; doc.removeEventListener('pointerdown', off); }
    }), 0);
  }

  function attachCmykChips() {
    injectStyles();
    const add = (input) => {
      if (input.dataset.studioCmyk) return;
      input.dataset.studioCmyk = '1';
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'studio-cmyk-chip';
      chip.textContent = 'CMYK';
      chip.title = tx('cmykTitle');
      chip.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openCmykPicker(input, chip); });
      // Colour inputs are often hidden inside a styled label: put the chip after the label.
      const host = input.closest('label') || input;
      host.insertAdjacentElement('afterend', chip);
    };
    const scan = () => document.querySelectorAll('input[type=color]:not([data-no-cmyk])').forEach(add);
    scan();
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
    const vis = (on) => document.querySelectorAll('.studio-cmyk-chip').forEach((c) => { c.style.display = on ? '' : 'none'; });
    vis(hub.cmyk);
    hub.on('cmyk', vis);
  }

  // ---------------- Routing ----------------
  function send(target, payload) {
    hub.send(target, payload);
  }

  const Studio = {
    isModule,
    canPopOut,
    get lang() { return hub.lang; },
    get cmyk() { return hub.cmyk; },
    get theme() { return hub.theme; },
    get library() { return hub.library; },
    onLang: (fn) => hub.on('lang', fn),
    onCmyk: (fn) => hub.on('cmyk', fn),
    onTheme: (fn) => hub.on('theme', fn),
    onLibrary: (fn) => hub.on('library', fn),
    setLang: hub.setLang, setCmyk: hub.setCmyk, setTheme: hub.setTheme, themeDoc,
    addElement: hub.addElement, removeElement: hub.removeElement,
    send, exportImage, openCmykPicker, download, blobToDataUrl, toast, attachCmykChips, tx
  };
  window.Studio = Studio;
})();
