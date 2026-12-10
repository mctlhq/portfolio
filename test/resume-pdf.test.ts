// Issue #281, Q36: reads dist/dmitrii-mashkov-resume.pdf back and checks what
// a third-party text extractor would see. The reader below imports only node
// modules, never pdfkit or fontkit: it inflates the streams, parses each
// font's ToUnicode CMap and decodes the text operators of the page. Needs
// dist/, so it runs after `astro build` (see the `build` script) and skips
// when there is no PDF. A parse failure is a test failure, never a skip.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { test } from 'node:test';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const PDF_PATH = path.join(ROOT, 'dist/dmitrii-mashkov-resume.pdf');
const skip = existsSync(PDF_PATH) ? false : 'dist/dmitrii-mashkov-resume.pdf is absent: run npm run build first';

type Obj = { dict: string; stream?: string };

function readObjects(raw: string): Map<number, Obj> {
  const objects = new Map<number, Obj>();
  const re = /(\d+) 0 obj\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endobj', start);
    assert.ok(end > 0, `object ${m[1]} is not closed`);
    const body = raw.slice(start, end);
    const s = body.indexOf('stream');
    if (s >= 0 && /\/Length\s+\d+/.test(body.slice(0, s))) {
      const len = Number(/\/Length\s+(\d+)/.exec(body.slice(0, s))![1]);
      let from = s + 'stream'.length;
      if (body[from] === '\r') from++;
      if (body[from] === '\n') from++;
      let data = body.slice(from, from + len);
      if (/\/FlateDecode/.test(body.slice(0, s))) data = inflateSync(Buffer.from(data, 'latin1')).toString('latin1');
      objects.set(Number(m[1]), { dict: body.slice(0, s), stream: data });
    } else {
      objects.set(Number(m[1]), { dict: body });
    }
    re.lastIndex = end;
  }
  return objects;
}

function utf16(hexOrBytes: string): string {
  let s = '';
  for (let i = 0; i + 4 <= hexOrBytes.length; i += 4) {
    s += String.fromCharCode(parseInt(hexOrBytes.slice(i, i + 4), 16));
  }
  return s;
}

function parseCMap(cmap: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const p of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(p[1].toLowerCase(), utf16(p[2]));
  }
  for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]+>)/g;
    let r: RegExpExecArray | null;
    while ((r = re.exec(block[1]))) {
      const width = r[1].length;
      const lo = parseInt(r[1], 16);
      const hi = parseInt(r[2], 16);
      const key = (n: number) => n.toString(16).padStart(width, '0');
      if (r[3].startsWith('[')) {
        const dsts = [...r[3].matchAll(/<([0-9a-fA-F]+)>/g)].map((d) => d[1]);
        for (let c = lo; c <= hi; c++) map.set(key(c), utf16(dsts[c - lo]));
      } else {
        const base = parseInt(r[3].slice(1, -1), 16);
        for (let c = lo; c <= hi; c++) map.set(key(c), String.fromCharCode(base + c - lo));
      }
    }
  }
  return map;
}

function unescapeLiteral(s: string): string {
  return s.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (_m, g: string) => {
    if (/^[0-7]+$/.test(g)) return String.fromCharCode(parseInt(g, 8));
    if (g === 'n') return '\n';
    if (g === 'r') return '\r';
    if (g === 't') return '\t';
    if (g === 'b') return '\b';
    if (g === 'f') return '\f';
    if (g.length > 1) return '';
    return g;
  });
}

/** Reads a PDF text string (literal or hex), decoding UTF-16BE with a BOM. */
function pdfString(token: string): string {
  let bytes: string;
  if (token.startsWith('<')) {
    const hex = token.slice(1, -1);
    bytes = '';
    for (let i = 0; i < hex.length; i += 2) bytes += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  } else {
    bytes = unescapeLiteral(token.slice(1, -1));
  }
  if (bytes.startsWith('\xfe\xff')) {
    let s = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) s += String.fromCharCode(bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1));
    return s;
  }
  return bytes;
}

const STRING = String.raw`(\((?:\\[\s\S]|[^\\)])*\)|<[0-9a-fA-F]*>)`;

function infoField(info: string, key: string): string {
  const m = new RegExp(`/${key}\\s+(\\d+) 0 R`).exec(info);
  assert.ok(m, `Info has no /${key}`);
  return m[1];
}

function readPdf() {
  const raw = readFileSync(PDF_PATH).toString('latin1');
  const objects = readObjects(raw);
  const get = (n: number | string) => {
    const o = objects.get(Number(n));
    assert.ok(o, `object ${n} is missing`);
    return o;
  };
  const stringOf = (ref: string) => {
    const m = new RegExp(STRING).exec(get(ref).dict.trim());
    assert.ok(m, `object ${ref} is not a string`);
    return pdfString(m[1]);
  };

  const pages = [...objects.values()].filter((o) => /\/Type\s*\/Page(?![\w])/.test(o.dict));
  const pagesObj = [...objects.values()].find((o) => /\/Type\s*\/Pages\b/.test(o.dict));
  assert.ok(pagesObj, 'no /Type /Pages object');
  const pagesCount = Number(/\/Count\s+(\d+)/.exec(pagesObj.dict)?.[1]);
  assert.equal(pages.length, 1, 'page objects');
  const page = pages[0];

  const trailer = /\/Info\s+(\d+) 0 R/.exec(raw);
  assert.ok(trailer, 'no /Info in the trailer');
  const info = get(trailer[1]).dict;

  // Fonts by resource name, each with its ToUnicode map.
  const resRef = /\/Resources\s+(\d+) 0 R/.exec(page.dict);
  const resources = resRef ? get(resRef[1]).dict : page.dict;
  const fontDict = /\/Font\s*<<([\s\S]*?)>>/.exec(resources);
  assert.ok(fontDict, 'page has no /Font resources');
  const fonts = new Map<string, Map<string, string>>();
  for (const f of fontDict[1].matchAll(/\/(\w+)\s+(\d+) 0 R/g)) {
    const font = get(f[2]);
    const tu = /\/ToUnicode\s+(\d+) 0 R/.exec(font.dict);
    assert.ok(tu, `font ${f[1]} has no /ToUnicode`);
    fonts.set(f[1], parseCMap(get(tu[1]).stream ?? ''));
  }

  // Text runs, in content-stream order.
  const contents = /\/Contents\s+(\d+) 0 R/.exec(page.dict);
  assert.ok(contents, 'page has no /Contents');
  const stream = get(contents[1]).stream ?? '';
  const runs: string[] = [];
  let current: Map<string, string> | undefined;
  const decode = (hex: string) => {
    assert.ok(current, 'text drawn before any Tf');
    const width = [...current.keys()][0]?.length ?? 4;
    let s = '';
    for (let i = 0; i < hex.length; i += width) {
      const ch = current.get(hex.slice(i, i + width).toLowerCase());
      assert.notEqual(ch, undefined, `no ToUnicode entry for <${hex.slice(i, i + width)}>`);
      s += ch;
    }
    return s;
  };
  const op = /\/(\w+)\s+[\d.]+\s+Tf|\[((?:[^\]])*)\]\s*TJ|<([0-9a-fA-F]+)>\s*Tj/g;
  let t: RegExpExecArray | null;
  while ((t = op.exec(stream))) {
    if (t[1]) {
      current = fonts.get(t[1]);
      assert.ok(current, `Tf selects unknown font ${t[1]}`);
    } else if (t[2] !== undefined) {
      runs.push([...t[2].matchAll(/<([0-9a-fA-F]+)>/g)].map((h) => decode(h[1])).join(''));
    } else {
      runs.push(decode(t[3]));
    }
  }

  // Link annotations, in page order.
  const annots = /\/Annots\s*\[([^\]]*)\]/.exec(page.dict);
  const links = [...(annots?.[1] ?? '').matchAll(/(\d+) 0 R/g)].map((a) => {
    const annot = get(a[1]).dict;
    assert.match(annot, /\/Subtype\s*\/Link/);
    const action = /\/A\s+(\d+) 0 R/.exec(annot);
    assert.ok(action, 'link without an action');
    const uri = new RegExp(`/URI\\s*${STRING}`).exec(get(action[1]).dict);
    assert.ok(uri, 'link action without a /URI');
    return pdfString(uri[1]);
  });

  const mediaBox = /\/MediaBox\s*\[([^\]]*)\]/.exec(page.dict)?.[1].trim().split(/\s+/).map(Number);
  return {
    raw,
    objects,
    pagesCount,
    mediaBox,
    title: stringOf(infoField(info, 'Title')),
    author: stringOf(infoField(info, 'Author')),
    runs,
    links,
    size: readFileSync(PDF_PATH).length,
  };
}

const strip = (s: string) => s.replace(/\s+/g, '');

async function expectedSequence(): Promise<string[]> {
  const data = JSON.parse(readFileSync(path.join(ROOT, 'src/data/resume.json'), 'utf8'));
  const { ui } = await import(pathToFileURL(path.join(ROOT, 'src/i18n/ui.ts')).href);
  const h = data.headings;
  return [
    data.name,
    data.role,
    data.location,
    ...ui.contactItems.en.map((c: any) => c.text),
    h.summary,
    ...ui.aboutParagraphs.en,
    h.experience,
    ...data.experience.flatMap((r: any) => [r.years, r.employer, r.title]),
    h.capabilities,
    ...ui.capabilityItems.en.flatMap((c: any) => [c.term, c.body]),
    h.education,
    ...data.education,
    h.certifications,
    ...data.certifications,
    h.languages,
    ...data.languages,
  ];
}

test('the PDF is one A4 page within the size cap, with the Title and Author set', { skip }, () => {
  const pdf = readPdf();
  assert.equal(pdf.pagesCount, 1);
  assert.deepEqual(pdf.mediaBox, [0, 0, 595.28, 841.89]);
  assert.ok(pdf.size <= 204800, `${pdf.size} bytes`);
  assert.equal(pdf.title, 'Dmitrii Mashkov — Résumé');
  assert.equal(pdf.author, 'Dmitrii Mashkov');
});

test('the extracted text is the expected copy, in order, and nothing else', { skip }, async () => {
  const pdf = readPdf();
  const expected = await expectedSequence();
  const got = strip(pdf.runs.join(''));
  let cursor = 0;
  for (const item of expected) {
    const want = strip(item);
    assert.equal(got.slice(cursor, cursor + want.length), want, `missing, altered or out of order: "${item}"`);
    cursor += want.length;
  }
  assert.equal(got.slice(cursor), '', 'the PDF contains text that is in neither source');
});

test('every font is an embedded subset with a ToUnicode map, and no standard font is present', { skip }, () => {
  const pdf = readPdf();
  const fontObjects = [...pdf.objects.values()].filter((o) => /\/Type\s*\/Font\b/.test(o.dict));
  assert.ok(fontObjects.length >= 2);
  for (const o of fontObjects) {
    assert.match(o.dict, /\/BaseFont\s*\/[A-Z]{6}\+/);
    assert.doesNotMatch(o.dict, /\/Subtype\s*\/Type1\b/);
    if (/\/Subtype\s*\/Type0\b/.test(o.dict)) assert.match(o.dict, /\/ToUnicode\s+\d+ 0 R/);
  }
  const descriptors = [...pdf.objects.values()].filter((o) => /\/Type\s*\/FontDescriptor\b/.test(o.dict));
  assert.equal(descriptors.length, fontObjects.length / 2);
  for (const d of descriptors) assert.match(d.dict, /\/FontFile2\s+\d+ 0 R/);
  assert.doesNotMatch(pdf.raw, /\/Type1\b/);
  assert.doesNotMatch(pdf.raw, /Helvetica/);
});

test('the four contact runs are link annotations to the contactItems hrefs, in order', { skip }, async () => {
  const { ui } = await import(pathToFileURL(path.join(ROOT, 'src/i18n/ui.ts')).href);
  assert.deepEqual(
    readPdf().links,
    ui.contactItems.en.map((c: any) => c.href),
  );
});

function renderWith(patch: (d: any) => void): { status: number | null; stderr: string; out: string; exists: boolean; cleanup: () => void } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'resume-guard-'));
  const data = JSON.parse(readFileSync(path.join(ROOT, 'src/data/resume.json'), 'utf8'));
  patch(data);
  const dataFile = path.join(dir, 'resume-data.json');
  const out = path.join(dir, 'out.pdf');
  writeFileSync(dataFile, JSON.stringify(data));
  writeFileSync(out, 'x');
  const r = spawnSync(process.execPath, ['scripts/render-resume.mjs', '--data', dataFile, '--out', out], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return {
    status: r.status,
    stderr: r.stderr,
    out,
    exists: existsSync(out),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('renderer fails on a run that ends past the right margin and deletes the stale PDF', () => {
  const title = 'Development Team Lead '.repeat(12).trim();
  const r = renderWith((d) => {
    d.experience[0].title = title;
  });
  try {
    assert.notEqual(r.status, 0);
    assert.ok(r.stderr.startsWith('render-resume:'), r.stderr);
    assert.ok(r.stderr.includes(title));
    assert.ok(r.stderr.includes('past the right margin'));
    assert.equal(r.exists, false);
  } finally {
    r.cleanup();
  }
});

test('renderer fails on a run that overlaps the next run on its line', () => {
  const role = 'Senior Platform Engineer and Principal Infrastructure Architect';
  let location = '';
  const r = renderWith((d) => {
    d.role = role;
    location = d.location;
  });
  try {
    assert.notEqual(r.status, 0);
    assert.ok(r.stderr.startsWith('render-resume:'), r.stderr);
    assert.ok(r.stderr.includes(role));
    assert.ok(r.stderr.includes('overlaps'));
    assert.ok(r.stderr.includes(location));
    assert.equal(r.exists, false);
  } finally {
    r.cleanup();
  }
});
