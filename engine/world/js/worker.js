// ---- `Worker` and `SharedWorker`, in the page and in workers

const askForWorker = host ? host.start : kin ? kin.startWorker : startWorker;
const workerFrom = (url, o, what) => {
  const u = join(usv(url), document.o$base()); if (!u) fail('SyntaxError', `"${url}" is no address`); const options = typeof o === 'string' ? { name: o } : o ?? {}; if (!isObject(options)) throw new TypeError('the options are no object');
  const type = str(options.type ?? 'classic'), credentials = str(options.credentials ?? 'same-origin'); if (type !== 'classic' && type !== 'module') throw new TypeError(`"${type}" is no type of a ${what}`); if (!['omit', 'same-origin', 'include'].includes(credentials)) throw new TypeError(`"${credentials}" is no kind of credentials`);
  return { rules: toldRules(document), url: u, name: options.name === undefined ? '' : str(options.name), module: type === 'module', credentials: type === 'module' ? credentials : 'same-origin' };
};
/** Tells an error of a worker to its object, and when nobody takes care of it, to the whole world. */
const workerFailed = (on, what) => {
  if (what === null) { fire(on, 'error', { cancelable: true }); return; }
  for (const x of [on, G]) { const e = trust(new ErrorEvent('error', { ...what, error: null, cancelable: true })); if (!dispatch(x, e)) return; }
  if (host) host.fault(what); else log('uncaught', `${what.message} (${what.filename}:${what.lineno})`);
};
const NO_WORKER = { send() {}, end() {} };
class Worker extends EventTarget {
  constructor(url, o) {
    need(arguments, 1, 'Worker'); const s = workerFrom(url, o, 'Worker'); super();
    if (tally.policed && refuses(document, 'worker-src', s.url, { free: true })) { this.o$w = NO_WORKER; later(() => workerFailed(this, null)); return; }
    this.o$w = askForWorker(s, { message: host ? (m) => deliver(this, m) : (j, body, bytes) => later(() => deliver(this, unwire(body, bytes))), error: (what) => later(() => workerFailed(this, what)) });
  }
  postMessage(x, o) { need(arguments, 1, 'postMessage'); this.o$w.send(pack(x, givenIn(o), true)); }
  terminate() { this.o$w.end(); }
}
handlers(Worker.prototype, ['error', 'message', 'messageerror']); expose(Worker);
if (!host) {
  class SharedWorker extends EventTarget {
    constructor(url, o) { need(arguments, 1, 'SharedWorker'); const s = workerFrom(url, o, 'SharedWorker'), [a, b] = twoEnds(); super(); this.o$port = takePort(a); if (tally.policed && refuses(document, 'worker-src', s.url, { free: true })) { later(() => workerFailed(this, null)); return; } (kin ? kin.joinShared : joinShared)({ ...s, shared: true }, { message() {}, error: (what) => later(() => { if (what === null) fire(this, 'error', { cancelable: true }); }) }, b); }
    get port() { return this.o$port; }
  }
  handlers(SharedWorker.prototype, ['error']); expose(SharedWorker);
}
