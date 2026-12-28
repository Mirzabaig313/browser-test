// ---- Sound that nobody hears: https://webaudio.github.io/web-audio-api/
//
// Time goes on, nodes are connected, numbers change when they should, and sounds end when they would. But nothing is computed, played or
// recorded. What would have to show how something sounds is missing: OfflineAudioContext, AudioWorklet, ScriptProcessorNode, microphones.
// All of it is made when a page first asks for one of the names.

const soundNames = ['AudioContext', 'BaseAudioContext', 'AudioNode', 'AudioParam', 'AudioBuffer', 'AudioListener', 'AudioDestinationNode', 'AudioScheduledSourceNode', 'AudioBufferSourceNode', 'OscillatorNode', 'ConstantSourceNode', 'GainNode', 'BiquadFilterNode', 'IIRFilterNode',
  'DelayNode', 'ConvolverNode', 'DynamicsCompressorNode', 'WaveShaperNode', 'PannerNode', 'StereoPannerNode', 'ChannelSplitterNode', 'ChannelMergerNode', 'AnalyserNode', 'MediaElementAudioSourceNode', 'PeriodicWave'];
const makeSound = () => {
  const RATE = 48000, Ours = Symbol('sound'), closed = (key) => { if (key !== Ours) throw new TypeError('Illegal constructor'); };
  const number = (x, what = 'the number') => { x = +x; if (!Number.isFinite(x)) throw new TypeError(`${what} is no finite number`); return x; };
  const time = (x) => { x = number(x, 'the time'); if (x < 0) throw new RangeError('a time cannot be negative'); return x; };
  const whole = (x, a, b, what) => { x = Math.trunc(+x); if (!(x >= a && x <= b)) fail('NotSupportedError', `${what} has to be from ${a} to ${b}`); return x; };
  const one = (list, x, old) => list.includes(x = str(x)) ? x : old;

  class AudioBuffer {
    constructor(o) {
      need(arguments, 1, 'AudioBuffer'); this.o$n = whole(o.numberOfChannels ?? 1, 1, 32, 'the number of channels'); this.o$length = whole(o.length, 1, 1 << 28, 'the length');
      this.o$rate = number(o.sampleRate, 'the sample rate'); if (this.o$rate < 3000 || this.o$rate > 768000) fail('NotSupportedError', 'the sample rate is out of range'); this.o$data = [];
    }
    get length() { return this.o$length; } get sampleRate() { return this.o$rate; } get numberOfChannels() { return this.o$n; } get duration() { return this.o$length / this.o$rate; }
    // Made when a script looks: many only write into one of several.
    getChannelData(i) { i = +i >>> 0; if (i >= this.o$n) fail('IndexSizeError', 'there is no such channel'); return this.o$data[i] ??= new Float32Array(this.o$length); }
    copyFromChannel(to, i, at = 0) { const d = this.getChannelData(i); at >>>= 0; if (at < d.length) to.set(d.subarray(at, at + to.length)); }
    copyToChannel(from, i, at = 0) { const d = this.getChannelData(i); at >>>= 0; if (at < d.length) d.set(from.subarray(0, d.length - at), at); }
  }

  /** A number that a script can let move. `o$l`: what it set for later, in the order of the times: [time, kind, value, more]. */
  class AudioParam {
    constructor(key, x, value, min = -3.4028234663852886e38, max = -min, rate = 'a-rate') { closed(key); this.o$x = x; this.o$v = this.o$first = Math.fround(value); this.o$min = Math.fround(min); this.o$max = Math.fround(max); this.o$rate = rate; this.o$l = []; }
    get defaultValue() { return this.o$first; } get minValue() { return this.o$min; } get maxValue() { return this.o$max; }
    get automationRate() { return this.o$rate; } set automationRate(v) { this.o$rate = one(['a-rate', 'k-rate'], v, this.o$rate); }
    get value() { return Math.fround(Math.min(this.o$max, Math.max(this.o$min, this.o$at(this.o$x.currentTime)))); }
    set value(v) { this.setValueAtTime(v, this.o$x.currentTime); if (this.o$l.length === 1) { this.o$v = Math.fround(+v); this.o$l = []; } }
    o$at(t) {
      const l = this.o$l; let v = this.o$v, from = 0, target = null;
      const now = (t) => target ? target[2] + (v - target[2]) * Math.exp(-(t - target[0]) / target[3]) : v;
      for (const e of l) {
        const [at, kind, to, more] = e;
        if (kind === 'line' || kind === 'curve') { v = now(from); target = null; if (at > t) { const k = at > from ? Math.max(0, (t - from) / (at - from)) : 1; return kind === 'line' ? v + (to - v) * k : v * to > 0 ? v * (to / v) ** k : v; } v = to; from = at; continue; }
        if (at > t) break;
        v = now(at); target = null; from = at;
        if (kind === 'set') v = to; else if (kind === 'target') { if (more > 0) target = e; else v = to; } else { const k = more > 0 ? Math.min(1, (t - at) / more) * (to.length - 1) : to.length - 1, i = Math.floor(k); v = to[i] + ((to[i + 1] ?? to[i]) - to[i]) * (k - i); from = Math.min(t, at + more); }
      }
      return now(t);
    }
    o$add(t, kind, v, more) {
      t = Math.max(time(t), kind === 'line' || kind === 'curve' ? 0 : this.o$x.currentTime); const l = this.o$l, i = l.findIndex((e) => e[0] > t || e[0] === t && e[1] === kind); if (i >= 0) l.splice(i, l[i][0] === t && l[i][1] === kind ? 1 : 0, [t, kind, v, more]); else l.push([t, kind, v, more]);
      // What is over long ago counts only as the number that it left.
      if (l.length > 64) { const now = this.o$x.currentTime, k = l.findLastIndex((e) => e[0] < now && e[1] !== 'list'); if (k > 1 && l[k][1] !== 'target') { this.o$v = this.o$at(l[k][0]); this.o$l = [[l[k][0], 'set', this.o$v], ...l.slice(k + 1)]; } }
      return this;
    }
    setValueAtTime(v, t) { need(arguments, 2, 'setValueAtTime'); return this.o$add(t, 'set', number(v)); }
    linearRampToValueAtTime(v, t) { need(arguments, 2, 'linearRampToValueAtTime'); return this.o$add(t, 'line', number(v)); }
    exponentialRampToValueAtTime(v, t) { need(arguments, 2, 'exponentialRampToValueAtTime'); if (Math.fround(number(v)) === 0) throw new RangeError('such a change cannot end at 0'); return this.o$add(t, 'curve', +v); }
    setTargetAtTime(v, t, k) { need(arguments, 3, 'setTargetAtTime'); return this.o$add(t, 'target', number(v), time(k)); }
    setValueCurveAtTime(l, t, d) { need(arguments, 3, 'setValueCurveAtTime'); l = Float32Array.from(l); if (l.length < 2) fail('InvalidStateError', 'a curve has at least two numbers'); if (!(number(d) > 0)) throw new RangeError('the duration has to be more than 0'); return this.o$add(t, 'list', l, +d); }
    cancelScheduledValues(t) { t = time(t); this.o$l = this.o$l.filter((e) => e[0] < t); return this; }
    cancelAndHoldAtTime(t) { t = Math.max(time(t), this.o$x.currentTime); const v = this.o$at(t); this.o$l = this.o$l.filter((e) => e[0] < t); return this.o$add(t, 'set', v); }
  }

  class AudioNode extends EventTarget {
    /** `ins`, `outs`: how many. `channels`, `mode`: how what comes in is mixed. */
    constructor(key, x, o, ins = 1, outs = 1, channels = 2, mode = 'max') { closed(key); if (!(x instanceof BaseAudioContext)) throw new TypeError('the first argument is no AudioContext'); super(); this.o$x = x; this.o$in = ins; this.o$out = outs; this.o$n = channels; this.o$mode = mode; this.o$as = 'speakers'; this.o$to = []; if (o) for (const k of ['channelCount', 'channelCountMode', 'channelInterpretation']) if (o[k] !== undefined) this[k] = o[k]; }
    get context() { return this.o$x; } get numberOfInputs() { return this.o$in; } get numberOfOutputs() { return this.o$out; }
    get channelCount() { return this.o$n; } set channelCount(v) { this.o$n = whole(v, 1, 32, 'the number of channels'); }
    get channelCountMode() { return this.o$mode; } set channelCountMode(v) { this.o$mode = one(['max', 'clamped-max', 'explicit'], v, this.o$mode); }
    get channelInterpretation() { return this.o$as; } set channelInterpretation(v) { this.o$as = one(['speakers', 'discrete'], v, this.o$as); }
    connect(to, from = 0, at = 0) {
      need(arguments, 1, 'connect'); const param = to instanceof AudioParam; if (!param && !(to instanceof AudioNode)) throw new TypeError('only an AudioNode or an AudioParam can be connected');
      if (to.o$x !== this.o$x) fail('InvalidAccessError', 'the two belong to different contexts'); from >>>= 0; at >>>= 0; if (from >= this.o$out || !param && at >= to.o$in) fail('IndexSizeError', 'there is no such output or input');
      if (!this.o$to.some((c) => c[0] === to && c[1] === from && c[2] === at)) this.o$to.push([to, from, at]); return param ? undefined : to;
    }
    disconnect(to, from, at) {
      if (to === undefined) { this.o$to = []; return; } if (typeof to === 'number') { if (to >>> 0 >= this.o$out) fail('IndexSizeError', 'there is no such output'); this.o$to = this.o$to.filter((c) => c[1] !== to >>> 0); return; }
      const stay = this.o$to.filter((c) => c[0] !== to || from !== undefined && c[1] !== from >>> 0 || at !== undefined && c[2] !== at >>> 0); if (stay.length === this.o$to.length) fail('InvalidAccessError', 'the two are not connected'); this.o$to = stay;
    }
  }
  /** Gives a node its moving numbers: name, value, least, most. */
  const params = (n, o, all) => { for (const [k, v, a, b] of all) { const p = new AudioParam(Ours, n.o$x, v, a, b); if (o?.[k] !== undefined) p.value = o[k]; define(n, `o$${k}`, { value: p }); } };
  const shows = (C, ...names) => { for (const k of names) define(C.prototype, k, { get() { return this[`o$${k}`]; }, configurable: true, enumerable: true }); };
  /** Plain settings: name, first value, check. */
  const settings = (C, all) => { C.o$settings = all; for (const [k, first, check] of all) define(C.prototype, k, { get() { return this[`o$${k}`] ?? first; }, set(v) { this[`o$${k}`] = check(v, this[`o$${k}`] ?? first); }, configurable: true, enumerable: true }); };
  const apply = (n, o, C) => { if (o) for (const [k] of C.o$settings) if (o[k] !== undefined) n[k] = o[k]; };

  class AudioDestinationNode extends AudioNode { constructor(key, x) { super(key, x, null, 1, 0, 2, 'explicit'); } get maxChannelCount() { return 2; } }
  class AudioListener {
    constructor(key, x) { closed(key); this.o$x = x; params(this, null, [['positionX', 0], ['positionY', 0], ['positionZ', 0], ['forwardX', 0], ['forwardY', 0], ['forwardZ', -1], ['upX', 0], ['upY', 1], ['upZ', 0]]); }
    setPosition(x, y, z) { this.positionX.value = x; this.positionY.value = y; this.positionZ.value = z; }
    setOrientation(x, y, z, a, b, c) { this.forwardX.value = x; this.forwardY.value = y; this.forwardZ.value = z; this.upX.value = a; this.upY.value = b; this.upZ.value = c; }
  }
  shows(AudioListener, 'positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ');

  /** Something that begins and ends. `o$ends`: the time at which it ends by itself, once it has begun. */
  class AudioScheduledSourceNode extends AudioNode {
    constructor(key, x, o) { super(key, x, o, 0, 1); this.o$from = this.o$until = null; this.o$done = false; }
    start(when = 0) { when = time(when); if (this.o$from !== null) fail('InvalidStateError', 'it was started before'); this.o$from = Math.max(when, this.o$x.currentTime); this.o$x.o$plan(this); }
    stop(when = 0) { when = time(when); if (this.o$from === null) fail('InvalidStateError', 'it was not started yet'); this.o$until = Math.max(when, this.o$x.currentTime); this.o$x.o$plan(this); }
    o$ends() { return this.o$until ?? Infinity; }
  }
  handlers(AudioScheduledSourceNode.prototype, ['ended']);
  class AudioBufferSourceNode extends AudioScheduledSourceNode {
    constructor(x, o) { need(arguments, 1, 'AudioBufferSourceNode'); super(Ours, x, o); params(this, o, [['playbackRate', 1], ['detune', 0]]); this.o$buffer = null; apply(this, o, AudioBufferSourceNode); if (o?.buffer !== undefined) this.buffer = o.buffer; }
    get buffer() { return this.o$buffer; } set buffer(b) { if (b !== null && !(b instanceof AudioBuffer)) throw new TypeError('this is no AudioBuffer'); if (b && this.o$buffer) fail('InvalidStateError', 'it has a buffer already'); this.o$buffer = b; if (this.o$from !== null) this.o$x.o$plan(this); }
    start(when = 0, offset = 0, duration) { this.o$offset = time(offset); this.o$duration = duration === undefined ? Infinity : time(duration); super.start(when); }
    o$ends() {
      const b = this.o$buffer, until = this.o$until ?? Infinity; if (!b) return until; const speed = Math.abs(this.playbackRate.value * 2 ** (this.detune.value / 1200)); if (!speed) return until;
      return Math.min(until, this.o$from + Math.min(this.o$duration, this.loop ? Infinity : Math.max(0, b.duration - this.o$offset)) / speed);
    }
  }
  settings(AudioBufferSourceNode, [['loop', false, Boolean], ['loopStart', 0, (v) => number(v)], ['loopEnd', 0, (v) => number(v)]]); shows(AudioBufferSourceNode, 'playbackRate', 'detune');
  class PeriodicWave { constructor(x, o) { if (!(x instanceof BaseAudioContext)) throw new TypeError('the first argument is no AudioContext'); if (o?.real && o.imag && o.real.length !== o.imag.length) fail('IndexSizeError', 'the two lists have different lengths'); } }
  class OscillatorNode extends AudioScheduledSourceNode {
    constructor(x, o) { need(arguments, 1, 'OscillatorNode'); super(Ours, x, o); params(this, o, [['frequency', 440, -RATE / 2, RATE / 2], ['detune', 0]]); this.o$type = 'sine'; if (o?.periodicWave) this.setPeriodicWave(o.periodicWave); else if (o?.type !== undefined) this.type = o.type; }
    get type() { return this.o$type; } set type(v) { if (v === 'custom') fail('InvalidStateError', 'a wave of its own is given with setPeriodicWave'); this.o$type = one(['sine', 'square', 'sawtooth', 'triangle'], v, this.o$type); }
    setPeriodicWave(w) { if (!(w instanceof PeriodicWave)) throw new TypeError('this is no PeriodicWave'); this.o$type = 'custom'; }
  }
  shows(OscillatorNode, 'frequency', 'detune');
  class ConstantSourceNode extends AudioScheduledSourceNode { constructor(x, o) { super(Ours, x, o); params(this, o, [['offset', 1]]); } } shows(ConstantSourceNode, 'offset');
  class GainNode extends AudioNode { constructor(x, o) { super(Ours, x, o); params(this, o, [['gain', 1]]); } } shows(GainNode, 'gain');
  class DelayNode extends AudioNode { constructor(x, o) { super(Ours, x, o); const most = number(o?.maxDelayTime ?? 1); if (!(most > 0 && most < 180)) fail('NotSupportedError', 'the longest delay is out of range'); params(this, o, [['delayTime', 0, 0, most]]); } } shows(DelayNode, 'delayTime');
  class StereoPannerNode extends AudioNode { constructor(x, o) { super(Ours, x, o, 1, 1, 2, 'clamped-max'); params(this, o, [['pan', 0, -1, 1]]); } } shows(StereoPannerNode, 'pan');
  /** How a filter changes each frequency can be computed without a sound: b0, b1, b2 above a0, a1, a2. */
  const response = (b, a, rate, f, size, angle) => { for (let i = 0; i < f.length; i++) { const w = Math.PI * 2 * f[i] / rate, sum = (l) => l.reduce(([re, im], c, k) => [re + c * Math.cos(k * w), im - c * Math.sin(k * w)], [0, 0]), [p, q] = sum(b), [r, s] = sum(a), out = !(f[i] >= 0 && f[i] <= rate / 2); size[i] = out ? NaN : Math.hypot(p, q) / Math.hypot(r, s); angle[i] = out ? NaN : Math.atan2(q * r - p * s, p * r + q * s); } };
  class BiquadFilterNode extends AudioNode {
    constructor(x, o) { super(Ours, x, o); params(this, o, [['frequency', 350, 0, RATE / 2], ['detune', 0], ['Q', 1], ['gain', 0]]); apply(this, o, BiquadFilterNode); }
    getFrequencyResponse(f, size, angle) {
      need(arguments, 3, 'getFrequencyResponse'); if (f.length !== size.length || f.length !== angle.length) fail('InvalidAccessError', 'the lists have different lengths');
      const rate = this.o$x.sampleRate, w = Math.PI * 2 * Math.min(rate / 2, this.frequency.value * 2 ** (this.detune.value / 1200)) / rate, c = Math.cos(w), s = Math.sin(w), q = this.Q.value, A = 10 ** (this.gain.value / 40), kind = this.type, n = /pass$/.test(kind) && kind !== 'bandpass' && kind !== 'allpass' ? s / (2 * 10 ** (q / 20)) : s / (2 * (q || 1e-9)), k = 2 * Math.sqrt(A) * s * Math.SQRT1_2;
      const [b, a] = ({ lowpass: () => [[(1 - c) / 2, 1 - c, (1 - c) / 2], [1 + n, -2 * c, 1 - n]], highpass: () => [[(1 + c) / 2, -1 - c, (1 + c) / 2], [1 + n, -2 * c, 1 - n]], bandpass: () => [[n, 0, -n], [1 + n, -2 * c, 1 - n]], notch: () => [[1, -2 * c, 1], [1 + n, -2 * c, 1 - n]], allpass: () => [[1 - n, -2 * c, 1 + n], [1 + n, -2 * c, 1 - n]],
        peaking: () => [[1 + n * A, -2 * c, 1 - n * A], [1 + n / A, -2 * c, 1 - n / A]], lowshelf: () => [[A * (A + 1 - (A - 1) * c + k), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - k)], [A + 1 + (A - 1) * c + k, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - k]],
        highshelf: () => [[A * (A + 1 + (A - 1) * c + k), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - k)], [A + 1 - (A - 1) * c + k, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - k]] })[kind]();
      response(b, a, rate, f, size, angle);
    }
  }
  settings(BiquadFilterNode, [['type', 'lowpass', (v, old) => one(['lowpass', 'highpass', 'bandpass', 'lowshelf', 'highshelf', 'peaking', 'notch', 'allpass'], v, old)]]); shows(BiquadFilterNode, 'frequency', 'detune', 'Q', 'gain');
  class IIRFilterNode extends AudioNode {
    constructor(x, o) { super(Ours, x, o); this.o$b = [...o.feedforward].map(Number); this.o$a = [...o.feedback].map(Number); for (const l of [this.o$b, this.o$a]) if (!l.length || l.length > 20) fail('NotSupportedError', 'a filter has 1 to 20 numbers'); if (!this.o$a[0] || this.o$b.every((v) => !v)) fail('InvalidStateError', 'this filter does nothing'); }
    getFrequencyResponse(f, size, angle) { need(arguments, 3, 'getFrequencyResponse'); if (f.length !== size.length || f.length !== angle.length) fail('InvalidAccessError', 'the lists have different lengths'); response(this.o$b, this.o$a, this.o$x.sampleRate, f, size, angle); }
  }
  class ConvolverNode extends AudioNode { constructor(x, o) { super(Ours, x, o, 1, 1, 2, 'clamped-max'); this.o$buffer = null; this.normalize = !o?.disableNormalization; if (o?.buffer) this.buffer = o.buffer; } get buffer() { return this.o$buffer; } set buffer(b) { if (b !== null && !(b instanceof AudioBuffer)) throw new TypeError('this is no AudioBuffer'); this.o$buffer = b; } }
  settings(ConvolverNode, [['normalize', true, Boolean]]);
  class DynamicsCompressorNode extends AudioNode { constructor(x, o) { super(Ours, x, o, 1, 1, 2, 'clamped-max'); params(this, o, [['threshold', -24, -100, 0], ['knee', 30, 0, 40], ['ratio', 12, 1, 20], ['attack', 0.003, 0, 1], ['release', 0.25, 0, 1]]); } get reduction() { return 0; } } shows(DynamicsCompressorNode, 'threshold', 'knee', 'ratio', 'attack', 'release');
  class WaveShaperNode extends AudioNode { constructor(x, o) { super(Ours, x, o); this.o$curve = null; apply(this, o, WaveShaperNode); } }
  settings(WaveShaperNode, [['curve', null, (v) => { if (v === null) return null; v = Float32Array.from(v); if (v.length < 2) fail('InvalidStateError', 'a curve has at least two numbers'); return v; }], ['oversample', 'none', (v, old) => one(['none', '2x', '4x'], v, old)]]);
  class PannerNode extends AudioNode {
    constructor(x, o) { super(Ours, x, o, 1, 1, 2, 'clamped-max'); params(this, o, [['positionX', 0], ['positionY', 0], ['positionZ', 0], ['orientationX', 1], ['orientationY', 0], ['orientationZ', 0]]); apply(this, o, PannerNode); }
    setPosition(x, y, z) { this.positionX.value = x; this.positionY.value = y; this.positionZ.value = z; } setOrientation(x, y, z) { this.orientationX.value = x; this.orientationY.value = y; this.orientationZ.value = z; }
  }
  const least = (a) => (v) => { v = number(v); if (v < a) throw new RangeError(`the number is less than ${a}`); return v; };
  settings(PannerNode, [['panningModel', 'equalpower', (v, old) => one(['equalpower', 'HRTF'], v, old)], ['distanceModel', 'inverse', (v, old) => one(['linear', 'inverse', 'exponential'], v, old)], ['refDistance', 1, least(0)], ['maxDistance', 10000, least(0)], ['rolloffFactor', 1, least(0)], ['coneInnerAngle', 360, (v) => number(v)], ['coneOuterAngle', 360, (v) => number(v)], ['coneOuterGain', 0, least(0)]]);
  shows(PannerNode, 'positionX', 'positionY', 'positionZ', 'orientationX', 'orientationY', 'orientationZ');
  class ChannelSplitterNode extends AudioNode { constructor(x, o) { const n = whole(o?.numberOfOutputs ?? 6, 1, 32, 'the number of outputs'); super(Ours, x, null, 1, n, n, 'explicit'); this.o$as = 'discrete'; } }
  class ChannelMergerNode extends AudioNode { constructor(x, o) { super(Ours, x, null, whole(o?.numberOfInputs ?? 6, 1, 32, 'the number of inputs'), 1, 1, 'explicit'); } }
  /** It hears silence, which is true. */
  class AnalyserNode extends AudioNode {
    constructor(x, o) { super(Ours, x, o); apply(this, o, AnalyserNode); } get frequencyBinCount() { return this.fftSize / 2; }
    getFloatFrequencyData(l) { l.fill(-Infinity, 0, this.frequencyBinCount); } getByteFrequencyData(l) { l.fill(0, 0, this.frequencyBinCount); } getFloatTimeDomainData(l) { l.fill(0, 0, this.fftSize); } getByteTimeDomainData(l) { l.fill(128, 0, this.fftSize); }
  }
  settings(AnalyserNode, [['fftSize', 2048, (v) => { v = +v >>> 0; if (v < 32 || v > 32768 || v & v - 1) fail('IndexSizeError', 'this size is no power of two from 32 to 32768'); return v; }], ['minDecibels', -100, (v) => number(v)], ['maxDecibels', -30, (v) => number(v)], ['smoothingTimeConstant', 0.8, (v) => { v = number(v); if (v < 0 || v > 1) fail('IndexSizeError', 'the number has to be from 0 to 1'); return v; }]]);
  class MediaElementAudioSourceNode extends AudioNode { constructor(x, o) { super(Ours, x, null, 0, 1); const e = o?.mediaElement; if (!e || !is(e, 'audio') && !is(e, 'video')) throw new TypeError('the element plays nothing'); this.o$mediaElement = e; } } shows(MediaElementAudioSourceNode, 'mediaElement');

  /** A sound file whose points are plain numbers. All other kinds need a decoder, and there is none. */
  const readWave = (b) => {
    const v = new DataView(b), word = (i) => String.fromCharCode(...new Uint8Array(b, i, 4)); if (b.byteLength < 44 || word(0) !== 'RIFF' || word(8) !== 'WAVE') return null;
    let kind = 0, n = 0, rate = 0, bits = 0;
    for (let i = 12; i + 8 <= b.byteLength;) {
      const name = word(i), size = v.getUint32(i + 4, true), at = i + 8;
      if (name === 'fmt ' && size >= 16 && at + size <= b.byteLength) { kind = v.getUint16(at, true); n = v.getUint16(at + 2, true); rate = v.getUint32(at + 4, true); bits = v.getUint16(at + 14, true); if (kind === 0xFFFE && size >= 26) kind = v.getUint16(at + 24, true); }
      if (name === 'data') {
        const step = bits / 8, get = { '1 8': (p) => (v.getUint8(p) - 128) / 128, '1 16': (p) => v.getInt16(p, true) / 32768, '1 24': (p) => (v.getUint16(p, true) | v.getInt8(p + 2) << 16) / 8388608, '1 32': (p) => v.getInt32(p, true) / 2147483648, '3 32': (p) => v.getFloat32(p, true), '3 64': (p) => v.getFloat64(p, true) }[`${kind} ${bits}`];
        const length = Math.floor(Math.min(size, b.byteLength - at) / (step * n)); if (!get || !n || n > 32 || !length) return null;
        const out = new AudioBuffer({ numberOfChannels: n, length, sampleRate: rate }); for (let c = 0; c < n; c++) { const d = out.getChannelData(c); for (let k = 0, p = at + c * step; k < length; k++, p += step * n) d[k] = get(p); } return out;
      }
      i = at + size + size % 2;
    }
    return null;
  };

  class BaseAudioContext extends EventTarget {
    constructor(key, rate) { closed(key); super(); this.o$rate = rate; this.o$state = 'suspended'; this.o$ran = 0; this.o$since = 0; this.o$plans = new Map(); this.o$end = new AudioDestinationNode(Ours, this); }
    get sampleRate() { return this.o$rate; } get state() { return this.o$state; } get destination() { return this.o$end; } get listener() { return this.o$ear ??= new AudioListener(Ours, this); }
    // In steps of 128 points, as a sound card asks for them.
    get currentTime() { const t = this.o$ran + (this.o$state === 'running' ? (now() - this.o$since) / 1000 : 0); return Math.floor(t * this.o$rate / 128) * 128 / this.o$rate; }
    o$turn(state) {
      if (this.o$state === state) return; if (this.o$state === 'running') this.o$ran += (now() - this.o$since) / 1000; this.o$state = state; this.o$since = now();
      for (const n of [...this.o$plans.keys()]) this.o$plan(n); later(() => fire(this, 'statechange'));
    }
    /** Sets the timer for the end of a sound. A sound without an end needs none. */
    o$plan(n) {
      clearTimeout(this.o$plans.get(n)); this.o$plans.delete(n); if (n.o$done || this.o$state === 'closed') return; const end = n.o$ends(); if (end === Infinity) return;
      this.o$plans.set(n, this.o$state === 'running' ? setTimeout(() => { if (this.currentTime + 0.003 < n.o$ends()) { this.o$plan(n); return; } this.o$plans.delete(n); n.o$done = true; fire(n, 'ended'); }, Math.max(0, (end - this.currentTime) * 1000) + 3) : 0);
    }
    createBuffer(numberOfChannels, length, sampleRate) { need(arguments, 3, 'createBuffer'); return new AudioBuffer({ numberOfChannels, length, sampleRate }); }
    createPeriodicWave(real, imag, o) { need(arguments, 2, 'createPeriodicWave'); return new PeriodicWave(this, { ...o, real, imag }); }
    createIIRFilter(feedforward, feedback) { need(arguments, 2, 'createIIRFilter'); return new IIRFilterNode(this, { feedforward, feedback }); }
    createDelay(maxDelayTime = 1) { return new DelayNode(this, { maxDelayTime }); }
    createChannelSplitter(numberOfOutputs = 6) { return new ChannelSplitterNode(this, { numberOfOutputs }); }
    createChannelMerger(numberOfInputs = 6) { return new ChannelMergerNode(this, { numberOfInputs }); }
    decodeAudioData(b, good, bad) {
      let r; try { if (!(b instanceof ArrayBuffer)) throw new TypeError('this is no ArrayBuffer'); if (b.detached) fail('DataCloneError', 'the bytes are gone'); const x = readWave(b.transfer()); r = x ? Promise.resolve(x) : Promise.reject(new DOMException('only uncompressed WAV files are read here', 'EncodingError')); } catch (e) { r = Promise.reject(e); }
      if (typeof good === 'function' || typeof bad === 'function') r.then((x) => { later(() => good?.(x)); }, (e) => { later(() => bad?.(e)); }); return r;
    }
  }
  for (const [k, C] of Object.entries({ BufferSource: AudioBufferSourceNode, Oscillator: OscillatorNode, ConstantSource: ConstantSourceNode, Gain: GainNode, BiquadFilter: BiquadFilterNode, Convolver: ConvolverNode, DynamicsCompressor: DynamicsCompressorNode, WaveShaper: WaveShaperNode, Panner: PannerNode, StereoPanner: StereoPannerNode, Analyser: AnalyserNode }))
    define(BaseAudioContext.prototype, `create${k}`, { value: { [`create${k}`]() { return new C(this); } }[`create${k}`], writable: true, configurable: true });
  handlers(BaseAudioContext.prototype, ['statechange']);
  class AudioContext extends BaseAudioContext {
    constructor(o) { const rate = o?.sampleRate === undefined ? RATE : number(o.sampleRate); if (rate < 3000 || rate > 768000) fail('NotSupportedError', 'the sample rate is out of range'); super(Ours, rate); later(() => { if (this.o$state === 'suspended' && !this.o$held) this.o$turn('running'); }); }
    get baseLatency() { return 128 / this.o$rate; } get outputLatency() { return 0; } getOutputTimestamp() { return { contextTime: this.currentTime, performanceTime: now() }; }
    async resume() { if (this.o$state === 'closed') fail('InvalidStateError', 'the context is closed'); this.o$held = false; this.o$turn('running'); }
    async suspend() { if (this.o$state === 'closed') fail('InvalidStateError', 'the context is closed'); this.o$held = true; this.o$turn('suspended'); }
    async close() { if (this.o$state === 'closed') fail('InvalidStateError', 'the context is closed'); this.o$turn('closed'); for (const t of this.o$plans.values()) clearTimeout(t); this.o$plans.clear(); }
    createMediaElementSource(mediaElement) { need(arguments, 1, 'createMediaElementSource'); return new MediaElementAudioSourceNode(this, { mediaElement }); }
  }
  return { AudioContext, BaseAudioContext, AudioNode, AudioParam, AudioBuffer, AudioListener, AudioDestinationNode, AudioScheduledSourceNode, AudioBufferSourceNode, OscillatorNode, ConstantSourceNode, GainNode, BiquadFilterNode, IIRFilterNode,
    DelayNode, ConvolverNode, DynamicsCompressorNode, WaveShaperNode, PannerNode, StereoPannerNode, ChannelSplitterNode, ChannelMergerNode, AnalyserNode, MediaElementAudioSourceNode, PeriodicWave };
};
for (const k of soundNames) define(W, k, { get() { const all = makeSound(); for (const n of soundNames) if (Object.getOwnPropertyDescriptor(W, n)?.get) { delete W[n]; } for (const n of soundNames) if (!own.call(W, n)) expose(all[n], n); else expose(all[n], n, false); return W[k]; }, set(v) { define(W, k, { value: v, writable: true, configurable: true }); }, configurable: true });
