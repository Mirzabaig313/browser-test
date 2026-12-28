// ---- WebGL 1 and 2: objects and arguments as the standard has them. ANGLE behind it runs as a WebGL context and does most of the checks.
const numbers = (text) => Object.fromEntries(text.trim().split(/\s+/).filter(Boolean).map((x) => { const [k, v] = x.split(':'); return [k, parseInt(v, 16)]; }));
const GLN = numbers(GL_NAMES);
const secondNames = new Set(GL_SECOND.split(/\s+/)), secondCalls = new Set(GL_SECOND_CALLS.split(/\s+/));
/** Values that only WebGL 2 knows. */
const secondValues = new Set([...secondNames].map((n) => GLN[n])); for (const n in GLN) if (!secondNames.has(n)) secondValues.delete(GLN[n]);
/** What a program, texture and so on is for scripts. `_age`: a context that was lost and came back knows none of the old ones. */
class WebGLObject { constructor(key, x, id) { ours(key); keep(this, '_x', x); keep(this, '_id', id); keep(this, '_age', x._age); keep(this, '_gone', false); } }
labelled(WebGLObject);
const hide = (o, k) => Object.defineProperty(o, k, { enumerable: false });
class WebGLBuffer extends WebGLObject { constructor(...a) { super(...a); keep(this, '_kind'); } }
class WebGLTexture extends WebGLObject {}
class WebGLFramebuffer extends WebGLObject {}
class WebGLRenderbuffer extends WebGLObject { constructor(...a) { super(...a); keep(this, '_loose'); } }
class WebGLVertexArrayObject extends WebGLObject {}
class WebGLSampler extends WebGLObject {}
class WebGLQuery extends WebGLObject { constructor(...a) { super(...a); for (const k of ['_time', '_used', '_turn']) keep(this, k); } }
class WebGLTransformFeedback extends WebGLObject {}
class WebGLShader extends WebGLObject {}
class WebGLProgram extends WebGLObject {}
class WebGLSync extends WebGLObject {}
class WebGLUniformLocation { constructor(key, p, id, name) { ours(key); keep(this, '_p', p); keep(this, '_link', p._link); keep(this, '_id', id); keep(this, '_name', name); } }
class WebGLActiveInfo { #a; constructor(key, ...a) { ours(key); this.#a = a; } get name() { return this.#a[0]; } get size() { return this.#a[1]; } get type() { return this.#a[2]; } }
class WebGLShaderPrecisionFormat { #a; constructor(key, ...a) { ours(key); this.#a = a; } get rangeMin() { return this.#a[0]; } get rangeMax() { return this.#a[1]; } get precision() { return this.#a[2]; } }
class WebGLContextEvent extends Event { #m; constructor(t, o = {}) { super(t, o); this.#m = String(o?.statusMessage ?? ''); } get statusMessage() { return this.#m; } }
/** In the order that Rust knows them. */
const GLKinds = [WebGLBuffer, WebGLTexture, WebGLFramebuffer, WebGLRenderbuffer, WebGLVertexArrayObject, WebGLSampler, WebGLQuery, WebGLTransformFeedback];
const kindNames = ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'VertexArray', 'Sampler', 'Query', 'TransformFeedback'];
// Which class an argument of a command must have.
const GLClasses = { attachShader: ['WebGLProgram', 'WebGLShader'], detachShader: ['WebGLProgram', 'WebGLShader'], compileShader: ['WebGLShader'], linkProgram: ['WebGLProgram'], useProgram: ['WebGLProgram'], validateProgram: ['WebGLProgram'], uniformBlockBinding: ['WebGLProgram'],
  bindBuffer: ['WebGLBuffer'], bindFramebuffer: ['WebGLFramebuffer'], bindRenderbuffer: ['WebGLRenderbuffer'], bindTexture: ['WebGLTexture'], framebufferRenderbuffer: ['WebGLRenderbuffer'], framebufferTexture2D: ['WebGLTexture'], framebufferTextureLayer: ['WebGLTexture'],
  beginQuery: ['WebGLQuery'], queryCounterEXT: ['WebGLQuery'], bindSampler: ['WebGLSampler'], samplerParameteri: ['WebGLSampler'], samplerParameterf: ['WebGLSampler'], bindTransformFeedback: ['WebGLTransformFeedback'], bindBufferBase: ['WebGLBuffer'], bindBufferRange: ['WebGLBuffer'], bindVertexArray: ['WebGLVertexArrayObject'] };
const mayBeNull = new Set(['useProgram', 'bindBuffer', 'bindFramebuffer', 'bindRenderbuffer', 'bindTexture', 'framebufferRenderbuffer', 'framebufferTexture2D', 'framebufferTextureLayer', 'bindSampler', 'bindTransformFeedback', 'bindBufferBase', 'bindBufferRange', 'bindVertexArray']);
const GLSpec = native.glSpec().split(';').filter(Boolean).map((x) => x.split(':'));
const GLOp = Object.fromEntries(GLSpec.map(([n], i) => [n, i]));
const GLLists = ['uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv', 'uniform1iv', 'uniform2iv', 'uniform3iv', 'uniform4iv', 'uniform1uiv', 'uniform2uiv', 'uniform3uiv', 'uniform4uiv',
  'uniformMatrix2fv', 'uniformMatrix3fv', 'uniformMatrix4fv', 'uniformMatrix2x3fv', 'uniformMatrix2x4fv', 'uniformMatrix3x2fv', 'uniformMatrix3x4fv', 'uniformMatrix4x2fv', 'uniformMatrix4x3fv',
  'clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'drawBuffers', 'invalidateFramebuffer', 'invalidateSubFramebuffer',
  'multiDrawArrays', 'multiDrawArraysInstanced', 'multiDrawElements', 'multiDrawElementsInstanced'];
GLLists.forEach((n, i) => { GLOp[n] = GLSpec.length + i; });


// WebGL extension: what ANGLE calls it (null: always there), and for which version it is when not for both.
const GLExtensions = {
  ANGLE_instanced_arrays: ['GL_ANGLE_instanced_arrays|GL_EXT_instanced_arrays', 1], EXT_blend_minmax: ['GL_EXT_blend_minmax', 1], EXT_clip_control: ['GL_EXT_clip_control'], EXT_color_buffer_float: ['GL_EXT_color_buffer_float', 2], EXT_color_buffer_half_float: ['GL_EXT_color_buffer_half_float'],
  EXT_conservative_depth: ['GL_EXT_conservative_depth', 2], EXT_depth_clamp: ['GL_EXT_depth_clamp'], EXT_disjoint_timer_query: ['GL_EXT_disjoint_timer_query', 1], EXT_disjoint_timer_query_webgl2: ['GL_EXT_disjoint_timer_query', 2], EXT_float_blend: ['GL_EXT_float_blend'], EXT_frag_depth: ['GL_EXT_frag_depth', 1],
  EXT_polygon_offset_clamp: ['GL_EXT_polygon_offset_clamp'], EXT_render_snorm: ['GL_EXT_render_snorm', 2], EXT_sRGB: ['GL_EXT_sRGB', 1], EXT_shader_texture_lod: ['GL_EXT_shader_texture_lod', 1], EXT_texture_compression_bptc: ['GL_EXT_texture_compression_bptc'], EXT_texture_compression_rgtc: ['GL_EXT_texture_compression_rgtc'],
  EXT_texture_filter_anisotropic: ['GL_EXT_texture_filter_anisotropic'], EXT_texture_mirror_clamp_to_edge: ['GL_EXT_texture_mirror_clamp_to_edge'], EXT_texture_norm16: ['GL_EXT_texture_norm16', 2], KHR_parallel_shader_compile: ['GL_KHR_parallel_shader_compile'],
  NV_shader_noperspective_interpolation: ['GL_NV_shader_noperspective_interpolation', 2], OES_draw_buffers_indexed: ['GL_OES_draw_buffers_indexed', 2], OES_element_index_uint: ['GL_OES_element_index_uint', 1], OES_fbo_render_mipmap: ['GL_OES_fbo_render_mipmap', 1], OES_sample_variables: ['GL_OES_sample_variables', 2],
  OES_shader_multisample_interpolation: ['GL_OES_shader_multisample_interpolation', 2], OES_standard_derivatives: ['GL_OES_standard_derivatives', 1], OES_texture_float: ['GL_OES_texture_float', 1], OES_texture_float_linear: ['GL_OES_texture_float_linear'], OES_texture_half_float: ['GL_OES_texture_half_float', 1],
  OES_texture_half_float_linear: ['GL_OES_texture_half_float_linear', 1], OES_vertex_array_object: ['GL_OES_vertex_array_object', 1], WEBGL_blend_func_extended: ['GL_EXT_blend_func_extended'], WEBGL_clip_cull_distance: ['GL_ANGLE_clip_cull_distance', 2], WEBGL_color_buffer_float: ['GL_CHROMIUM_color_buffer_float_rgba', 1],
  WEBGL_compressed_texture_astc: ['GL_KHR_texture_compression_astc_ldr'], WEBGL_compressed_texture_etc: ['GL_ANGLE_compressed_texture_etc'], WEBGL_compressed_texture_etc1: ['GL_OES_compressed_ETC1_RGB8_texture'], WEBGL_compressed_texture_pvrtc: ['GL_IMG_texture_compression_pvrtc'],
  WEBGL_compressed_texture_s3tc: ['GL_EXT_texture_compression_dxt1 GL_ANGLE_texture_compression_dxt3 GL_ANGLE_texture_compression_dxt5'], WEBGL_compressed_texture_s3tc_srgb: ['GL_EXT_texture_compression_s3tc_srgb'], WEBGL_debug_renderer_info: [null], WEBGL_debug_shaders: ['GL_ANGLE_translated_shader_source'],
  WEBGL_depth_texture: ['GL_ANGLE_depth_texture|GL_OES_depth_texture', 1], WEBGL_draw_buffers: ['GL_EXT_draw_buffers', 1], WEBGL_lose_context: [null], WEBGL_multi_draw: ['GL_ANGLE_multi_draw'], WEBGL_polygon_mode: ['GL_ANGLE_polygon_mode'], WEBGL_provoking_vertex: ['GL_ANGLE_provoking_vertex', 2],
  WEBGL_render_shared_exponent: ['GL_QCOM_render_shared_exponent', 2], WEBGL_stencil_texturing: ['GL_ANGLE_stencil_texturing', 2],
};
/** Switched on together with another one, as the standard says. */
const GLImplied = { OES_texture_float: ['WEBGL_color_buffer_float', 'EXT_float_blend'], OES_texture_half_float: ['EXT_color_buffer_half_float'], WEBGL_color_buffer_float: ['EXT_float_blend'], EXT_color_buffer_float: ['EXT_float_blend'], WEBGL_multi_draw: ['ANGLE_instanced_arrays'] };
/** What `enable` knows only with an extension. */
const GLSwitches = { 0x864F: 'EXT_depth_clamp', 0x2A02: 'WEBGL_polygon_mode' }; for (let i = 0; i < 8; i++) GLSwitches[0x3000 + i] = 'WEBGL_clip_cull_distance';
/** What `getParameter` knows only with an extension, and how it answers. In WebGL 2 the ones with `1` need none. */
const GLMore = {
  0x8E5B: ['f', 'OES_shader_multisample_interpolation'], 0x8E5C: ['f', 'OES_shader_multisample_interpolation'], 0x8E5D: ['i', 'OES_shader_multisample_interpolation'],
  0x84FF: ['f', 'EXT_texture_filter_anisotropic'], 0x8FBB: ['b', 'EXT_disjoint_timer_query', 'EXT_disjoint_timer_query_webgl2'], 0x8E28: ['g', 'EXT_disjoint_timer_query', 'EXT_disjoint_timer_query_webgl2'], 0x8E1B: ['f', 'EXT_polygon_offset_clamp'],
  0x935C: ['i', 'EXT_clip_control'], 0x935D: ['i', 'EXT_clip_control'], 0x8E4F: ['i', 'WEBGL_provoking_vertex'], 0xB40: ['i', 'WEBGL_polygon_mode'], 0x2A02: ['b', 'WEBGL_polygon_mode'], 0x864F: ['b', 'EXT_depth_clamp'], 0x88FC: ['i', 'WEBGL_blend_func_extended'],
  0xD32: ['i', 'WEBGL_clip_cull_distance'], 0x82F9: ['i', 'WEBGL_clip_cull_distance'], 0x82FA: ['i', 'WEBGL_clip_cull_distance'],
};
for (let i = 0; i < 8; i++) GLMore[0x3000 + i] = ['b', 'WEBGL_clip_cull_distance'];
const GLFirst = { 0x85B5: 'OES_vertex_array_object', 0x8B8B: 'OES_standard_derivatives', 0x8824: 'WEBGL_draw_buffers', 0x8CDF: 'WEBGL_draw_buffers' }; for (let i = 0; i < 16; i++) GLFirst[0x8825 + i] = 'WEBGL_draw_buffers';

// How getParameter answers: i number, f, b, u unsigned, s text, g 64 bits, I/F/B + count: a list, o + class: an object.
const GLAnswers = {};
{
  const put = (how, names) => { for (const n of names.split(' ')) GLAnswers[GLN[n]] = how; };
  put('i', 'ACTIVE_TEXTURE BLEND_DST_ALPHA BLEND_DST_RGB BLEND_EQUATION BLEND_EQUATION_ALPHA BLEND_EQUATION_RGB BLEND_SRC_ALPHA BLEND_SRC_RGB CULL_FACE_MODE DEPTH_FUNC FRONT_FACE GENERATE_MIPMAP_HINT IMPLEMENTATION_COLOR_READ_FORMAT IMPLEMENTATION_COLOR_READ_TYPE PACK_ALIGNMENT UNPACK_ALIGNMENT STENCIL_BACK_FAIL STENCIL_BACK_FUNC STENCIL_BACK_PASS_DEPTH_FAIL STENCIL_BACK_PASS_DEPTH_PASS STENCIL_BACK_REF STENCIL_CLEAR_VALUE STENCIL_FAIL STENCIL_FUNC STENCIL_PASS_DEPTH_FAIL STENCIL_PASS_DEPTH_PASS STENCIL_REF RED_BITS GREEN_BITS BLUE_BITS ALPHA_BITS DEPTH_BITS STENCIL_BITS SUBPIXEL_BITS SAMPLE_BUFFERS SAMPLES MAX_COMBINED_TEXTURE_IMAGE_UNITS MAX_CUBE_MAP_TEXTURE_SIZE MAX_FRAGMENT_UNIFORM_VECTORS MAX_RENDERBUFFER_SIZE MAX_TEXTURE_IMAGE_UNITS MAX_TEXTURE_SIZE MAX_VARYING_VECTORS MAX_VERTEX_ATTRIBS MAX_VERTEX_TEXTURE_IMAGE_UNITS MAX_VERTEX_UNIFORM_VECTORS DRAW_BUFFER0 DRAW_BUFFER1 DRAW_BUFFER2 DRAW_BUFFER3 DRAW_BUFFER4 DRAW_BUFFER5 DRAW_BUFFER6 DRAW_BUFFER7 FRAGMENT_SHADER_DERIVATIVE_HINT MAX_3D_TEXTURE_SIZE MAX_ARRAY_TEXTURE_LAYERS MAX_COLOR_ATTACHMENTS MAX_COMBINED_UNIFORM_BLOCKS MAX_DRAW_BUFFERS MAX_ELEMENTS_INDICES MAX_ELEMENTS_VERTICES MAX_FRAGMENT_INPUT_COMPONENTS MAX_FRAGMENT_UNIFORM_BLOCKS MAX_FRAGMENT_UNIFORM_COMPONENTS MAX_PROGRAM_TEXEL_OFFSET MAX_SAMPLES MAX_TRANSFORM_FEEDBACK_INTERLEAVED_COMPONENTS MAX_TRANSFORM_FEEDBACK_SEPARATE_ATTRIBS MAX_TRANSFORM_FEEDBACK_SEPARATE_COMPONENTS MAX_UNIFORM_BUFFER_BINDINGS MAX_VARYING_COMPONENTS MAX_VERTEX_OUTPUT_COMPONENTS MAX_VERTEX_UNIFORM_BLOCKS MAX_VERTEX_UNIFORM_COMPONENTS MIN_PROGRAM_TEXEL_OFFSET PACK_ROW_LENGTH PACK_SKIP_PIXELS PACK_SKIP_ROWS READ_BUFFER UNIFORM_BUFFER_OFFSET_ALIGNMENT UNPACK_IMAGE_HEIGHT UNPACK_ROW_LENGTH UNPACK_SKIP_IMAGES UNPACK_SKIP_PIXELS UNPACK_SKIP_ROWS');
  put('u', 'STENCIL_BACK_VALUE_MASK STENCIL_BACK_WRITEMASK STENCIL_VALUE_MASK STENCIL_WRITEMASK');
  put('g', 'MAX_ELEMENT_INDEX MAX_UNIFORM_BLOCK_SIZE MAX_COMBINED_FRAGMENT_UNIFORM_COMPONENTS MAX_COMBINED_VERTEX_UNIFORM_COMPONENTS MAX_SERVER_WAIT_TIMEOUT');
  put('f', 'DEPTH_CLEAR_VALUE LINE_WIDTH POLYGON_OFFSET_FACTOR POLYGON_OFFSET_UNITS SAMPLE_COVERAGE_VALUE MAX_TEXTURE_LOD_BIAS');
  put('b', 'BLEND CULL_FACE DEPTH_TEST DEPTH_WRITEMASK DITHER POLYGON_OFFSET_FILL SAMPLE_COVERAGE_INVERT SCISSOR_TEST STENCIL_TEST SAMPLE_ALPHA_TO_COVERAGE SAMPLE_COVERAGE RASTERIZER_DISCARD TRANSFORM_FEEDBACK_ACTIVE TRANSFORM_FEEDBACK_PAUSED');
  put('F2', 'ALIASED_LINE_WIDTH_RANGE ALIASED_POINT_SIZE_RANGE DEPTH_RANGE'); put('F4', 'BLEND_COLOR COLOR_CLEAR_VALUE'); put('I2', 'MAX_VIEWPORT_DIMS'); put('I4', 'SCISSOR_BOX VIEWPORT'); put('B4', 'COLOR_WRITEMASK');
  put('o0', 'ARRAY_BUFFER_BINDING ELEMENT_ARRAY_BUFFER_BINDING COPY_READ_BUFFER_BINDING COPY_WRITE_BUFFER_BINDING PIXEL_PACK_BUFFER_BINDING PIXEL_UNPACK_BUFFER_BINDING TRANSFORM_FEEDBACK_BUFFER_BINDING UNIFORM_BUFFER_BINDING');
  put('o1', 'TEXTURE_BINDING_2D TEXTURE_BINDING_CUBE_MAP TEXTURE_BINDING_2D_ARRAY TEXTURE_BINDING_3D'); put('o2', 'FRAMEBUFFER_BINDING READ_FRAMEBUFFER_BINDING'); put('o3', 'RENDERBUFFER_BINDING'); put('o4', 'VERTEX_ARRAY_BINDING'); put('o5', 'SAMPLER_BINDING'); put('o7', 'TRANSFORM_FEEDBACK_BINDING'); put('p', 'CURRENT_PROGRAM');
}
const enough = 1 << 15;
const lists = { [GLN.FLOAT]: [Float32Array], [GLN.UNSIGNED_BYTE]: [Uint8Array, Uint8ClampedArray], [GLN.BYTE]: [Int8Array], [GLN.UNSIGNED_SHORT]: [Uint16Array], [GLN.SHORT]: [Int16Array], [GLN.UNSIGNED_INT]: [Uint32Array], [GLN.INT]: [Int32Array], [GLN.HALF_FLOAT]: [Uint16Array], [GLN.UNSIGNED_SHORT_5_6_5]: [Uint16Array], [GLN.UNSIGNED_SHORT_4_4_4_4]: [Uint16Array], [GLN.UNSIGNED_SHORT_5_5_5_1]: [Uint16Array],
  [GLN.UNSIGNED_INT_2_10_10_10_REV]: [Uint32Array], [GLN.UNSIGNED_INT_10F_11F_11F_REV]: [Uint32Array], [GLN.UNSIGNED_INT_5_9_9_9_REV]: [Uint32Array], [GLN.UNSIGNED_INT_24_8]: [Uint32Array], 0x8D61: [Uint16Array] };
const channels = { 0x1908: 4, 0x8D99: 4, 0x1907: 3, 0x8D98: 3, 0x8227: 2, 0x8228: 2, 0x190A: 2, 0x1903: 1, 0x8D94: 1, 0x1909: 1, 0x1906: 1, 0x1902: 1, 0x84F9: 1 };
/** Bytes of one point. */
const pointSize = (format, type) => ({ [GLN.UNSIGNED_SHORT_5_6_5]: 2, [GLN.UNSIGNED_SHORT_4_4_4_4]: 2, [GLN.UNSIGNED_SHORT_5_5_5_1]: 2, [GLN.UNSIGNED_INT_2_10_10_10_REV]: 4, [GLN.UNSIGNED_INT_10F_11F_11F_REV]: 4, [GLN.UNSIGNED_INT_5_9_9_9_REV]: 4, [GLN.UNSIGNED_INT_24_8]: 4 }[type] ?? (channels[format] ?? 4) * (lists[type]?.[0].BYTES_PER_ELEMENT ?? 1));

/** Both kinds of context. The classes that pages see get copies of these functions below. */
class GLContext {
  #l = new List(); #errors = []; #things = GLKinds.map(() => new Map()); #on = new Map(); #unpack = { flip: false, multiply: false, space: GLN.BROWSER_DEFAULT_WEBGL }; #lost = false; #strings = null; #age = 0;
  constructor(key, s, o, version) {
    ours(key);
    this._s = s; this._version = version; this._age = 0;
    this._o = { alpha: !!(o.alpha ?? true), antialias: !!(o.antialias ?? true), depth: !!(o.depth ?? true), desynchronized: false, failIfMajorPerformanceCaveat: !!o.failIfMajorPerformanceCaveat, powerPreference: ['low-power', 'high-performance'].includes(o.powerPreference) ? o.powerPreference : 'default', premultipliedAlpha: !!(o.premultipliedAlpha ?? true), preserveDrawingBuffer: !!o.preserveDrawingBuffer, stencil: !!o.stencil, xrCompatible: false };
    this._program = null; this._drew = false; this._stale = false; this._open = {}; this._current = []; this._indices = null; this._target = this._reads = null; this._watch = null; this._feeds = 0; this._feedback = null; this._quiet = this._mayReturn = false; this._mask = [true, true, true, true]; this._masks = []; this._scaled = []; this._marks = { cuts: [], solid: false, keeps: false };
    this.#begin();
    // Pages that list the properties of a context should not find ours.
    for (const k of Object.keys(this)) hide(this, k);
  }
  /** A context in ANGLE. */
  #begin() {
    this._c = card.glOpen(JSON.stringify({ ...this._o, version: this._version }), this._s.width, this._s.height); this._watch = card.glWatch(this._c); this._was = this._s.width + 'x' + this._s.height;
    this._room(24); this.#sized(); this._viewport(0, 0, this._w, this._h); this._scissor(0, 0, this._w, this._h);
    // Nothing of the page is in the list yet.
    if (closed) { this.#l.n = 0; this._c.x = this; }
  }
  #sized() { const x = card.glRealSize(this._c); this._w = Math.floor(x / 65536); this._h = x % 65536; }
  get canvas() { return this._s.owner; }
  get drawingBufferWidth() { return this._w; } get drawingBufferHeight() { return this._h; } get drawingBufferFormat() { return this._o.alpha ? 0x8058 : 0x8051; }
  get drawingBufferColorSpace() { return 'srgb'; } set drawingBufferColorSpace(v) {} get unpackColorSpace() { return 'srgb'; } set unpackColorSpace(v) {}
  // The same size again changes nothing here, unlike in 2D.
  _resized() { if (this.#lost || this._was === this._s.width + 'x' + this._s.height) return; this._was = this._s.width + 'x' + this._s.height; this._send(); try { card.glSize(this._c, this._s.width, this._s.height); } catch (e) { native.log('warn', e.message); this._lose(); return; } this.#sized(); this._stale = false; }
  /** A canvas that was shown starts empty again, unless the page wants to keep it: before the first thing that is drawn after that. */
  _begin() { if (this._stale && this._target === null) { this._send(); card.glWipe(this._c); this._stale = false; } this._draws(); }
  _draws() { if (this._drew) return; this._drew = true; if (holds) card.glDraws(this._c); }
  _now(again) { const l = this.#l, n = l.n; l.n = 0; if (n && !this.#lost) card.glNow(this._c, l.u, n, again); }

  // ---- the list of commands
  _send() { const l = this.#l; if (this.#lost) l.n = 0; if (l.n) { const n = l.n; l.n = 0; if (holds) { const { cuts, solid, keeps } = this._marks; this._marks = { cuts: [], solid: false, keeps: false }; card.glRun(this._c, l.u, n, cuts, solid, keeps); } else card.glRun(this._c, l.u, n); } }
  /** What was drawn from one word to another: into the canvas, which the next picture empties, or elsewhere. */
  _mark(from, to) { const m = this._marks; if (this._target === null && !this._o.preserveDrawingBuffer && !this._feeds && !Object.keys(this._open).length) m.cuts.push(from, to); else m.solid = true; }
  _room(k) { const l = this.#l; if (l.n + k > enough) this._send(); l.room(k); return l; }
  _err(code) { if (this.#lost && code !== GLN.CONTEXT_LOST_WEBGL) return null; if (!this.#errors.includes(code)) this.#errors.push(code); return null; }
  _ask(what, a = 0, b = 0, c = 0, d = 0, e = 0, text = '') { this._send(); if (this.#lost) return []; const known = ofCanvas(this, what, a, b); if (known !== undefined) return known; return JSON.parse(card.glAsk(this._c, what, a, b, c, d, e, text)); }
  /** The same for one number. */
  _number(what, a = 0, b = 0) { this._send(); if (!this.#lost) { const known = ofCanvas(this, what, a, b); if (known !== undefined) return known; } return this.#lost ? 0 : card.glNumber(this._c, what, a, b, 0, 0, 0); }
  _kind(x, K) { if (!(x instanceof K)) throw new TypeError(`parameter is not of type '${K.name}'`); return true; }
  /** Whether an object may be used here. */
  _own(x, K) { if (!(x instanceof K)) throw new TypeError(`parameter is not of type '${K.name}'`); if (x._x !== this || x._gone || x._age !== this._age) { if (!this.#lost) this._err(x._gone && x._x === this && (K === WebGLProgram || K === WebGLShader) ? GLN.INVALID_VALUE : GLN.INVALID_OPERATION); return false; } return !this.#lost; }
  getError() { if (this.#lost) return this.#errors.shift() ?? 0; for (const e of this.#errors) this._number('fault', e); this.#errors = []; return this._number('error'); }
  isContextLost() { return this.#lost; }
  getContextAttributes() { return this.#lost ? null : { ...this._o }; }

  // ---- things
  _make(k) { if (this.#lost) { const o = new GLKinds[k](Ours, this, 0); return o; } const id = this._number('make', k), o = new GLKinds[k](Ours, this, id); this.#things[k].set(id, o); return o; }
  _delete(k, x) {
    if (x == null) return; this._kind(x, GLKinds[k]); if (this.#lost) return; if (x._x !== this || x._age !== this._age) return this._err(GLN.INVALID_OPERATION); if (x._gone) return;
    if (k === 6) for (const t in this._open) if (this._open[t] === x) GLContext.prototype.endQuery.call(this, +t);
    if (k === 7 && this._feedback === x && this._number('flag', GLN.TRANSFORM_FEEDBACK_ACTIVE)) return this._err(GLN.INVALID_OPERATION);
    this._ask('delete', k, x._id); x._gone = true; // It stays in the list until its number is used again: a vertex array, for example, can still have it, and tells it to the page.
   
    if (k === 2 && x === this._target) this._target = null; if (k === 2 && x === this._reads) this._reads = null;
    if (k === 4 && x === this.#array) this.#array = null;
  }
  _is(k, x) { if (x == null) return false; this._kind(x, GLKinds[k]); return x._x === this && x._age === this._age && !x._gone && !this.#lost && x._id !== 0 && !!this._ask('is', x._id, k); }
  createShader(type) { if (this.#lost) return new WebGLShader(Ours, this, 0); const id = this._number('shader', type); if (!id) return null; const s = new WebGLShader(Ours, this, id); keep(s, '_type', type); keep(s, '_source', ''); keep(s, '_held', 0); keep(s, '_deleted', false); return s; }
  createProgram() { const p = new WebGLProgram(Ours, this, this.#lost ? 0 : this._number('program')); keep(p, '_link', 0); keep(p, '_shaders', []); keep(p, '_deleted', false); keep(p, '_good'); keep(p, '_types'); return p; }
  deleteShader(s) { if (s == null) return; this._kind(s, WebGLShader); if (this.#lost) return; if (s._x !== this || s._age !== this._age) return this._err(GLN.INVALID_OPERATION); if (!s._deleted) { this._ask('delete', 100, s._id); s._deleted = true; if (!s._held) s._gone = true; } }
  deleteProgram(p) { if (p == null) return; this._kind(p, WebGLProgram); if (this.#lost) return; if (p._x !== this || p._age !== this._age) return this._err(GLN.INVALID_OPERATION); if (!p._deleted) { this._ask('delete', 101, p._id); p._deleted = true; if (this._program !== p) this.#end(p); } }
  #end(p) { p._gone = true; for (const s of p._shaders) { s._held--; if (s._deleted && !s._held) s._gone = true; } }
  attachShader(p, s) { if (!this._own(p, WebGLProgram) || !this._own(s, WebGLShader)) return; if (p._shaders.some((x) => x._type === s._type)) return this._err(GLN.INVALID_OPERATION); p._shaders.push(s); s._held++; this._attachShader(p, s); }
  detachShader(p, s) { if (!this._own(p, WebGLProgram) || !this._own(s, WebGLShader)) return; const i = p._shaders.indexOf(s); if (i < 0) return this._err(GLN.INVALID_OPERATION); p._shaders.splice(i, 1); this._detachShader(p, s); s._held--; if (s._deleted && !s._held) s._gone = true; }
  useProgram(p) { if (p != null && !this._own(p, WebGLProgram)) return; const old = this._program; if (p && !p._ok()) return this._err(GLN.INVALID_OPERATION); this._useProgram(p); if (this._feeds && !this._number('flag', GLN.TRANSFORM_FEEDBACK_PAUSED)) return; this._program = p ?? null; if (old && old !== p && old._deleted) this.#end(old); }
  linkProgram(p) { if (!this._own(p, WebGLProgram)) return; p._link++; p._good = p._types = undefined; this._linkProgram(p); }
  getAttachedShaders(p) { return this._own(p, WebGLProgram) ? p._shaders.slice() : null; }
  isShader(s) { if (s == null) return false; this._kind(s, WebGLShader); return s._x === this && s._age === this._age && !s._gone && !this.#lost; }
  isProgram(p) { if (p == null) return false; this._kind(p, WebGLProgram); return p._x === this && p._age === this._age && !p._gone && !this.#lost; }

  // ---- shaders and programs
  shaderSource(s, text) { if (this._own(s, WebGLShader)) { s._source = String(text); this._ask('source', s._id, 0, 0, 0, 0, s._source); } }
  getShaderSource(s) { return this._own(s, WebGLShader) ? s._source : null; }
  getShaderInfoLog(s) { return this._own(s, WebGLShader) ? this._ask('shaderLog', s._id) : null; }
  getProgramInfoLog(p) { return this._own(p, WebGLProgram) ? this._ask('programLog', p._id) : null; }
  getShaderParameter(s, n) {
    if (!this._own(s, WebGLShader)) return null;
    if (n === GLN.SHADER_TYPE) return s._type; if (n === GLN.DELETE_STATUS) return !!s._deleted;
    if (n !== GLN.COMPILE_STATUS && !(n === 0x91B1 && this.#on.has('KHR_parallel_shader_compile'))) return this._err(GLN.INVALID_ENUM);
    return !!this._ask('shaderValue', s._id, n)[0];
  }
  getProgramParameter(p, n) {
    if (!this._own(p, WebGLProgram)) return null;
    switch (n) {
      case GLN.DELETE_STATUS: return !!p._deleted;
      case GLN.LINK_STATUS: case GLN.VALIDATE_STATUS: return !!this._ask('programValue', p._id, n)[0];
      case GLN.ATTACHED_SHADERS: case GLN.ACTIVE_ATTRIBUTES: case GLN.ACTIVE_UNIFORMS: case GLN.ACTIVE_UNIFORM_BLOCKS: case GLN.TRANSFORM_FEEDBACK_BUFFER_MODE: case GLN.TRANSFORM_FEEDBACK_VARYINGS: return this._ask('programValue', p._id, n)[0] ?? 0;
      case 0x91B1: if (this.#on.has('KHR_parallel_shader_compile')) return !!this._ask('programValue', p._id, n)[0];
    }
    return this._err(GLN.INVALID_ENUM);
  }
  #active(p, i, what) { if (!this._own(p, WebGLProgram)) return null; const r = this._ask('active', p._id, i, what); return r ? new WebGLActiveInfo(Ours, ...r) : null; }
  getActiveUniform(p, i) { return this.#active(p, i, 0); }
  getActiveAttrib(p, i) { return this.#active(p, i, 1); }
  getTransformFeedbackVarying(p, i) { return this.#active(p, i, 2); }
  #name(n) { if (n.length > (this._version === 2 ? 1024 : 256)) { this._err(GLN.INVALID_VALUE); return false; } if (/[^\t-\r -~]|["$`@\\']/.test(n)) { this._err(GLN.INVALID_VALUE); return false; } return true; }
  getUniformLocation(p, name) {
    if (!this._own(p, WebGLProgram)) return null; name = String(name);
    if (!this.#name(name)) return null; if (/^(webgl_|_webgl_|gl_)/.test(name)) return null;
    const id = this._ask('place', p._id, 0, 0, 0, 0, name); return id >= 0 ? new WebGLUniformLocation(Ours, p, id, name) : null;
  }
  getAttribLocation(p, name) { if (!this._own(p, WebGLProgram)) return -1; if (!this.#name(name) || /^(webgl_|_webgl_|gl_)/.test(name)) return -1; return this._ask('attributePlace', p._id, 0, 0, 0, 0, name); }
  bindAttribLocation(p, i, name) { if (!this._own(p, WebGLProgram) || !this.#name(name)) return; if (/^(webgl_|_webgl_|gl_)/.test(name)) return this._err(GLN.INVALID_OPERATION); this._ask('bindAttribute', p._id, i, 0, 0, 0, name); }
  getFragDataLocation(p, name) { return this._own(p, WebGLProgram) ? this._ask('outputPlace', p._id, 0, 0, 0, 0, name) : -1; }
  getUniformBlockIndex(p, name) { return this._own(p, WebGLProgram) ? this._ask('blockIndex', p._id, 0, 0, 0, 0, name) : null; }
  getActiveUniformBlockName(p, i) { if (!this._own(p, WebGLProgram)) return null; return this._ask('blockName', p._id, i); }
  getActiveUniformBlockParameter(p, i, n) {
    if (!this._own(p, WebGLProgram)) return null;
    if (![0x8A3F, 0x8A40, 0x8A42, 0x8A43, 0x8A44, 0x8A46].includes(n)) return this._err(GLN.INVALID_ENUM);
    const r = this._ask('block', p._id, i, n); if (!r.length && n !== 0x8A43) return null;
    return n === 0x8A43 ? new Uint32Array(r) : n === 0x8A44 || n === 0x8A46 ? !!r[0] : r[0];
  }
  getUniformIndices(p, names) { return this._own(p, WebGLProgram) ? this._ask('uniformIndices', p._id, 0, 0, 0, 0, JSON.stringify([...names])) : null; }
  getActiveUniforms(p, which, n) { if (!this._own(p, WebGLProgram)) return null; if (![0x8A37, 0x8A38, 0x8A3A, 0x8A3B, 0x8A3C, 0x8A3D, 0x8A3E].includes(n)) return this._err(GLN.INVALID_ENUM); const count = this._ask('programValue', p._id, GLN.ACTIVE_UNIFORMS)[0]; if ([...which].some((x) => x >= count)) return this._err(GLN.INVALID_VALUE); const r = this._ask('uniforms', p._id, n, 0, 0, 0, JSON.stringify([...which])); return n === 0x8A3E ? r.map(Boolean) : r; }
  transformFeedbackVaryings(p, names, mode) { if (this._own(p, WebGLProgram)) this._ask('varyings', p._id, mode, 0, 0, 0, JSON.stringify([...names])); }
  getUniform(p, l) {
    if (!this._own(p, WebGLProgram)) return null; if (!(l instanceof WebGLUniformLocation)) throw new TypeError("parameter 2 is not of type 'WebGLUniformLocation'");
    if (l._p !== p || l._link !== p._link) return this._err(GLN.INVALID_OPERATION);
    if (!p._types) { p._types = new Map(); const n = this._ask('programValue', p._id, GLN.ACTIVE_UNIFORMS)[0] ?? 0; for (let i = 0; i < n; i++) { const u = this.#active(p, i, 0); if (u) p._types.set(u.name.replace(/\[0\]$/, ''), u.type); } }
    const t = p._types.get(l._name) ?? p._types.get(l._name.replace(/\[\d+\]$/, '')); if (t === undefined) return null;
    {
      const f = (k) => new Float32Array(this._ask('uniformFloat', p._id, l._id).slice(0, k));
      const sized = { [GLN.FLOAT_VEC2]: 2, [GLN.FLOAT_VEC3]: 3, [GLN.FLOAT_VEC4]: 4, [GLN.FLOAT_MAT2]: 4, [GLN.FLOAT_MAT3]: 9, [GLN.FLOAT_MAT4]: 16, [GLN.FLOAT_MAT2x3]: 6, [GLN.FLOAT_MAT2x4]: 8, [GLN.FLOAT_MAT3x2]: 6, [GLN.FLOAT_MAT3x4]: 12, [GLN.FLOAT_MAT4x2]: 8, [GLN.FLOAT_MAT4x3]: 12 }[t];
      if (t === GLN.FLOAT) return f(1)[0]; if (sized) return f(sized);
      const u4 = { [GLN.UNSIGNED_INT]: 1, [GLN.UNSIGNED_INT_VEC2]: 2, [GLN.UNSIGNED_INT_VEC3]: 3, [GLN.UNSIGNED_INT_VEC4]: 4 }[t];
      if (u4) { const r = this._ask('uniformUint', p._id, l._id); return u4 === 1 ? r[0] : new Uint32Array(r.slice(0, u4)); }
      const r = this._ask('uniformInt', p._id, l._id), b = { [GLN.BOOL]: 1, [GLN.BOOL_VEC2]: 2, [GLN.BOOL_VEC3]: 3, [GLN.BOOL_VEC4]: 4 }[t], v = { [GLN.INT_VEC2]: 2, [GLN.INT_VEC3]: 3, [GLN.INT_VEC4]: 4 }[t];
      return b === 1 ? !!r[0] : b ? r.slice(0, b).map(Boolean) : v ? new Int32Array(r.slice(0, v)) : r[0];
    }
  }

  // ---- questions
  #any(list) { return list.some((n) => this.#on.has(n)); }
  getParameter(n) {
    if (this.#lost) return null; const second = this._version === 2;
    switch (n) {
      case GLN.VERSION: return second ? 'WebGL 2.0 (OpenGL ES 3.0)' : 'WebGL 1.0 (OpenGL ES 2.0)';
      case GLN.SHADING_LANGUAGE_VERSION: return second ? 'WebGL GLSL ES 3.00' : 'WebGL GLSL ES 1.0';
      case GLN.COLOR_WRITEMASK: return this._ask('flags', n).map((x) => x !== 0); case GLN.ALPHA_BITS: if (!this._o.alpha && !this._target) return 0; break;
      case GLN.DEPTH_BITS: if (!this._o.depth && !this._target) return 0; break; case GLN.STENCIL_BITS: if (!this._o.stencil && !this._target) return 0; break;
      case GLN.VENDOR: return 'WebKit'; case GLN.RENDERER: return 'WebKit WebGL';
      case GLN.UNPACK_FLIP_Y_WEBGL: return this.#unpack.flip; case GLN.UNPACK_PREMULTIPLY_ALPHA_WEBGL: return this.#unpack.multiply; case GLN.UNPACK_COLORSPACE_CONVERSION_WEBGL: return this.#unpack.space;
      case GLN.COMPRESSED_TEXTURE_FORMATS: return new Uint32Array(this.#formats());
      case GLN.CURRENT_PROGRAM: return this._program;
      case GLN.MAX_CLIENT_WAIT_TIMEOUT_WEBGL: if (second) return 0; break;
      case 37445: case 37446: if (this.#on.has('WEBGL_debug_renderer_info')) return this._ask('string', n === 37445 ? GLN.VENDOR : GLN.RENDERER); break;
    }
    let how; const more = GLMore[n];
    if (more) how = this.#any(more.slice(1)) && more[0];
    else if (second || !secondValues.has(n) || GLFirst[n] && this.#on.has(GLFirst[n])) how = GLAnswers[n];
    if (!how) return this._err(GLN.INVALID_ENUM);
    const k = how[1] | 0;
    switch (how[0]) {
      case 'i': return this._ask('ints', n)[0] ?? null; case 'u': return this._ask('ints', n)[0] >>> 0; case 'g': return this._ask('longs', n)[0] ?? null; case 'f': return this._ask('floats', n)[0] ?? null; case 'b': return !!this._ask('flags', n)[0];
      case 'I': return new Int32Array(this._ask('ints', n)); case 'F': return new Float32Array(this._ask('floats', n)); case 'B': return this._ask('flags', n).map(Boolean);
      case 'o': return this.#things[k].get(this._ask('ints', n)[0]) ?? null;
    }
  }
  #formats() { const out = []; for (const e of this.#on.keys()) if (/compress/.test(e) && GL_EXTENSION_NAMES[e]) out.push(...Object.values(numbers(GL_EXTENSION_NAMES[e]))); return out; }
  #switch(n) { if (GLSwitches[n] ? this.#on.has(GLSwitches[n]) : [GLN.BLEND, GLN.CULL_FACE, GLN.DEPTH_TEST, GLN.DITHER, GLN.POLYGON_OFFSET_FILL, GLN.SAMPLE_ALPHA_TO_COVERAGE, GLN.SAMPLE_COVERAGE, GLN.SCISSOR_TEST, GLN.STENCIL_TEST].includes(n) || n === GLN.RASTERIZER_DISCARD && this._version === 2) return true; this._err(GLN.INVALID_ENUM); return false; }
  isEnabled(n) { return !this.#lost && this.#switch(n) && !!this._ask('flags', n)[0]; }
  enable(n) { if (this.#switch(n)) this._enable(n); }
  disable(n) { if (this.#switch(n)) this._disable(n); }
  getIndexedParameter(n, i) {
    if (this.#lost) return null;
    if (n === GLN.UNIFORM_BUFFER_BINDING || n === GLN.TRANSFORM_FEEDBACK_BUFFER_BINDING) { const r = this._ask('indexed', n, i)[0]; return r === undefined ? null : this.#things[0].get(r) ?? null; }
    if ([GLN.UNIFORM_BUFFER_SIZE, GLN.UNIFORM_BUFFER_START, GLN.TRANSFORM_FEEDBACK_BUFFER_SIZE, GLN.TRANSFORM_FEEDBACK_BUFFER_START].includes(n)) return this._ask('indexedLong', n, i)[0] ?? null;
    if (this.#on.has('OES_draw_buffers_indexed')) {
      if (n === GLN.COLOR_WRITEMASK) { if (!(i >= 0 && i < this._ask('ints', GLN.MAX_DRAW_BUFFERS)[0])) return this._err(GLN.INVALID_VALUE); return (this._masks[i] ?? this._mask).slice(); }
      if ([GLN.BLEND_EQUATION_RGB, GLN.BLEND_EQUATION_ALPHA, GLN.BLEND_SRC_RGB, GLN.BLEND_SRC_ALPHA, GLN.BLEND_DST_RGB, GLN.BLEND_DST_ALPHA].includes(n)) return this._ask('indexed', n, i)[0] ?? null;
    }
    return this._err(GLN.INVALID_ENUM);
  }
  getBufferParameter(t, n) { if (n !== GLN.BUFFER_SIZE && n !== GLN.BUFFER_USAGE) return this._err(GLN.INVALID_ENUM); return this._ask('buffer', t, n)[0] ?? null; }
  #texture(n) {
    if ([GLN.TEXTURE_MAG_FILTER, GLN.TEXTURE_MIN_FILTER, GLN.TEXTURE_WRAP_S, GLN.TEXTURE_WRAP_T].includes(n)) return true;
    if (n === 0x84FE ? this.#on.has('EXT_texture_filter_anisotropic') : n === 0x90EA ? this.#on.has('WEBGL_stencil_texturing') : this._version === 2 && [GLN.TEXTURE_WRAP_R, GLN.TEXTURE_BASE_LEVEL, GLN.TEXTURE_MAX_LEVEL, GLN.TEXTURE_COMPARE_FUNC, GLN.TEXTURE_COMPARE_MODE, GLN.TEXTURE_IMMUTABLE_FORMAT, GLN.TEXTURE_IMMUTABLE_LEVELS, GLN.TEXTURE_MIN_LOD, GLN.TEXTURE_MAX_LOD].includes(n)) return true;
    this._err(GLN.INVALID_ENUM); return false;
  }
  texParameteri(t, n, v) { if (this.#texture(n)) this._texParameteri(t, n, v); }
  texParameterf(t, n, v) { if (this.#texture(n)) this._texParameterf(t, n, v); }
  getTexParameter(t, n) { if (!this.#texture(n)) return null; const r = this._ask([0x813A, 0x813B, 0x84FE].includes(n) ? 'textureFloat' : 'texture', t, n)[0]; return r === undefined ? null : n === GLN.TEXTURE_IMMUTABLE_FORMAT ? !!r : r; }
  getSamplerParameter(s, n) { if (!this._own(s, WebGLSampler)) return null; return this._ask([0x813A, 0x813B, 34046].includes(n) ? 'samplerFloat' : 'sampler', s._id, n)[0] ?? null; }
  getRenderbufferParameter(t, n) {
    if (this.#lost) return null; const r = this._ask('renderbuffer', t, n)[0]; if (r === undefined) return null;
    if (n === GLN.RENDERBUFFER_INTERNAL_FORMAT && r === GLN.DEPTH24_STENCIL8 && this.#things[3].get(this._number('int', GLN.RENDERBUFFER_BINDING))?._loose) return GLN.DEPTH_STENCIL; return r;
  }
  getFramebufferAttachmentParameter(t, a, n) {
    if (this.#lost) return null;
    // Depth and stencil together: ANGLE compares their layers too, the standard only the objects.
    if (this._version === 2 && a === GLN.DEPTH_STENCIL_ATTACHMENT) {
      const [d, s] = [GLN.DEPTH_ATTACHMENT, GLN.STENCIL_ATTACHMENT].map((x) => this.getFramebufferAttachmentParameter(t, x, GLN.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME));
      return d !== s || n === 0x8211 ? this._err(GLN.INVALID_OPERATION) : this.getFramebufferAttachmentParameter(t, GLN.DEPTH_ATTACHMENT, n);
    }
    if (this._version === 2 && n !== GLN.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE && (t === GLN.READ_FRAMEBUFFER ? this._reads : this._target) && this._ask('attachment', t, a, GLN.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE)[0] === 0) return n === GLN.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME ? null : this._err(GLN.INVALID_OPERATION);
    const r = this._ask('attachment', t, a, n)[0]; if (r === undefined || n !== GLN.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME) return r ?? null;
    const kind = this._ask('attachment', t, a, GLN.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE)[0]; return this.#things[kind === GLN.TEXTURE ? 1 : 3].get(r) ?? null;
  }
  getInternalformatParameter(t, f, n) { if (n !== GLN.SAMPLES) return this._err(GLN.INVALID_ENUM); const count = this._ask('samples', t, f, 0x9380)[0]; if (count === undefined) return null; return new Int32Array(count ? this._ask('samples', t, f, n).slice(0, count) : []); }
  getVertexAttrib(i, n) {
    if (this.#lost) return null;
    if (n === GLN.CURRENT_VERTEX_ATTRIB) { const T = this._current[i], r = this._ask(T === 'i' ? 'attributeInt' : T === 'u' ? 'attributeUint' : 'attributeFloat', i, n); return r.length ? new (T === 'i' ? Int32Array : T === 'u' ? Uint32Array : Float32Array)(r) : null; }
    if (this._version === 1 && (n === GLN.VERTEX_ATTRIB_ARRAY_INTEGER || n === GLN.VERTEX_ATTRIB_ARRAY_DIVISOR && !this.#on.has('ANGLE_instanced_arrays'))) return this._err(GLN.INVALID_ENUM);
    const r = this._ask('attribute', i, n)[0]; if (r === undefined) return null; if (n === GLN.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) return this.#things[0].get(r) ?? null;
    if (n === GLN.VERTEX_ATTRIB_ARRAY_NORMALIZED) return !!(this.#array ?? this)._scaled?.[i];
    return [GLN.VERTEX_ATTRIB_ARRAY_ENABLED, GLN.VERTEX_ATTRIB_ARRAY_INTEGER].includes(n) ? !!r : r;
  }
  getVertexAttribOffset(i, n) { return this._number('attributeOffset', i, n); }
  getShaderPrecisionFormat(s, p) { if (this.#lost) return null; if (![GLN.VERTEX_SHADER, GLN.FRAGMENT_SHADER].includes(s) || !(p >= 0x8DF0 && p <= 0x8DF5)) return this._err(GLN.INVALID_ENUM); return new WebGLShaderPrecisionFormat(Ours, ...this._ask('precision', s, p)); }
  checkFramebufferStatus(t) { return this.#lost ? GLN.FRAMEBUFFER_UNSUPPORTED : this._number('status', t); }

  // ---- extensions
  getSupportedExtensions() {
    if (this.#lost) return null;
    this.#strings ??= new Set(`${this._ask('string', 0x1F03)} ${this._ask('string', 0x93A8)}`.split(' '));
    return Object.keys(GLExtensions).filter((n) => { const [real, only] = GLExtensions[n]; return (!only || only === this._version) && (real === null || real.split(' ').every((x) => x.split('|').some((y) => this.#strings.has(y)))); });
  }
  getExtension(name) {
    if (this.#lost) return null; name = String(name).toLowerCase();
    for (const [n, e] of this.#on) if (n.toLowerCase() === name) return e;
    const real = this.getSupportedExtensions().find((n) => n.toLowerCase() === name); if (!real) return null;
    for (const n of GLExtensions[real][0]?.split(/[ |]/) ?? []) if (this.#strings.has(n)) this._ask('request', 0, 0, 0, 0, 0, n);
    if (real === 'WEBGL_color_buffer_float' && this.#strings.has('GL_CHROMIUM_color_buffer_float_rgb')) this._ask('request', 0, 0, 0, 0, 0, 'GL_CHROMIUM_color_buffer_float_rgb');
    const e = Object.create(extensionKinds[real] ??= Object.defineProperty({}, Symbol.toStringTag, { value: real }));
    for (const [k, v] of Object.entries(numbers(GL_EXTENSION_NAMES[real] ?? ''))) Object.defineProperty(e, k, { value: v, enumerable: true });
    Object.assign(e, GLFunctions[real]?.(this)); this.#on.set(real, e);
    for (const n of GLImplied[real] ?? []) this.getExtension(n);
    return e;
  }
  _lose(quiet = false) {
    if (this.#lost) return this._err(GLN.INVALID_OPERATION);
    this._send(); this.#lost = true; this._quiet = quiet; this._mayReturn = false; this._age++; this.#errors = [GLN.CONTEXT_LOST_WEBGL]; for (const m of this.#things) m.clear();
    card.glClose(this._c);
    later(() => { const e = new WebGLContextEvent('webglcontextlost', { cancelable: true }); this.canvas.dispatchEvent(e); this._mayReturn = e.defaultPrevented; });
  }
  _restore() {
    if (!this.#lost || !this._mayReturn) return this._err(GLN.INVALID_OPERATION);
    later(() => {
      if (!this.#lost) return;
      this.#lost = false; this.#errors = []; this.#on.clear(); this.#strings = null; this.#l.n = 0; this._program = this._target = this._reads = this._indices = this.#array = null; this.#at = {}; this._current = []; this._mask = [true, true, true, true]; this._masks = []; this._scaled = []; this._feeds = 0; this._open = {}; this._drew = this._stale = false; this.#unpack = { flip: false, multiply: false, space: GLN.BROWSER_DEFAULT_WEBGL }; this.#align = 4; this.#row = 0;
      try { this.#begin(); } catch (e) { this.#lost = true; native.log('warn', e.message); return; }
      this.canvas.dispatchEvent(new WebGLContextEvent('webglcontextrestored'));
    });
  }

  // ---- queries and fences: an answer may come only after the task that asked
  #timer() { return this.#any(['EXT_disjoint_timer_query_webgl2', 'EXT_disjoint_timer_query']); }
  getQuery(t, n) { if (this.#lost) return null; if (n === 0x8864 && this.#timer()) return this._ask('query', t, n)[0] ?? null; if (n !== GLN.CURRENT_QUERY) return this._err(GLN.INVALID_ENUM); if (t === 0x8E28 && this.#timer()) return null; const r = this._ask('query', t, n)[0]; return this.#things[6].get(r) ?? null; }
  getQueryParameter(q, n) {
    if (!this._own(q, WebGLQuery)) return null; if (n !== GLN.QUERY_RESULT && n !== GLN.QUERY_RESULT_AVAILABLE) return this._err(GLN.INVALID_ENUM);
    if (!q._used || Object.values(this._open).includes(q)) return this._err(GLN.INVALID_OPERATION);
    if (n === GLN.QUERY_RESULT_AVAILABLE) return q._turn !== turn && !!this._ask('queryResult', q._id, n)[0];
    return q._turn === turn ? 0 : this._ask(q._time ? 'queryTime' : 'queryResult', q._id, n)[0] ?? null;
  }
  beginQuery(t, q) { if (!this._own(q, WebGLQuery)) return; if (![0x8C2F, 0x8D6A, 0x8C88].includes(t) && !(t === 0x88BF && this.#timer())) return this._err(GLN.INVALID_ENUM); if (this._open[t] || q._used && q._used !== t) return this._err(GLN.INVALID_OPERATION); q._time = t === 0x88BF; this._beginQuery(t, q); q._used = t; this._open[t] = q; }
  endQuery(t) { this._endQuery(t); const q = this._open[t]; if (q) { q._turn = turn; delete this._open[t]; } }
  _stamp(q, t) { if (!this._own(q, WebGLQuery)) return; if (t !== 0x8E28) return this._err(GLN.INVALID_ENUM); q._time = true; q._used = t; q._turn = turn; this._queryCounterEXT(q, t); }
  fenceSync(c, f) { const id = this._number('fence', c, f); if (!id) return null; const s = new WebGLSync(Ours, this, id); keep(s, '_turn', turn); return s; }
  isSync(s) { if (s == null) return false; this._kind(s, WebGLSync); return s._x === this && s._age === this._age && !s._gone && !this.#lost; }
  deleteSync(s) { if (s == null) return; this._kind(s, WebGLSync); if (this.#lost) return; if (s._x !== this || s._age !== this._age) return this._err(GLN.INVALID_OPERATION); if (!s._gone) { this._ask('fenceDelete', s._id); s._gone = true; } }
  clientWaitSync(s, f, time) { if (!this._own(s, WebGLSync)) return GLN.WAIT_FAILED; if (f & ~1) { this._err(GLN.INVALID_VALUE); return GLN.WAIT_FAILED; } if (time > 0) { this._err(GLN.INVALID_OPERATION); return GLN.WAIT_FAILED; } if (s._turn === turn) { if (f & 1) { this._flush(); this._send(); } return GLN.TIMEOUT_EXPIRED; } return this._number('fenceWait', s._id, f); }
  waitSync(s, f, time) { if (this._own(s, WebGLSync) && (f !== 0 || time !== -1)) this._err(GLN.INVALID_VALUE); }
  getSyncParameter(s, n) { if (!this._own(s, WebGLSync)) return null; if (![GLN.OBJECT_TYPE, GLN.SYNC_STATUS, GLN.SYNC_CONDITION, GLN.SYNC_FLAGS].includes(n)) return this._err(GLN.INVALID_ENUM); return n === GLN.SYNC_STATUS && s._turn === turn ? GLN.UNSIGNALED : this._number('fenceValue', s._id, n); }

  // ---- numbers in lists
  _place(l) { if (l === null || l === undefined) return false; if (!(l instanceof WebGLUniformLocation)) throw new TypeError("parameter 1 is not of type 'WebGLUniformLocation'"); if (l._p !== this._program || l._link !== l._p._link) { this._err(GLN.INVALID_OPERATION); return false; } return true; }
  _uniform(op, l, v, each, from = 0, length = 0) {
    if (v === null || typeof v !== 'object') throw new TypeError('a list of numbers is needed'); if (!this._place(l)) return;
    const n = length || v.length - from; if (from > v.length || n < each || n % each || from + n > v.length) return this._err(GLN.INVALID_VALUE);
    const L = this._room(3 + n), to = v instanceof Float32Array || (op - GLSpec.length) < 4 ? L.f : L.u; let k = L.n; L.u[k++] = op; L.u[k++] = l._id; L.u[k++] = n / each;
    if (n > 8 && !from && v.length === n) { to.set(v, k); L.n = k + n; return; }
    for (let i = 0; i < n; i++) to[k++] = v[from + i];
    L.n = k;
  }
  _matrix(op, l, turnAround, v, each, from = 0, length = 0) {
    if (v === null || typeof v !== 'object') throw new TypeError('a list of numbers is needed'); if (!this._place(l)) return; if (turnAround && this._version === 1) return this._err(GLN.INVALID_VALUE);
    const n = length || v.length - from; if (from > v.length || n < each || n % each || from + n > v.length) return this._err(GLN.INVALID_VALUE);
    const L = this._room(4 + n), f = L.f; let k = L.n; L.u[k++] = op; L.u[k++] = l._id; L.u[k++] = n / each; L.u[k++] = turnAround ? 1 : 0;
    // One call is faster than nine steps of the interpreter, and about the same with the JIT.
    if (n > 8 && !from && v.length === n) { f.set(v, k); L.n = k + n; return; }
    for (let i = 0; i < n; i++) f[k++] = v[from + i];
    L.n = k;
  }
  /** Rust always reads four words, whatever is emptied. */
  #clearList(op, b, i, v, from = 0, real) { const n = b === GLN.COLOR ? 4 : 1; if (v.length - from < n || from < 0) return this._err(GLN.INVALID_VALUE); this._begin(); const L = this._room(7); L.add(op, b, i, 0, 0, 0, 0); for (let k = 0; k < n; k++) (real ? L.f : L.u)[L.n - 4 + k] = v[from + k]; if (holds) this._mark(L.n - 7, L.n); }
  clearBufferfv(b, i, v, o) { if (b !== GLN.COLOR && b !== GLN.DEPTH) return this._err(GLN.INVALID_ENUM); this.#clearList(GLOp.clearBufferfv, b, i, v, o, true); }
  clearBufferiv(b, i, v, o) { if (b !== GLN.COLOR && b !== GLN.STENCIL) return this._err(GLN.INVALID_ENUM); this.#clearList(GLOp.clearBufferiv, b, i, v, o); }
  clearBufferuiv(b, i, v, o) { if (b !== GLN.COLOR) return this._err(GLN.INVALID_ENUM); this.#clearList(GLOp.clearBufferuiv, b, i, v, o); }
  clearBufferfi(b, i, d, s) { this._begin(); this._clearBufferfi(b, i, d, s); }
  drawBuffers(list) { const a = [...list]; this._room(2 + a.length).add(GLOp.drawBuffers, a.length, ...a); }
  invalidateFramebuffer(t, list) { const a = [...list]; this._room(3 + a.length).add(GLOp.invalidateFramebuffer, t, a.length, ...a); }
  invalidateSubFramebuffer(t, list, x, y, w, h) { const a = [...list]; this._room(7 + a.length).add(GLOp.invalidateSubFramebuffer, t, a.length, ...a, x, y, w, h); }
  clearDepth(x) { this._clearDepthf(x); }
  depthRange(a, b) { if (a > b) return this._err(GLN.INVALID_OPERATION); this._depthRangef(a, b); }
  pixelStorei(n, v) {
    if (n === GLN.UNPACK_FLIP_Y_WEBGL) this.#unpack.flip = !!v; else if (n === GLN.UNPACK_PREMULTIPLY_ALPHA_WEBGL) this.#unpack.multiply = !!v; else if (n === GLN.UNPACK_COLORSPACE_CONVERSION_WEBGL) { if (v !== 0 && v !== GLN.BROWSER_DEFAULT_WEBGL) return this._err(GLN.INVALID_VALUE); this.#unpack.space = v; }
    else { if (this._version === 1 && n !== GLN.UNPACK_ALIGNMENT && n !== GLN.PACK_ALIGNMENT) return this._err(GLN.INVALID_ENUM); if (n === GLN.UNPACK_ALIGNMENT && [1, 2, 4, 8].includes(v)) this.#align = v; if (n === GLN.UNPACK_ROW_LENGTH && v >= 0) this.#row = v; if (n === 0x806D || n === 0x806E || n === GLN.UNPACK_SKIP_ROWS || n === GLN.UNPACK_SKIP_PIXELS) this.#skips[n] = v; this._pixelStorei(n, v); }
  }
  #align = 4; #row = 0; #skips = {}; #array = null; #at = {};

  // ---- data
  #view(v, from = 0, length = 0, wrong = GLN.INVALID_VALUE) { if (from < 0 || length < 0) { this._err(GLN.INVALID_VALUE); return null; } if (ArrayBuffer.isView(v)) { if (globalThis.SharedArrayBuffer && v.buffer instanceof SharedArrayBuffer) v = shared(v); if (v instanceof DataView) v = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); const k = v.BYTES_PER_ELEMENT ?? 1, all = v.byteLength / k, n = length || all - from; if (from > all || from + n > all) { this._err(wrong); return null; } return [v, from * k, n * k]; } return [v, 0, v.byteLength]; }
  bufferData(t, x, usage, from, length) {
    if (x === null || x === undefined) return this._err(GLN.INVALID_VALUE);
    this._send(); if (this.#lost) return; if (typeof x !== 'object') { x = Math.trunc(+x) || 0; if (x < 0) return this._err(GLN.INVALID_VALUE); return card.glUpload(this._c, 'bufferData', null, x, -1, t, usage); }
    const v = this.#view(x, from, length); if (v) card.glUpload(this._c, 'bufferData', ...v, t, usage);
  }
  bufferSubData(t, offset, x, from, length) { if (x === null || typeof x !== 'object') throw new TypeError('no data'); offset = Math.trunc(+offset) || 0; if (this.#lost) return; if (offset < 0) return this._err(GLN.INVALID_VALUE); this._send(); const v = this.#view(x, from, length); if (v) card.glUpload(this._c, 'bufferSubData', ...v, t, offset); }
  getBufferSubData(t, offset, x, from, length) { if (!ArrayBuffer.isView(x)) throw new TypeError('no view of bytes'); offset = Math.trunc(+offset) || 0; if (this.#lost) return; if (offset < 0) return this._err(GLN.INVALID_VALUE); const v = this.#view(x, from, length); if (!v) return; const size = this._ask('buffer', t, GLN.BUFFER_SIZE)[0]; if (size === undefined) return; if (offset + v[2] > size) return this._err(GLN.INVALID_VALUE); card.glReadBuffer(this._c, t, offset, ...v); }
  /** Pictures and canvases as sources. */
  #source(x) {
    let p; try { p = sourceOf(x, true); } catch (e) { if (e?.name !== 'InvalidStateError') throw e; }
    if (!p || !p.hold.width || !p.hold.height) { this._err(GLN.INVALID_VALUE); return null; }
    if (!p.clean) fail('SecurityError', 'the picture is from another site and may not be read'); return p;
  }
  /** `sized`: the arguments before format and type. */
  #picture(name, sized, format, type, x) {
    if (this.#lost) return; if (this._version === 2 && this.#boundTo(GLN.PIXEL_UNPACK_BUFFER)) return this._err(GLN.INVALID_OPERATION);
    const p = this.#source(x); if (!p) return; this._send(); if (p.own) p.hold.brief = true;
    // The standard has no such pair of a format and a picture.
    if (type === 0x8368 && format !== GLN.RGBA) return this._err(GLN.INVALID_ENUM);
    card.glPicture(this._c, name, p.hold, format, type, !p.bitmap && this.#unpack.flip ? 1 : 0, (p.bitmap ? p.multiply : this.#unpack.multiply) ? 1 : 0, ...sized);
  }
  #bytes(name, args, format, type, w, h, d, x, from = 0) {
    this._send(); if (this.#lost) return;
    if (typeof x === 'number') { x = Math.trunc(x); if (x < 0) return this._err(GLN.INVALID_VALUE); return card.glUpload(this._c, name, null, x, -1, ...args); }
    if (x === null || x === undefined) return this._version === 2 && this.#boundTo(GLN.PIXEL_UNPACK_BUFFER) ? this._err(GLN.INVALID_OPERATION) : card.glUpload(this._c, name, null, 0, 0, ...args);
    if (!ArrayBuffer.isView(x)) throw new TypeError('no view of bytes');
    if (lists[type] && !lists[type].some((T) => x instanceof T) || type === 0x8DAD) return this._err(GLN.INVALID_OPERATION);
    let v = this.#view(x, from, 0, GLN.INVALID_OPERATION); if (!v) return;
    if (this.#unpack.flip || this.#unpack.multiply) {
      if (name.endsWith('3D')) return this._err(GLN.INVALID_OPERATION);
      const size = pointSize(format, type), row = Math.ceil((this.#row || w) * size / this.#align) * this.#align, a = new Uint8Array(v[0].buffer, v[0].byteOffset + v[1], v[2]), start = (this.#skips[GLN.UNPACK_SKIP_ROWS] ?? 0) * row + (this.#skips[GLN.UNPACK_SKIP_PIXELS] ?? 0) * size;
      // When something does not fit, ANGLE gets it as it is, and tells the error.
      if (w > 0 && h > 0 && w * size <= row && v[2] >= start + row * (h - 1) + w * size) {
        const out = new Uint8Array(start + row * h);
        for (let y = 0; y < h; y++) out.set(a.subarray(start + row * y, start + row * y + w * size), start + row * (this.#unpack.flip ? h - 1 - y : y));
        if (this.#unpack.multiply) multiplyPoints(out, start, row, w, h, format, type);
        v = [out, 0, out.length];
      }
    }
    card.glUpload(this._c, name, ...v, ...args);
  }
  texImage2D(t, level, inner, ...a) {
    if (this._version === 1 && (inner === GLN.DEPTH_COMPONENT || inner === GLN.DEPTH_STENCIL)) {
      if (!this.#on.has('WEBGL_depth_texture')) return this._err(GLN.INVALID_ENUM);
      // Only empty ones, and only the largest level: they are made to draw into.
      if (level || t !== GLN.TEXTURE_2D || a.length < 6 || a[5] != null) return this._err(GLN.INVALID_OPERATION);
    }
    if (a.length < 3) throw new TypeError('6 arguments required');
    if (a.length < 6) return this.#need(a[2]) && this.#picture('texImage2D', [t, level, inner, -1, -1, 0], a[0], a[1], a[2]);
    const [w, h, border, format, type, x, from] = a;
    if (this.#isPicture(x)) return this.#picture('texImage2D', [t, level, inner, w, h, border], format, type, x);
    this.#bytes('texImage2D', [t, level, inner, w, h, border, format, type], format, type, w, h, 1, x, from);
  }
  texSubImage2D(t, level, x0, y0, ...a) {
    if (a.length < 3) throw new TypeError('7 arguments required');
    if (a.length < 5) return this.#need(a[2]) && this.#picture('texSubImage2D', [t, level, x0, y0, -1, -1], a[0], a[1], a[2]);
    const [w, h, format, type, x, from] = a;
    if (this.#isPicture(x)) return this.#picture('texSubImage2D', [t, level, x0, y0, w, h], format, type, x);
    if (x === null || x === undefined) return this._err(GLN.INVALID_VALUE);
    this.#bytes('texSubImage2D', [t, level, x0, y0, w, h, format, type], format, type, w, h, 1, x, from);
  }
  texImage3D(t, level, inner, w, h, d, border, format, type, x, from) { if (this.#isPicture(x)) return this.#picture('texImage3D', [t, level, inner, w, h, d, border], format, type, x); this.#bytes('texImage3D', [t, level, inner, w, h, d, border, format, type], format, type, w, h, d, x, from); }
  texSubImage3D(t, level, x0, y0, z0, w, h, d, format, type, x, from) { if (this.#isPicture(x)) return this.#picture('texSubImage3D', [t, level, x0, y0, z0, w, h, d], format, type, x); if (x == null) return this._err(GLN.INVALID_VALUE); this.#bytes('texSubImage3D', [t, level, x0, y0, z0, w, h, d, format, type], format, type, w, h, d, x, from); }
  #need(x) { if (x === null || typeof x !== 'object') throw new TypeError('the source of a texture is missing'); return true; }
  #isPicture(x) { return !!x && typeof x === 'object' && !ArrayBuffer.isView(x) && (isElement(x) || x instanceof ImageBitmap || x instanceof OffscreenCanvas || x instanceof ImageData || 'data' in x); }
  #packed(name, args, x, from, length) {
    this._send(); if (this.#lost) return; if (this._version === 1) { from = length = undefined; if (typeof x === 'number') throw new TypeError('no view of bytes'); }
    if (typeof x === 'number') { from = Math.trunc(+from || 0); if (x < 0 || from < 0) return this._err(GLN.INVALID_VALUE); return card.glUpload(this._c, name, null, from, -1, ...args, ...Array(10 - args.length).fill(0), x); }
    if (!ArrayBuffer.isView(x)) throw new TypeError('no view of bytes'); const v = this.#view(x, from, length); if (v) card.glUpload(this._c, name, ...v, ...args);
  }
  compressedTexImage2D(t, level, inner, w, h, border, x, from, length) { this.#packed('compressedTexImage2D', [t, level, inner, w, h, border], x, from, length); }
  compressedTexSubImage2D(t, level, x0, y0, w, h, format, x, from, length) { this.#packed('compressedTexSubImage2D', [t, level, x0, y0, w, h, format], x, from, length); }
  compressedTexImage3D(t, level, inner, w, h, d, border, x, from, length) { this.#packed('compressedTexImage3D', [t, level, inner, w, h, d, border], x, from, length); }
  compressedTexSubImage3D(t, level, x0, y0, z0, w, h, d, format, x, from, length) { this.#packed('compressedTexSubImage3D', [t, level, x0, y0, z0, w, h, d, format], x, from, length); }
  readPixels(x, y, w, h, format, type, to, from = 0) {
    this._send(); if (this.#lost) return; if (this._stale && this._target === null) this._begin();
    if (typeof to === 'number') { if (to < 0) return this._err(GLN.INVALID_VALUE); return card.glRead(this._c, null, Math.trunc(to), 0, x, y, w, h, format, type); }
    if (to === null || to === undefined) return this._err(GLN.INVALID_VALUE); if (!ArrayBuffer.isView(to)) throw new TypeError('no view of bytes');
    if (!lists[type]) return this._err(GLN.INVALID_ENUM); if (!lists[type].some((T) => to instanceof T)) return this._err(GLN.INVALID_OPERATION);
    const v = this.#view(to, from); if (v) card.glRead(this._c, ...v, x, y, w, h, format, type);
  }
  vertexAttrib1f(i, a) { this._current[i] = undefined; this._vertexAttrib1f(i, a); }
  vertexAttrib2f(i, a, b) { this._current[i] = undefined; this._vertexAttrib2f(i, a, b); }
  vertexAttrib3f(i, a, b, c) { this._current[i] = undefined; this._vertexAttrib3f(i, a, b, c); }
  vertexAttrib4f(i, a, b, c, d) { this._current[i] = undefined; this._vertexAttrib4f(i, a, b, c, d); }
  vertexAttribI4i(i, a, b, c, d) { this._current[i] = 'i'; this._vertexAttribI4i(i, a, b, c, d); }
  vertexAttribI4ui(i, a, b, c, d) { this._current[i] = 'u'; this._vertexAttribI4ui(i, a, b, c, d); }
  vertexAttribI4iv(i, v) { if (v.length < 4) return this._err(GLN.INVALID_VALUE); this.vertexAttribI4i(i, ...v); }
  vertexAttribI4uiv(i, v) { if (v.length < 4) return this._err(GLN.INVALID_VALUE); this.vertexAttribI4ui(i, ...v); }
  /** The lists of WEBGL_multi_draw: [list, offset in it] for each. The two parts of the check: whether they are there, and how many. */
  _many(op, mode, type, n, ...lists) {
    if (n < 0) return this._err(GLN.INVALID_VALUE); for (const [l, o] of lists) { if (l === null || typeof l !== 'object') throw new TypeError('a list of numbers is needed'); if (o + n > l.length) return this._err(GLN.INVALID_OPERATION); }
    this._begin(); const L = this._room(4 + n * lists.length), from = L.n; L.add(op, mode); if (type !== null) L.add(type); L.add(n);
    for (const [l, o] of lists) for (let i = 0; i < n; i++) { const x = l[o + i]; if (x < 0) { this._err(GLN.INVALID_VALUE); } L.u[L.n++] = x; }
    if (holds) this._mark(from, L.n);
  }
  // ---- buffers: one for indices can never be used for anything else, in both directions
  /** Whether a buffer may be bound there. The first use decides. */
  #fitsAt(t, b) {
    if (!b || t === GLN.COPY_READ_BUFFER || t === GLN.COPY_WRITE_BUFFER || !bufferTargets.has(t) || this._version === 1 && secondValues.has(t)) return true;
    const kind = t === GLN.ELEMENT_ARRAY_BUFFER ? 'indices' : 'other';
    if (b._kind && b._kind !== kind) { this._err(GLN.INVALID_OPERATION); return false; }
    b._kind = kind; return true;
  }
  bindBuffer(t, b) {
    if (b != null && !this._own(b, WebGLBuffer)) return; if (!this.#fitsAt(t, b)) return; this._bindBuffer(t, b);
    if (t === GLN.ELEMENT_ARRAY_BUFFER) (this.#array ?? this)._indices = b; else this.#at[t] = b;
  }
  bindVertexArray(v) { if (v != null && !this._own(v, WebGLVertexArrayObject)) return; this._bindVertexArray(v); this.#array = v ?? null; }
  bindTransformFeedback(t, f) { if (f != null && !this._own(f, WebGLTransformFeedback)) return; this._bindTransformFeedback(t, f); this._feedback = f ?? null; }
  beginTransformFeedback(m) { this._begin(); this._beginTransformFeedback(m); this._feeds = this._number('flag', GLN.TRANSFORM_FEEDBACK_ACTIVE); }
  endTransformFeedback() { this._endTransformFeedback(); this._feeds = 0; }
  // ---- what ANGLE does not tell: whether numbers that need no scaling should be scaled, and the masks of each target
  vertexAttribPointer(i, n, type, scaled, step, at) { this._vertexAttribPointer(i, n, type, scaled, step, at); ((this.#array ?? this)._scaled ??= [])[i] = !!scaled; }
  colorMask(r, g, b, a) { this._mask = [!!r, !!g, !!b, !!a]; this._masks = []; this._colorMask(r, g, b, a); }
  bindBufferBase(t, i, b) { if (b != null && !this._own(b, WebGLBuffer)) return; if (this.#fitsAt(t, b)) { this._bindBufferBase(t, i, b); this.#at[t] = b; } }
  bindBufferRange(t, i, b, o, n) { if (b != null && !this._own(b, WebGLBuffer)) return; if (this.#fitsAt(t, b)) { this._bindBufferRange(t, i, b, o, n); this.#at[t] = b; } }
  #boundTo(t) { const b = t === GLN.ELEMENT_ARRAY_BUFFER ? (this.#array ?? this)._indices : this.#at[t]; return b && !b._gone ? b : null; }
  copyBufferSubData(from, to, a, b, n) {
    const x = this.#boundTo(from), y = this.#boundTo(to);
    if (x && y && ((x._kind ?? 'other') === 'indices') !== ((y._kind ?? 'other') === 'indices') && (x._kind || y._kind)) { if (x._kind && y._kind || (x._kind ?? y._kind) === 'indices') return this._err(GLN.INVALID_OPERATION); }
    this._copyBufferSubData(from, to, a, b, n);
  }
  vertexAttribIPointer(i, n, type, stride, offset) { if (offset && !this.#boundTo(GLN.ARRAY_BUFFER)) return this._err(GLN.INVALID_OPERATION); this._vertexAttribIPointer(i, n, type, stride, offset); }

  // DEPTH_STENCIL as a format of a renderbuffer is there only in WebGL.
  renderbufferStorageMultisample(t, n, f, w, h) {
    if (f !== GLN.DEPTH_STENCIL) return this._renderbufferStorageMultisample(t, n, f, w, h);
    // The old name of the format is only for one sample.
    if (n > 0) this._err(GLN.INVALID_OPERATION); else if (n < 0) this._err(GLN.INVALID_VALUE); else this.renderbufferStorage(t, f, w, h);
  }
  renderbufferStorage(t, f, w, h) { const loose = f === GLN.DEPTH_STENCIL; if (this._version === 1 && !oldStorage.has(f) && !(f === GLN.SRGB8_ALPHA8 && this.#on.has('EXT_sRGB')) && !(f === GLN.RGBA32F && this.#on.has('WEBGL_color_buffer_float')) && !((f === GLN.RGBA16F || f === GLN.RGB16F) && this.#on.has('EXT_color_buffer_half_float'))) return this._err(GLN.INVALID_ENUM); this._renderbufferStorage(t, loose ? GLN.DEPTH24_STENCIL8 : f, w, h); const r = this.#things[3].get(this._number('int', GLN.RENDERBUFFER_BINDING)); if (r) r._loose = loose; }

  bindFramebuffer(t, f) { if (f != null && !this._own(f, WebGLFramebuffer)) return; this._bindFramebuffer(t, f); if (t === GLN.FRAMEBUFFER || t === GLN.DRAW_FRAMEBUFFER) { this._target = f ?? null; } if (t === GLN.FRAMEBUFFER || t === GLN.READ_FRAMEBUFFER) this._reads = f ?? null; }
  flush() { this._flush(); this._send(); }
  finish() { this._finish(); this._send(); }
}
const extensionKinds = {};
/** What WebGL 1 can keep in a renderbuffer; ANGLE takes more, because our canvas needs it. */
const oldStorage = new Set([GLN.RGBA4, GLN.RGB5_A1, GLN.RGB565, GLN.DEPTH_COMPONENT16, GLN.STENCIL_INDEX8, GLN.DEPTH_STENCIL]);
const bufferTargets = new Set([GLN.ARRAY_BUFFER, GLN.ELEMENT_ARRAY_BUFFER, GLN.PIXEL_PACK_BUFFER, GLN.PIXEL_UNPACK_BUFFER, GLN.TRANSFORM_FEEDBACK_BUFFER, GLN.UNIFORM_BUFFER]);
/** Our functions in Rust do not get at memory that is shared between threads: a copy. */
const shared = (v) => { const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice(); return v instanceof DataView ? b : new v.constructor(b.buffer); };
/** Colours times alpha, for data that a page gives as numbers. Only formats with alpha change. */
const multiplyPoints = (out, start, row, w, h, format, type) => {
  if (format !== GLN.RGBA && format !== GLN.LUMINANCE_ALPHA) return; const n = format === GLN.RGBA ? 4 : 2;
  for (let y = 0; y < h; y++) {
    const at = start + row * y;
    if (type === GLN.UNSIGNED_BYTE) for (let i = at; i < at + w * n; i += n) for (let c = 0; c < n - 1; c++) out[i + c] = Math.round(out[i + c] * out[i + n - 1] / 255);
    else {
      const v = new DataView(out.buffer, at);
      for (let i = 0; i < w; i++) {
        if (type === GLN.FLOAT) { const a = v.getFloat32((i * n + n - 1) * 4, true); for (let c = 0; c < n - 1; c++) v.setFloat32((i * n + c) * 4, v.getFloat32((i * n + c) * 4, true) * a, true); }
        else if (type === GLN.HALF_FLOAT || type === 0x8D61) { const a = v.getFloat16((i * n + n - 1) * 2, true); for (let c = 0; c < n - 1; c++) v.setFloat16((i * n + c) * 2, v.getFloat16((i * n + c) * 2, true) * a, true); }
        else if (type === GLN.UNSIGNED_SHORT_4_4_4_4) { const p = v.getUint16(i * 2, true), a = p & 15, f = (s) => Math.round((p >> s & 15) * a / 15) << s; v.setUint16(i * 2, f(12) | f(8) | f(4) | a, true); }
        else if (type === GLN.UNSIGNED_SHORT_5_5_5_1) { const p = v.getUint16(i * 2, true); v.setUint16(i * 2, p & 1 ? p : 0, true); }
      }
    }
  }
};
/** What extensions can do, beside their numbers. `x`: the context. */
const GLFunctions = {
  WEBGL_lose_context: (x) => ({ loseContext() { x._lose(); }, restoreContext() { x._restore(); } }),
  WEBGL_debug_shaders: (x) => ({ getTranslatedShaderSource(s) { return x._own(s, WebGLShader) ? x._ask('translated', s._id) : null; } }),
  WEBGL_compressed_texture_astc: () => ({ getSupportedProfiles() { return ['ldr']; } }),
  ANGLE_instanced_arrays: (x) => ({ drawArraysInstancedANGLE(...a) { x._drawArraysInstanced(...a); }, drawElementsInstancedANGLE(...a) { x._drawElementsInstanced(...a); }, vertexAttribDivisorANGLE(...a) { x._vertexAttribDivisor(...a); } }),
  OES_vertex_array_object: (x) => ({ createVertexArrayOES() { return x._make(4); }, deleteVertexArrayOES(v) { x._delete(4, v); }, isVertexArrayOES(v) { return x._is(4, v); }, bindVertexArrayOES(v) { GLContext.prototype.bindVertexArray.call(x, v); } }),
  WEBGL_draw_buffers: (x) => ({ drawBuffersWEBGL(l) { GLContext.prototype.drawBuffers.call(x, l); } }),
  EXT_disjoint_timer_query_webgl2: (x) => ({ queryCounterEXT(q, t) { x._stamp(q, t); } }),
  EXT_disjoint_timer_query: (x) => { const P = GLContext.prototype; return { createQueryEXT() { return x._make(6); }, deleteQueryEXT(q) { x._delete(6, q); }, isQueryEXT(q) { return x._is(6, q); }, beginQueryEXT(t, q) { P.beginQuery.call(x, t, q); }, endQueryEXT(t) { P.endQuery.call(x, t); }, queryCounterEXT(q, t) { x._stamp(q, t); }, getQueryEXT(t, n) { return P.getQuery.call(x, t, n); }, getQueryObjectEXT(q, n) { return P.getQueryParameter.call(x, q, n); } }; },
  EXT_clip_control: (x) => ({ clipControlEXT(...a) { x._clipControlEXT(...a); } }),
  EXT_polygon_offset_clamp: (x) => ({ polygonOffsetClampEXT(...a) { x._polygonOffsetClampEXT(...a); } }),
  WEBGL_provoking_vertex: (x) => ({ provokingVertexWEBGL(m) { x._provokingVertexANGLE(m); } }),
  WEBGL_polygon_mode: (x) => ({ polygonModeWEBGL(f, m) { x._polygonModeANGLE(f, m); } }),
  OES_draw_buffers_indexed: (x) => Object.fromEntries(['enableiOES', 'disableiOES', 'blendEquationiOES', 'blendEquationSeparateiOES', 'blendFunciOES', 'blendFuncSeparateiOES', 'colorMaskiOES'].map((n) => [n, { [n](...a) { x['_' + n](...a); if (n === 'colorMaskiOES') { x._masks[a[0]] = a.slice(1, 5).map(Boolean); } } }[n]])),
  WEBGL_multi_draw: (x) => ({
    multiDrawArraysWEBGL(mode, a, i, b, j, n) { x._many(GLOp.multiDrawArrays, mode, null, n, [a, i], [b, j]); },
    multiDrawArraysInstancedWEBGL(mode, a, i, b, j, c, k, n) { x._many(GLOp.multiDrawArraysInstanced, mode, null, n, [a, i], [b, j], [c, k]); },
    multiDrawElementsWEBGL(mode, a, i, type, b, j, n) { x._many(GLOp.multiDrawElements, mode, type, n, [a, i], [b, j]); },
    multiDrawElementsInstancedWEBGL(mode, a, i, type, b, j, c, k, n) { x._many(GLOp.multiDrawElementsInstanced, mode, type, n, [a, i], [b, j], [c, k]); },
  }),
};
Object.defineProperty(WebGLProgram.prototype, '_ok', { value() { return this._good ??= !!this._x._ask('programValue', this._id, GLN.LINK_STATUS)[0]; } });
const method = (P, name, f) => Object.defineProperty(P, name, { value: f, writable: true, configurable: true, enumerable: true });
kindNames.forEach((n, k) => {
  const P = GLContext.prototype;
  method(P, 'create' + n, { ['create' + n]() { return this._make(k); } }['create' + n]);
  method(P, 'delete' + n, { ['delete' + n](x) { this._delete(k, x); } }['delete' + n]);
  method(P, 'is' + n, { ['is' + n](x) { return this._is(k, x); } }['is' + n]);
});
{
  // Every command of the list becomes a function that writes its words. `_name` is the bare one, `name` what pages see.
  const P = GLContext.prototype, draws = /^(draw|clear$|blit)/;
  GLSpec.forEach(([name, letters], op) => {
    const a = [...letters].map((_, i) => 'a' + i), checks = [], puts = [`u[n++]=${op}`]; let words = 1;
    [...letters].forEach((c, i) => {
      words += c === 'p' ? 2 : 1;
      if (c === 'o') { const K = GLClasses[name][[...letters].slice(0, i).filter((x) => x === 'o').length]; checks.push(mayBeNull.has(name) ? `if(a${i}!=null&&!this._own(a${i},${K}))return;` : `if(!this._own(a${i},${K}))return;`); puts.push(`u[n++]=a${i}==null?0:a${i}._id`); }
      else if (c === 'l') { checks.push(`if(!this._place(a${i}))return;`); puts.push(`u[n++]=a${i}._id`); }
      // An offset: two words, because it may be larger than 32 bits.
      else if (c === 'p') { checks.push(`if(a${i}<0)return this._err(${GLN.INVALID_VALUE});`); puts.push(`u[n++]=a${i};u[n++]=a${i}>4294967295?a${i}/4294967296:0`); }
      else puts.push(`${c}[n++]=a${i}`.replace(/^i\[/, 'u['));
    });
    if (draws.test(name)) checks.push('if(this._stale)this._begin();if(!this._drew)this._draws();');
    // These do not wait for a picture (held.js).
    const alone = holds && /^(attachShader|detachShader|compileShader|linkProgram|validateProgram)$/.test(name); if (alone) checks.push('this._send();');
    const need = letters.length ? `if(arguments.length<${letters.length})throw new TypeError('${letters.length} arguments required');` : '';
    const f = new Function('WebGLProgram', 'WebGLShader', 'WebGLBuffer', 'WebGLTexture', 'WebGLFramebuffer', 'WebGLRenderbuffer', 'WebGLVertexArrayObject', 'WebGLSampler', 'WebGLQuery', 'WebGLTransformFeedback',
      `return function ${name}(${a}){${need}${checks.join('')}const l=this._room(${words}),u=l.u,f=l.f;let n=l.n;${puts.join(';')};${holds && draws.test(name) ? `this._mark(l.n,n);` : ''}${holds && /^(blit|copyTex)/.test(name) ? 'if(this._reads===null)this._marks.keeps=true;' : ''}l.n=n;${alone ? `this._now(${name === 'linkProgram' ? 'a0._link>1' : 'false'});` : ''}}`)(WebGLProgram, WebGLShader, WebGLBuffer, WebGLTexture, WebGLFramebuffer, WebGLRenderbuffer, WebGLVertexArrayObject, WebGLSampler, WebGLQuery, WebGLTransformFeedback);
    Object.defineProperty(P, '_' + name, { value: f });
    if (!Object.hasOwn(P, name) && !/(EXT|OES|ANGLE|Depthf|Rangef)$/.test(name)) method(P, name, f);
  });
  GLLists.slice(0, 12).forEach((name, i) => { const op = GLOp[name], each = i % 4 + 1; method(P, name, { [name](l, v, from, length) { this._uniform(op, l, v, each, from, length); } }[name]); });
  GLLists.slice(12, 21).forEach((name, i) => { const op = GLOp[name], each = [4, 9, 16, 6, 8, 6, 12, 8, 12][i]; method(P, name, { [name](l, t, v, from, length) { this._matrix(op, l, t, v, each, from, length); } }[name]); });
  for (const k of [1, 2, 3, 4]) { const name = `vertexAttrib${k}fv`; method(P, name, { [name](i, v) { if (v.length < k) return this._err(GLN.INVALID_VALUE); P[`vertexAttrib${k}f`].call(this, i, ...Array.from(v).slice(0, k)); } }[name]); }
}
class WebGLRenderingContext extends GLContext {}
class WebGL2RenderingContext extends GLContext {}
for (const [C, second] of [[WebGLRenderingContext, false], [WebGL2RenderingContext, true]]) {
  const P = C.prototype, from = GLContext.prototype;
  // The standard knows no class above these two.
  Object.setPrototypeOf(P, Object.prototype);
  for (const k of Object.getOwnPropertyNames(from)) if (k !== 'constructor' && (second || !secondCalls.has(k))) { const d = Object.getOwnPropertyDescriptor(from, k); if (k[0] !== '_') d.enumerable = true; Object.defineProperty(P, k, d); }
  for (const k in GLN) if (second || !secondNames.has(k)) for (const o of [P, C]) Object.defineProperty(o, k, { value: GLN[k], enumerable: true });
  Object.defineProperty(P, Symbol.toStringTag, { value: C.name, configurable: true });
}
/** All contexts that are still used by somebody. */
let contexts = [];
stage.contexts = () => contexts.map((w) => w.deref()).filter((x) => x && !x.isContextLost());
const each = (f) => { for (const w of contexts) { const x = w.deref(); if (x && !x.isContextLost()) f(x); } };
const makeGL = (version) => (s, o) => {
  if (closed && page.isLate()) { needCard(); return null; }
  contexts = contexts.filter((w) => w.deref());
  // The oldest one of all frames: the numbers of Rust only grow.
  let live = stages().flatMap((s) => s.contexts()); if (frames?.size !== 0 && !closed) live = live.sort((a, b) => a._c - b._c);
  if (live.length >= native.most()) { native.log('warn', 'too many WebGL contexts: the oldest one is lost'); live[0]._lose(); }
  let x; try { x = new (version === 2 ? WebGL2RenderingContext : WebGLRenderingContext)(Ours, s, o, version); }
  catch (e) { native.log('warn', `no WebGL: ${e.message}`); s.owner.dispatchEvent(new WebGLContextEvent('webglcontextcreationerror', { statusMessage: e.message })); return null; }
  contexts.push(new WeakRef(x));
  return { context: x, resized() { x._resized(); }, wipe() { x._stale = !x._o.preserveDrawingBuffer; }, snap() { x._send(); return x.isContextLost() || closed ? native.pictureOf(new Uint8Array(s.width * s.height * 4), 0, s.width * s.height * 4, s.width, s.height, 0) : card.glSnap(x._c); } };
};
makers.webgl = makeGL(1); makers.webgl2 = makeGL(2);
/** After a picture: everything is sent, and what was drawn is not there for the next one, unless the page wants to keep it. */
after.push(() => each((x) => { x._send(); if (x._drew) { x._stale = !x._o.preserveDrawingBuffer; if (x._stale) card.glShown(x._c); x._flush(); x._send(); x._drew = false; } }));
visible(WebGLActiveInfo, WebGLShaderPrecisionFormat, WebGLContextEvent);
for (const C of [WebGLObject, ...GLKinds, WebGLShader, WebGLProgram, WebGLSync, WebGLUniformLocation]) Object.defineProperty(C.prototype, Symbol.toStringTag, { value: C.name, configurable: true });
define({ WebGLRenderingContext, WebGL2RenderingContext, WebGLObject, WebGLBuffer, WebGLTexture, WebGLFramebuffer, WebGLRenderbuffer, WebGLVertexArrayObject, WebGLSampler, WebGLQuery, WebGLTransformFeedback, WebGLShader, WebGLProgram, WebGLSync, WebGLUniformLocation, WebGLActiveInfo, WebGLShaderPrecisionFormat, WebGLContextEvent });
