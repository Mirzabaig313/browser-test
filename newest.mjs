#!/usr/bin/env node
// node newest.mjs     says which programs of programs.json have a newer release than the one that is tested here. It changes nothing.
import { PROGRAMS } from './fetch.mjs';

const ask = async url => { const r = await fetch(url, { headers: { 'user-agent': 'browser-test', ...process.env.GITHUB_TOKEN && url.includes('api.github.com') ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {} }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`answer ${r.status}`); return r.json() };
const newest = async p => {
  const { url } = (p.any ?? p['linux-x64'])[0], npm = /^https:\/\/registry\.npmjs\.org\/((?:@[^/]+\/)?[^/]+)\//.exec(url)?.[1], github = /^https:\/\/github\.com\/([^/]+\/[^/]+)\//.exec(url)?.[1];
  if (npm) return (await ask(`https://registry.npmjs.org/${npm.replace('/', '%2f')}`))['dist-tags'].latest;
  if (github) return (await ask(`https://api.github.com/repos/${github}/releases/latest`)).tag_name.replace(/^v/, '');
  return undefined; // Chromium is always the one that belongs to the tested version of Playwright.
};
await Promise.all(Object.entries(PROGRAMS).map(async ([name, p]) => {
  try { const v = await newest(p); console.log(!v ? `${name} ${p.version}: goes with Playwright` : v === p.version ? `${name} ${v}: the newest` : `${name} ${p.version}: there is ${v}`) } catch (e) { console.log(`${name} ${p.version}: not known (${e.message})`) }
}));
