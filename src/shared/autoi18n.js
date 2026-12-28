/* Dictionary translator for pages written in Chinese only (marbling, kaleidoscope).
 * Translates text nodes and title/aria-label/alt/placeholder attributes to English,
 * follows later DOM changes, and restores the original Chinese when switched back. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudioAutoI18n = api;
})(typeof self !== 'undefined' ? self : this, function () {
  /** dict = { exact: {zh: en}, patterns: [[RegExp, replacer]] }. Returns s unchanged when nothing matches. */
  function translate(s, dict) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    const core = m[2];
    if (!core) return s;
    if (Object.prototype.hasOwnProperty.call(dict.exact, core)) return m[1] + dict.exact[core] + m[3];
    for (const [re, rep] of dict.patterns || []) {
      if (re.test(core)) return m[1] + core.replace(re, rep) + m[3];
    }
    return s;
  }

  const ATTRS = ['title', 'aria-label', 'alt', 'placeholder'];
  const HAN = /[一-鿿]/;

  /** extraRoots: elements that may move to another window (a pop-out panel); they stay translated there too. */
  function install(dict, getLang, onLangChange, extraRoots = []) {
    const origText = new WeakMap();   // text node -> original Chinese
    const origAttr = new WeakMap();   // element -> {attr: original}
    const mine = new WeakMap();       // node -> value we last wrote, to ignore our own mutations
    const titleZh = document.title;
    let lang = getLang();
    const roots = () => [document.body, ...extraRoots.filter((r) => !document.body.contains(r))];

    function doText(node) {
      const v = node.nodeValue;
      if (mine.get(node) === v) return;
      if (lang === 'en') {
        if (!HAN.test(v)) return;
        const en = translate(v, dict);
        if (en === v) return;
        origText.set(node, v);
        mine.set(node, en);
        node.nodeValue = en;
      }
    }
    function doAttrs(el) {
      if (lang !== 'en') return;
      for (const a of ATTRS) {
        const v = el.getAttribute && el.getAttribute(a);
        if (!v || !HAN.test(v)) continue;
        const en = translate(v, dict);
        if (en === v) continue;
        const o = origAttr.get(el) || {};
        o[a] = v; origAttr.set(el, o);
        el.setAttribute(a, en);
      }
    }
    function walk(rootNode) {
      if (rootNode.nodeType === 3) { doText(rootNode); return; }
      if (rootNode.nodeType !== 1 || rootNode.tagName === 'SCRIPT' || rootNode.tagName === 'STYLE') return;
      doAttrs(rootNode);
      const tw = rootNode.ownerDocument.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.nodeType === 3) {
          const p = n.parentNode;
          if (p && (p.tagName === 'SCRIPT' || p.tagName === 'STYLE')) continue;
          doText(n);
        } else doAttrs(n);
      }
    }
    function restore() {
      for (const root of roots()) restoreIn(root);
    }
    function restoreIn(root) {
      const tw = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.nodeType === 3) {
          if (origText.has(n) && mine.get(n) === n.nodeValue) { mine.delete(n); n.nodeValue = origText.get(n); }
        } else if (origAttr.has(n)) {
          for (const [a, v] of Object.entries(origAttr.get(n))) n.setAttribute(a, v);
          origAttr.delete(n);
        }
      }
    }
    function apply(l) {
      lang = l;
      document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en';
      if (l === 'en') { document.title = translate(titleZh, dict); roots().forEach(walk); } else { document.title = titleZh; restore(); }
    }
    const observer = new MutationObserver((list) => {
      if (lang !== 'en') return;
      for (const m of list) {
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
        else m.addedNodes.forEach(walk);
      }
    });
    for (const r of [document.body, ...extraRoots]) observer.observe(r, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    onLangChange(apply);
    apply(lang);
  }

  return { translate, install };
});
