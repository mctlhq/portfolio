#!/usr/bin/env node
// Fails when the bundled Worker script wrangler wrote is larger than the
// limit (default 150 KiB) or still carries the MCP SDK or zod (issue #237).
//
//   node scripts/check-worker-bundle.mjs <outdir> [--max 153600]

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dir = args[0];
const maxIndex = args.indexOf('--max');
const max = maxIndex >= 0 ? Number(args[maxIndex + 1]) : 153600;
if (!dir || !Number.isFinite(max)) {
  console.error('usage: check-worker-bundle.mjs <outdir> [--max bytes]');
  process.exit(2);
}

const scripts = readdirSync(dir).filter((f) => /\.m?js$/.test(f));
const entry = scripts.includes('index.js') ? 'index.js' : scripts.length === 1 ? scripts[0] : null;
if (!entry) {
  console.error(`check-worker-bundle: no single bundled script in ${dir} (found: ${scripts.join(', ') || 'none'})`);
  process.exit(2);
}
const file = path.join(dir, entry);
const bytes = statSync(file).size;
console.log(`check-worker-bundle: ${entry} is ${bytes} bytes (${(bytes / 1024).toFixed(2)} KiB), limit ${max}`);

let failed = false;
if (bytes > max) {
  console.error(`check-worker-bundle: larger than ${max} bytes`);
  failed = true;
}
const text = readFileSync(file, 'utf8');
for (const needle of ['node_modules/@modelcontextprotocol/', 'node_modules/zod/']) {
  if (text.includes(needle)) {
    console.error(`check-worker-bundle: bundle contains ${needle}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
