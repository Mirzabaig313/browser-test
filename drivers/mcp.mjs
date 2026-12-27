// Driving a program as an AI agent does: over MCP, through its standard input and output.
import { createInterface } from 'node:readline';

export async function mcp(o, program, args, env) {
  const child = o.start(program, args, env, 'pipe'), waiting = new Map(); let n = 0;
  const lost = () => { for (const w of waiting.values()) w.no(new Error('the program ended')); waiting.clear() };
  child.on('exit', lost); child.stdin.on('error', lost);
  createInterface({ input: child.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w?.no(new Error(m.error.message)); else w?.yes(m.result) });
  const call = (method, params) => new Promise((yes, no) => { waiting.set(++n, { yes, no }); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n') });
  await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'browser-test', version: '1' } });
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  return {
    tool: async (name, args) => { const r = await call('tools/call', { name, arguments: args }), c = r.content?.[0]; if (r.isError) throw new Error(c?.text ?? 'the tool failed'); return c },
    close: () => o.stop(child),
  };
}
