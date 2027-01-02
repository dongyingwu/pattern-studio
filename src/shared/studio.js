/* Pattern Studio bridge.
 * Loaded by the shell (index.html) and by every module page in an iframe.
 * The shell owns the hub (language, CMYK mode, vector element library, module routing);
 * module pages talk to it through window.parent.Studio (same app:// origin).
 * A module page opened on its own gets a local hub, so it still works stand-alone. */
(function () {
  const isModule = window.parent !== window && (() => { try { return !!window.parent.StudioHub; } catch { return false; } })();

  const MAX_LIBRARY = 24;
  const MAX_PALETTES = 24;
  const DEFAULT_STARTER_PALETTE = [
    { offset: 0, color: '#b83244' },
    { offset: 0.5, color: '#e2b632' },
    { offset: 1, color: '#2e5c94' }
  ];

  function normalizePaletteStops(stops) {
    if (!Array.isArray(stops) || stops.length < 2) return null;
    const C = window.StudioCMYK;
    const trimmed = stops.slice(0, 5).map((s, i, arr) => {
      const rawHex = typeof s === 'string' ? s : (s && (s.color || s.hex));
      if (typeof rawHex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(rawHex.trim())) return null;
      const safeColor = (C ? C.safeHex(rawHex.trim()) : rawHex.trim()).toLowerCase();
      const off = (s && typeof s === 'object' && Number.isFinite(+s.offset))
        ? Math.max(0, Math.min(1, +s.offset))
        : (arr.length <= 1 ? 0 : i / (arr.length - 1));
      return { offset: +off.toFixed(3), color: safeColor };
    });
    if (trimmed.some((x) => !x) || trimmed.length < 2) return null;
    trimmed.sort((a, b) => a.offset - b.offset);
    trimmed[0].offset = 0;
    trimmed[trimmed.length - 1].offset = 1;
    return trimmed;
  }

  // ---------------- Hub (lives in the shell, or locally when stand-alone) ----------------
  function createHub() {
    const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
    const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
    const listeners = { lang: new Set(), cmyk: new Set(), theme: new Set(), library: new Set(), palettes: new Set(), audio: new Set() };
    const emit = (ev, v) => listeners[ev].forEach((fn) => { try { fn(v); } catch (e) { console.error(e); } });
    let audioToggleHandler = null;
    const initLibrary = (() => {
      const raw = read('studio.library', []);
      return Array.isArray(raw) ? raw.slice(0, MAX_LIBRARY) : [];
    })();
    const initPalettes = (() => {
      const raw = read('studio.customPalettes', null);
      if (!Array.isArray(raw)) {
        return [{ id: 'pal-1', stops: DEFAULT_STARTER_PALETTE.map((s) => ({ ...s })) }];
      }
      const out = [];
      for (const item of raw) {
        if (out.length >= MAX_PALETTES) break;
        const stops = normalizePaletteStops(item && (item.stops || item));
        if (stops) out.push({ id: (item && item.id) || ('pal' + Math.random().toString(36).slice(2, 8)), stops });
      }
      return out;
    })();
    const hub = {
      maxLibrary: MAX_LIBRARY,
      maxPalettes: MAX_PALETTES,
      lang: read('studio.lang', /^zh/i.test(navigator.language) ? 'zh' : 'en'),
      cmyk: read('studio.cmyk', false),
      theme: read('studio.theme', 'dark') === 'light' ? 'light' : 'dark',
      library: initLibrary,
      palettes: initPalettes,
      audioState: { hasAudio: false, playing: false, track: '' },
      on(ev, fn) { listeners[ev].add(fn); return () => listeners[ev].delete(fn); },
      setLang(l) { hub.lang = l; write('studio.lang', l); emit('lang', l); },
      setCmyk(on) { hub.cmyk = !!on; write('studio.cmyk', hub.cmyk); emit('cmyk', hub.cmyk); },
      setTheme(t) { hub.theme = t === 'light' ? 'light' : 'dark'; write('studio.theme', hub.theme); emit('theme', hub.theme); },
      setAudioState(next) {
        hub.audioState = { ...hub.audioState, ...next };
        emit('audio', hub.audioState);
      },
      registerAudioToggle(fn) { audioToggleHandler = typeof fn === 'function' ? fn : null; },
      toggleAudio() { if (audioToggleHandler) audioToggleHandler(); },
      /** Returns false (and keeps the old library) when 24-slot limit is reached or storage is full. */
      addElement(el) {
        if (hub.library.length >= MAX_LIBRARY) return false;
        const next = [...hub.library, { id: 'el' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...el }];
        if (!write('studio.library', next)) return false;
        hub.library = next; emit('library', hub.library);
        return true;
      },
      removeElement(id) {
        hub.library = hub.library.filter((e) => e.id !== id);
        write('studio.library', hub.library); emit('library', hub.library);
      },
      replaceLibrary(items) {
        if (!Array.isArray(items)) return false;
        const next = items.slice(0, MAX_LIBRARY).map((el, i) => ({
          id: 'el' + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5),
          name: String((el && el.name) || `Element ${i + 1}`).slice(0, 80),
          svg: String((el && el.svg) || '')
        })).filter((el) => /<svg[\s>]/i.test(el.svg));
        if (!write('studio.library', next)) return false;
        hub.library = next; emit('library', hub.library);
        return true;
      },
      addPalette(stops) {
        if (hub.palettes.length >= MAX_PALETTES) return null;
        const norm = normalizePaletteStops(stops);
        if (!norm) return null;
        const entry = { id: 'pal' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), stops: norm };
        const next = [...hub.palettes, entry];
        if (!write('studio.customPalettes', next)) return null;
        hub.palettes = next; emit('palettes', hub.palettes);
        return entry;
      },
      updatePalette(id, stops) {
        const norm = normalizePaletteStops(stops);
        if (!norm) return false;
        let found = false;
        const next = hub.palettes.map((p) => {
          if (p.id !== id) return p;
          found = true;
          return { ...p, stops: norm };
        });
        if (!found || !write('studio.customPalettes', next)) return false;
        hub.palettes = next; emit('palettes', hub.palettes);
        return true;
      },
      removePalette(id) {
        hub.palettes = hub.palettes.filter((p) => p.id !== id);
        write('studio.customPalettes', hub.palettes);
        emit('palettes', hub.palettes);
      },
      replacePalettes(list) {
        if (!Array.isArray(list)) return false;
        const next = [];
        for (let i = 0; i < list.length && next.length < MAX_PALETTES; i++) {
          const item = list[i];
          const norm = normalizePaletteStops(item && (item.stops || item));
          if (norm) next.push({ id: 'pal' + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5), stops: norm });
        }
        if (!write('studio.customPalettes', next)) return false;
        hub.palettes = next; emit('palettes', hub.palettes);
        return true;
      },
      // Replaced by the shell with real routing.
      send(target, payload) { console.warn('No shell to route to', target, payload); },
      open(target) { console.warn('No shell to open', target); }
    };
    return hub;
  }
  const hub = isModule ? window.parent.StudioHub : (window.StudioHub = createHub());

  // ---------------- Theme ----------------
  /** Marks a document (this page or a pop-out window) with the current theme and keeps it in step.
   *  Pages style the light theme with :root[data-theme="light"] rules. */
  function themeDoc(doc) {
    const apply = (t) => {
      const r = doc.documentElement;
      if (r) {
        r.dataset.theme = t;
        r.style.colorScheme = t;
      }
    };
    apply(hub.theme);
    if (doc.head) injectStyles(doc);
    else doc.addEventListener('DOMContentLoaded', () => injectStyles(doc), { once: true });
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
  const canPopOut = true;

  function download(blob, filename) {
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
      .studio-cmyk-pop{position:fixed;z-index:99998;width:236px;background:#141c25;color:#e6edf5;border:1px solid #3e6a8d;border-radius:9px;padding:12px;box-shadow:0 12px 36px rgba(0,0,0,.55);font:12px/1.4 "Segoe UI","Microsoft YaHei",system-ui,sans-serif}
      .studio-cmyk-pop .r{display:grid;grid-template-columns:14px 1fr 40px;gap:6px;align-items:center;margin:5px 0}
      .studio-cmyk-pop .r b{text-align:center}
      .studio-cmyk-pop .r b.c{color:#38bdf8}.studio-cmyk-pop .r b.m{color:#f472b6}.studio-cmyk-pop .r b.y{color:#facc15}.studio-cmyk-pop .r b.k{color:#cbd5e1}.studio-cmyk-pop .r b.a{color:#7eb2dc}
      .studio-cmyk-pop input[type=range]{-webkit-appearance:none;appearance:none;height:10px;border-radius:5px;margin:0;border:1px solid rgba(255,255,255,.18);cursor:pointer}
      .studio-cmyk-pop input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:#e6edf5;border:2px solid #141c25;box-shadow:0 0 0 1px #7eb2dc}
      .studio-cmyk-pop input[type=number]{width:40px;background:#0c1117;color:#e6edf5;border:1px solid #2b3e52;border-radius:4px;font:inherit;padding:1px 2px}
      .studio-cmyk-pop .sw{height:22px;border-radius:5px;border:1px solid #2b3e52;margin-bottom:6px;background:repeating-conic-gradient(#4a5568 0 25%,#1e2936 0 50%) 0 0/10px 10px;overflow:hidden}
      .studio-cmyk-pop .sw>div{width:100%;height:100%}
      .studio-cmyk-pop .st{display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:6px}
      .studio-cmyk-pop .st.warn span{color:#e07a7a}
      .studio-cmyk-pop button{all:unset;cursor:pointer;padding:2px 8px;border:1px solid #3e6a8d;background:#1c2e3f;color:#e6edf5;border-radius:5px}
      [data-theme=light] .studio-cmyk-pop{background:#eae7df;color:#400c0c;border-color:#9e7870;box-shadow:0 12px 36px rgba(64,12,12,.2)}
      [data-theme=light] .studio-cmyk-pop .r b.c{color:#0369a1}[data-theme=light] .studio-cmyk-pop .r b.m{color:#be185d}[data-theme=light] .studio-cmyk-pop .r b.y{color:#92400e}[data-theme=light] .studio-cmyk-pop .r b.k{color:#400c0c}[data-theme=light] .studio-cmyk-pop .r b.a{color:#560505}
      [data-theme=light] .studio-cmyk-pop input[type=range]{border-color:rgba(64,12,12,.22)}
      [data-theme=light] .studio-cmyk-pop input[type=range]::-webkit-slider-thumb{background:#560505;border-color:#f4f1ec;box-shadow:0 0 0 1px rgba(64,12,12,.45)}
      [data-theme=light] .studio-cmyk-pop input[type=number]{background:#f5f2eb;color:#400c0c;border-color:#9e7870}
      [data-theme=light] .studio-cmyk-pop .sw{border-color:#9e7870;background:repeating-conic-gradient(#d8d2c5 0 25%,#f5f2eb 0 50%) 0 0/10px 10px}
      [data-theme=light] .studio-cmyk-pop .st.warn span{color:#991b1b}
      [data-theme=light] .studio-cmyk-pop button{border-color:#560505;background:#dfcbc4;color:#400c0c}
      [data-theme=light] .studio-cmyk-pop [data-hex]{color:#7d534b!important}
      [data-theme=light] .studio-toast{background:#560505;color:#f4f1ec;border-color:#9e7870}
      .studio-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;background:#3e6a8d;color:#e6edf5;border:1px solid #7eb2dc;padding:7px 14px;border-radius:7px;font:13px "Segoe UI","Microsoft YaHei",sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35)}
      select{appearance:none;-webkit-appearance:none;width:100%;min-height:31px;height:31px;padding:0 28px 0 10px!important;border-radius:7px!important;border:1px solid #2b3e52!important;background-color:#101720!important;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none' stroke='%237eb2dc' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 4.5L6 8l3.5-3.5'/%3E%3C/svg%3E")!important;background-repeat:no-repeat!important;background-position:right 9px center!important;background-size:12px 12px!important;color:#e6edf5!important;font:500 12px/1.3 "Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif!important;cursor:pointer;outline:none;transition:border-color .14s,background-color .14s}
      select:hover{border-color:#4f7ea8!important;background-color:#18222e!important}
      select:focus-visible{border-color:#7eb2dc!important;box-shadow:0 0 0 2px rgba(126,178,220,.22)}
      select option{background:#141c25;color:#e6edf5}
      [data-theme=light] select{border-color:#9e7870!important;background-color:#f4f1ec!important;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none' stroke='%23560505' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 4.5L6 8l3.5-3.5'/%3E%3C/svg%3E")!important;color:#400c0c!important}
      [data-theme=light] select:hover{border-color:#560505!important;background-color:#efeae0!important}
      [data-theme=light] select:focus-visible{border-color:#560505!important;box-shadow:0 0 0 2px rgba(86,5,5,.16)}
      [data-theme=light] select option{background:#f4f1ec;color:#400c0c}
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
    const strictSafe = !!opts.strictSafe;
    if (strictSafe) {
      const lim0 = C.limitInk(v[0] / 100, v[1] / 100, v[2] / 100, v[3] / 100);
      lim0.forEach((x, idx) => { v[idx] = Math.round(x * 100); });
    }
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
        input.value = strictSafe ? C.safeHex(hex) : hex;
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
      if (strictSafe && (v[0] + v[1] + v[2] + v[3]) > C.MAX_TIC) {
        const lim = C.limitInk(v[0] / 100, v[1] / 100, v[2] / 100, v[3] / 100);
        lim.forEach((x, idx) => { v[idx] = Math.round(x * 100); });
        while ((v[0] + v[1] + v[2] + v[3]) > C.MAX_TIC) {
          const mx = v.indexOf(Math.max(...v));
          if (v[mx] <= 0) break;
          v[mx]--;
        }
      }
      apply(true);
    });
    pop.querySelector('[data-snap]').addEventListener('click', () => {
      const lim = C.limitInk(v[0] / 100, v[1] / 100, v[2] / 100, v[3] / 100);
      lim.forEach((x, i) => { v[i] = Math.round(x * 100); });
      apply(true);
    });
    apply(false);
    const st = pop.querySelector('.st');
    if (!strictSafe && !i0.safe) { st.classList.add('warn'); st.querySelector('span').textContent = i0.highInk ? tx('highInk') : tx('outGamut'); }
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
    maxLibrary: MAX_LIBRARY,
    maxPalettes: MAX_PALETTES,
    get lang() { return hub.lang; },
    get cmyk() { return hub.cmyk; },
    get theme() { return hub.theme; },
    get library() { return hub.library; },
    get palettes() { return hub.palettes; },
    get audioState() { return hub.audioState; },
    onLang: (fn) => hub.on('lang', fn),
    onCmyk: (fn) => hub.on('cmyk', fn),
    onTheme: (fn) => hub.on('theme', fn),
    onLibrary: (fn) => hub.on('library', fn),
    onPalettes: (fn) => hub.on('palettes', fn),
    onAudio: (fn) => hub.on('audio', fn),
    setLang: hub.setLang, setCmyk: hub.setCmyk, setTheme: hub.setTheme, themeDoc,
    setAudioState: hub.setAudioState, registerAudioToggle: hub.registerAudioToggle, toggleAudio: hub.toggleAudio,
    addElement: hub.addElement, removeElement: hub.removeElement, replaceLibrary: hub.replaceLibrary,
    addPalette: hub.addPalette, updatePalette: hub.updatePalette, removePalette: hub.removePalette, replacePalettes: hub.replacePalettes,
    normalizePaletteStops,
    send, open: (target) => hub.open(target), exportImage, openCmykPicker, download, blobToDataUrl, toast, attachCmykChips, tx
  };
  window.Studio = Studio;
})();
