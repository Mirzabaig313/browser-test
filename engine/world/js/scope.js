// ---- The world of a worker: what its scripts find instead of a window

for (const k of ['UIEvent', 'Touch', 'TouchEvent', 'MouseEvent', 'PointerEvent', 'WheelEvent', 'DragEvent', 'KeyboardEvent', 'InputEvent', 'FocusEvent', 'CompositionEvent', 'HashChangeEvent', 'PopStateEvent', 'PageTransitionEvent', 'StorageEvent', 'SubmitEvent', 'FormDataEvent', 'ToggleEvent', 'ClipboardEvent', 'AnimationEvent', 'TransitionEvent', 'MediaQueryListEvent', 'BeforeUnloadEvent', 'PerformanceNavigationTiming', 'TouchEvent']) delete W[k];
delete XMLHttpRequest.prototype.responseXML; delete Performance.prototype.timing; delete Performance.prototype.navigation;
Performance.prototype.getEntries = function getEntries() { return marks.slice().sort((a, b) => a.o$b - b.o$b); };

class WorkerGlobalScope extends EventTarget { constructor() { illegal(); } }
class DedicatedWorkerGlobalScope extends WorkerGlobalScope { constructor() { illegal(); } }
class SharedWorkerGlobalScope extends WorkerGlobalScope { constructor() { illegal(); } }
class WorkerLocation { constructor() { illegal(); } get href() { return document.o$url; } get origin() { return native.url(document.o$url)?.[10] ?? 'null'; } toString() { return document.o$url; } }
['protocol', 'username', 'password', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'].forEach((k, i) => { if (k !== 'username' && k !== 'password') define(WorkerLocation.prototype, k, { get() { return native.url(document.o$url)?.[i + 1] ?? ''; }, enumerable: true, configurable: true }); });
let agentName = ''; const languages = Object.freeze(['en']);
class WorkerNavigator {
  constructor() { illegal(); }
  get userAgent() { return agentName; } get appCodeName() { return 'Mozilla'; } get appName() { return 'Netscape'; } get appVersion() { return agentName; } get product() { return 'Gecko'; } get platform() { return ''; } get language() { return 'en'; } get languages() { return languages; } get onLine() { return true; } get hardwareConcurrency() { return 1; }
}
const location = bare(WorkerLocation), navigator = bare(WorkerNavigator);
const readNow = (b) => { if (!(b instanceof Blob)) throw new TypeError('no Blob'); return b.o$b; };
class FileReaderSync {
  readAsArrayBuffer(b) { need(arguments, 1, 'readAsArrayBuffer'); return readNow(b).slice().buffer; } readAsBinaryString(b) { need(arguments, 1, 'readAsBinaryString'); return binary(readNow(b)); }
  readAsText(b, label = undefined) { need(arguments, 1, 'readAsText'); return native.decode(readNow(b), native.encoding(str(label ?? '')) || native.encoding(/charset=([^;]+)/.exec(b.type)?.[1] ?? '') || 'utf-8', false, false, 0, false); }
  readAsDataURL(b) { need(arguments, 1, 'readAsDataURL'); return `data:${readNow(b).byteLength || b.type ? b.type || 'application/octet-stream' : 'application/octet-stream'};base64,${toBase64(readNow(b))}`; }
}
for (const C of [WorkerGlobalScope, WorkerLocation, WorkerNavigator, FileReaderSync]) expose(C);

// ---- Scripts

const JS = new Set('application/ecmascript application/javascript application/x-ecmascript application/x-javascript text/ecmascript text/javascript text/javascript1.0 text/javascript1.1 text/javascript1.2 text/javascript1.3 text/javascript1.4 text/javascript1.5 text/jscript text/livescript text/x-ecmascript text/x-javascript'.split(' '));
const kindIn = (j) => lower((j.head ?? []).find((h) => lower(h[0]) === 'content-type')?.[1] ?? '').split(';')[0].trim();
const badAnswer = (j) => j.error ?? (j.status !== 0 && (j.status < 200 || j.status > 299) ? `the server answered ${j.status}` : null);
let isModule = false, credentials = 'same-origin';
/** Fetches scripts and runs them, one after the other, while the worker waits. */
const importScripts = function importScripts(...list) {
  if (isModule) throw new TypeError('a module takes in others with import');
  const all = list.map((u) => { const url = join(usv(u), document.o$base()); if (!url) fail('SyntaxError', `"${u}" is no address`); return url; });
  for (const url of all) {
    if (tally.policed && refuses(document, 'script-src-elem', url, { free: true })) fail('NetworkError', `the policy of the page refuses the script ${url.slice(0, 200)}`);
    const near = nearby(url, 'script'); let j = near, b = near?.body;
    if (!near) { const id = nextRequest(), [h, bytes] = native.ask(stringify({ do: 'fetch', id, url, method: 'GET', head: [], mode: 'script', credentials: 'include', redirect: 'follow', free: true }), id); j = parseJson(h); b = bytes; if (j.cookies !== undefined) host.cookies(j.cookies); }
    const why = badAnswer(j) ?? (!near && !JS.has(kindIn(j)) ? `this is no script but ${kindIn(j) || 'of no kind'}` : null);
    if (why !== null) { log('network', `${url.slice(0, 200)}: ${why}`); fail('NetworkError', `the script ${url.slice(0, 200)} could not be loaded`); }
    const text = b?.byteLength ? native.decode(new Uint8Array(b), 'utf-8', false, false, 0, false) : '', far = !near && native.url(j.url || url)?.[10] !== location.origin;
    // What a script of another website throws is not told.
    try { native.run(text, j.url || url, 1, j.url || url); } catch (e) { if (far) fail('NetworkError', 'a script of another website failed'); throw e; }
  }
};
owl.want = (url) => {
  if (coming.has(url)) return; coming.add(url); const from = asking?.from; const at = url.replace(KIND, '');
  if (/owl:css/.test(KIND.exec(url)?.[0])) { later(() => { coming.delete(url); native.deliver(url, null, '\x02a worker has no style sheets'); }); return; }
  const done = (j, b) => { coming.delete(url); const why = badAnswer(j); if (why !== null) { log('network', `${at}: ${why}`); lostModule(url, 2, `${at}: ${why}`); return; } askingFor(null, j.url || at, () => deliverModule(url, kindIn(j), b)); };
  if (tally.policed && refuses(document, 'script-src-elem', at, { free: true })) { later(() => { coming.delete(url); lostModule(url, 2, `${at}: ${REFUSED.error}`); }); return; }
  const near = nearby(at, 'script'); if (near) later(() => done(near, near.body)); else send({ url: at, mode: 'cors', credentials, for: 'script', free: true, from, head: acceptOf(url) }, null, done);
};

// ---- The global object. Its prototype cannot be changed, see `window.js`.

const scope = (all) => { for (const k of Object.keys(all)) define(W, k, { value: all[k], writable: true, enumerable: true, configurable: true }); };
owl.begin = (o) => {
  for (const [text, report] of o.rules ?? []) addRules(document, text, report, true);
  document.o$url = o.url; document.o$policy = o.policy; agentName = o.agent; isModule = o.module; credentials = o.credentials;
  const Mine = o.shared ? SharedWorkerGlobalScope : DedicatedWorkerGlobalScope; expose(Mine);
  for (const C of [Mine, WorkerGlobalScope, EventTarget]) define(C, Symbol.hasInstance, { value(x) { return x === W || Function.prototype[Symbol.hasInstance].call(this, x); } });
  define(W, 'constructor', { value: Mine, writable: true, configurable: true }); define(W, Symbol.toStringTag, { value: Mine.name, configurable: true }); define(W, 'o$e', { value: null, writable: true });
  for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) define(W, k, { value: EventTarget.prototype[k], writable: true, enumerable: true, configurable: true });
  handlers(W, ['error', 'languagechange', 'offline', 'online', 'rejectionhandled', 'unhandledrejection', ...(o.shared ? ['connect'] : ['message', 'messageerror'])]);
  scope({ self: W, name: o.name, origin: location.origin, isSecureContext: o.secure, crossOriginIsolated: false, performance, crypto, setTimeout, setInterval, clearTimeout, clearInterval, queueMicrotask, structuredClone, fetch, atob, btoa, importScripts, reportError(e) { need(arguments, 1, 'reportError'); report(e); }, close() { host.close(); } });
  if (!o.shared) scope({ postMessage(x, list) { need(arguments, 1, 'postMessage'); host.send(pack(x, givenIn(list), true)); } });
  for (const [k, v] of [['location', location], ['navigator', navigator]]) define(W, k, { get: () => v, enumerable: true, configurable: true });
  if (!o.module) { try { native.run(o.text, o.url, 1, o.url); } catch (e) { report(e); } host.ready(); return; }
  let p; try { p = native.module(o.text, `${o.url}#owl-script-${++lastModule}`, o.url); } catch (e) { p = Promise.reject(e); }
  then.call(p, () => host.ready(), (e) => { report(lostWhy(e)); host.ready(); });
};
owl.message = (m) => { deliver(W, m); };
owl.connect = (m) => { const p = unpack(m)[0]; fire(W, 'connect', { data: '', source: p, ports: Object.freeze([p]) }, MessageEvent); };
owl.rejected = (promise, reason) => { later(() => { if (dispatch(W, trust(new PromiseRejectionEvent('unhandledrejection', { promise, reason, cancelable: true })))) { let m; try { m = show(reason); } catch { m = 'something'; } log('uncaught', `in a worker a promise was refused: ${m}`); } }); };
