#!/usr/bin/env node
// Sets the results of several browsers side by side:     node wpt/table.mjs FILE... [--reference "Playwright, headless shell"] [--only-here FILE]
// The measure for each page is the list of tests that Chromium gave there. What a browser does not reach, because it stops before, counts as not passed.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FOLDERS } from './run.mjs';

const REFERENCE = 'Playwright, headless shell';

/** Names can come twice in a page. */
const named = tests => { const seen = {}, out = new Map(); for (const [name, status] of tests) { const n = seen[name] = (seen[name] ?? 0) + 1; out.set(n > 1 ? `${name} #${n}` : name, status) } return out };

export function compare(files, reference = REFERENCE) {
  const all = {};
  for (const lines of files) {
    const [head, ...rows] = lines.trim().split('\n').map(l => JSON.parse(l)), b = all[head.browser] ??= { ...head, rows: new Map() };
    for (const r of rows) b.rows.set(r.test, { ...r, tests: named(r.tests) });
  }
  const commits = new Set(Object.values(all).map(b => b.commit));
  if (commits.size > 1) throw new Error('these results are of different versions of the tests: ' + [...commits].join(', '));
  const names = Object.keys(all).sort((a, b) => (a === reference) - (b === reference) || a.localeCompare(b)), folders = Object.values(all)[0].folders ?? FOLDERS;
  // Only pages that were run in all of them.
  const pages = [...all[names[0]].rows.keys()].filter(t => names.every(n => all[n].rows.has(t))), sum = {};
  for (const page of pages) {
    const f = folders.find(f => page.startsWith(f + '/')) ?? '?', ref = all[reference]?.rows.get(page);
    const list = ref?.tests.size ? [...ref.tests.keys()] : [...new Set(names.flatMap(n => [...all[n].rows.get(page).tests.keys()]))];
    for (const n of names) {
      const r = all[n].rows.get(page), ok = list.filter(t => r.tests.get(t) === 0).length;
      for (const k of [f, 'all']) {
        const s = ((sum[k] ??= {})[n] ??= { ok: 0, tests: 0, whole: 0, pages: 0, states: {} });
        s.ok += ok; s.tests += list.length; s.pages++; s.whole += list.length > 0 && ok === list.length; s.states[r.state] = (s.states[r.state] ?? 0) + 1;
      }
    }
  }
  return { names, folders: folders.filter(f => sum[f]), sum, pages: pages.length, all, listed: !!all[reference] };
}

export function table({ names, folders, sum, pages, all, listed }) {
  const pct = (a, b) => b ? (100 * a / b).toFixed(1) + ' %' : '–', line = a => '| ' + a.join(' | ') + ' |', first = all[names[0]], out = [];
  out.push('# web-platform-tests', '', `Commit \`${first.commit}\`. ${pages} pages with ${sum.all[names[0]].tests} tests ran in every browser. Left out for all: ${Object.entries(first.left).map(([k, v]) => `${v} ${k}`).join(', ')}.`, '');
  // Without Chromium's list a page that ends without a word counts 0 of 0 instead of 0 of its tests, and the program looks better than it is.
  if (!listed) out.push('**Not to be compared with other tables:** Chromium is not among these results, so tests on pages that ended without a result are missing from the count.', '');
  out.push('**Tests passed**, of those that Chromium has on the same page', '', line(['Folder', 'Tests', ...names.map(n => `${n} ${all[n].version ?? ''}`.trim())]), line(['---', '---:', ...names.map(() => '---:')]));
  for (const f of [...folders, 'all']) out.push(line([f === 'all' ? '**All**' : f, sum[f][names[0]].tests, ...names.map(n => pct(sum[f][n].ok, sum[f][n].tests))]));
  out.push('', '**Pages where every test passed**, and what went wrong with whole pages', '', line(['', ...names]), line(['---', ...names.map(() => '---:')]));
  out.push(line(['Every test passed', ...names.map(n => `${sum.all[n].whole} (${pct(sum.all[n].whole, sum.all[n].pages)})`)]));
  for (const [k, t] of [['error', 'The page broke off'], ['timeout', 'Not finished in time'], ['nothing', 'No result at all'], ['crash', 'The browser ended or did not answer']]) out.push(line([t, ...names.map(n => sum.all[n].states[k] ?? 0)]));
  // A run that had to stop early says so: the pages it did not reach are in no number above.
  if (first.tests > pages) out.push(line(['Not reached in the time of the run', ...names.map(n => first.tests - all[n].rows.size)]));
  // One folder with very many small tests must not decide alone. Folders without a single result say nothing.
  folders = folders.filter(f => sum[f][names[0]].tests);
  out.push(line(['Middle of the folders, each the same weight', ...names.map(n => (folders.reduce((s, f) => s + 100 * sum[f][n].ok / Math.max(1, sum[f][n].tests), 0) / folders.length).toFixed(1) + ' %')]));
  return out.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), i = args.indexOf('--reference'), reference = i < 0 ? undefined : args.splice(i, 2)[1];
  process.stdout.write(table(compare(args.map(f => readFileSync(f, 'utf8')), reference)));
}
