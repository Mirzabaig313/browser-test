// ---- What stands for the document in the world of a worker, which has none. The parts that both worlds share name these things.

class Node {} class Element {} class HTMLElement {} class Document {} class DOMRectReadOnly {}
const XML = 'http://www.w3.org/XML/1998/namespace', none = Object.freeze([]);
const document = { o$url: '', o$view: true, o$html: true, o$set: 'utf-8', o$base() { return this.o$url; }, body: null, documentElement: null };
const rootOf = (n) => n, slotFor = () => null, doing = () => null, inside = () => '', xmlOf = () => '', parseDocument = () => null;
const formOf = () => null, entriesOf = () => [], isSubmit = () => false, is = () => false;
const join = (s, base) => native.join(s, base);
const mix = (C, ...from) => { for (const f of from) for (const k of Object.keys(f)) { const d = Object.getOwnPropertyDescriptor(f, k); d.enumerable = true; define(C.prototype, k, d); } };
const cameFrom = () => {}, liven = () => null, docOf = (n) => n.o$d;
