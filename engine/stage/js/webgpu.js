
// ---- WebGPU: objects as the standard has them, over numbers. Commands become words in one list, which Rust reads at finish().
/** `v` is always the number of the device. A wrong word in a description is a TypeError, as the standard says. */
const send = (v, kind, j) => { try { return gpu.make(v, kind, JSON.stringify(j)); } catch (e) { throw new TypeError(e.message); } };
/** A mistake that only the script sees, for the page's error scope. Gives the number of something that is not there. */
const mistake = (v, text) => send(v, 'fault', { text });
/** The number of a thing for the device `v`: of another device it is none. Rust says so then. */
const NONE = 0xfffffff0, idFor = (v, x) => x._v === v ? x._id : NONE;
/** Remembers the number of a thing, and an object that tells Rust when nobody uses the thing any more. */
class Thing {
  constructor(key, v, id, label) { ours(key); keep(this, '_v', v); keep(this, '_id', id); keep(this, '_hold', gpu.watch(v, id)); if (label) keep(this, '_label', String(label)); }
}
labelled(Thing);
class GPUSupportedLimits { constructor(key, all) { ours(key); for (const k of Object.keys(all)) if (!(k in GPUSupportedLimits.prototype)) tells(GPUSupportedLimits, k); tell(this, all); } }
class GPUSupportedFeatures extends Set {}
class GPUAdapterInfo { constructor(key, j) { ours(key); tell(this, j); } }
tells(GPUAdapterInfo, 'vendor', 'architecture', 'device', 'description', 'subgroupMinSize', 'subgroupMaxSize', 'isFallbackAdapter');
class GPUError { constructor(message) { tell(this, { message: String(message) }); } }
tells(GPUError, 'message');
class GPUValidationError extends GPUError {}
class GPUOutOfMemoryError extends GPUError {}
class GPUInternalError extends GPUError {}
class GPUPipelineError extends DOMException { constructor(m, o) { super(m, 'GPUPipelineError'); tell(this, { reason: o?.reason }); } }
tells(GPUPipelineError, 'reason');
class GPUUncapturedErrorEvent extends Event { constructor(t, o) { super(t, o); tell(this, { error: o.error }); } }
tells(GPUUncapturedErrorEvent, 'error');
class GPUExternalTexture {}
class GPUCompilationMessage {}
tells(GPUCompilationMessage, 'message', 'type', 'lineNum', 'linePos', 'offset', 'length');
class GPUCompilationInfo { constructor(list) { tell(this, { messages: Object.freeze(list.map((m) => tell(new GPUCompilationMessage(), m))) }); } }
tells(GPUCompilationInfo, 'messages');
class GPUDeviceLostInfo { constructor(reason, message) { tell(this, { reason, message }); } }
tells(GPUDeviceLostInfo, 'reason', 'message');
const Kinds = { GPUValidationError, GPUOutOfMemoryError, GPUInternalError };

class GPUBuffer extends Thing {
  constructor(key, v, id, size, usage, mapped, label) { super(key, v, id, label); keep(this, '_size', size); keep(this, '_usage', usage); keep(this, '_state', mapped ? 'mapped' : 'unmapped'); keep(this, '_parts', mapped ? [] : null); keep(this, '_write', mapped); keep(this, '_new', mapped); keep(this, '_from', 0); keep(this, '_until', size); keep(this, '_turn', null); }
  get size() { return this._size; } get usage() { return this._usage; } get mapState() { return this._state; }
  mapAsync(mode, offset = 0, size = Math.max(0, this.size - offset)) {
    if (this.mapState !== 'unmapped') { if (this.mapState === 'mapped') mistake(this._v, 'the buffer is mapped already'); return Promise.reject(new DOMException('the buffer is mapped already, or will be', 'OperationError')); }
    this._state = 'pending'; const turn = this._turn = {};
    return token((t) => gpu.map(flush(this._v), this._id, mode, offset, size, t)).then(() => {
      if (this._turn !== turn) throw new DOMException('the mapping was given up', 'AbortError');
      this._state = 'mapped'; this._parts = []; this._write = mode === 2; this._new = false; this._from = offset; this._until = offset + size;
    }, (e) => { if (this._turn === turn) { this._state = 'unmapped'; gpu.unmap(flush(this._v), this._id, 1); } throw e; });
  }
  /** One copy each way: a script never holds memory that the graphics card uses. */
  getMappedRange(offset = 0, size = Math.max(0, this.size - offset)) {
    const no = (m) => { throw new DOMException(m, 'OperationError'); }, p = this._parts, end = offset + size;
    if (!p) no('the buffer is not mapped');
    if (offset % 8 || size % 4 || offset < this._from || end > this._until) no(`${size} bytes from ${offset} on are not mapped`);
    for (let i = 0; i < p.length; i += 2) { const a = p[i], b = a + p[i + 1].o$size; if (a === b || offset === end ? offset > a && offset < b || a > offset && a < end : offset < b && a < end) no('a part of this was given already'); }
    const b = this._new || !size ? new ArrayBuffer(size) : gpu.readMap(this._v, this._id, offset, size);
    Object.defineProperty(b, 'o$size', { value: size }); p.push(offset, b);
    return b;
  }
  unmap() {
    if (this.mapState === 'pending') { gpu.unmap(flush(this._v), this._id, 0); this._state = 'unmapped'; this._turn = null; }
    if (!this._parts) return;
    if (this._write) for (let i = 0; i < this._parts.length; i += 2) if (this._parts[i + 1].byteLength) gpu.fillMap(flush(this._v), this._id, this._parts[i], this._parts[i + 1]);
    for (let i = 1; i < this._parts.length; i += 2) if (!this._parts[i].detached) this._parts[i].transfer(0);
    this._parts = null; this._state = 'unmapped';
    gpu.unmap(flush(this._v), this._id, 0);
  }
  destroy() { this.unmap(); gpu.destroy(flush(this._v), this._id); }
}
class GPUTextureView extends Thing {}
class GPUTexture extends Thing {
  constructor(key, v, id, d) {
    super(key, v, id, d.label);
    const s = d.size, [width, height, depthOrArrayLayers] = Symbol.iterator in Object(s) ? [s[0], s[1] ?? 1, s[2] ?? 1] : [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1];
    keep(this, '_views', null); keep(this, '_is', { width, height, depthOrArrayLayers, format: d.format, usage: d.usage, mipLevelCount: d.mipLevelCount ?? 1, sampleCount: d.sampleCount ?? 1, dimension: d.dimension ?? '2d' });
  }
  get width() { return this._is.width; } get height() { return this._is.height; } get depthOrArrayLayers() { return this._is.depthOrArrayLayers; } get format() { return this._is.format; } get usage() { return this._is.usage; }
  get mipLevelCount() { return this._is.mipLevelCount; } get sampleCount() { return this._is.sampleCount; } get dimension() { return this._is.dimension; }
  /** Only for older cards, which are not here. */
  get textureBindingViewDimension() { return undefined; }
  /** Pages make the same views again for each picture. A view never changes, so they share one: making it would wait for the other thread. One with an error is not shared: the page must hear of it each time. */
  createView(d = {}) {
    const { label = '', ...rest } = d, key = JSON.stringify(rest), known = (this._views ??= new Map()).get(key);
    if (known) { const v = Object.create(GPUTextureView.prototype); keep(v, '_v', this._v); keep(v, '_id', known._id); keep(v, '_hold', known._hold); if (label) v.label = label; return v; }
    const v = new GPUTextureView(Ours, this._v, send(this._v, 'view', { ...rest, texture: this._id }), label);
    if (this._views.size < 64 && gpu.viewRight(this._v, v._id)) this._views.set(key, { _id: v._id, _hold: v._hold });
    return v;
  }
  destroy() { gpu.destroy(flush(this._v), this._id); }
}
class GPUSampler extends Thing {}
class GPUBindGroupLayout extends Thing {}
class GPUBindGroup extends Thing {}
class GPUPipelineLayout extends Thing {}
class GPUQuerySet extends Thing { constructor(key, v, id, d) { super(key, v, id, d.label); tell(this, { type: d.type, count: d.count }); } destroy() { gpu.destroy(flush(this._v), this._id); } }
tells(GPUQuerySet, 'type', 'count');
class GPURenderBundle extends Thing {}
/** Not watched: submit() frees it. The script gives the number, so that finish() need not wait for an answer. */
let commands = 0;
class GPUCommandBuffer { constructor(key, id, label) { ours(key); keep(this, '_id', id); if (label) this.label = label; } }
class GPUShaderModule extends Thing {
  constructor(key, v, id, d) { super(key, v, id, d.label); keep(this, '_code', d.code); keep(this, '_deep', null); }
  /** Whether it may write a depth. */
  get _writes() { return this._deep ??= this._code.includes('frag_depth'); }
  async getCompilationInfo() { return new GPUCompilationInfo(JSON.parse(gpu.shaderMessages(this._v, this._id))); } }
/** Whether the document calls `onuncapturederror` and such itself when an event is sent. */
const OwnHandlers = (() => { const t = new EventTarget(); let yes = false; t.onx = () => { yes = true; }; t.dispatchEvent(new Event('x')); return yes; })();
class Pipeline extends Thing { getBindGroupLayout(index) { return new GPUBindGroupLayout(Ours, this._v, send(this._v, 'layoutOf', { pipeline: this._id, index })); } }
class GPURenderPipeline extends Pipeline {}
class GPUComputePipeline extends Pipeline {}

const Rest = 0xffffffff;
const colorOf = (c) => !c ? [0, 0, 0, 0] : Symbol.iterator in Object(c) ? [...c] : [c.r, c.g, c.b, c.a];
/** Groups for debuggers are not kept, but they have to be in pairs. `_bad`: the first mistake, which `finish` tells. */
const Groups = {
  pushDebugGroup() { this._groups = (this._groups ?? 0) + 1; },
  popDebugGroup() { if (!this._groups) this._l.bad ??= 'a debug group ends that did not begin'; else this._groups--; },
  insertDebugMarker() {},
};
const withGroups = (...all) => { for (const c of all) for (const k of Object.keys(Groups)) Object.defineProperty(c.prototype, k, { value: Groups[k], writable: true, enumerable: true, configurable: true }); };
/** The end of a pass or an encoder. */
const paired = (x) => { if (x._groups) x._l.bad ??= 'a debug group does not end'; };
const endPass = (p) => { if (p._ended) { mistake(p._l.v, 'the pass has ended already'); return; } p._ended = true; paired(p); p._l.open = false; p._l.add(25); };
const viewOf = (v) => v instanceof GPUTexture ? v.createView() : v;
class Drawing {
  constructor(key, list, d) { ours(key); keep(this, '_l', list); keep(this, '_groups', 0); keep(this, '_ended', false); if (d?.label) this.label = d.label; }
  setPipeline(p) { const l = this._l; l.room(2); const u = l.u; u[l.n++] = 10; u[l.n++] = p._v === l.v ? p._id : NONE; }
  setBindGroup(i, g, offsets, start, length) {
    const l = this._l, k = offsets ? length ?? offsets.length : 0; l.room(4 + k);
    const u = l.u; u[l.n++] = 11; u[l.n++] = i; u[l.n++] = !g ? 0 : g._v === l.v ? g._id : NONE; u[l.n++] = k;
    for (let j = 0; j < k; j++) u[l.n++] = offsets[(start ?? 0) + j];
  }
  setVertexBuffer(slot, b, offset = 0, size = Rest) { const l = this._l; l.room(5); const u = l.u; u[l.n++] = 12; u[l.n++] = slot; u[l.n++] = !b ? 0 : b._v === l.v ? b._id : NONE; u[l.n++] = offset; u[l.n++] = size; }
  setIndexBuffer(b, format, offset = 0, size = Rest) { const l = this._l; l.room(5); const u = l.u; u[l.n++] = 13; u[l.n++] = b._v === l.v ? b._id : NONE; u[l.n++] = format === 'uint32' ? 1 : 0; u[l.n++] = offset; u[l.n++] = size; }
  draw(n, m = 1, a = 0, b = 0) { const l = this._l; l.room(5); const u = l.u; u[l.n++] = 14; u[l.n++] = n; u[l.n++] = m; u[l.n++] = a; u[l.n++] = b; }
  drawIndexed(n, m = 1, a = 0, base = 0, b = 0) { const l = this._l; l.room(6); const u = l.u; u[l.n++] = 15; u[l.n++] = n; u[l.n++] = m; u[l.n++] = a; u[l.n++] = base; u[l.n++] = b; }
  drawIndirect(b, o) { this._l.add(16, idFor(this._l.v, b), o); }
  drawIndexedIndirect(b, o) { this._l.add(17, idFor(this._l.v, b), o); }
}
class GPURenderPassEncoder extends Drawing {
  setViewport(...a) { this._l.add(18); this._l.floats(...a); }
  setScissorRect(...a) { this._l.add(19, ...a); }
  setBlendConstant(c) { this._l.add(20); this._l.floats(...colorOf(c)); }
  setStencilReference(x) { this._l.add(21, x); }
  executeBundles(list) { this._l.add(22, list.length, ...Array.from(list, (b) => b._id)); }
  beginOcclusionQuery(i) { this._l.add(23, i); }
  endOcclusionQuery() { this._l.add(24); }
  end() { endPass(this); }
}
class GPUComputePassEncoder {
  constructor(key, list, d) { ours(key); keep(this, '_l', list); keep(this, '_groups', 0); keep(this, '_ended', false); if (d?.label) this.label = d.label; }
  setPipeline(p) { this._l.add(10, idFor(this._l.v, p)); }
  dispatchWorkgroups(x, y = 1, z = 1) { this._l.add(30, x, y, z); }
  dispatchWorkgroupsIndirect(b, o) { this._l.add(31, idFor(this._l.v, b), o); }
  end() { endPass(this); }
}
GPUComputePassEncoder.prototype.setBindGroup = Drawing.prototype.setBindGroup;
class GPURenderBundleEncoder extends Drawing {
  constructor(key, v, d) { super(key, new List(), d); this._l.v = v; keep(this, '_v', v); keep(this, '_d', JSON.stringify(d)); /* three.js uses the same description again for the next one */ }
  finish(o = {}) { const l = this._l; if (!l.u) return new GPURenderBundle(Ours, this._v, mistake(this._v, 'this encoder has finished already'), o.label); paired(this); const b = new GPURenderBundle(Ours, this._v, l.bad ? mistake(this._v, l.bad) : gpu.bundle(this._v, this._d, l.u, l.n), o.label); l.end(); return b; }
}
const times = (l, t) => { const i = (x) => x === undefined ? 0 : x + 1; l.add(t ? t.querySet._id : 0, i(t?.beginningOfPassWriteIndex), i(t?.endOfPassWriteIndex)); };
const sizeOf = (s) => Symbol.iterator in Object(s) ? [s[0], s[1] ?? 1, s[2] ?? 1] : [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1];
const place = (p) => { const o = p.origin ?? [0, 0, 0]; const at = Symbol.iterator in Object(o) ? [o[0] ?? 0, o[1] ?? 0, o[2] ?? 0] : [o.x ?? 0, o.y ?? 0, o.z ?? 0]; return [p.texture._id, p.mipLevel ?? 0, ...at, p.aspect === 'depth-only' ? 1 : p.aspect === 'stencil-only' ? 2 : 0]; };
const layoutOf = (b) => [b.buffer._id, b.offset ?? 0, b.bytesPerRow ?? Rest, b.rowsPerImage ?? Rest];
class GPUCommandEncoder {
  constructor(key, v, d) { ours(key); keep(this, '_v', v); keep(this, '_l', new List()); keep(this, '_groups', 0); this._l.v = v; if (d?.label) this.label = d.label; }
  /** A pass begins. Until it ends, only it gives commands. */
  _pass() { const l = this._l; if (l.open) l.bad ??= 'a pass begins while another one is open'; l.open = true; return l; }
  /** One command outside of passes. */
  _add(...a) { const l = this._l; if (l.open) l.bad ??= 'a command of the encoder while a pass is open'; else l.add(...a); }
  beginRenderPass(d) {
    const l = this._pass(), colors = [...d.colorAttachments];
    l.add(1, colors.length);
    for (const c of colors) {
      if (!c) { l.add(0, 0, 0, 0, 0, 0, 0, 0, 0); continue; }
      l.add(viewOf(c.view)._id, c.resolveTarget ? viewOf(c.resolveTarget)._id : 0, c.depthSlice === undefined ? 0 : c.depthSlice + 1, c.loadOp === 'load' ? 1 : 0, c.storeOp === 'store' ? 1 : 0);
      l.floats(...colorOf(c.clearValue));
    }
    const s = d.depthStencilAttachment;
    if (s) {
      const op = (x) => x === 'load' ? 1 : x === 'clear' ? 2 : 0;
      l.add(viewOf(s.view)._id, op(s.depthLoadOp), s.depthStoreOp === 'store' ? 1 : 0); l.floats(s.depthClearValue ?? 0); l.add(op(s.stencilLoadOp), s.stencilStoreOp === 'store' ? 1 : 0, s.stencilClearValue ?? 0);
    } else l.add(0, 0, 0, 0, 0, 0, 0);
    l.add(d.occlusionQuerySet?._id ?? 0); times(l, d.timestampWrites);
    return new GPURenderPassEncoder(Ours, l, d);
  }
  beginComputePass(d = {}) { this._pass().add(2); times(this._l, d.timestampWrites); return new GPUComputePassEncoder(Ours, this._l, d); }
  copyBufferToBuffer(a, ao, b, bo, n) { if (typeof ao === 'object') [ao, b, bo, n] = [0, ao, 0, b]; this._add(40, a._id, ao, b._id, bo, n ?? Rest); }
  copyBufferToTexture(b, t, s) { this._add(41, ...layoutOf(b), ...place(t), ...sizeOf(s)); }
  copyTextureToBuffer(t, b, s) { this._add(42, ...layoutOf(b), ...place(t), ...sizeOf(s)); }
  copyTextureToTexture(a, b, s) { this._add(43, ...place(a), ...place(b), ...sizeOf(s)); }
  clearBuffer(b, o = 0, n = Rest) { this._add(44, b._id, o, n); }
  resolveQuerySet(q, first, count, b, o) { this._add(45, q._id, first, count, b._id, o); }
  finish(o = {}) {
    const id = ++commands, l = this._l; if (!l.u) { mistake(this._v, 'this encoder has finished already'); return new GPUCommandBuffer(Ours, id, o.label); }
    paired(this); if (l.open) l.bad ??= 'a pass is still open'; if (l.bad) mistake(this._v, l.bad); else gpu.encode(this._v, l.u, l.n, id); l.end(); return new GPUCommandBuffer(Ours, id, o.label); }
}
withGroups(Drawing, GPUComputePassEncoder, GPUCommandEncoder); labelled(Drawing, GPUComputePassEncoder, GPUCommandEncoder, GPUCommandBuffer);
/** Small writes wait in one list for each device: one call for each of 15,000 in a picture costs more than the writes. `flush` goes before everything that could notice. */
const writes = [], full = 1 << 14;
const flush = (v) => { const l = writes[v]; if (l?.n) { const n = l.n; l.n = 0; gpu.writes(v, l.u, n); } return v; };
/** One question for each write, not two and a call: without the JIT that was a third of the time of a small one. `top`: up to there it fits. */
const makeRoom = (l, v, k) => { if (l.n + k > full) flush(v); l.room(k); l.top = Math.min(full, l.u.length); };
stage.flush = () => { for (let v = 0; v < writes.length; v++) flush(v); };
class GPUQueue {
  constructor(key, v) { ours(key); keep(this, '_v', v); const l = writes[v] = new List(); l.top = 0; keep(this, '_l', l); }
  // A command buffer frees itself when it is sent, so its number must not be freed again.
  submit(list) { gpu.submit(flush(this._v), ...Array.from(list, (b) => b._id)); }
  onSubmittedWorkDone() { return token((t) => gpu.workDone(flush(this._v), t)); }
  writeBuffer(b, offset, data, from = 0, size) {
    if (b._v !== this._v) return void mistake(this._v, 'this buffer belongs to another device');
    const k = ArrayBuffer.isView(data) ? data.BYTES_PER_ELEMENT ?? 1 : 1, all = data.byteLength; from = +from; offset = +offset; size = size === undefined ? all / k - from : +size;
    if ((from + size) * k > all || from < 0 || size < 0 || size * k % 4) fail('OperationError', 'these bytes are not there, or their number is not a multiple of 4');
    // A number that is not a number may lose bits on its way through a script: such data goes as bytes, like all that is long or of another kind.
    const n = size * k / 4, f = data instanceof Float32Array;
    if (n <= 64 && k === 4 && offset % 4 === 0 && offset <= Rest && (f || data instanceof Uint32Array)) {
      const l = this._l; if (l.n + 3 + n > l.top) makeRoom(l, this._v, 3 + n);
      const u = l.u, to = f ? l.f : u; let at = l.n; u[at++] = b._id; u[at++] = offset; u[at++] = n; let right = true;
      for (let i = 0; i < n; i++) { const x = data[from + i]; if (x !== x) right = false; to[at++] = x; }
      if (right) { l.n = at; return; }
    }
    gpu.writeBuffer(flush(this._v), b._id, offset, data, from * k, size * k);
  }
  writeTexture(d, data, layout, size) { if (d.texture._v !== this._v) return void mistake(this._v, 'this texture belongs to another device'); gpu.writeTexture(flush(this._v), JSON.stringify({ destination: { ...d, texture: idFor(this._v, d.texture) }, layout, size }), data); }
  copyExternalImageToTexture(s, d, size) {
    const p = sourceOf(s.source, true) ?? fail('InvalidStateError', 'the picture is not loaded');
    if (!p.clean) fail('SecurityError', 'the picture is from another site');
    if (d.texture._v !== this._v) return void mistake(this._v, 'this texture belongs to another device');
    if (p.own) p.hold.brief = true;
    gpu.copyImage(flush(this._v), p.hold, JSON.stringify({ source: { origin: s.origin, flipY: !!s.flipY }, destination: { texture: idFor(this._v, d.texture), mipLevel: d.mipLevel, origin: d.origin, premultipliedAlpha: !!d.premultipliedAlpha, colorSpace: d.colorSpace }, size }));
  }
}
/**
 * naga does not work out `mix` and `smoothstep` of plain numbers and refuses the shader (generated shaders have such lines), so it is done here. The result stands on
 * the same line, so that the lines of messages stay right. A shader with a function of its own of that name stays as it is.
 */
const number = String.raw`\s*(-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*`, plain = new RegExp(String.raw`\b(mix|smoothstep)\(${number},${number},${number}\)`, 'g');
const worked = (code) => /\bfn\s+(mix|smoothstep)\b/.test(code) ? code : code.replace(plain, (all, what, a, b, c) => {
  a = +a; b = +b; c = +c;
  if (what === 'smoothstep') { if (a === b) return all; const t = Math.min(Math.max((c - a) / (b - a), 0), 1); return `(${(t * t * (3 - 2 * t)).toExponential()})`; }
  return `(${(a * (1 - c) + b * c).toExponential()})`;
});
/** Formats that a device has only with a feature: the standard wants a TypeError for them, not an error of a scope. */
const formatNeeds = (f) => f === 'depth32float-stencil8' ? f : /^bc\d/.test(f) ? 'texture-compression-bc' : /^e(tc2|ac)-/.test(f) ? 'texture-compression-etc2' : /^astc-/.test(f) ? 'texture-compression-astc' : /^r(g|gba)?16[us]norm$/.test(f) ? 'texture-formats-tier1' : null;
const formatsFor = (d, ...list) => { for (const f of list) { const n = f && formatNeeds(f); if (n && !d.features.has(n)) throw new TypeError(`${f} needs the feature ${n}`); } };
const devices = new Map();
class GPUDevice extends EventTarget {
  constructor(key, v, features, limits, info) {
    ours(key); super(); keep(this, '_v', v); keep(this, '_heard', null); let lose; const lost = new Promise((r) => { lose = r; }); keep(this, '_lose', lose);
    tell(this, { features: new GPUSupportedFeatures(features), limits: new GPUSupportedLimits(Ours, limits), adapterInfo: info, queue: new GPUQueue(Ours, v), lost }); devices.set(v, new WeakRef(this));
  }
  get onuncapturederror() { return this._heard; } set onuncapturederror(f) { this._heard = typeof f === 'function' ? f : null; }
  createBuffer(d) { return new GPUBuffer(Ours, this._v, gpu.makeBuffer(this._v, +d.size, d.usage >>> 0, d.mappedAtCreation ? 1 : 0), +d.size, d.usage >>> 0, !!d.mappedAtCreation, d.label); }
  createTexture(d) { formatsFor(this, d.format, ...d.viewFormats ?? []); return new GPUTexture(Ours, this._v, send(this._v, 'texture', d), d); }
  createSampler(d = {}) { return new GPUSampler(Ours, this._v, send(this._v, 'sampler', d), d.label); }
  createShaderModule(d) {
    const code = worked(String(d.code)), cuts = !this.features.has('clip-distances') && /\benable\b[^;]*\bclip_distances\b/.test(code);
    return new GPUShaderModule(Ours, this._v, cuts ? mistake(this._v, 'clip_distances needs the feature clip-distances') : send(this._v, 'shader', { code }), { label: d.label, code });
  }
  createBindGroupLayout(d) { for (const e of d.entries) if (e.storageTexture) formatsFor(this, e.storageTexture.format); return new GPUBindGroupLayout(Ours, this._v, send(this._v, 'groupLayout', d), d.label); }
  createPipelineLayout(d) { return new GPUPipelineLayout(Ours, this._v, send(this._v, 'pipelineLayout', { layouts: Array.from(d.bindGroupLayouts, (l) => l ? idFor(this._v, l) : 0) }), d.label); }
  createBindGroup(d) {
    const entries = Array.from(d.entries, ({ binding, resource: r }) => r instanceof GPUSampler ? { binding, kind: 'sampler', id: idFor(this._v, r) } : r instanceof GPUTextureView || r instanceof GPUTexture ? { binding, kind: 'view', id: idFor(this._v, viewOf(r)) }
      : r instanceof GPUBuffer ? { binding, kind: 'buffer', id: idFor(this._v, r) } : { binding, kind: 'buffer', id: idFor(this._v, r.buffer), offset: r.offset, size: r.size });
    return new GPUBindGroup(Ours, this._v, send(this._v, 'group', { layout: idFor(this._v, d.layout), entries }), d.label);
  }
  createRenderPipeline(d) {
    formatsFor(this, d.depthStencil?.format, ...Array.from(d.fragment?.targets ?? [], (t) => t?.format));
    if (d.multisample?.alphaToCoverageEnabled && !d.fragment) return new GPURenderPipeline(Ours, this._v, mistake(this._v, 'alphaToCoverageEnabled needs a fragment shader'), d.label);
    if (d.primitive?.unclippedDepth && !this.features.has('depth-clip-control')) return new GPURenderPipeline(Ours, this._v, mistake(this._v, 'unclippedDepth needs the feature depth-clip-control'), d.label);
    // Two things need other shaders on this card, see shade.rs. Nearly no page wants them, so only then Rust gets the text.
    const f = d.fragment, all = (1 << (d.multisample?.count ?? 1)) - 1, few = f && ((d.multisample?.mask ?? all) & all) !== all, cut = f && !d.primitive?.unclippedDepth && f.module._writes;
    return new GPURenderPipeline(Ours, this._v, send(this._v, 'render', { ...d, layout: d.layout instanceof GPUPipelineLayout ? idFor(this._v, d.layout) : 0, vertex: { ...d.vertex, module: idFor(this._v, d.vertex.module), code: cut ? d.vertex.module._code : undefined }, fragment: f && { ...f, module: idFor(this._v, f.module), code: few ? f.module._code : undefined } }), d.label);
  }
  createComputePipeline(d) { return new GPUComputePipeline(Ours, this._v, send(this._v, 'compute', { layout: d.layout instanceof GPUPipelineLayout ? idFor(this._v, d.layout) : 0, compute: { ...d.compute, module: idFor(this._v, d.compute.module) } }), d.label); }
  /** The answer comes in a task of its own, as in other browsers. Pages that make one after the other pause there, and so none of their scripts runs for long. */
  async #async(f) { gpu.pushScope(flush(this._v), 'validation'); let p, e; try { p = f(); } finally { e = JSON.parse(gpu.popScope(flush(this._v))); } await new Promise((yes) => { later(yes); }); if (e) throw new GPUPipelineError(e.message, { reason: 'validation' }); return p; }
  createRenderPipelineAsync(d) { return this.#async(() => this.createRenderPipeline(d)); }
  createComputePipelineAsync(d) { return this.#async(() => this.createComputePipeline(d)); }
  createCommandEncoder(d) { return new GPUCommandEncoder(Ours, this._v, d); }
  createRenderBundleEncoder(d) { formatsFor(this, d.depthStencilFormat, ...d.colorFormats); return new GPURenderBundleEncoder(Ours, this._v, d); }
  createQuerySet(d) { return new GPUQuerySet(Ours, this._v, send(this._v, 'queries', d), d); }
  importExternalTexture() { throw new DOMException('video is not supported', 'NotSupportedError'); }
  pushErrorScope(f) { if (!['validation', 'out-of-memory', 'internal'].includes(f)) throw new TypeError(`${f} is no kind of error`); gpu.pushScope(flush(this._v), f); }
  async popErrorScope() { let e; try { e = JSON.parse(gpu.popScope(flush(this._v))); } catch { fail('OperationError', 'no error scope'); } return e && new Kinds[e.kind](e.message); }
  destroy() { this._lose(new GPUDeviceLostInfo('destroyed', '')); }
}
labelled(GPUDevice, GPUQueue); tells(GPUDevice, 'features', 'limits', 'adapterInfo', 'queue', 'lost');
stage.fault = (v, kind, text) => {
  if (wasSaid(v, text)) return;
  const d = devices.get(v)?.deref(), e = new GPUUncapturedErrorEvent('uncapturederror', { error: new Kinds[kind](text), cancelable: true });
  if (!d) return; d.dispatchEvent(e); if (typeof d.onuncapturederror === 'function' && !OwnHandlers) guard(() => d.onuncapturederror(e)); if (!e.defaultPrevented) native.log('warn', text);
};
stage.lost = (v, text) => { native.log('error', `the WebGPU device was lost: ${text}`); devices.get(v)?.deref()?._lose(new GPUDeviceLostInfo('unknown', text)); };

class GPUAdapter {
  constructor(key, j) { ours(key); keep(this, '_defaults', j.defaults); keep(this, '_info', { vendor: 'apple', architecture: '', device: '', description: j.name, isFallbackAdapter: false }); tell(this, { features: new GPUSupportedFeatures(j.features), limits: new GPUSupportedLimits(Ours, j.limits), info: new GPUAdapterInfo(Ours, this._info) }); }
  async requestDevice(d = {}) {
    if (closed) { needCard(); throw new DOMException('the graphics card is not there', 'OperationError'); }
    const features = [...d.requiredFeatures ?? []];
    for (const f of features) if (!this.features.has(f)) throw new TypeError(`the feature ${f} is not there`);
    const limits = { ...this._defaults };
    for (const [k, v] of Object.entries(d.requiredLimits ?? {})) if (v !== undefined) { if (!(k in this.limits)) throw new DOMException(`unknown limit ${k}`, 'OperationError'); 
      const least = /Alignment$/.test(k), there = this.limits[k]; if (!Number.isSafeInteger(+v) || v < 0 || least && (v < there || v & v - 1) || !least && v > there) throw new DOMException(`${k} cannot be ${v}`, 'OperationError');
      // Asking for less than the usual changes nothing.
      limits[k] = least ? Math.min(limits[k], v) : Math.max(limits[k], v); }
    if (!features.includes('core-features-and-limits')) features.push('core-features-and-limits');
    const v = gpu.device(JSON.stringify({ features, limits: limits }));
    return new GPUDevice(Ours, v, features, limits, new GPUAdapterInfo(Ours, this._info));
  }
}
tells(GPUAdapter, 'features', 'limits', 'info');
/** How many pictures there were. */
let shown = 0; before.push(() => { shown++; });
class GPUCanvasContext {
  constructor(key, s) { ours(key); keep(this, '_s', s); keep(this, '_d', null); keep(this, '_t', null); keep(this, '_at', 0); }
  get canvas() { return this._s.owner; }
  configure(d) { if (!(d?.device instanceof GPUDevice)) throw new TypeError('a device is needed');
    if (!['bgra8unorm', 'rgba8unorm', 'rgba16float'].includes(d.format)) throw new TypeError(`a canvas cannot have the format ${d.format}`);
    const f = [...d.viewFormats ?? []]; formatsFor(d.device, ...f); this._gone();
    this._d = { device: d.device, format: d.format, usage: d.usage ?? 16, viewFormats: f, colorSpace: d.colorSpace ?? 'srgb', toneMapping: { mode: d.toneMapping?.mode ?? 'standard' }, alphaMode: d.alphaMode ?? 'opaque' };
    if (!this._s.width || !this._s.height) mistake(d.device._v, 'the canvas has no points'); }
  /** The page may not use the texture of the canvas any more. */
  _gone() { this._t?.destroy(); this._t = null; }
  unconfigure() { this._gone(); this._d = null; }
  getConfiguration() { return this._d && { ...this._d }; }
  /** A new one for each picture. The last one stays until then: it is what there is to see. */
  getCurrentTexture() {
    if (!this._d) fail('InvalidStateError', 'the canvas is not configured');
    if (this._t && this._at === shown) return this._t; this._gone(); this._at = shown;
    // We read it for pictures, which the page does not hear of.
    const { device, format, usage, viewFormats } = this._d, t = this._t = device.createTexture({ size: [this._s.width, this._s.height], format, usage: usage | 16 | 1, viewFormats }); t._is.usage = usage; return t;
  }
}
makers.webgpu = (s) => {
  const context = new GPUCanvasContext(Ours, s);
  return { context, resized() { context._gone(); }, wipe() { context._gone(); }, snap() { const t = context._t; return t ? gpu.gpuPicture(flush(t._v), t._id, (context._d?.alphaMode === 'premultiplied' ? 1 : 0) | (context._d?.colorSpace === 'display-p3' ? 2 : 0)) : native.pictureOf(new Uint8Array(s.width * s.height * 4), 0, s.width * s.height * 4, s.width, s.height, 0); } };
};
class GPU {
  constructor(key) { ours(key); tell(this, { wgslLanguageFeatures: new Set(['readonly_and_readwrite_storage_textures', 'packed_4x8_integer_dot_product', 'pointer_composite_access']) }); }
  async requestAdapter() { let a; try { if (closed && page.isLate()) { needCard(); return null; } a = closed ? closedAdapter() : JSON.parse(native.adapter()); } catch (e) { native.log('warn', e.message); return null; } return new GPUAdapter(Ours, a); }
  getPreferredCanvasFormat() { return 'bgra8unorm'; }
}
tells(GPU, 'wgslLanguageFeatures');
Object.defineProperty(W.navigator, 'gpu', { value: new GPU(Ours), configurable: true, enumerable: true });
define({
  GPU, GPUAdapter, GPUAdapterInfo, GPUDevice, GPUQueue, GPUBuffer, GPUTexture, GPUTextureView, GPUSampler, GPUShaderModule, GPUBindGroup, GPUBindGroupLayout, GPUPipelineLayout, GPURenderPipeline, GPUComputePipeline, GPUCommandEncoder, GPUCommandBuffer,
  GPURenderPassEncoder, GPUComputePassEncoder, GPURenderBundleEncoder, GPURenderBundle, GPUQuerySet, GPUCanvasContext, GPUSupportedLimits, GPUSupportedFeatures, GPUError, GPUValidationError, GPUOutOfMemoryError, GPUInternalError, GPUPipelineError, GPUUncapturedErrorEvent, GPUDeviceLostInfo, GPUExternalTexture, GPUCompilationInfo, GPUCompilationMessage,
  GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }, GPUMapMode: { READ: 1, WRITE: 2 }, GPUColorWrite: { RED: 1, GREEN: 2, BLUE: 4, ALPHA: 8, ALL: 15 },
  GPUBufferUsage: { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 },
  GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16, TRANSIENT_ATTACHMENT: 32 },
});
