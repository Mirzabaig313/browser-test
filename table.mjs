#!/usr/bin/env node
// Makes the tables from the raw data.
//     node table.mjs FOLDER [--weights FILE]        writes results.md and results.csv into FOLDER and prints the first
// There is no total score unless the reader gives the weights: how much a picture counts against a fast list depends on the work.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { middle, round } from './lib/tools.mjs';
import { TASKS } from './tasks.mjs';
import { websites } from './web.mjs';

const cell = s => String(s ?? '').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/\n/g, ' ');
const grid = (head, lines) => [head, head.map((_, i) => i ? '---:' : '---'), ...lines].map(l => '| ' + l.map(cell).join(' | ') + ' |').join('\n');
const size = v => v >= 100 ? String(Math.round(v)) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
/** The middle value and, behind it, the lowest and the highest. */
const spread = list => { const a = list.filter(v => typeof v === 'number'); return a.length ? a.length > 1 ? `${size(middle(a))} (${size(Math.min(...a))}–${size(Math.max(...a))})` : size(a[0]) : '–' };

/** Only parts that came to their end: when the benchmark itself is stopped, that is not the fault of a program. */
export function load(folder) {
  const about = JSON.parse(readFileSync(join(folder, 'about.json'), 'utf8')), all = readFileSync(join(folder, 'observations.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const ended = new Set(all.filter(r => r.task === 'end').map(r => r.attempt));
  return { about, rows: all.filter(r => ended.has(r.attempt)), cut: new Set(all.map(r => r.attempt)).size - ended.size };
}

export function tables({ about, rows, cut }, weights) {
  const keys = Object.keys(about.titles), name = k => about.titles[k], out = [], csv = [['program', 'task', 'what', 'unit', 'middle', 'lowest', 'highest', 'right', 'all']];
  const of = (k, task, f = () => true) => rows.filter(r => r.program === k && r.task === task && f(r));
  // A program that did not start, or ended on the way, has no line for the tasks after that. They count as failed.
  const visits = (k, t) => { const got = of(k, t.name), units = new Set(rows.filter(r => r.program === k && r.block === t.block && r.task === 'end').map(r => r.unit)).size * (t.times ?? 1), why = of(k, 'block', r => r.block === t.block && r.ok === false).at(-1)?.error; return [...got, ...Array.from({ length: Math.max(0, units - got.length) }, () => ({ ok: false, state: 'error', error: 'did not get this far' + (why ? ': ' + why : '') }))] };
  const put = (k, task, what, unit, list, good, all) => { const a = list.filter(v => typeof v === 'number'); csv.push([k, task, what, unit, round(middle(a)), a.length ? Math.min(...a) : undefined, a.length ? Math.max(...a) : undefined, good, all]) };
  const best = {}, note = (k, m, v) => { (best[m] ??= {})[k] = v };
  const tasks = TASKS.filter(t => about.blocks.includes(t.block)), has = b => about.blocks.includes(b);

  const c = about.computer, before = rows.filter(r => r.task === 'before'), loud = before.filter(r => r.busy > .25).length, rounds = Math.max(0, ...rows.map(r => r.round + 1));
  out.push(`Computer: ${c.runner ? c.runner + ', ' : ''}${c.system}, ${c.processor}, ${c.processors} processors, ${c.memoryGiB} GiB, Node ${c.node}. Started ${about.started}. ${rounds} of ${about.rounds} rounds.`);
  out.push('Made by Mirza Labs, who also make Owl Headless and the Owl engine, two of the programs that can be tested. The programs are in the order of the alphabet, not of their results.');
  for (const x of Object.values(about.leftOut)) out.push(`Left out: ${x.title}, because ${x.why}.`);
  if (loud) out.push(`**Warning:** before ${loud} of ${before.length} parts other programs used more than a quarter of the processors. The times are not reliable.`);
  if (cut) out.push(`${cut} parts were cut off when the benchmark was stopped, and were done again. Their lines are in the raw data and do not count.`);

  if (tasks.length) {
    out.push('### Right results', 'Right results of all tries. “not offered”: the program has no function for it.');
    const short = (k, t) => { const v = visits(k, t), good = v.filter(r => r.ok).length; put(k, t.name, 'time', 'ms', v.filter(r => r.ok).map(r => r.ms), good, v.length); note(k, t.name, v.length ? good / v.length : 0); return !v.length ? '–' : v.every(r => r.state === 'not offered') ? 'not offered' : `${good}/${v.length}` };
    out.push(grid(['Task', ...keys.map(name)], tasks.map(t => [t.title, ...keys.map(k => short(k, t))])));
    out.push('### Time in milliseconds', 'The middle of all right results, and in brackets the lowest and the highest. Wrong results have no time, however fast they came.');
    const lines = tasks.map(t => [t.title, ...keys.map(k => { const a = visits(k, t).filter(r => r.ok).map(r => r.ms); note(k, t.name + ':ms', middle(a)); return spread(a) })]);
    if (has('read')) lines.unshift(['Start, and read a small page', ...keys.map(k => { const s = of(k, 'start', r => r.counts), a = s.filter(r => r.ok).map(r => r.ms); put(k, 'start', 'time', 'ms', a, a.length, s.length); note(k, 'start:ms', middle(a)); return spread(a) })]);
    out.push(grid(['Task', ...keys.map(name)], lines));
  }
  const scenes = tasks.filter(t => /^web(gl|gpu)$/.test(t.block));
  if (scenes.length) {
    out.push('### 3D', '“Drawn” is what the page itself read back, “in the picture” what the screenshot shows. Pictures per second are counted in the page; browsers do not go above the rate of the display they imitate, mostly 60.');
    out.push(grid(['Program', 'Scene', 'Drawn', 'In the picture', 'By', 'Pictures per second'], keys.flatMap(k => scenes.map(t => {
      const v = visits(k, t), by = [...new Set(v.map(r => r.by).filter(Boolean))], n = v.map(r => r.perSecond).filter(x => x !== undefined), seen = r => r.parts && Object.entries(r.parts).every(([p, x]) => p === 'inside' || x);
      put(k, t.name, 'pictures', 'per second', n, v.filter(r => r.ok).length, v.length); note(k, t.name + ':rate', middle(n));
      return [name(k), t.title, `${v.filter(r => r.parts?.inside).length}/${v.length}`, `${v.filter(seen).length}/${v.length}`, by.length ? `${[...new Set(v.map(r => r.where).filter(Boolean))].join(', ') || 'not said'}: ${by.join('; ')}` : '–', spread(n)];
    }))));
  }
  if (has('load')) {
    out.push('### Many pages at once', 'Right pages per second with 1, 4 and 8 pages at once, and the processor time for one page with 8. The table has 300 rows on each page.');
    out.push(grid(['Program', '1 page', '4 pages', '8 pages', 'Processor time per page, ms', 'Highest memory with 8, MiB', 'Wrong or failed'], keys.map(k => {
      const at = n => of(k, 'load', r => r.n === n), rate = n => { const a = at(n).map(r => r.perSecond); put(k, 'load', `${n} at once`, 'pages per second', a, at(n).filter(r => r.ok).length, at(n).length); note(k, `load${n}:rate`, middle(a.filter(v => v !== undefined))); return spread(a) };
      const bad = of(k, 'load').reduce((s, r) => s + (r.all ?? 0) - (r.good ?? 0), 0), stop = of(k, 'load', r => !r.all).length;
      return [name(k), rate(1), rate(4), rate(8), spread(at(8).map(r => r.cpuPerPage)), spread(at(8).map(r => r.peak)), `${bad} of ${of(k, 'load').reduce((s, r) => s + (r.all ?? 0), 0)}${stop ? `, ${stop} not finished, see below` : ''}`];
    })));
  }
  if (has('memory')) {
    const mac = c.platform.startsWith('darwin');
    out.push('### Memory and processor', `MiB of the program and everything it started, ${mac ? 'as footprint (macOS)' : 'as PSS (Linux)'}. The part of the driver that runs inside the benchmark is not contained. “Idle”: ${about.limits.idleSeconds} s after the last page, which stays open. These six pages are only read; “after the picture tasks” is another start of the program, in which it had to draw.`);
    const col = (k, f) => { const a = of(k, 'memory').map(r => r[f]); put(k, 'memory', f, f === 'idleCpu' ? '% of one processor' : f === 'cpu' ? 's' : 'MiB', a, of(k, 'memory', r => r.ok).length, of(k, 'memory').length); note(k, 'memory:' + f, middle(a.filter(v => v !== undefined))); return spread(a) };
    out.push(grid(['Program', 'After the start', 'After one page', 'Highest, 6 pages', 'Idle', 'After the picture tasks', 'Processor when idle, % of one', 'Processor time for the 6 pages, s'], keys.map(k => { const drawn = of(k, 'block', r => r.block === 'pictures').map(r => r.mib); put(k, 'pictures', 'memory after the block', 'MiB', drawn); note(k, 'memory:pictures', middle(drawn.filter(v => v !== undefined))); return [name(k), ...['start', 'page', 'peak', 'idle'].map(f => col(k, f)), spread(drawn), ...['idleCpu', 'cpu'].map(f => col(k, f))] })));
  }
  const rough = [...new Set(rows.filter(r => r.rough).map(r => name(r.program)))];
  if (rough.length) out.push(`Too high rather than too low, because some processes hide their exact memory: ${rough.join(', ')}.`);
  if (weights) out.push('### Your score', score(weights, best, keys, name, csv));

  const wrong = {};
  for (const k of keys) { for (const t of tasks) for (const r of visits(k, t)) if (!r.ok && r.state !== 'not offered') { const w = `${name(k)}|${t.title}|${(r.error ?? r.state).replace(/\b[0-9a-f]{12}\b|\b\d+,\d+,\d+\b/g, '…').slice(0, 220)}`; wrong[w] = (wrong[w] ?? 0) + 1 } for (const task of ['load', 'memory']) for (const r of of(k, task)) if (!r.ok) { const w = `${name(k)}|${task === 'load' ? `${r.n} pages at once` : 'Memory'}|${(r.error ?? r.state).replace(/\b[0-9a-f]{12}\b|\b\d+,\d+,\d+\b/g, '…').slice(0, 220)}`; wrong[w] = (wrong[w] ?? 0) + 1 } }
  if (Object.keys(wrong).length) out.push('### What went wrong', grid(['Program', 'Task', 'What', 'Times'], Object.entries(wrong).map(([w, n]) => { const [a, b, ...c] = w.split('|'); return [a, b, c.join('|'), n] })));
  out.push('### Versions', grid(['Program', 'Version', 'SHA-256 of the file'], Object.entries(about.programs).map(([n, p]) => [n, p.version, p.files ? p.files.map(f => f.sha256).join(' ') : `source ${p.sourceSha256}`])));
  return { text: out.join('\n\n') + '\n', csv: csv.map(l => l.map(v => /[",\n]/.test(v ?? '') ? `"${String(v).replaceAll('"', '""')}"` : v ?? '').join(',')).join('\n') + '\n' };
}

/** For each thing the reader finds important: the share of the best program, times the weight. Times and memory: less is better. */
function score(weights, best, keys, name, csv) {
  const bad = Object.keys(weights).filter(m => !best[m]);
  if (bad.length) throw new Error(`no such measure: ${bad.join(', ')}. There are: ${Object.keys(best).join(', ')}`);
  const sum = Object.values(weights).reduce((a, b) => a + b, 0), more = m => !/:ms$|^memory:/.test(m);
  const lines = keys.map(k => [k, Object.entries(weights).reduce((s, [m, w]) => { const all = Object.values(best[m]).filter(v => v > 0), v = best[m][k]; return s + (v > 0 ? w * (more(m) ? v / Math.max(...all) : Math.min(...all) / v) : 0) }, 0) / sum * 100]).sort((a, b) => b[1] - a[1]);
  for (const [k, v] of lines) csv.push([k, 'score', 'with your weights', 'of 100', round(v, 1)]);
  return `With the weights ${Object.entries(weights).map(([m, w]) => `${m} ${w}`).join(', ')}. Another choice gives another order.\n\n` + grid(['Program', 'Of 100'], lines.map(([k, v]) => [name(k), v.toFixed(1)]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, flag, file] = process.argv.slice(2);
  if (folder && existsSync(join(folder, 'web.jsonl'))) { const text = websites(folder, grid, spread); writeFileSync(join(folder, 'web.md'), text); console.log(text); if (!existsSync(join(folder, 'observations.jsonl'))) process.exit(0) }
  if (!folder || !existsSync(join(folder, 'observations.jsonl'))) { console.error('node table.mjs FOLDER [--weights FILE]'); process.exit(2) }
  const { text, csv } = tables(load(folder), flag === '--weights' ? JSON.parse(readFileSync(file, 'utf8')) : undefined);
  writeFileSync(join(folder, 'results.md'), text); writeFileSync(join(folder, 'results.csv'), csv);
  console.log(text);
}
