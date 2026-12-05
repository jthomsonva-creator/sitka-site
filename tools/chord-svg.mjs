/**
 * chord-svg.mjs — the palette and the chord diagram, shared by
 * build-visuals.mjs (the landing page) and build-tunings.mjs (/tunings/).
 *
 * The colours are the app's: COLOR, KEY_ROLE (theme.ts), ROLE_FILL
 * (scales/neckDots.ts) and dotFill (songwriter/diagramColors.ts), passed in
 * from the app tree the caller loaded, so a diagram here is drawn as the
 * app's ChordDiagram draws it: low string left, root copper, other chord
 * tones cream.
 */

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const r1 = (n) => Math.round(n * 10) / 10;
export const FONT = `font-family="Poppins, ui-sans-serif, system-ui, sans-serif"`;

export function makeDrawing({ COLOR, KEY_ROLE, ROLE_FILL, dotFill }) {
  /* Palette — the app's tokens, under the names the drawings use */
  const C = {
    string: COLOR.patinaDim,   // strings: aged, quiet
    fret: COLOR.bezel,         // fret wires: the copper frame
    nut: COLOR.live,           // the nut: pale spruce
    inlay: COLOR.bezelDim,     // inlay dots: barely there
    figure: COLOR.inkFaint,    // fret numbers
    open: COLOR.inkDim,        // open-string rings and mutes
    path: COLOR.bezelMid,      // a run's line through its notes
    dotText: COLOR.ground,     // text on a dot
    root: KEY_ROLE.root,       // copper
    tone: KEY_ROLE.third,      // cream (ink)
    passing: ROLE_FILL.passing,
    blue: ROLE_FILL.blue,
    bar: COLOR.bezelLit,
  };

  let idSeq = 0;
  const nextId = (p) => `${p}-${++idSeq}`;
  /** start the id sequence again: one call per generated page keeps each page's ids stable when another page changes */
  const resetIds = () => { idSeq = 0; };

  function svgOpen(w, h, title, desc, cls = '') {
    const id = nextId('v');
    return {
      open: `<svg class="viz ${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-labelledby="${id}-t ${id}-d" xmlns="http://www.w3.org/2000/svg">` +
        `<title id="${id}-t">${esc(title)}</title><desc id="${id}-d">${esc(desc)}</desc>`,
      close: '</svg>',
    };
  }

  /* A chord diagram — vertical, low string left, as the app's ChordDiagram draws it */
  function chordSvg(v, rootPc, title) {
    const W = 140, H = 150, x0 = 24, dx = 19, y0 = 32, dy = 27, rows = 4, n = v.frets.length;
    const xs = (s) => x0 + s * dx;
    const right = xs(n - 1);
    const { open, close } = svgOpen(W, H, title, `Frets low string to high: ${v.frets.map((f) => (f === null ? 'x' : f)).join('-')}. Root notes copper, other chord tones cream.`, 'chord');
    const out = [open];
    const top = v.atNut ? 0 : v.position - 1;  // fret number of the line at y0
    // muted / open markers
    v.frets.forEach((f, s) => {
      if (f === null) out.push(`<path d="M${xs(s) - 4} ${y0 - 18}l8 8m0 -8l-8 8" stroke="${C.open}" stroke-width="1.6" fill="none"/>`);
      else if (f === 0) out.push(`<circle cx="${xs(s)}" cy="${y0 - 14}" r="4.2" stroke="${C.open}" stroke-width="1.6" fill="none"/>`);
    });
    // nut or position number
    if (v.atNut) out.push(`<rect x="${xs(0) - 2}" y="${y0 - 3}" width="${right - xs(0) + 4}" height="4" fill="${C.nut}"/>`);
    else out.push(`<text x="${x0 - 12}" y="${y0 + dy / 2 + 4}" fill="${C.figure}" font-size="11" text-anchor="middle" ${FONT}>${v.position}</text>`);
    // frets and strings
    for (let r = v.atNut ? 1 : 0; r <= rows; r++) out.push(`<line x1="${xs(0)}" y1="${y0 + r * dy}" x2="${right}" y2="${y0 + r * dy}" stroke="${C.fret}" stroke-width="1.2"/>`);
    for (let s = 0; s < n; s++) out.push(`<line x1="${xs(s)}" y1="${y0}" x2="${xs(s)}" y2="${y0 + rows * dy}" stroke="${C.string}" stroke-width="1.2"/>`);
    const yOf = (f) => y0 + (f - top - 0.5) * dy;
    // barre: cream, under its dots
    if (v.barre) {
      const b = v.barre;
      out.push(`<rect x="${xs(b.from) - 7}" y="${yOf(b.fret) - 7}" width="${xs(b.to) - xs(b.from) + 14}" height="14" rx="7" fill="${dotFill(null, rootPc)}"/>`);
    }
    v.frets.forEach((f, s) => {
      if (!f) return;
      out.push(`<circle cx="${xs(s)}" cy="${yOf(f)}" r="7" fill="${dotFill(v.midi[s], rootPc)}"/>`);
    });
    out.push(close);
    return out.join('');
  }

  return { C, svgOpen, chordSvg, nextId, resetIds };
}

export const shapeText = (v) => v.frets.map((f) => (f === null ? 'x' : f)).join('-');
