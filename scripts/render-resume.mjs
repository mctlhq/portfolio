#!/usr/bin/env node
// Writes dist/dmitrii-mashkov-resume.pdf at build time (issue #281, Q36): a
// one-page English resume drawn from src/data/resume.json and the home-page
// copy in src/i18n/ui.ts, so it cannot drift from the site. Runs after
// `astro build` (wired into the `build` script). Text is set only in subsets
// of the vendored Onest TTFs; pdfkit's default Helvetica is never loaded.
// If the content does not fit on one A4 page the script deletes any existing
// PDF, prints a message and exits non-zero: copy is never shortened to fit.
// A run drawn with lineBreak: false is neither wrapped nor clipped by pdfkit,
// so each one is measured first: if it ends past the right margin or past the
// start of the run drawn after it, the script deletes any existing PDF, names
// the text on stderr and exits non-zero. Optional arguments: --data <file>
// (default src/data/resume.json) and --out <file> (default
// dist/dmitrii-mashkov-resume.pdf).
// This is the only file allowed to read the resume data file
// (test/resume-source.test.ts).

import { readFile, writeFile, mkdir, unlink, stat } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import PDFDocument from 'pdfkit';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const { values: args } = parseArgs({
  options: { data: { type: 'string' }, out: { type: 'string' } },
  strict: true,
});
const DATA = args.data ? path.resolve(process.cwd(), args.data) : path.join(ROOT, 'src/data/resume.json');
const DIST_DIR = path.join(ROOT, 'dist');
// scripts/build-mcp-catalog.mjs reads the default file name from this line.
const OUT = path.join(DIST_DIR, 'dmitrii-mashkov-resume.pdf');
const TARGET = args.out ? path.resolve(process.cwd(), args.out) : OUT;
const REGULAR = path.join(ROOT, 'scripts/fonts/onest-latin-400-normal.ttf');
const BOLD = path.join(ROOT, 'scripts/fonts/onest-latin-700-normal.ttf');

for (const f of [REGULAR, BOLD]) {
  let size = 0;
  try {
    size = (await stat(f)).size;
  } catch {}
  if (size === 0) {
    console.error(`render-resume: missing or empty font ${path.relative(ROOT, f)}; run npm run vendor`);
    process.exit(1);
  }
}

const data = JSON.parse(await readFile(DATA, 'utf8'));
const { ui } = await import(pathToFileURL(path.join(ROOT, 'src/i18n/ui.ts')).href);

const M = { top: 36, bottom: 36, left: 40, right: 40 };
const BODY = 9;
const HEAD = 11;
const GAP = 1.6;
const INK = '#1a1a1a';
const MUTED = '#444444';

const doc = new PDFDocument({
  size: 'A4',
  margins: M,
  font: REGULAR,
  info: { Title: data.metadata.title, Author: data.metadata.author },
  lang: 'en',
  displayTitle: true,
  bufferPages: true,
  compress: true,
});
doc.registerFont('regular', REGULAR);
doc.registerFont('bold', BOLD);

let overflow = false;
doc.on('pageAdded', () => {
  overflow = true;
});

const W = doc.page.width - M.left - M.right;
const RIGHT = M.left + W;
const problems = [];
function fits(text, x, limit, next) {
  const end = x + doc.widthOfString(text);
  if (end > limit) {
    problems.push(
      next === undefined
        ? `render-resume: "${text}" ends at ${end.toFixed(1)} pt, past the right margin at ${limit.toFixed(1)} pt`
        : `render-resume: "${text}" ends at ${end.toFixed(1)} pt and overlaps "${next}" at ${limit.toFixed(1)} pt`,
    );
  }
}
const chunks = [];
doc.on('data', (c) => chunks.push(c));
const done = new Promise((resolve) => doc.on('end', resolve));

function heading(text) {
  doc.y += 7;
  doc.font('bold').fontSize(HEAD).fillColor(INK).text(text, M.left, doc.y, { width: W, lineGap: 0 });
  const y = doc.y + 1;
  doc.save().lineWidth(0.5).strokeColor('#999999').moveTo(M.left, y).lineTo(M.left + W, y).stroke().restore();
  doc.y = y + 4;
}

function para(text, font = 'regular') {
  doc.font(font).fontSize(BODY).fillColor(INK).text(text, M.left, doc.y, { width: W, lineGap: GAP });
}

// Header.
doc.font('bold').fontSize(20).fillColor(INK).text(data.name, M.left, M.top, { width: W, lineGap: 0 });
{
  const y = doc.y + 1;
  doc.font('regular').fontSize(10.5);
  fits(data.role, M.left, M.left + 190, data.location);
  fits(data.location, M.left + 190, RIGHT);
  doc.font('regular').fontSize(10.5).fillColor(INK).text(data.role, M.left, y, { lineBreak: false });
  doc.font('regular').fontSize(10.5).fillColor(MUTED).text(data.location, M.left + 190, y, { lineBreak: false });
  doc.y = y + 14;
}
{
  const colW = W / 2;
  const y0 = doc.y + 3;
  ui.contactItems.en.forEach((item, i) => {
    const x = M.left + (i % 2) * colW;
    const y = y0 + Math.floor(i / 2) * 12;
    doc.font('regular').fontSize(BODY);
    const rowNext = i % 2 === 0 ? ui.contactItems.en[i + 1] : undefined;
    if (rowNext) fits(item.text, x, M.left + colW, rowNext.text);
    else fits(item.text, x, RIGHT);
    doc.font('regular').fontSize(BODY).fillColor('#0b4f8a').text(item.text, x, y, {
      link: item.href,
      underline: true,
      lineBreak: false,
    });
  });
  doc.y = y0 + 24;
}

heading(data.headings.summary);
for (const p of ui.aboutParagraphs.en) {
  para(p);
  doc.y += 2;
}

heading(data.headings.experience);
for (const row of data.experience) {
  const y = doc.y;
  doc.font('regular').fontSize(BODY);
  fits(row.years, M.left, M.left + 80, row.employer);
  doc.font('bold').fontSize(BODY);
  fits(row.employer, M.left + 80, RIGHT);
  const employerW = doc.widthOfString(row.employer);
  doc.font('regular').fontSize(BODY);
  fits(row.title, M.left + 80 + employerW + 12, RIGHT);
  doc.font('regular').fontSize(BODY).fillColor(INK).text(row.years, M.left, y, { lineBreak: false });
  doc.font('bold').fontSize(BODY).text(row.employer, M.left + 80, y, { lineBreak: false });
  const w = doc.widthOfString(row.employer);
  doc.font('regular').fontSize(BODY).text(row.title, M.left + 80 + w + 12, y, { lineBreak: false });
  doc.y = y + BODY + 4;
}

heading(data.headings.capabilities);
for (const item of ui.capabilityItems.en) {
  para(item.term, 'bold');
  para(item.body);
  doc.y += 2;
}

heading(data.headings.education);
for (const e of data.education) para(e);

heading(data.headings.certifications);
for (const c of data.certifications) para(c);

heading(data.headings.languages);
for (const l of data.languages) para(l);

const count = doc.bufferedPageRange().count;
doc.end();
await done;

if (overflow || count !== 1) {
  await unlink(TARGET).catch(() => {});
  console.error('render-resume: content does not fit on one A4 page');
  process.exit(1);
}
if (problems.length > 0) {
  await unlink(TARGET).catch(() => {});
  for (const p of problems) console.error(p);
  process.exit(1);
}
const pdf = Buffer.concat(chunks);
await mkdir(path.dirname(TARGET), { recursive: true });
await writeFile(TARGET, pdf);
console.log(`render-resume: wrote ${path.relative(ROOT, TARGET)} (${pdf.length} bytes)`);
