#!/usr/bin/env node
// Makes the tables out of the files of run.mjs:     node browserbench/table.mjs FILE...
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { round } from '../lib/tools.mjs';
import { TESTS } from './tests.mjs';

const YARD = 'playwright-shell', digits = v => v === undefined ? '–' : `${v >= 100 ? Math.round(v) : v >= 10 ? round(v, 1) : round(v, 2)}`;

/** One file: the browser, its score, the score of Chromium on the same computer, and each part in percent of Chromium. */
export function read(text) {
  const [head, ...rows] = text.trim().split('\n').map(l => JSON.parse(l)), t = TESTS[head.test], of = who => {
    const mine = rows.filter(r => r.who === who), whole = mine.find(r => !r.part), ok = whole?.state === 'ok', parts = {};
    for (const p of t.parts) { const r = mine.find(r => r.part === p); parts[p] = ok ? { state: 'ok', value: whole.parts[p] } : { state: r?.state ?? 'not tried', value: r?.state === 'ok' ? r.score : undefined, why: r?.wrong?.[0] } }
    return { score: ok ? whole.score : undefined, whole, parts, mib: Math.max(...mine.map(r => r.mib ?? 0)) };
  };
  const me = of(head.browser), yard = head.browser === YARD ? me : of(YARD), share = {};
  for (const p of t.parts) { const a = me.parts[p].value, b = yard.parts[p].value; if (a > 0 && b > 0) share[p] = t.less ? b / a : a / b }
  const all = Object.values(share), mean = all.length ? Math.exp(all.reduce((a, b) => a + Math.log(b), 0) / all.length) : undefined;
  return { head, t, me, yard, share, mean, ran: t.parts.filter(p => me.parts[p].state === 'ok').length };
}

export function tables(texts) {
  const files = texts.map(read), out = [], cell = s => String(s).replaceAll('|', '/').replace(/\s+/g, ' ');
  for (const [key, t] of Object.entries(TESTS)) {
    const mine = files.filter(f => f.head.test === key).sort((a, b) => a.head.titles[a.head.browser] < b.head.titles[b.head.browser] ? -1 : 1);
    if (!mine.length) continue;
    out.push(`## ${t.title}`, '', `Source at commit \`${t.commit}\`. Higher is better.`, '', '| Program | Score | Chromium on the same computer | Parts that ran | On these parts, Chromium = 100 % | Highest memory, MiB |', '| --- | ---: | ---: | ---: | ---: | ---: |');
    for (const f of mine) out.push(`| ${f.head.titles[f.head.browser]} | ${f.me.score === undefined ? 'none' : digits(f.me.score)} | ${digits(f.yard.score)} | ${f.ran} of ${t.parts.length} | ${f.mean === undefined ? '–' : digits(f.mean * 100) + ' %'} | ${digits(f.me.mib)} |`);
    const no = mine.filter(f => f.me.score === undefined);
    if (no.length) out.push('', 'Why there is no score of the whole test: ' + no.map(f => `${f.head.titles[f.head.browser]}: ${cell(f.me.whole?.wrong?.[0] ?? 'not tried')}`).join('; ') + '.');
    out.push('', '<details><summary>Every part, in percent of Chromium</summary>', '', `| Part | ${mine.map(f => f.head.titles[f.head.browser]).join(' | ')} |`, `| --- |${' ---: |'.repeat(mine.length)}`);
    for (const p of t.parts) out.push(`| ${p} | ${mine.map(f => f.share[p] !== undefined ? digits(f.share[p] * 100) + ' %' : f.me.parts[p].state).join(' | ')} |`);
    out.push('', '</details>', '', '<details><summary>What went wrong</summary>', '');
    for (const f of mine) for (const p of t.parts) if (f.me.parts[p].state !== 'ok') out.push(`- ${f.head.titles[f.head.browser]}, ${p}: ${f.me.parts[p].state}${f.me.parts[p].why ? ', ' + cell(f.me.parts[p].why) : ''}`);
    out.push('', '</details>', '');
  }
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(tables(process.argv.slice(2).map(f => readFileSync(f, 'utf8'))));
