// Owl Headless as an agent uses it, over MCP. Made by the people who made this benchmark. It gives every page as text with numbers for
// links and fields, and clicks by these numbers; its pictures are JPEG; it has no tool for a full page and none for PDF.
import { join } from 'node:path';
import { mcp } from '../drivers/mcp.mjs';

export default {
  title: 'Owl Headless, MCP', needs: ['owl', 'chromium'],
  async start(o) {
    const all = [];
    // Every agent starts a server of its own.
    const page = async () => {
      const s = await mcp(o, process.execPath, [join(o.where('owl'), 'server.mjs'), '--size', '1280x720', '--browser', o.where('chromium')]); all.push(s);
      let text = '';
      const show = async (name, args) => { text = (await s.tool(name, args)).text };
      const js = async code => JSON.parse((await s.tool('script', { code: `return JSON.stringify([await (${code})])` })).text)[0] ?? null;
      // The number of the item with the name that a person would see.
      const item = async selector => {
        const name = await js(`(e => e.innerText || e.labels && e.labels[0].innerText)(document.querySelector(${JSON.stringify(selector)}))`), line = text.split(/(?=\[\d)/).find(t => t.includes(`"${name.trim()}"`));
        if (!line) throw new Error(`the text of the page has no item "${name}"`);
        return +/^\[(\d+)/.exec(line)[1];
      };
      return { go: url => show('open', { url }), js, click: async q => show('click', { item: await item(q) }), fill: async (q, t) => show('type', { item: await item(q), text: t }), shot: async full => full ? undefined : Buffer.from((await s.tool('screenshot', {})).data, 'base64'), close: s.close };
    };
    return { page, close: async () => { for (const s of all) await s.close() } };
  },
};
