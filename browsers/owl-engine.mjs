// The engine in engine/ of this repository, made by the people who made this benchmark. For Macs with Apple chips, and for Linux. An agent uses it over MCP:
// it gives every page as text with numbers for links and fields, and clicks by these numbers. Pictures of a full page come in parts, which
// counts as not offered here; it has no PDF.     OWL_ENGINE=path/to/owl-keeper
// On a person's Mac the system does not let it compile scripts while they run. The Macs of GitHub have that protection switched off, and it would
// be faster there than it really is: so the compiler is off here by name.
import { mcp } from '../drivers/mcp.mjs';

export default {
  title: 'Owl engine', needs: ['owl-engine'],
  async start(o) {
    const all = [];
    // Every agent starts a program of its own.
    const page = async () => {
      const s = await mcp(o, o.where('owl-engine'), ['--size', '1280x720'], { JSC_useJIT: '0' }); all.push(s);
      let text = '';
      const show = async (name, args) => { text = (await s.tool(name, args)).text };
      const js = async code => JSON.parse((await s.tool('script', { code: `return JSON.stringify([await (${code})])` })).text)[0] ?? null;
      // The number of the item with the name that a person would see.
      const item = async selector => {
        const name = (await js(`(e => e.innerText || e.labels && e.labels[0].innerText)(document.querySelector(${JSON.stringify(selector)}))`)).trim(), line = text.split(/(?=\[\d)/).find(t => t.includes(`"${name}"`));
        if (!line) throw new Error(`the text of the page has no item "${name}"`);
        return +/^\[(\d+)/.exec(line)[1];
      };
      return { go: url => show('open', { url }), js, click: async q => show('click', { item: await item(q) }), fill: async (q, t) => show('type', { item: await item(q), text: t }), shot: async full => full ? undefined : Buffer.from((await s.tool('screenshot', { png: true })).data, 'base64'), close: s.close };
    };
    return { page, close: async () => { for (const s of all) await s.close() } };
  },
};
