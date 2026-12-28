// ---- Time

class PerformanceEntry { constructor() { illegal(); } get name() { return this.o$n; } get entryType() { return this.o$t; } get startTime() { return this.o$b; } get duration() { return this.o$l; } toJSON() { return { name: this.name, entryType: this.entryType, startTime: this.startTime, duration: this.duration }; } }
class PerformanceMark extends PerformanceEntry { constructor(n, o) { need(arguments, 1, 'PerformanceMark'); const m = bare(PerformanceMark); Object.assign(m, { o$n: str(n), o$t: 'mark', o$b: o?.startTime ?? now(), o$l: 0, o$d: cloneOf(o?.detail ?? null, new Map()) }); return m; } get detail() { return this.o$d; } }
class PerformanceMeasure extends PerformanceEntry { get detail() { return this.o$d; } }
class PerformanceNavigationTiming extends PerformanceEntry { get type() { return 'navigate'; } get domContentLoadedEventEnd() { return moments.ready; } get domContentLoadedEventStart() { return moments.ready; } get domInteractive() { return moments.parsed; } get domComplete() { return moments.load; } get loadEventStart() { return moments.load; } get loadEventEnd() { return moments.load; } get responseStart() { return 0; } get responseEnd() { return 0; } get requestStart() { return 0; } get fetchStart() { return 0; } get domainLookupStart() { return 0; } get domainLookupEnd() { return 0; } get connectStart() { return 0; } get connectEnd() { return 0; } get redirectCount() { return 0; } get transferSize() { return 0; } get nextHopProtocol() { return ''; } }
const moments = { parsed: 0, ready: 0, load: 0 }, marks = [];
class Performance extends EventTarget {
  constructor() { illegal(); }
  now() { return now() - born; } get timeOrigin() { return origin0 + born; } get memory() { return undefined; }
  mark(n, o) { const m = new PerformanceMark(...arguments); if (marks.length < 10000) marks.push(m); return m; }
  measure(n, a, b) { need(arguments, 1, 'measure'); let o = {}; if (isObject(a)) o = a; else o = { start: a, end: b }; const when = (x, usual) => { if (x === undefined) return usual; if (typeof x === 'number') return x; const m = marks.findLast((e) => e.o$n === str(x) && e.o$t === 'mark'); if (m) return m.o$b; if (x in moments || x === 'navigationStart') return 0; return fail('SyntaxError', `there is no mark "${x}"`); }; let end = when(o.end, o.duration !== undefined && o.start !== undefined ? when(o.start, 0) + o.duration : now()); const start = o.start === undefined && o.duration !== undefined ? end - o.duration : when(o.start, 0); const m = bare(PerformanceMeasure); Object.assign(m, { o$n: str(n), o$t: 'measure', o$b: start, o$l: end - start, o$d: cloneOf(o.detail ?? null, new Map()) }); if (marks.length < 10000) marks.push(m); return m; }
  clearMarks(n) { for (let i = marks.length; i--;) if (marks[i].o$t === 'mark' && (n === undefined || marks[i].o$n === str(n))) marks.splice(i, 1); } clearMeasures(n) { for (let i = marks.length; i--;) if (marks[i].o$t === 'measure' && (n === undefined || marks[i].o$n === str(n))) marks.splice(i, 1); }
  getEntries() { const n = bare(PerformanceNavigationTiming); Object.assign(n, { o$n: document.o$url, o$t: 'navigation', o$b: 0, o$l: moments.load }); return [n, ...marks].sort((a, b) => a.o$b - b.o$b); } getEntriesByType(t) { t = str(t); return this.getEntries().filter((e) => e.o$t === t); } getEntriesByName(n, t) { return this.getEntries().filter((e) => e.o$n === str(n) && (t === undefined || e.o$t === t)); }
  clearResourceTimings() {} setResourceTimingBufferSize() {} toJSON() { return { timeOrigin: origin0 + born }; }
  get timing() { const t = (n) => Math.round(origin0 + n); return { navigationStart: t(0), fetchStart: t(0), domainLookupStart: t(0), domainLookupEnd: t(0), connectStart: t(0), connectEnd: t(0), requestStart: t(0), responseStart: t(0), responseEnd: t(0), domLoading: t(0), domInteractive: t(moments.parsed), domContentLoadedEventStart: t(moments.ready), domContentLoadedEventEnd: t(moments.ready), domComplete: t(moments.load), loadEventStart: t(moments.load), loadEventEnd: t(moments.load) }; }
  get navigation() { return { type: 0, redirectCount: 0 }; }
}
delete Performance.prototype.memory;
for (const C of [PerformanceEntry, PerformanceMark, PerformanceMeasure, PerformanceNavigationTiming, Performance]) expose(C);
const performance = bare(Performance); performance.o$e = null;
/** Nothing is measured for pages, and the empty list of kinds says so. */
expose(class PerformanceObserver { constructor(f) { callable(f, 'the argument'); } observe() {} disconnect() {} takeRecords() { return []; } static get supportedEntryTypes() { return none; } }, 'PerformanceObserver');

