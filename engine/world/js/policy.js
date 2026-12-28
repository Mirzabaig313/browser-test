// ---- What the policies of a document let run: https://w3c.github.io/webappsec-csp/
//
// Requests are held against them by the keeper, which reads them itself. What stands in the page comes by no network: scripts, handlers, `eval`.
// That is decided here, from the same headers. Requests are looked at here as well, because pages hear of what was refused.

const SecurityPolicyViolationEvent = eventClass('SecurityPolicyViolationEvent', Event, { documentURI: '', referrer: '', blockedURI: '', violatedDirective: '', effectiveDirective: '', originalPolicy: '', sourceFile: '', sample: '', disposition: 'enforce', statusCode: 0, lineNumber: 0, columnNumber: 0 });
/** The policies of each document that has any. They stand here and not at the document, where a script could reach them. */
const policies = kin ? kin.policies : (() => { const m = new WeakMap(); for (const k of ['get', 'set', 'has']) define(m, k, { value: m[k] }); return m; })();
const policiesOf = (d) => tally.policed ? policies.get(d) : undefined;
const OF_SCRIPT = ['script-src', 'default-src'], OF_STYLE = ['style-src', 'default-src'];
/** Which directives say something about it, the nearest one first. */
const SAYS = {
  'script-src': OF_SCRIPT, 'script-src-elem': ['script-src-elem', ...OF_SCRIPT], 'script-src-attr': ['script-src-attr', ...OF_SCRIPT], 'style-src-elem': ['style-src-elem', ...OF_STYLE], 'style-src-attr': ['style-src-attr', ...OF_STYLE],
  'worker-src': ['worker-src', 'child-src', ...OF_SCRIPT], 'frame-src': ['frame-src', 'child-src', 'default-src'], 'base-uri': ['base-uri'], 'form-action': ['form-action'],
};
const listOf = (p, kind) => { for (const k of SAYS[kind] ?? [kind, 'default-src']) if (p.rules.has(k)) return p.rules.get(k); return null; };

/** `header`: it came with the document and does not stand in it. */
/** As in the keeper: what is too much to be read allows nothing. */
const MOST_POLICIES = 50, MOST_SOURCES = 1000;
const addRules = (doc, text, report, header) => {
  const all = policies.get(doc) ?? [], full = () => all.length > MOST_POLICIES || all.reduce((n, p) => n + p.count, 0) > MOST_SOURCES;
  for (const one of text.split(',')) {
    if (full()) break;
    const rules = new Map(); for (const part of one.split(';')) { const w = words(part), k = lower(w.shift() ?? ''); if (k && !rules.has(k) && !w.some((x) => /[^!-~]/.test(x))) rules.set(k, w); }
    if (!header) for (const k of ['report-uri', 'frame-ancestors', 'sandbox']) rules.delete(k);
    let count = 0; for (const [, w] of rules) count += w.length; if (!rules.size) continue;
    all.push({ text: strip(one), report, header, rules, count }); policies.set(doc, all); tally.policed = true; if (full()) all.push({ text: "default-src 'none'", report: false, header, rules: new Map([['default-src', []]]), count: 0 });
  }
  if (doc === document) { stopEval(); tellEval(); }
  // What stood there before the policy came is not touched by it.
  if (!header) for (const e of allElements(doc, () => true, withAttr('style'))) more(e).shut ??= false;
};
/** A document that did not come by the network has those of the one that made it. */
const inheritRules = (doc, from) => { const all = policiesOf(from); if (all) policies.set(doc, [...all]); };
const rulesIn = (head) => (head ?? []).flatMap(([k, v]) => { const n = lower(k); return n === 'content-security-policy' || n === 'content-security-policy-report-only' ? [[v, n.endsWith('only')]] : []; });
/** The same for a worker, which is told in texts. */
const toldRules = (doc) => policiesOf(doc)?.map((p) => [p.text, p.report]);

/** What `'self'` means: the address of the document, or of the next one around it that has any. */
const selfOf = (d) => { while (d && !/^https?:/.test(d.o$url)) { const b = d.o$box; if (b) d = b.e.o$d; else return host ? native.url(host.home) : null; } return d ? native.url(d.o$url) : null; };
const usualPort = (u) => u[6] || (u[1] === 'https:' || u[1] === 'wss:' ? '443' : '80');
const isScheme = (a, b) => a === b || (a === 'http:' && b === 'https:') || (a === 'ws:' && /^(wss|https?):$/.test(b)) || (a === 'wss:' && b === 'https:');
const isOwnScheme = (self, b) => self !== null && isScheme(self[1] === 'ws:' ? 'http:' : self[1] === 'wss:' ? 'https:' : self[1], b === 'ws:' ? 'http:' : b === 'wss:' ? 'https:' : b);
const unquoted = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
/** Does a source cover this address? `u`, `self`: as `native.url` gives them. */
const covers = (s, u, self) => {
  const low = lower(s), net = /^(https?|wss?):$/.test(u[1]);
  if (low === "'self'") return self !== null && net && u[5] === self[5] && isOwnScheme(self, u[1]) && (usualPort(u) === usualPort(self) || (!u[6] && !self[6]));
  if (s === '*') return net || u[1] === self?.[1]; if (s[0] === "'") return false; if (/^[a-z][a-z0-9+.-]*:$/.test(low)) return isScheme(low, u[1]);
  const m = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*|(?:\*\.)?[^:/*]+)(?::(\d+|\*))?(\/[^?#]*)?$/i.exec(s); if (!m || !net) return false;
  if (m[1] ? !isScheme(`${lower(m[1])}:`, u[1]) : !isOwnScheme(self, u[1])) return false;
  const at = lower(m[2]); if (at !== '*' && (at.startsWith('*.') ? !u[5].endsWith(at.slice(1)) || u[5].length < at.length : at !== u[5])) return false;
  if (m[3] ? m[3] !== '*' && m[3] !== usualPort(u) && !(m[3] === '80' && usualPort(u) === '443') : u[6] !== '') return false;
  if (!m[4]) return true; const path = unquoted(m[4]), is = unquoted(u[7]); return path.endsWith('/') ? is.startsWith(path) : is === path;
};
const hasNonce = (list, nonce) => !!nonce && list.some((s) => /^'nonce-/i.test(s) && s.slice(7, -1) === nonce);
const says = (list, word) => list.some((s) => lower(s) === word);
const HASH = /^'(sha256|sha384|sha512)-([A-Za-z0-9+/=_-]+)'$/i, plainHash = (s) => s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
const mayLoad = (list, kind, u, self, marks) => {
  if (kind.startsWith('script-src') || kind === 'style-src-elem') { if (hasNonce(list, marks?.nonce)) return true; }
  if (kind.startsWith('script-src') || kind === 'worker-src') {
    const sums = [...(marks?.integrity ?? '').matchAll(/(sha256|sha384|sha512)-([A-Za-z0-9+/=_-]+)/g)];
    if (sums.length && sums.every((m) => list.some((s) => { const h = HASH.exec(s); return h !== null && lower(h[1]) === m[1] && plainHash(h[2]) === plainHash(m[2]); }))) return true;
    if (says(list, "'strict-dynamic'")) return marks?.free === true;
  }
  return u !== null && list.some((s) => covers(s, u, self));
};
/** Is there a policy that refuses this address? `kind`: the directive. Tells the page. */
const refuses = (doc, kind, url, marks, quiet) => {
  const all = policiesOf(doc); if (all === undefined) return false; const u = native.url(url), self = selfOf(doc); let no = false;
  for (const p of all) { const list = listOf(p, kind); if (list === null || mayLoad(list, kind, u, self, marks)) continue; if (!p.report) no = true; if (!quiet) broke(doc, p, kind, url); }
  return no;
};
/** The same for what stands in the page. `e`: its element. `kind` ends with `-elem` for elements and addresses of scripts, `far`: it is such an address. */
const refusesText = (doc, kind, text, e, far = false) => {
  const all = policiesOf(doc); if (all === undefined) return false; let no = false; const sums = new Map(), whole = kind.endsWith('-elem') && !far;
  for (const p of all) {
    const list = listOf(p, kind); if (list === null) continue; let open = false, marked = false; for (const s of list) { const l = lower(s); if (l === "'unsafe-inline'") open = true; else if (/^'nonce-/.test(l) || HASH.test(s) || (l === "'strict-dynamic'" && kind[1] === 'c')) marked = true; }
    if (open && !marked) continue; if (whole && e && isMarked(e) && hasNonce(list, nonceOf(e))) continue;
    if ((whole || says(list, "'unsafe-hashes'")) && list.some((s) => { const h = HASH.exec(s); if (h === null) return false; const k = `SHA-${h[1].slice(3)}`; let sum = sums.get(k); if (sum === undefined) sums.set(k, sum = plainHash(toBase64(new Uint8Array(native.digest(k, utf8(text)))))); return sum === plainHash(h[2]); })) continue;
    if (!p.report) no = true; broke(doc, p, kind, 'inline', says(list, "'report-sample'") ? text : '', e);
  }
  return no;
};
/** Is the `style` attribute of an element refused? What scripts write into `style` is never refused, only what comes as text. Said once for each text, in `shut` of the element. */
const isShut = (e) => {
  const v = attr(e, 'style'); if (v === null || policiesOf(e.o$d) === undefined) return false; const x = more(e); if (x.shut !== undefined) return x.shut;
  // It may have counted in the document that it comes from.
  if (x.shut = refusesText(e.o$d, 'style-src-attr', v, e)) { soiled(numberOf(e)); if (x.style) x.style.o$read = null; }
  return x.shut;
};
/** `ours`: the text comes from the object in `style`. */
const styleGiven = (e, v) => { const ours = tally.ours; tally.ours = false; if (v === null && !e.o$x) return; more(e).shut = ours ? false : undefined; isShut(e); };
/** Documents where something with such an attribute may have come in, by the parser or as a copy. They are looked through once for all of it. */
let styled = null;
const styledIn = (d) => {
  if (styled?.has(d) || !policiesOf(d)?.some((p) => { const l = listOf(p, 'style-src-attr'); return l !== null && !(says(l, "'unsafe-inline'") && !l.some((s) => /^'nonce-/i.test(s) || HASH.test(s))); })) return;
  if (styled === null) { styled = new Set(); later(shutStyles); } styled.add(d);
};
const shutStyles = () => { const all = styled; styled = null; if (all !== null) for (const d of all) shutIn(d); };
const shutIn = (root) => { for (const e of allElements(root, () => true, withAttr('style'))) isShut(e); };
const nonceOf = (e) => e.o$x?.nonce ?? attr(e, 'nonce') ?? '';
/** A nonce does not count when the element may have swallowed another one that stood behind it. */
const isMarked = (e) => { if (e.o$q !== 'script') return true; const a = e.o$a; if (a !== null) for (let i = 0; i < a.length; i++) if (typeof a[i] === 'string' && /<(script|style)/i.test(a[i])) return false; return true; };
/** A nonce that came with a policy can be read by scripts of the page, but not by rules of a style sheet. */
const hideNonce = (e) => { if (policiesOf(e.o$d)?.some((p) => p.header)) { const n = attr(e, 'nonce'); if (n) { setAttr(e, 'nonce', ''); more(e).nonce = n; } } };

/** `eval` and the like. With `wasm` it is code for WebAssembly. */
const refusesEval = (text, wasm = false) => {
  const all = policiesOf(document); if (all === undefined) return false; let no = false;
  for (const p of all) { const list = listOf(p, 'script-src'); if (list === null || says(list, "'unsafe-eval'") || (wasm && says(list, "'wasm-unsafe-eval'"))) continue; if (!p.report) no = true; broke(document, p, 'script-src', wasm ? 'wasm-eval' : 'eval', !wasm && says(list, "'report-sample'") ? text : ''); }
  return no;
};
let evalStopped = false;
/** JavaScriptCore itself refuses then. What stands before it here tells the page, which it does not. */
const stopEval = () => {
  if (evalStopped || !policiesOf(document)?.some((p) => { const list = p.report ? null : listOf(p, 'script-src'); return list !== null && !says(list, "'unsafe-eval'"); })) return; evalStopped = true;
  const no = (what, text) => { refusesEval(text); throw new EvalError(`the policy of the page refuses ${what} (Content-Security-Policy)`); };
  native.noEval();
  define(W, 'eval', { value: { eval(x) { if (typeof x !== 'string') return x; return no('eval', x); } }.eval, writable: true, configurable: true });
  for (const f of [function () {}, function* () {}, async () => {}, async function* () {}]) {
    const p = Object.getPrototypeOf(f), C = p.constructor, { name } = C, F = { [name]: function (...a) { const b = a.length ? str(a.pop()) : ''; return no(name, `${/^Async/.test(name) ? 'async ' : ''}function${/Gen/.test(name) ? '*' : ''} anonymous(${a.map(str).join(',')}\n) {\n${b}\n}`); } }[name];
    define(F, 'prototype', { value: p, writable: false }); define(F, 'length', { value: 1, configurable: true }); define(p, 'constructor', { value: F, writable: name === 'Function', configurable: true });
    if (name === 'Function') define(W, 'Function', { value: F, writable: true, configurable: true });
  }
};

/** A policy that only reports hears of `Function` and its kin. `eval` itself cannot be watched: in its place another function would no longer see what is around it. */
let evalTold = false;
const tellEval = () => {
  if (evalTold || evalStopped || !policiesOf(document)?.some((p) => { const l = p.report ? listOf(p, 'script-src') : null; return l !== null && !says(l, "'unsafe-eval'"); })) return; evalTold = true;
  for (const f of [function () {}, function* () {}, async () => {}, async function* () {}]) {
    const p = Object.getPrototypeOf(f), C = p.constructor, { name } = C, F = { [name]: function (...a) { refusesEval(a.length ? str(a.at(-1)) : ''); return Reflect.construct(C, a, new.target === undefined || new.target === F ? C : new.target); } }[name];
    define(F, 'prototype', { value: p, writable: false }); define(F, 'length', { value: 1, configurable: true }); define(p, 'constructor', { value: F, writable: name === 'Function', configurable: true });
    if (name === 'Function') define(W, 'Function', { value: F, writable: true, configurable: true });
  }
};

/** The keeper says this of the place where a request was led to. Of the place itself nothing is told, only what was asked for. */
const BY_POLICY = /^the policy of the page/;
const ledAway = (kind, url, done) => (j, b) => { if (j.error !== undefined && BY_POLICY.test(j.error)) for (const p of policiesOf(document) ?? []) if (!p.report && listOf(p, kind) !== null) { broke(document, p, kind, url); break; } done(j, b); };
const bareUrl = (u) => /^(https?|wss?):/.test(u) ? native.urlSet(native.urlSet(u.replace(/#[^]*$/, ''), 'username', '')[0], 'password', '')[0] : /^about:/.test(u) ? 'about' : /^([a-z][a-z0-9+.-]*):/i.exec(u)?.[1] ?? u;
/** Tells the page that something was refused. */
const broke = (doc, p, kind, what, sample = '', e = null) => {
  const at = /((?:https?:\/\/|blob:|data:)[^\s]*?):(\d+):(\d+)$/m.exec(new Error().stack ?? ''), blocked = /^(inline|eval|wasm-eval)$/.test(what) ? what : bareUrl(what);
  log(p.report ? 'warn' : 'error', `the policy of the page ${p.report ? 'would refuse' : 'refuses'} ${what.slice(0, 200)} (${kind})`);
  const o = { bubbles: true, composed: true, documentURI: bareUrl(doc.o$url), referrer: doc.o$referrer ?? '', blockedURI: blocked, violatedDirective: kind, effectiveDirective: kind, originalPolicy: p.text, sourceFile: at ? bareUrl(at[1]) : '', lineNumber: at?.[2] ?? 0, columnNumber: at?.[3] ?? 0, sample: sample.slice(0, 40), disposition: p.report ? 'report' : 'enforce', statusCode: /^http/.test(doc.o$url) ? 200 : 0 };
  later(() => { fire(host ? W : e !== null && e.o$c && e.o$d === doc ? e : doc, 'securitypolicyviolation', o, SecurityPolicyViolationEvent); });
};
