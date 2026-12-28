// ---- Workers, as the page sees them: https://html.spec.whatwg.org/multipage/workers.html
//
// A worker is a world of its own (`scope.js`) on a thread of its own, see `crew.blood`. It shares nothing with the page. Letters go between
// them, and all of them come here: also those from one worker to another, and requests, because only the page speaks with the keeper.

const MOST_WORKERS = 16;
const crew = new Set(), sharedOnes = new Map(), byBox = new Map(), toStart = [];
/** Threads that are there. One that has to end needs a moment, and meanwhile no other one takes its place. */
let threads = 0;
/** Sends a letter to a worker, or keeps it until there is one. */
const letter = (o, head, body = '', bytes) => {
  if (o.over) return; if (!o.box) { o.before.push([head, body, bytes && kept_(bytes)]); return; }
  native.crewPost(o.box, `${stringify(head)}\n${body}`, bytes);
};
const kept_ = (b) => ArrayBuffer.isView(b) ? new Uint8Array(b).slice() : b;
/** `s`: url, name, module, credentials. `tell`: what the one who made it wants to hear, `message(head, body, bytes)` and `error(what, or null when it did not start)`. */
const startWorker = (s, tell) => {
  // The code of a `data:` address belongs to no website, also not to the one of the page.
  const o = { ...s, alone: s.alone || s.url.startsWith('data:'), tell, over: false, box: 0, before: [], ids: new Map(), kids: new Map(), urls: new Set(), hears: new Set() };
  const post = (head, body, bytes) => { for (const id of head.ports ?? []) leavesFor(id, null); letter(o, head, body, bytes); };
  o.face = { send: (m) => { if (!o.over) sendOver(post, { crew: 'message' }, m); }, pass: post, join: (end) => sendOver(post, { crew: 'connect' }, { data: [0], all: [['port', end]], ports: [0] }), end: () => endWorker(o) };
  if (crew.size >= MOST_WORKERS) { o.over = true; if (!host) say({ do: 'limit', kind: 'workers' }); log('warn', `a page has at most ${MOST_WORKERS} workers at a time, so ${s.url.slice(0, 200)} did not start`); later(() => tell.error(null)); return o.face; }
  crew.add(o); crewed = true;
  const done = (j, b) => {
    if (o.over) return; o.request = 0; const type = lower((j.head ?? []).find((h) => lower(h[0]) === 'content-type')?.[1] ?? '').split(';')[0].trim();
    const why = j.error ?? (j.status < 200 || j.status > 299 ? `the server answered ${j.status}` : (s.module || /^https?:/.test(s.url)) && !JS.has(type) ? `this is no script but ${type || 'of no kind'}` : null);
    if (why !== null) { log('network', `${s.url.slice(0, 200)}: ${why}`); endWorker(o); tell.error(null); return; }
    const text = b?.byteLength ? native.decode(new Uint8Array(b), 'utf-8', false, false, 0, false) : '';
    toStart.push([o, { crew: 'begin', alone: o.alone, home: native.url(document.o$url)?.[10], refused: /^https?:/.test(s.url) ? [] : [...refused], o: { rules: /^https?:/.test(s.url) ? rulesIn(j.head) : s.rules, url: j.url || s.url, name: s.name, module: s.module, shared: s.shared, credentials: s.credentials, policy: (j.head ?? []).filter((h) => lower(h[0]) === 'referrer-policy').map((h) => h[1]).join(','), agent: agentName, secure: W.isSecureContext } }, text]);
    launch();
  };
  const near = nearby(s.url, 'worker'); if (near) later(() => done({ url: s.url, ...near }, near.body)); else o.request = send({ url: s.url, mode: 'worker', credentials: s.credentials }, null, done);
  return o.face;
};
const launch = () => {
  while (toStart.length && threads < MOST_WORKERS) {
    const [o, head, text] = toStart.shift(); if (o.over) continue;
    try { o.box = native.crewStart(skew); } catch (e) { log('error', `a worker could not start: ${e.message}`); endWorker(o); o.tell.error(null); continue; }
    threads++; byBox.set(o.box, o); head.number = o.box; letter(o, head, text); for (const l of o.before.splice(0)) letter(o, ...l);
  }
};
/** A letter from a worker. */
owl.mail = (box, text, bytes) => {
  const i = text.indexOf('\n'), j = parseJson(i < 0 ? text : text.slice(0, i)), body = i < 0 ? '' : text.slice(i + 1), o = byBox.get(box);
  if (j.crew === 'gone') {
    native.crewFree(box); byBox.delete(box); threads--; o.box = 0; launch(); if (o.over) return;
    const what = j.why === 'long' ? `a worker was ended because its scripts ran too long: ${o.url.slice(0, 200)}` : j.why === 'memory' ? `a worker was ended because the page took more memory than it may: ${o.url.slice(0, 200)}` : `a worker could not go on: ${j.why.slice(0, 500)}`;
    if (j.why === 'long' || j.why === 'memory') say({ do: 'limit', kind: j.why === 'long' ? 'time' : 'memory', worker: true });
    faults.push(what); log('warn', what); endWorker(o); o.tell.error({ message: what, filename: o.url, lineno: 0, colno: 0 }); return;
  }
  if (o.over) { for (const id of j.ports ?? []) ports_.delete(id); return; }
  if (j.do) ask_(o, j, bytes); else hub(o, j, body, bytes);
};
/** What a worker wants from the network. It gets a number among those of the page, so that all limits and all waiting count for all together. */
const ask_ = (o, j, bytes) => {
  const mine = j.id, give = (j, b) => { const { cookies, ...rest } = j; letter(o, { ...rest, do: 'got', id: mine }, '', b); };
  if (j.do === 'blob') { const b = o.alone && !o.urls.has(j.url) ? undefined : blobs.get(j.url); give(b ? { type: b.type } : {}, b?.o$b); return; }
  // It wants to draw: the page and its workers share one process for the graphics card.
  if (j.do === 'needs3d') { give({ card: !!owl.line && (kin ? kin.startCard : startCard)() }); return; }
  if (j.do === 'fetch' || j.do === 'socket') {
    const id = nextRequest(); o.ids.set(mine, id);
    running.set(id, { begun: native.now(), url: j.url, brief: j.mode === 'no-cors', got: 0, done: (a, b) => { if (!a.more) o.ids.delete(mine); give(a, b); } }); say({ ...j, id }, bytes?.byteLength ? bytes : undefined); return;
  }
  const id = o.ids.get(mine); if (id === undefined) return; if (j.do === 'stop') { o.ids.delete(mine); letGo(id); } else say({ ...j, id }, bytes?.byteLength ? bytes : undefined);
};
/** Everything else. `o`: who wrote it, `null`: the page itself. */
const hub = (o, j, body, bytes) => {
  if (j.crew !== 'back' && j.crew !== 'port') for (const id of j.ports ?? []) leavesFor(id, o);
  switch (j.crew) {
    case 'message': o.tell.message(j, body, bytes); return;
    case 'fault': o.tell.error(j.what); return;
    case 'log': log(j.level, j.text); return;
    case 'close': endWorker(o); return;
    case 'blob': o.urls.add(j.url); blobs.set(j.url, new Blob([new Uint8Array(bytes)], { type: j.type })); return;
    case 'noblob': if (!o.alone || o.urls.has(j.url)) blobs.delete(j.url); o.urls.delete(j.url); return;
    case 'start': {
      const { n, s } = j, tell = { message: (h, b, x) => { for (const id of h.ports ?? []) leavesFor(id, null); letter(o, { crew: 'fromkid', n, ports: h.ports }, b, x); }, error: (what) => letter(o, { crew: 'badkid', n, what }) };
      if (o.alone && !s.url.startsWith('data:') && !o.urls.has(s.url)) { tell.error(null); return; } o.kids.set(n, startWorker({ ...s, alone: o.alone }, tell)); return;
    }
    case 'tokid': o.kids.get(j.n)?.pass({ crew: 'message', ports: j.ports }, body, bytes); return;
    case 'endkid': o.kids.get(j.n)?.end(); o.kids.delete(j.n); return;
    // Channels with a name. A worker that belongs to no website has them for itself.
    case 'listen': if (j.on) o.hears.add(j.name); else o.hears.delete(j.name); return;
    case 'channel': if (o?.alone) return; for (const x of crew) if (x !== o && !x.alone && x.hears.has(j.name)) letter(x, j, body, bytes); if (o) hearChannel(j.name, unwire(body, bytes)); return;
    // Ends of ports: which world has which.
    case 'open': case 'have': { const p = portAt(j.id); p.at = o; portGoesOn(j.id, p); return; }
    case 'shut': ports_.delete(j.id); return;
    case 'swept': { const p = ports_.get(j.id); if (p) { p.holds = false; portGoesOn(j.id, p); } return; }
    case 'port': case 'back': { const p = ports_.get(j.id); for (const id of j.ports ?? []) if (p) leavesFor(id, o); else ports_.delete(id); if (!p) return; p[j.crew].push([j, body, bytes && kept_(bytes)]); portGoesOn(j.id, p); }
  }
};
/** Each end that is not in the world of its other end: `at`, where it is, or undefined on its way. `holds`: letters that went to where it was may still come `back`. */
const ports_ = new Map(), portAt = (id) => { let p = ports_.get(id); if (!p) ports_.set(id, p = { at: undefined, holds: false, port: [], back: [] }); return p; };
const leavesFor = (id, from) => { const p = portAt(id); p.at = undefined; p.holds = !!from && !from.over; if (p.holds) letter(from, { crew: 'sweep', id }); };
const portGoesOn = (id, p) => { if (p.at === undefined || p.holds) return; for (const [j, body, bytes] of [...p.back.splice(0), ...p.port.splice(0)]) { const h = { crew: 'port', id, ports: j.ports }; if (p.at) letter(p.at, h, body, bytes); else hearPort(h, body, bytes); } };

const endWorker = (o) => {
  if (o.over) return; o.over = true; crew.delete(o); if (o.key) sharedOnes.delete(o.key); o.before.length = 0; if (o.box) native.crewStop(o.box); if (o.request) letGo(o.request);
  for (const id of o.ids.values()) { const r = running.get(id); if (/^wss?:/.test(r?.url ?? '')) { running.delete(id); say({ do: 'hang', id, end: true }); } else letGo(id); }
  for (const f of o.kids.values()) f.end(); for (const u of o.urls) blobs.delete(u);
  for (const [id, p] of ports_) if (p.at === o) ports_.delete(id);
};
/** One for each address and name: the page process has one page, so nobody else could share it. */
const joinShared = (s, tell, end) => {
  const key = `${s.url}\n${s.name}`; let o = sharedOnes.get(key);
  if (o && (o.module !== s.module || o.credentials !== s.credentials)) { later(() => tell.error(null)); return; }
  if (!o) { const all = []; const face = startWorker({ ...s, key }, { message() {}, error: (what) => { for (const t of all) t.error(what); } }); o = { face, all, module: s.module, credentials: s.credentials }; if ([...crew].some((x) => x.key === key)) sharedOnes.set(key, o); }
  o.all.push(tell); o.face.join(end);
};
