// The engine in engine/ of this repository, made by the people who made this benchmark. For Macs with Apple chips, and for Linux. An agent uses it over MCP:
// it gives every page as text with numbers for links and fields, and clicks by these numbers. A PDF it only writes into the one folder that is allowed for it.     OWL_ENGINE=path/to/owl-keeper
// On a person's Mac the system does not let it compile scripts while they run. The Macs of GitHub have that protection switched off, and it would
// be faster there than it really is: so the compiler is off here by name.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mcp } from '../drivers/mcp.mjs';

export default {
  title: 'Owl engine', needs: ['owl-engine'],
  async start(o) {
    const all = [], files = mkdtempSync(join(tmpdir(), 'owl-files-')); let sheets = 0;
    // Every agent starts a program of its own.
    const page = async () => {
      const s = await mcp(o, o.where('owl-engine'), ['--size', '1280x720', '--files', files], { JSC_useJIT: '0' }); all.push(s);
      let text = '';
      const show = async (name, args) => { text = (await s.tool(name, args)).text };
      const js = async code => JSON.parse((await s.tool('script', { code: `return JSON.stringify([await (${code})])` })).text)[0] ?? null;
      // The number of the item with the name that a person would see.
      const item = async selector => {
        const name = (await js(`(e => e.innerText || e.labels && e.labels[0].innerText)(document.querySelector(${JSON.stringify(selector)}))`)).trim(), line = text.split(/(?=\[\d)/).find(t => t.includes(`"${name}"`));
        if (!line) throw new Error(`the text of the page has no item "${name}"`);
        return +/^\[(\d+)/.exec(line)[1];
      };
      return { go: url => show('open', { url }), js, click: async q => show('click', { item: await item(q) }), fill: async (q, t) => show('type', { item: await item(q), text: t }), shot: async full => Buffer.from((await s.tool('screenshot', full ? { png: true, whole: true } : { png: true })).data, 'base64'),
        pdf: async () => { const save = `${++sheets}.pdf`; await s.tool('screenshot', { save, paper: 'A4' }); return readFileSync(join(files, save)) }, close: s.close };
    };
    return { page, close: async () => { for (const s of all) await s.close(); rmSync(files, { recursive: true, force: true }) } };
  },
};
