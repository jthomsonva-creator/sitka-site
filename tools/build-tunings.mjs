/**
 * build-tunings.mjs — a chord-chart page for each tuning, and the /tunings/
 * index, generated from the Sitka app's own modules. No shape, note or
 * frequency on these pages is written by hand.
 *
 *   git -C ../guitar-tuner fetch origin
 *   node --experimental-strip-types tools/build-tunings.mjs            # writes tunings/, sitemap.xml
 *   node --experimental-strip-types tools/build-tunings.mjs --report   # and prints every page's title, H1, meta and keys
 *   node --experimental-strip-types tools/build-tunings.mjs --check    # exit 1 if anything is stale
 *
 * Reads the app as build-visuals.mjs does (app-source.mjs: origin/release/48
 * by git archive, or --app <checkout>) and draws with the same chord diagram
 * (chord-svg.mjs).
 *
 * WHAT COMES FROM WHERE
 *  - the tunings, their category, notes and "why players reach for it" line:
 *    TUNING_LIBRARY (tuningLibrary.ts); string names spelled by spellMidi;
 *    each string's pitch by midiToFreq (A4 = 440);
 *  - how to tune to it: offsetsFromStandard() and STRING_NAMES (stringSafety.ts);
 *  - the caution: raisesSentence() (stringSafety.ts), the line the app shows
 *    when a tuning raises any string above standard (approved 2026-11-25);
 *  - the chords of a key: diatonicChords(), diatonicChords({ sevenths }),
 *    diatonicSusChords() (musicTheory.ts);
 *  - every shape and its order: findVoicings() (voicings.ts), ranked by the
 *    engine's own score, so the first shape is the one the app shows first.
 *
 * WHICH KEYS (the one rule this script adds; nothing in the app picks keys
 * for a tuning):
 *  1. home, the first of these that applies:
 *     - the chord the tuning's name gives: Open G6 → G, Open Gsus2 → G,
 *       Open D minor → D minor, Dsus2 → D;
 *     - for the standard, dropped and other families, the lowest string
 *       (Standard → E, Drop D → D, C G D G B D → C, All Fourths → E);
 *     - the chord the open strings sound: a major or minor triad among
 *       them (C F C F A F → F), or a suspended or bare-fifth chord that is
 *       all of them (DADGAD → D, Sawmill → G). Of several roots, the bass,
 *       then the one more strings sound, then the one whose key the engine
 *       plays most easily;
 *     - otherwise the lowest string.
 *     A minor home makes every key on the page minor.
 *  2. up to two more keys whose tonic is another open string, ranked by the
 *     mean engine score of the first shape of each of the key's six triads;
 *     a key is kept only if that mean is within KEY_SLACK of home's and
 *     every one of its triads has a shape.
 *
 * WHICH CHORDS, per key: the six triads (no diminished), in key order; then
 * the TOP_SEVENTHS seventh chords and TOP_SUS sus chords of the key whose
 * first shape the engine scores highest. A chord already drawn for an
 * earlier key is not drawn again: the later key lists it and links to it.
 *
 * Each page is written whole (no GENERATED markers): nothing on it is
 * hand-written except the wording in this file. --check writes nothing and
 * exits 1 if a file on disk differs from what this script would write.
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadApp, SITE } from './app-source.mjs';
import { esc, makeDrawing, shapeText } from './chord-svg.mjs';

const argv = process.argv.slice(2);
const CHECK = argv.includes('--check');
const { appCommit, imp } = loadApp('build-tunings', argv);

const { COLOR, KEY_ROLE } = await imp('src/theme.ts');
const { ROLE_FILL } = await imp('src/features/scales/neckDots.ts');
const { dotFill } = await imp('src/features/songwriter/diagramColors.ts');
const { TUNING_LIBRARY, byCategory, midiToFreq, spellMidi, offsetsFromStandard } = await imp('src/features/tuner/tuningLibrary.ts');
const { STRING_NAMES, raisesSentence } = await imp('src/features/tuner/stringSafety.ts');
const { resolveTuning } = await imp('src/tunings.ts');
const { diatonicChords, diatonicSusChords, mod12, parseChordSymbol, chordSymbol } = await imp('src/features/songwriter/musicTheory.ts');
const { findVoicings } = await imp('src/features/songwriter/voicings.ts');

const { chordSvg, resetIds } = makeDrawing({ COLOR, KEY_ROLE, ROLE_FILL, dotFill });
const fail = (msg) => { console.error(`build-tunings: ${msg}`); process.exit(1); };

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

const ORIGIN = 'https://sitkastrings.com';
const PLAY = 'https://play.google.com/store/apps/details?id=com.woodyb.sitka';
const APP_STORE = 'https://apps.apple.com/app/id6831754181';
const KEY_SLACK = 6;        // a second or third key's mean triad score may sit this far below home's
const TOP_SEVENTHS = 3;
const TOP_SUS = 3;
const ALSO_SHAPES = 2;      // shapes listed in text after the drawn one
const PAGE_BUDGET_KB = 80;  // fail if a page's HTML is over this, uncompressed
/** the families, in the order and words the landing page uses for them */
const FAMILIES = [['standard', 'Standard &amp; shifts'], ['dropped', 'Dropped'], ['open', 'Open'], ['modal', 'Modal'], ['other', 'Other']];
const CATEGORY_WORD = { standard: 'standard', dropped: 'dropped', open: 'open', modal: 'modal', other: 'other' };

/* ------------------------------------------------------------------ */
/* Names                                                               */
/* ------------------------------------------------------------------ */

/** a name made of note letters only ("D G C G C D", "DADGAD") */
const isNoteName = (name) => /^[A-G♯♭ ]+$/.test(name) && name.replace(/ /g, '').length === 6;
/** for <title> and the meta description, where people type # and b */
const ascii = (s) => s.replace(/♯/g, '#').replace(/♭/g, 'b');
const compact = (def) => ascii(def.notes.replace(/ /g, ''));

function slugOf(name) {
  if (isNoteName(name)) return name.replace(/ /g, '').replace(/♯/g, 's').replace(/♭/g, 'b').toLowerCase(); // "D G C G C D" → dgcgcd, as DADGAD → dadgad
  return name.replace(/♯/g, ' sharp').replace(/♭/g, ' flat').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** for titles and H1s: "Minor" in title case (the owner, 2026-12-05) */
const titleName = (name) => name.replace(/ minor$/, ' Minor');

function titleOf(def) {
  const n = ascii(titleName(def.name));
  let t;
  if (def.name === 'Tritones') return 'Tritone Tuning Chords';
  if (def.name === 'Standard') t = `Standard Tuning Chords: Guitar Chord Chart (${compact(def)})`;
  else if (isNoteName(def.name)) t = `${compact(def)} Chords: Chord Chart for ${compact(def)} Tuning`;
  else if (def.category === 'open' || def.category === 'modal') t = `${n} Tuning Chords (${compact(def)})`;
  else t = `${n} Chords: Chord Chart for ${n} Tuning (${compact(def)})`;
  return t.length > 65 ? t.replace(/ \([^)]*\)$/, '') : t;
}

function h1Of(def) {
  if (def.name === 'Tritones') return 'Tritone Tuning Chords';
  if (def.name.endsWith(' minor')) return `${titleName(def.name)} Tuning Chords`;
  if (def.name === 'Standard' || ((def.category === 'open' || def.category === 'modal') && !isNoteName(def.name))) return `${def.name} Tuning Chords`;
  return `${def.name} Chords`;
}

const listWords = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/* ------------------------------------------------------------------ */
/* The keys a tuning suits                                             */
/* ------------------------------------------------------------------ */

/** the chord a tuning's name gives: "Open G6" → G, "Open D minor" → D minor, "Dsus2" → D; null when the name names none */
function namedChord(name) {
  const m = name.match(/^Open ([A-G][♯♭]?)(sus2|sus4|5|6| minor)?$/) ?? name.match(/^([A-G][♯♭]?)(sus2|sus4)$/);
  if (!m) return null;
  return { root: parseChordSymbol(m[1]).root, minor: m[2] === ' minor', how: 'name' };
}

/** the open strings' chord: a major or minor triad among them, or a suspended / bare-fifth chord that is all of them */
function openChord(midi) {
  const count = (pc) => midi.filter((m) => mod12(m) === pc).length;
  const bass = mod12(midi[0]);
  const pcs = [...new Set(midi.map(mod12))];
  const has = (r, iv) => pcs.includes(mod12(r + iv));
  /* the bass first, then the root more strings sound */
  const order = (roots) => roots.sort((a, b) => (b === bass) - (a === bass) || count(b) - count(a));
  const triads = order(pcs.filter((r) => has(r, 7) && (has(r, 4) || has(r, 3))));
  if (triads.length) { const r = triads[0]; return [{ root: r, minor: !has(r, 4), how: 'triad' }]; }
  const sus = order(pcs.filter((r) => has(r, 7) && pcs.every((p) => [0, 2, 5, 7].includes(mod12(p - r)))));
  /* a tie on bass and count is left to the engine (suitedKeys) */
  return sus.filter((r) => r === sus[0] || (r !== bass && sus[0] !== bass && count(r) === count(sus[0]))).map((r) => ({ root: r, minor: false, how: 'sus' }));
}

/**
 * home: the chord the name gives; for the standard, dropped and other
 * families, the lowest string; else the open strings' chord; else the lowest string.
 */
function homeOf(def, rate) {
  const named = namedChord(def.name);
  if (named) return named;
  /* the standard, dropped and other families: the lowest string (the owner, 2026-12-05: C G D G B D is in C, as its note says) */
  if (def.category === 'standard' || def.category === 'dropped' || def.category === 'other') return { root: mod12(def.midi[0]), minor: false, how: 'bass' };
  const cands = openChord(def.midi);
  if (!cands.length) return { root: mod12(def.midi[0]), minor: false, how: 'bass' };
  return cands.map((c) => ({ ...c, r: rate(c.root, c.minor) ?? -Infinity })).sort((a, b) => b.r - a.r)[0];
}

function suitedKeys(def, strings) {
  const modeOf = (minor) => (minor ? 'Aeolian' : 'Ionian');
  const rate = (tonic, minor) => {
    const s = diatonicChords(tonic, modeOf(minor)).filter((c) => c.quality !== 'dim').map((c) => findVoicings(c, strings, { limit: 1 })[0]?.score);
    return s.some((x) => x === undefined) ? null : s.reduce((a, b) => a + b, 0) / s.length;
  };
  const home = homeOf(def, rate);
  const { minor } = home;
  const mode = modeOf(minor);
  const homeRate = rate(home.root, minor);
  if (homeRate === null) fail(`${def.name}: a triad of its home key has no shape`);
  const others = [...new Set(def.midi.map(mod12))]
    .filter((pc) => pc !== home.root)
    .map((tonic) => ({ tonic, r: rate(tonic, minor) }))
    .filter((k) => k.r !== null && k.r >= homeRate - KEY_SLACK)
    .sort((a, b) => b.r - a.r || a.tonic - b.tonic)
    .slice(0, 2);
  return [{ tonic: home.root, r: homeRate }, ...others].map((k) => ({ tonic: k.tonic, mode, minor, rate: k.r, how: home.how }));
}

/* ------------------------------------------------------------------ */
/* The chords of a key, each with its shapes                           */
/* ------------------------------------------------------------------ */

/**
 * A tuning whose notes are spelled with sharps (C♯ Standard, Drop B, Open B…)
 * reads its keys in sharps too (the owner, 2026-12-05): a key whose tonic is
 * a black key, which the app's prefersFlats spells D♭ or G♭, is respelled
 * C♯ or F♯. diatonicChords has no sharp option, so each chord's symbol is
 * rebuilt with the app's chordSymbol(root, quality, flats = false), which
 * spells from its sharp table: C♯ major's third chord reads Fm, not E♯m.
 */
const sharpTuning = (def) => def.notes.includes('♯') && !def.notes.includes('♭');
const BLACK = new Set([1, 3, 6, 8, 10]);

function keyChords(key, strings, sharp) {
  const respell = sharp && BLACK.has(key.tonic);
  const spell = (c) => (respell ? { ...c, symbol: chordSymbol(c.root, c.quality, false) } : c);
  const withShapes = (c0) => { const c = spell(c0); return { chord: c, shapes: findVoicings(c, strings, { limit: 1 + ALSO_SHAPES }) }; };
  const triads = diatonicChords(key.tonic, key.mode).filter((c) => c.quality !== 'dim').map(withShapes);
  const best = (list, n) => list.map(withShapes).filter((x) => x.shapes.length)
    .sort((a, b) => b.shapes[0].score - a.shapes[0].score || a.chord.degree - b.chord.degree).slice(0, n);
  const sevenths = best(diatonicChords(key.tonic, key.mode, { sevenths: true }).filter((c) => c.quality !== 'min7b5' && c.quality !== 'dim7'), TOP_SEVENTHS);
  const sus = best(diatonicSusChords(key.tonic, key.mode), TOP_SUS);
  triads.forEach((x) => { if (!x.shapes.length) fail(`no shape for ${x.chord.symbol}`); });
  return { triads, sevenths, sus };
}

const keyName = (k, chords) => `${chords.triads[0].chord.symbol.replace(/m$/, '')} ${k.minor ? 'minor' : 'major'}`;
const keyShort = (k, chords) => chords.triads[0].chord.symbol.replace(/m$/, '') + (k.minor ? ' minor' : '');
const chordId = (symbol) => `chord-${symbol.replace(/♯/g, '-sharp').replace(/♭/g, '-flat').toLowerCase().replace(/[^a-z0-9-]+/g, '-')}`;

/* ------------------------------------------------------------------ */
/* How to tune to it                                                   */
/* ------------------------------------------------------------------ */

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
const stepWords = (n) => (n === 1 ? 'a half step' : n === 2 ? 'a whole step' : n === 3 ? 'a step and a half' : n === 4 ? 'two whole steps' : `${n} half steps`);

function howToTune(def, names) {
  const off = offsetsFromStandard(def);
  if (off.every((o) => o === 0)) return 'This is the reference every other tuning is measured from: from low to high, E A D G B E.';
  if (off.every((o) => o === off[0])) return `From standard, tune all six strings ${off[0] < 0 ? 'down' : 'up'} ${stepWords(Math.abs(off[0]))}.`;
  const moves = off.map((o, i) => (o === 0 ? null : `the ${STRING_NAMES[i]} ${o < 0 ? 'down' : 'up'} ${stepWords(Math.abs(o))}, to ${names[i]}`)).filter(Boolean);
  const kept = off.filter((o) => o === 0).length;
  return `From standard, tune ${listWords(moves)}.${kept ? ` The other ${kept === 1 ? 'string stays' : `${NUMBER_WORDS[kept]} strings stay`} where ${kept === 1 ? 'it is' : 'they are'}.` : ''}`;
}

/* ------------------------------------------------------------------ */
/* Page parts                                                          */
/* ------------------------------------------------------------------ */

const FONTS = 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@1,400;1,500&family=Poppins:wght@300;400;500&display=swap';

function head({ title, description, url }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#0E0A05">
<link rel="icon" href="/assets/favicon-32.png" sizes="32x32">
<link rel="icon" href="/assets/favicon.png" sizes="48x48">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${ORIGIN}/assets/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Sitka: Every tuning. Every shape. Every song. The tuner reading G.">
<meta property="og:url" content="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Sitka">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/assets/site.css">
<link rel="stylesheet" href="/assets/tunings.css">
</head>
<body>
`;
}

const bar = `<div class="bar">
  <div class="in">
    <a class="brand" href="/" aria-label="Sitka, home">
      <img class="app-icon" src="/assets/icon.png" alt="" width="36" height="36">
      <span>Sitka</span>
    </a>
    <a class="cta" href="${PLAY}">Get it on Google Play</a>
  </div>
</div>
`;

const stores = `<div class="stores">
      <a class="cta" href="${PLAY}">Get it on Google Play</a>
      <a class="cta" href="${APP_STORE}">Download on the App Store</a>
    </div>`;

const appBlock = `<section class="call">
    <h2>Every shape in every key, for this tuning and ${TUNING_LIBRARY.length - 1} more</h2>
    ${stores}
    <p class="act-note">Free: tuner, all ${TUNING_LIBRARY.length} tunings, metronome and songwriting.</p>
  </section>`;

const footer = `<footer>
  <div class="wrap">
    <nav>
      <a href="/tunings/">Tunings</a>
      <a href="${PLAY}">Google Play</a>
      <a href="${APP_STORE}">App Store</a>
      <a href="https://www.instagram.com/sitkastrings/">Instagram</a>
      <a href="/#feedback">Feedback</a>
      <a href="/privacy/">Privacy</a>
    </nav>
    <p>Sitka is named for Sitka spruce, the wood most acoustic soundboards are made from.</p>
    <p>&copy; 2026 Sitka</p>
  </div>
</footer>

</body>
</html>
`;

const stamp = (what) => `<!-- generated by tools/build-tunings.mjs from the app at ${appCommit}: ${what}. Do not edit by hand; re-run the script. -->`;

function legend(strings) {
  /* the dot colours, read from dotFill for an interval of each job: root, third, seventh */
  const root = mod12(strings[0].midi);
  const items = [[dotFill(root, root), 'root'], [dotFill(root + 4, root), '3rd and 5th'], [dotFill(root + 10, root), '7th, 2nd or 4th']];
  return `<ul class="legend">${items.map(([fill, w]) => `<li><span class="swatch" style="background:${fill}"></span>${w}</li>`).join('')}` +
    `<li>o open string</li><li>x don&rsquo;t play</li><li>a number: the fret the shape starts on</li></ul>`;
}

function figure(x, drawnBy) {
  const { chord, shapes } = x;
  const v = shapes[0];
  drawnBy.set(chord.symbol, chord);
  const also = shapes.slice(1).map(shapeText);
  return `<figure class="mini" id="${chordId(chord.symbol)}"><figcaption><span class="mini-name">${esc(chord.symbol)}</span><span class="mini-sub">${esc(chord.roman)}</span></figcaption>` +
    chordSvg(v, chord.root, `${chord.symbol} chord`) +
    `<p class="mini-shape">${shapeText(v)}</p>` +
    (also.length ? `<p class="mini-meta">also${also.map((a) => ` <span class="alt">${esc(a)}</span>`).join('')}</p>` : '') + '</figure>';
}

function chordGroup(label, list, drawnBy) {
  if (!list.length) return '';
  const fresh = list.filter((x) => !drawnBy.has(x.chord.symbol));
  const seen = list.filter((x) => drawnBy.has(x.chord.symbol));
  const figs = fresh.map((x) => figure(x, drawnBy)).join('');
  const links = seen.length ? `<p class="seen">${fresh.length ? 'Also in this key, drawn above' : 'Drawn above'}: ${seen.map((x) => `<a href="#${chordId(x.chord.symbol)}">${esc(x.chord.symbol)}</a>`).join(', ')}</p>` : '';
  return `<h3 class="sub-h">${label}</h3>${figs ? `<div class="chart">${figs}</div>` : ''}${links}`;
}

/* ------------------------------------------------------------------ */
/* A tuning's page                                                     */
/* ------------------------------------------------------------------ */

function tuningPage(def, built) {
  resetIds();
  const strings = resolveTuning(def.name, null);
  const names = spellMidi(def.midi);
  if (names.join(' ') !== def.notes) fail(`${def.name}: spellMidi gives ${names.join(' ')}, the library says ${def.notes}`);
  const keys = suitedKeys(def, strings);
  const sets = keys.map((k) => keyChords(k, strings, sharpTuning(def)));
  const keyWords = listWords(keys.map((k, i) => keyShort(k, sets[i])));
  const drawnBy = new Map();

  const sections = keys.map((k, i) => {
    const s = sets[i];
    const name = keyName(k, s);
    const body = chordGroup(k.minor ? 'Minor and major' : 'Major and minor', s.triads, drawnBy) +
      chordGroup('Sevenths', s.sevenths, drawnBy) + chordGroup('Sus', s.sus, drawnBy);
    return `<section class="key" id="key-${slugOf(name)}">
    <h2>Chords in ${esc(name)}</h2>
    ${body}
  </section>`;
  }).join('\n  ');
  const drawn = drawnBy.size;

  const caution = raisesSentence(def.midi);
  const related = relatedOf(def, built);
  const url = `${ORIGIN}/tunings/${slugOf(def.name)}/`;
  const title = titleOf(def);
  const description = descriptionOf(def, drawn, keys, sets);

  const stringRows = def.midi.map((m, i) => `<li><span class="s-note">${esc(names[i])}</span><span class="s-hz">${midiToFreq(m).toFixed(1)} Hz</span></li>`).join('');

  const html = head({ title, description, url }) + bar + `
<main class="tuning">
  ${stamp('TUNING_LIBRARY, spellMidi, midiToFreq, offsetsFromStandard, raisesSentence, diatonicChords, diatonicSusChords, findVoicings')}
  <header class="t-head">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/tunings/">Tunings</a> <span aria-hidden="true">/</span> <span>${esc(def.name)}</span></nav>
    <p class="eyebrow">${esc(CATEGORY_WORD[def.category])} tuning</p>
    <h1>${esc(h1Of(def))}</h1>
    <ol class="strings" aria-label="The strings, low to high">${stringRows}</ol>
    <p class="strings-cap">Low to high: ${esc(def.notes)}</p>
    ${def.note ? `<p class="why">${esc(def.note)}</p>` : ''}
    ${caution ? `<p class="caution" role="note">${esc(caution)}</p>` : ''}
    <p class="how"><span class="how-h">How to tune to it.</span> ${esc(howToTune(def, names))}</p>
  </header>

  <section class="intro">
    <p>The chords below are in ${esc(keyWords)}, the ${keys.length === 1 ? 'key' : 'keys'} ${esc(def.name)} rings in most easily. Each diagram is the easiest shape for that chord in this tuning, as Sitka ranks it; the next easiest are listed under it. Low string on the left.</p>
    ${legend(strings)}
  </section>

  ${sections}

  <section class="related">
    <h2>Related tunings</h2>
    <ul class="rel">${related.map((r) => `<li><a href="/tunings/${slugOf(r.name)}/">${esc(r.name)}</a><span>${esc(r.notes)}</span></li>`).join('')}</ul>
    <p><a href="/tunings/">All ${TUNING_LIBRARY.length} tunings</a></p>
  </section>

  ${appBlock}
</main>

` + footer;
  return { html, title, description, h1: h1Of(def), drawn, keys: keyWords, home: keyName(keys[0], sets[0]), how: keys[0].how };
}

/** one template for every tuning page (the owner, 2026-12-05); the library's "why" line stays in the body */
const META_MAX = 160;
function descriptionOf(def, drawn, keys, sets) {
  const keyWords = listWords(keys.map((k, i) => keyShort(k, sets[i])));
  const name = def.name === 'Standard' ? 'Standard tuning' : ascii(def.name);
  const d = `${name} chords (${ascii(def.notes)}): ${drawn} chord diagrams in ${keyWords}, easiest shape first, plus how to tune to it.`;
  if (d.length >= META_MAX) fail(`${def.name}: the meta description is ${d.length} characters, the limit is under ${META_MAX}`);
  return d;
}

function relatedOf(def, built) {
  const same = byCategory(def.category).filter((t) => t.name !== def.name && built.has(t.name));
  const pick = [...same.filter((t) => t.common), ...same.filter((t) => !t.common)].slice(0, 4);
  if (pick.length < 3) fail(`${def.name}: only ${pick.length} related tunings in its family`);
  return pick;
}

/* ------------------------------------------------------------------ */
/* The index                                                           */
/* ------------------------------------------------------------------ */

function indexPage(built) {
  resetIds();
  const total = TUNING_LIBRARY.length;
  const counted = FAMILIES.reduce((n, [c]) => n + byCategory(c).length, 0);
  if (counted !== total) fail(`families add to ${counted}, the library holds ${total}: a category the index does not list`);
  const title = `Guitar Tunings and Their Chords: ${total} Chord Charts`;
  const description = `Chord charts for ${total} guitar tunings, from Drop D and DADGAD to Open G and Open D: each tuning's strings, how to tune to it, and its chords, easiest shape first.`;
  const groups = FAMILIES.map(([cat, label]) => {
    const list = byCategory(cat);
    return `<section class="fam-group" id="${cat}">
    <h2>${label} <span class="fam-count">${list.length}</span></h2>
    <ul class="tlist">${list.map((t) => {
      const name = built.has(t.name) ? `<a href="/tunings/${slugOf(t.name)}/">${esc(t.name)}</a>` : `<span class="t-name">${esc(t.name)}</span>`;
      return `<li>${name}<span class="t-notes">${esc(t.notes)}</span>${t.note ? `<span class="t-why">${esc(t.note)}</span>` : ''}</li>`;
    }).join('')}</ul>
  </section>`;
  }).join('\n  ');
  const html = head({ title, description, url: `${ORIGIN}/tunings/` }) + bar + `
<main class="tuning index">
  ${stamp('TUNING_LIBRARY, byCategory()')}
  <header class="t-head">
    <p class="eyebrow">Tunings</p>
    <h1>Guitar tunings and their chords</h1>
    <p class="why">All ${total} tunings in Sitka, by family. Each page shows the strings, how to tune to it from standard, and the chords of the keys it suits, drawn by the same engine that finds them in the app.</p>
  </header>
  ${groups}
  ${appBlock.replace(`for this tuning and ${total - 1} more`, `for all ${total} tunings`)}
</main>

` + footer;
  return { html, title, description, h1: 'Guitar tunings and their chords' };
}

/* ------------------------------------------------------------------ */
/* Build and write                                                     */
/* ------------------------------------------------------------------ */

const chosen = TUNING_LIBRARY;
const built = new Set(chosen.map((t) => t.name));
const slugs = new Set();
const files = new Map();
const report = [];
for (const def of chosen) {
  const slug = slugOf(def.name);
  if (slugs.has(slug)) fail(`two tunings make the slug ${slug}`);
  slugs.add(slug);
  const p = tuningPage(def, built);
  files.set(`tunings/${slug}/index.html`, p.html);
  report.push({ path: `/tunings/${slug}/`, ...p });
}
const ix = indexPage(built);
files.set('tunings/index.html', ix.html);
report.unshift({ path: '/tunings/', ...ix });

const titles = report.map((r) => r.title);
if (new Set(titles).size !== titles.length) fail('two pages share a <title>');
const descs = report.map((r) => r.description);
if (new Set(descs).size !== descs.length) fail('two pages share a meta description');

/* the sitemap: every page on the site */
const pages = ['/', '/privacy/', ...report.map((r) => r.path)];
files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${ORIGIN}${p}</loc></url>`).join('\n')}\n</urlset>\n`);

/* robots.txt must point at it */
const robots = fs.readFileSync(path.join(SITE, 'robots.txt'), 'utf8');
if (!robots.includes(`Sitemap: ${ORIGIN}/sitemap.xml`)) fail('robots.txt does not name the sitemap');

/* every /tunings/ link on the landing page must be a page written here */
{
  const home = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  const links = [...home.matchAll(/href="(\/tunings\/[^"#]*)"/g)].map((m) => m[1]);
  const missing = links.filter((l) => !files.has(`${l.slice(1)}index.html`));
  if (missing.length) fail(`index.html links to ${missing.join(', ')}, which this script does not write`);
}

/* the page weight */
for (const [f, html] of files) {
  const kb = Buffer.byteLength(html) / 1024;
  if (f.endsWith('.html') && kb > PAGE_BUDGET_KB) fail(`${f} is ${kb.toFixed(1)} KB, over the ${PAGE_BUDGET_KB} KB budget`);
}

/* tunings/ holds only what this script writes */
const onDisk = [];
const walk = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else onDisk.push(path.relative(SITE, p).replace(/\\/g, '/')); } };
walk(path.join(SITE, 'tunings'));
const strays = onDisk.filter((f) => !files.has(f));

if (CHECK) {
  const stale = [...files].filter(([f, html]) => !fs.existsSync(path.join(SITE, f)) || fs.readFileSync(path.join(SITE, f), 'utf8') !== html).map(([f]) => f);
  if (stale.length || strays.length) fail(`stale: ${[...stale, ...strays.map((s) => `${s} (not generated)`)].join(', ')}: run the script without --check`);
  console.log(`build-tunings: ${files.size} files match the app (${appCommit})`);
} else {
  for (const s of strays) fs.rmSync(path.join(SITE, s));
  for (const [f, html] of files) { fs.mkdirSync(path.dirname(path.join(SITE, f)), { recursive: true }); fs.writeFileSync(path.join(SITE, f), html); }
  console.log(`build-tunings: ${files.size} files from ${appCommit}${strays.length ? `; removed ${strays.join(', ')}` : ''}`);
  for (const [f, html] of files) console.log(`  ${f.padEnd(34)} ${(Buffer.byteLength(html) / 1024).toFixed(1).padStart(6)} KB`);
}
if (argv.includes('--report')) for (const r of report) console.log(`\n${r.path}\n  title: ${r.title}\n  h1:    ${r.h1}\n  meta:  ${r.description} (${r.description.length})${r.keys ? `\n  keys:  ${r.keys}; ${r.drawn} diagrams` : ''}`);
if (argv.includes('--table')) {
  console.log('\n| slug | title | home key (by) | keys | diagrams | meta length |\n|---|---|---|---|---|---|');
  for (const r of report.slice(1)) console.log(`| ${r.path.split('/')[2]} | ${r.title} | ${r.home} (${r.how}) | ${r.keys} | ${r.drawn} | ${r.description.length} |`);
}
