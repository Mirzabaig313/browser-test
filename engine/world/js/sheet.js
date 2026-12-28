// ---- For pictures and for sizes: the bytes of a style sheet as a text

/** The bytes of a sheet in UTF-8, and what they were in: https://drafts.csswg.org/css-syntax/#input-byte-stream `around`: the encoding of what names it. */
const sheetText = (f, around) => {
  const b = new Uint8Array(f.bytes, 0, Math.min(1024, f.bytes.byteLength)), known = (s) => s ? native.encoding(s) : null;
  const marked = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 'utf-8' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : null;
  const said = () => { const m = /^@charset "([^"]*)";/.exec(String.fromCharCode(...b)), e = known(m?.[1]); return e && /^utf-16/i.test(e) ? 'utf-8' : e; };
  const set = marked ?? known(/;\s*charset\s*=\s*"?([^";]+)/i.exec(f.type)?.[1].trim()) ?? said() ?? around;
  if (!marked && /^utf-8$/i.test(set)) return [f.bytes, set];
  try { return [new TextDecoder(set).decode(f.bytes), set]; } catch { return [f.bytes, 'utf-8']; }
};
