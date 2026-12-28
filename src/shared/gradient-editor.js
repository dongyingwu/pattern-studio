/* Gradient stop editor: a bar with draggable stops. Click the bar to add a stop, drag a stop to move it,
 * pick its colour below, delete it with the bin (two stops minimum).
 * StudioGradientEditor.create(container, { stops, onChange(stops), labels: () => ({ color, del, hint }) })
 * returns { set(stops), refresh() }. Works in any window (it uses the container's own document). */
(function (root) {
  const CSS = `
    .sge{display:flex;flex-direction:column;gap:6px;user-select:none}
    .sge-bar{position:relative;height:18px;border-radius:5px;cursor:copy;box-shadow:0 0 0 1px rgba(255,255,255,.22)}
    .sge-track{position:relative;height:14px;margin:0 6px}
    .sge-stop{position:absolute;top:0;width:12px;height:12px;margin-left:-6px;border-radius:3px;cursor:ew-resize;box-shadow:0 0 0 1px rgba(0,0,0,.6),0 0 0 2px rgba(255,255,255,.55)}
    .sge-stop.on{box-shadow:0 0 0 1px rgba(0,0,0,.7),0 0 0 3px #22d3ee}
    .sge-row{display:flex;align-items:center;gap:6px;font-size:11px;opacity:.9}
    .sge-row input[type=color]{width:28px;height:22px;padding:0;border:1px solid rgba(255,255,255,.25);border-radius:5px;background:none;cursor:pointer}
    .sge-row .sge-pos{margin-left:auto;font-variant-numeric:tabular-nums}
    .sge-row button{all:unset;cursor:pointer;padding:2px 6px;border:1px solid rgba(255,255,255,.25);border-radius:5px}
    .sge-row button:disabled{opacity:.35;cursor:default}
    .sge-hint{font-size:10.5px;opacity:.6}
  `;
  const G = () => root.StudioGradient;

  function create(container, opts) {
    const doc = container.ownerDocument;
    let stops = (opts.stops || []).map((s) => ({ ...s }));
    let sel = 0;
    const el = doc.createElement('div');
    el.className = 'sge';
    el.innerHTML = '<style>' + CSS + '</style><div class="sge-bar"></div><div class="sge-track"></div>' +
      '<div class="sge-row"><span data-l="color"></span><input type="color"><span class="sge-pos"></span><button type="button" data-del></button></div>' +
      '<div class="sge-hint"></div>';
    container.appendChild(el);
    const bar = el.querySelector('.sge-bar'), track = el.querySelector('.sge-track');
    const color = el.querySelector('input[type=color]'), pos = el.querySelector('.sge-pos'), del = el.querySelector('[data-del]');

    const sorted = () => [...stops].sort((a, b) => a.offset - b.offset);
    const emit = () => opts.onChange(sorted().map((s) => ({ offset: Math.round(s.offset * 1000) / 1000, color: s.color })));
    function render() {
      const s = sorted();
      bar.style.background = `linear-gradient(90deg, ${s.map((x) => `${x.color} ${(x.offset * 100).toFixed(1)}%`).join(', ')})`;
      track.innerHTML = '';
      stops.forEach((st, i) => {
        const d = el.ownerDocument; // the panel may have moved to another window
        const m = d.createElement('div');
        m.className = 'sge-stop' + (i === sel ? ' on' : '');
        m.style.left = (st.offset * 100) + '%';
        m.style.background = st.color;
        m.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          sel = i; render();
          const r = track.getBoundingClientRect();
          const move = (ev) => { st.offset = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); render(); emit(); };
          const up = () => { d.removeEventListener('pointermove', move); d.removeEventListener('pointerup', up); };
          d.addEventListener('pointermove', move);
          d.addEventListener('pointerup', up);
        });
        track.appendChild(m);
      });
      const cur = stops[sel];
      color.value = cur.color;
      pos.textContent = Math.round(cur.offset * 100) + '%';
      del.disabled = stops.length <= 2;
      const L = opts.labels ? opts.labels() : { color: 'Colour', del: 'Delete', hint: '' };
      el.querySelector('[data-l="color"]').textContent = L.color;
      del.textContent = L.del;
      el.querySelector('.sge-hint').textContent = L.hint;
    }
    bar.addEventListener('pointerdown', (e) => {
      const r = bar.getBoundingClientRect();
      const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      stops.push({ offset: t, color: G().colorAt(stops, t) });
      sel = stops.length - 1;
      render(); emit();
    });
    color.addEventListener('input', () => { stops[sel].color = color.value; render(); emit(); });
    del.addEventListener('click', () => {
      if (stops.length <= 2) return;
      stops.splice(sel, 1);
      sel = Math.min(sel, stops.length - 1);
      render(); emit();
    });
    render();
    return {
      set(next) { stops = next.map((s) => ({ ...s })); sel = Math.min(sel, stops.length - 1); render(); },
      refresh: render
    };
  }

  root.StudioGradientEditor = { create };
})(typeof self !== 'undefined' ? self : this);
