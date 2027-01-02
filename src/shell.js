/* Pattern Studio shell: top-bar navigation, language, theme, CMYK mode, module routing. */
(() => {
  const hub = window.StudioHub;
  const $ = (id) => document.getElementById(id);

  const MODULES = {
    kaleidoscope: 'modules/kaleidoscope.html',
    'music-motion': 'modules/music-motion.html',
    marbling: 'modules/marbling.html',
    crumple: 'modules/crumple.html',
    vector: 'modules/vector.html',
    seamless: 'modules/seamless.html',
    trace: 'modules/trace.html',
    rasterize: 'modules/rasterize.html'
  };

  const SOURCE_VIEWS = new Set(['kaleidoscope', 'music-motion', 'marbling', 'crumple', 'trace', 'rasterize']);
  const VIEW_ICONS = {
    kaleidoscope: '❋', 'music-motion': '♫', marbling: '≋', crumple: '❖',
    trace: '⌁', rasterize: '▤', seamless: '▦', vector: '◇'
  };

  const TX = {
    zh: {
      appName: '纹样工坊', appSub: 'Pattern Studio', cmykMode: 'CMYK 印刷色', themeDark: '深色', themeLight: '浅色', cmykTip: '打开后：取色框旁出现 CMYK 滑块，导出默认转为印刷安全色',
      grpCreate: '① 素材', grpPattern: '② 图案',
      navKaleido: '万花筒', navMusic: '音乐动纹', navMarble: '浮水染纸', navCrumple: '纸团拓印', navSeamless: '位图无缝纹理', navVectorPat: '矢量无缝纹理', navTrace: '位图转矢量', navRasterize: '矢量转位图',
      sentTo: '已送到：', sendFail: '发送失败，请重试',
      pickVectors: '选中形状，再点工具面板里的“加入万花筒”',
      musicPauseTip: '暂停背景音乐', musicResumeTip: '继续播放音乐'
    },
    en: {
      appName: 'Pattern Studio', appSub: '纹样工坊', cmykMode: 'CMYK print colours', themeDark: 'Dark', themeLight: 'Light', cmykTip: 'When on: CMYK sliders appear next to colour pickers and exports convert to print-safe colours by default',
      grpCreate: '1 Source', grpPattern: '2 Pattern',
      navKaleido: 'Kaleidoscope', navMusic: 'Music motion', navMarble: 'Marbling', navCrumple: 'Paper-wad print', navSeamless: 'Raster seamless', navVectorPat: 'Vector seamless', navTrace: 'Trace to vector', navRasterize: 'Vector to raster',
      sentTo: 'Sent to: ', sendFail: 'Could not send. Try again.',
      pickVectors: 'Select shapes, then click “Add to kaleidoscope” in the tool panel',
      musicPauseTip: 'Pause background music', musicResumeTip: 'Resume music'
    }
  };
  const t = (k) => TX[hub.lang][k];
  const NAV_KEY = { kaleidoscope: 'navKaleido', 'music-motion': 'navMusic', marbling: 'navMarble', crumple: 'navCrumple', vector: 'navVectorPat', seamless: 'navSeamless', trace: 'navTrace', rasterize: 'navRasterize' };

  // ---------- Views ----------
  const frames = {};
  function ensureFrame(name) {
    if (!MODULES[name]) return null;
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

  let current = '';
  const hook = (name, fn) => { const w = frames[name] && frames[name].frame.contentWindow; if (w && w.__studio && w.__studio[fn]) w.__studio[fn](); };
  const srcMenuWrap = $('srcMenuWrap');
  const srcMenuBtn = $('srcMenuBtn');
  const srcDropdown = $('srcDropdown');
  const srcActiveIc = $('srcActiveIc');
  const srcActiveName = $('srcActiveName');

  function closeSrcMenu() {
    if (!srcDropdown || !srcMenuWrap || !srcMenuBtn) return;
    srcDropdown.hidden = true;
    srcMenuWrap.classList.remove('open');
    srcMenuBtn.setAttribute('aria-expanded', 'false');
  }
  function syncSrcMenuButton() {
    if (!srcMenuBtn) return;
    const isSrc = SOURCE_VIEWS.has(current);
    srcMenuBtn.classList.toggle('on', isSrc);
    if (isSrc && NAV_KEY[current]) {
      srcActiveIc.textContent = VIEW_ICONS[current] || '❋';
      srcActiveName.textContent = t(NAV_KEY[current]);
    }
  }
  if (srcMenuBtn && srcDropdown) {
    srcMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = srcDropdown.hidden;
      srcDropdown.hidden = !willOpen;
      srcMenuWrap.classList.toggle('open', willOpen);
      srcMenuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('pointerdown', (e) => {
      if (!srcDropdown.hidden && !srcMenuWrap.contains(e.target)) closeSrcMenu();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !srcDropdown.hidden) closeSrcMenu();
    });
    window.addEventListener('blur', closeSrcMenu);
  }

  function show(name) {
    if (!MODULES[name]) name = 'kaleidoscope';
    closeSrcMenu();
    ensureFrame(name);
    if (current && current !== name) hook(current, 'onHide');
    current = name;
    if (frames[name]) frames[name].ready.then(() => { if (current === name) hook(name, 'onShow'); });
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.dataset.view === name));
    document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('on', b.dataset.view === name));
    syncSrcMenuButton();
  }
  document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

  hub.open = (target, opts) => {
    show(target);
    if (opts && opts.pickVectorsHint) toast(t('pickVectors'));
  };

  const navMusicCtl = $('navMusicCtl');
  function syncNavAudio() {
    if (!navMusicCtl) return;
    const st = hub.audioState || {};
    navMusicCtl.hidden = !st.hasAudio;
    navMusicCtl.classList.toggle('playing', !!st.playing);
    navMusicCtl.innerHTML = st.playing
      ? '<svg viewBox="0 0 12 12" width="9" height="9" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="3" height="8" rx="0.7"/><rect x="7" y="2" width="3" height="8" rx="0.7"/></svg>'
      : '<svg viewBox="0 0 12 12" width="9" height="9" fill="currentColor" aria-hidden="true"><path d="M3 1.8l7 4.2-7 4.2z"/></svg>';
    const label = (st.playing ? t('musicPauseTip') : t('musicResumeTip')) + (st.track ? ` · ${st.track}` : '');
    navMusicCtl.title = label;
    navMusicCtl.setAttribute('aria-label', label);
  }
  if (navMusicCtl) {
    navMusicCtl.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); hub.toggleAudio(); });
    navMusicCtl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); hub.toggleAudio(); }
    });
  }
  hub.on('audio', syncNavAudio);

  // ---------- Routing between modules ----------
  hub.send = async (target, payload) => {
    const fr = ensureFrame(target);
    show(target);
    await fr.ready;
    for (let i = 0; i < 50 && !(fr.frame.contentWindow.__studio); i++) await new Promise((r) => setTimeout(r, 40));
    try {
      fr.frame.contentWindow.__studio.receive(payload);
      toast(t('sentTo') + t(NAV_KEY[target]));
    } catch (err) {
      console.error(err);
      toast(t('sendFail'));
    }
  };

  // ---------- Language, Theme, and CMYK ----------
  function applyLang() {
    document.documentElement.lang = hub.lang === 'zh' ? 'zh-CN' : 'en';
    document.title = hub.lang === 'zh' ? '纹样工坊 · Pattern Studio' : 'Pattern Studio · 纹样工坊';
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
    document.querySelectorAll('[data-tt]').forEach((el) => { el.title = t(el.dataset.tt); });
    document.querySelectorAll('#langSeg button').forEach((b) => b.classList.toggle('on', b.dataset.lang === hub.lang));
    syncSrcMenuButton();
    syncNavAudio();
  }
  document.querySelectorAll('#langSeg button').forEach((b) => b.addEventListener('click', () => hub.setLang(b.dataset.lang)));
  hub.on('lang', applyLang);

  const applyTheme = () => document.querySelectorAll('#themeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.themeSet === hub.theme));
  document.querySelectorAll('#themeSeg button').forEach((b) => b.addEventListener('click', () => hub.setTheme(b.dataset.themeSet)));
  hub.on('theme', applyTheme);
  applyTheme();

  $('cmykToggle').checked = hub.cmyk;
  $('cmykToggle').addEventListener('change', (e) => hub.setCmyk(e.target.checked));

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  applyLang();
  show('kaleidoscope');
})();
