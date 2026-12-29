// Reading SVG from the system clipboard (main process).
// Inkscape puts its own "image/x-inkscape-svg" format there, Inkscape and Affinity Designer use
// "image/svg+xml", and Illustrator, Figma and text editors use plain-text SVG.
const FORMATS = ['image/x-inkscape-svg', 'org.inkscape.svg', 'image/svg+xml', 'public.svg-image'];
const MAX_BYTES = 20 * 1024 * 1024;

/** Clipboard bytes -> text. Handles UTF-8, UTF-16 (with or without BOM) and trailing NULs. */
function decode(buf) {
  if (!buf || !buf.length) return '';
  let text;
  if (buf[0] === 0xff && buf[1] === 0xfe) text = buf.subarray(2).toString('utf16le');
  else if (buf.length > 1 && buf[1] === 0 && buf[0] !== 0) text = buf.toString('utf16le');
  else text = buf.toString('utf8');
  return text.replace(/\0+$/, '').trim();
}

const looksLikeSvg = (s) => /<svg[\s>]/i.test(s.slice(0, 4096));

/** formats: available format names; readBuffer(format) -> Buffer; readText() -> string. */
function readSvg(formats, readBuffer, readText) {
  for (const f of FORMATS) {
    if (!formats.includes(f)) continue;
    const buf = readBuffer(f);
    if (buf.length > MAX_BYTES) continue;
    const s = decode(buf);
    if (looksLikeSvg(s)) return s;
  }
  const t = (readText() || '').trim();
  return t.length <= MAX_BYTES && looksLikeSvg(t) ? t : null;
}

module.exports = { decode, readSvg, FORMATS, MAX_BYTES };
