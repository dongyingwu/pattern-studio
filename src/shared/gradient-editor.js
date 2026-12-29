/* Gradient stop editor: a bar with draggable stops. Click the bar to add a stop, drag a stop to move it,
 * pick its colour (and optional opacity) below, delete it with the bin (two stops minimum).
 * StudioGradientEditor.create(container, { stops, showOpacity?, onChange(stops), onSelect?(idx), labels: () => ({ color, del, hint }) })
 * returns { set(stops, nextSel?), select(idx), refresh() }. Works in any window (it uses the container's own document). */
(function (root) {
  const CHK = 'repeating-conic-gradient(#555 0 25%,#26272c 0 50%) 0 0/8px 8px';
  const CSS = `
    .sge{display:flex;flex-direction:column;gap:6px;user-select:none}
    .sge-bar{position:relative;height:18px;border-radius:5px;cursor:copy;box-shadow:0 0 0 1px rgba(255,255,255,.22);overflow:hidden;background:${CHK}}
    .sge-bar-fill{position:absolute;inset:0;pointer-events:none}
    .sge-track{position:relative;height:14px;margin:0 6px}
    .sge-stop{position:absolute;top:0;width:12px;height:12px;margin-left:-6px;border-radius:3px;cursor:ew-resize;box-shadow:0 0 0 1px rgba(0,0,0,.6),0 0 0 2px rgba(255,255,255,.55);background:${CHK};overflow:hidden}
    .sge-stop::after{content:'';position:absolute;inset:0;background:var(--sc,#888)}
    .sge-stop.on{box-shadow:0 0 0 1px rgba(0,0,0,.7),0 0 0 3px #22d3ee}
    .sge-row{display:flex;align-items:center;gap:6px;font-size:11px;opacity:.9}
    .sge-sw{position:relative;width:28px;height:22px;border:1px solid rgba(255,255,255,.25);border-radius:5px;background:${CHK};overflow:hidden;flex:0 0 auto}
    .sge-sw::after{content:'';position:absolute;inset:0;background:var(--sc,#888);pointer-events:none}
    .sge-sw input[type=color]{position:absolute;inset:0;width:100%;height:100%;opacity:0;padding:0;border:0;cursor:pointer;z-index:1}
    .sge-row input[type=color].sge-plain{width:28px;height:22px;padding:0;border:1px solid rgba(255,255,255,.25);border-radius:5px;background:none;cursor:pointer}
    .sge-row .sge-pos{margin-left:auto;font-variant-numeric:tabular-nums}
    .sge-row button{all:unset;cursor:pointer;padding:2px 6px;border:1px solid rgba(255,255,255,.25);border-radius:5px}
    .sge-row button:disabled{opacity:.35;cursor:default}
    .sge-hint{font-size:10.5px;opacity:.6}
    [data-theme=light] .sge-bar{box-shadow:0 0 0 1px rgba(0,0,0,.2)}
    [data-theme=light] .sge-bar,[data-theme=light] .sge-stop,[data-theme=light] .sge-sw{background-image:repeating-conic-gradient(#d8d8d8 0 25%,#fff 0 50%)}
    [data-theme=light] .sge-stop{box-shadow:0 0 0 1px rgba(255,255,255,.8),0 0 0 2px rgba(0,0,0,.5)}
    [data-theme=light] .sge-stop.on{box-shadow:0 0 0 1px #fff,0 0 0 3px #0891b2}
    [data-theme=light] .sge-sw,[data-theme=light] .sge-row input[type=color].sge-plain,[data-theme=light] .sge-row button{border-color:rgba(0,0,0,.22)}
  `;
  const G = () => root.StudioGradient;
  const stopOp = (s) => (s && s.opacity != null && !isNaN(s.opacity) ? Math.max(0, Math.min(1, +s.opacity)) : 1);
  const cssCol = (s) => (G() && G().cssColor ? G().cssColor(s.color, stopOp(s)) : s.color);

  function create(container, opts) {
    const doc = container.ownerDocument;
    const useOp = !!opts.showOpacity;
    let stops = (opts.stops || []).map((s) => ({ ...s }));
    let sel = 0;
    const el = doc.createElement('div');
    el.className = 'sge';
    const colorCtrl = useOp
      ? '<label class="sge-sw"><input type="color" data-has-opacity="1"></label>'
      : '<input type="color" class="sge-plain">';
    el.innerHTML = '<style>' + CSS + '</style><div class="sge-bar"><div class="sge-bar-fill"></div></div><div class="sge-track"></div>' +
      `<div class="sge-row"><span data-l="color"></span>${colorCtrl}<span class="sge-pos"></span><button type="button" data-del></button></div>` +
      '<div class="sge-hint"></div>';
    container.appendChild(el);
    const bar = el.querySelector('.sge-bar'), barFill = el.querySelector('.sge-bar-fill'), track = el.querySelector('.sge-track');
    const color = el.querySelector('input[type=color]'), colorSw = el.querySelector('.sge-sw'), pos = el.querySelector('.sge-pos'), del = el.querySelector('[data-del]');

    const sorted = () => [...stops].sort((a, b) => a.offset - b.offset);
    const cleanStop = (s) => {
      const out = { offset: Math.round(s.offset * 1000) / 1000, color: s.color };
      const op = Math.round(stopOp(s) * 1000) / 1000;
      if (op < 1) out.opacity = op;
      return out;
    };
    const emit = () => opts.onChange(sorted().map(cleanStop), sel);
    function render() {
      const s = sorted();
      barFill.style.background = `linear-gradient(90deg, ${s.map((x) => `${cssCol(x)} ${(x.offset * 100).toFixed(1)}%`).join(', ')})`;
      track.innerHTML = '';
      stops.forEach((st, i) => {
        const d = el.ownerDocument; // the panel may have moved to another window
        const m = d.createElement('div');
        m.className = 'sge-stop' + (i === sel ? ' on' : '');
        m.style.left = (st.offset * 100) + '%';
        m.style.setProperty('--sc', cssCol(st));
        m.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          sel = i; render();
          if (opts.onSelect) opts.onSelect(sel);
          const r = track.getBoundingClientRect();
          const move = (ev) => { st.offset = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); render(); emit(); };
          const up = () => { d.removeEventListener('pointermove', move); d.removeEventListener('pointerup', up); };
          d.addEventListener('pointermove', move);
          d.addEventListener('pointerup', up);
        });
        track.appendChild(m);
      });
      const cur = stops[sel];
      const op = stopOp(cur);
      color.value = cur.color;
      if (useOp) {
        color.dataset.opacity = String(Math.round(op * 100));
        if (colorSw) colorSw.style.setProperty('--sc', cssCol(cur));
      }
      const pct = Math.round(cur.offset * 100) + '%';
      pos.textContent = useOp && op < 1 ? `${pct} · α${Math.round(op * 100)}%` : pct;
      del.disabled = stops.length <= 2;
      const L = opts.labels ? opts.labels() : { color: 'Colour', del: 'Delete', hint: '' };
      el.querySelector('[data-l="color"]').textContent = L.color;
      del.textContent = L.del;
      el.querySelector('.sge-hint').textContent = L.hint;
    }
    bar.addEventListener('pointerdown', (e) => {
      const r = bar.getBoundingClientRect();
      const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const next = { offset: t, color: G().colorAt(stops, t) };
      if (useOp && G().opacityAt) {
        const op = G().opacityAt(stops, t);
        if (op < 1) next.opacity = op;
      }
      stops.push(next);
      sel = stops.length - 1;
      render(); emit();
      if (opts.onSelect) opts.onSelect(sel);
    });
    color.addEventListener('input', () => {
      stops[sel].color = color.value;
      if (useOp && color.dataset.opacity != null) {
        const op = Math.max(0, Math.min(1, (+color.dataset.opacity) / 100));
        if (op < 1) stops[sel].opacity = Math.round(op * 1000) / 1000;
        else delete stops[sel].opacity;
      }
      render(); emit();
    });
    del.addEventListener('click', () => {
      if (stops.length <= 2) return;
      stops.splice(sel, 1);
      sel = Math.min(sel, stops.length - 1);
      render(); emit();
      if (opts.onSelect) opts.onSelect(sel);
    });
    render();
    return {
      set(next, nextSel) {
        stops = next.map((s) => ({ ...s }));
        if (nextSel != null) sel = Math.max(0, Math.min(stops.length - 1, nextSel));
        else sel = Math.min(sel, stops.length - 1);
        render();
      },
      select(idx) {
        sel = Math.max(0, Math.min(stops.length - 1, idx));
        render();
      },
      refresh: render
    };
  }

  root.StudioGradientEditor = { create };
})(typeof self !== 'undefined' ? self : this);
