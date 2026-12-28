/* Make imported SVG safe and self-contained before it is placed inline in a page.
 * Removes script content, event handlers, foreign HTML and external links, and prefixes
 * every id and class (plus the references and <style> rules that use them), so two imported
 * files never share a gradient id or a ".st0" style. */
(function (root) {
  const DROP = ['script', 'foreignObject', 'iframe', 'object', 'embed', 'audio', 'video'];
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function sanitizeSvg(svgEl, prefix) {
    svgEl.querySelectorAll(DROP.join(',')).forEach((n) => n.remove());
    svgEl.querySelectorAll('a').forEach((a) => a.replaceWith(...a.childNodes));

    const ids = new Map();
    const classes = new Set();
    const all = [svgEl, ...svgEl.querySelectorAll('*')];
    for (const el of all) {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name.startsWith('on')) el.removeAttribute(attr.name);
        else if ((name === 'href' || name === 'xlink:href') && !val.startsWith('#') && !/^data:image\/(png|jpe?g|gif|webp);/i.test(val)) el.removeAttribute(attr.name);
      }
      if (el.id) { ids.set(el.id, prefix + el.id); el.id = prefix + el.id; }
      const cls = el.getAttribute('class');
      if (cls) {
        const tokens = cls.split(/\s+/).filter(Boolean);
        tokens.forEach((c) => classes.add(c));
        el.setAttribute('class', tokens.map((c) => prefix + c).join(' '));
      }
    }

    const fixRefs = (s) => s.replace(/url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/g, (m, q, id) => (ids.has(id) ? `url(#${ids.get(id)})` : m));
    for (const el of all) {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        if ((name === 'href' || name === 'xlink:href') && attr.value.startsWith('#')) {
          const id = attr.value.slice(1);
          if (ids.has(id)) el.setAttribute(attr.name, '#' + ids.get(id));
        } else if (attr.value.includes('url(')) {
          el.setAttribute(attr.name, fixRefs(attr.value));
        }
      }
    }
    svgEl.querySelectorAll('style').forEach((st) => {
      let css = fixRefs(st.textContent);
      for (const id of ids.keys()) css = css.replace(new RegExp(`#${esc(id)}(?![\\w-])`, 'g'), '#' + ids.get(id));
      for (const c of classes) css = css.replace(new RegExp(`\\.${esc(c)}(?![\\w-])`, 'g'), '.' + prefix + c);
      st.textContent = css.replace(/@import[^;]*;?/gi, '');
    });
    return svgEl;
  }

  root.StudioSvgSafe = { sanitizeSvg };
})(typeof self !== 'undefined' ? self : this);
