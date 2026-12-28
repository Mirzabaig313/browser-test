//! WebGL for the scripts: ANGLE does the work and most of the checks, because a context can be asked to behave as WebGL.
//! Calls that answer nothing come as one list of 32-bit words, as for WebGPU; the others one by one.
//!
//! What ANGLE does not check is checked here, because a page may have replaced any function of our scripts: whether a number is really an
//! offset in a buffer and not an address in this program, how long lists are, and how much memory a page takes.
use std::ffi::{CStr, CString, c_char, c_void};
use std::collections::HashMap;
use std::ptr::{null, null_mut};

use serde_json::{Value as Json, json};

use crate::check::{Budget, Words};
use crate::picture::{How, Part, Picture};

type Answer<T> = Result<T, String>;
type Function = *const c_void;

#[cfg_attr(target_os = "macos", link(name = "System"))]
unsafe extern "C" {
    fn dlopen(path: *const c_char, mode: i32) -> *mut c_void;
    fn dlsym(lib: *mut c_void, name: *const c_char) -> Function;
    fn dlerror() -> *const c_char;
}

/// How a type of C is read from the words, and its letter for JavaScript.
trait Word {
    const LETTER: char;
    /// How many words it takes.
    const WORDS: usize = 1;
    fn read(w: &mut Words) -> Self;
}
impl Word for i32 {
    const LETTER: char = 'i';
    fn read(w: &mut Words) -> i32 {
        w.int()
    }
}
impl Word for f32 {
    const LETTER: char = 'f';
    fn read(w: &mut Words) -> f32 {
        w.float()
    }
}
/// An offset or a size: 64 bits wide, in two words.
impl Word for isize {
    const LETTER: char = 'p';
    const WORDS: usize = 2;
    fn read(w: &mut Words) -> isize {
        w.long() as isize
    }
}
/// The name of a buffer, texture and so on.
#[repr(transparent)]
struct Name(#[allow(dead_code)] u32);
impl Word for Name {
    const LETTER: char = 'o';
    fn read(w: &mut Words) -> Name {
        Name(w.next())
    }
}
/// Where a uniform is.
#[repr(transparent)]
struct Place(#[allow(dead_code)] i32);
impl Word for Place {
    const LETTER: char = 'l';
    fn read(w: &mut Words) -> Place {
        Place(w.next() as i32)
    }
}

macro_rules! commands {
    ($($name:ident($($t:ty),*);)*) => {
        #[allow(non_camel_case_types, clippy::upper_case_acronyms)]
        #[repr(u32)]
        enum Op { $($name,)* Count }
        const NAMES: &[&str] = &[$(stringify!($name),)*];
        const WIDTHS: &[usize] = &[$(0 $(+ <$t as Word>::WORDS)*,)*];
        /// For JavaScript: each command with the letters of its arguments, in the order of their numbers.
        pub fn spec() -> String {
            let mut s = String::new();
            $( s += stringify!($name); s.push(':'); $( s.push(<$t as Word>::LETTER); )* s.push(';'); )*
            s
        }
        fn one(op: u32, f: &[Function], w: &mut Words) -> Answer<()> {
            $( if op == Op::$name as u32 {
                let g = f[op as usize];
                if g.is_null() {
                    return Err(concat!("ANGLE has no ", stringify!($name)).into());
                }
                let g: extern "C" fn($($t),*) = unsafe { std::mem::transmute(g) };
                g($(<$t as Word>::read(w)),*);
                return Ok(());
            } )*
            Err(format!("unknown command {op}"))
        }
    };
}
commands! {
    activeTexture(i32); attachShader(Name, Name); bindBuffer(i32, Name); bindFramebuffer(i32, Name); bindRenderbuffer(i32, Name); bindTexture(i32, Name);
    blendColor(f32, f32, f32, f32); blendEquation(i32); blendEquationSeparate(i32, i32); blendFunc(i32, i32); blendFuncSeparate(i32, i32, i32, i32);
    clear(i32); clearColor(f32, f32, f32, f32); clearDepthf(f32); clearStencil(i32); colorMask(i32, i32, i32, i32); compileShader(Name);
    copyTexImage2D(i32, i32, i32, i32, i32, i32, i32, i32); copyTexSubImage2D(i32, i32, i32, i32, i32, i32, i32, i32); cullFace(i32); depthFunc(i32); depthMask(i32);
    depthRangef(f32, f32); detachShader(Name, Name); disable(i32); disableVertexAttribArray(i32); drawArrays(i32, i32, i32); drawElements(i32, i32, i32, isize);
    enable(i32); enableVertexAttribArray(i32); finish(); flush(); framebufferRenderbuffer(i32, i32, i32, Name); framebufferTexture2D(i32, i32, i32, Name, i32);
    frontFace(i32); generateMipmap(i32); hint(i32, i32); lineWidth(f32); linkProgram(Name); pixelStorei(i32, i32); polygonOffset(f32, f32);
    renderbufferStorage(i32, i32, i32, i32); sampleCoverage(f32, i32); scissor(i32, i32, i32, i32); stencilFunc(i32, i32, i32); stencilFuncSeparate(i32, i32, i32, i32);
    stencilMask(i32); stencilMaskSeparate(i32, i32); stencilOp(i32, i32, i32); stencilOpSeparate(i32, i32, i32, i32); texParameterf(i32, i32, f32); texParameteri(i32, i32, i32);
    useProgram(Name); validateProgram(Name); vertexAttrib1f(i32, f32); vertexAttrib2f(i32, f32, f32); vertexAttrib3f(i32, f32, f32, f32); vertexAttrib4f(i32, f32, f32, f32, f32);
    vertexAttribPointer(i32, i32, i32, i32, i32, isize); viewport(i32, i32, i32, i32);
    uniform1f(Place, f32); uniform2f(Place, f32, f32); uniform3f(Place, f32, f32, f32); uniform4f(Place, f32, f32, f32, f32);
    uniform1i(Place, i32); uniform2i(Place, i32, i32); uniform3i(Place, i32, i32, i32); uniform4i(Place, i32, i32, i32, i32);
    uniform1ui(Place, i32); uniform2ui(Place, i32, i32); uniform3ui(Place, i32, i32, i32); uniform4ui(Place, i32, i32, i32, i32);
    blitFramebuffer(i32, i32, i32, i32, i32, i32, i32, i32, i32, i32); framebufferTextureLayer(i32, i32, Name, i32, i32); readBuffer(i32);
    renderbufferStorageMultisample(i32, i32, i32, i32, i32); texStorage2D(i32, i32, i32, i32, i32); texStorage3D(i32, i32, i32, i32, i32, i32);
    copyTexSubImage3D(i32, i32, i32, i32, i32, i32, i32, i32, i32); vertexAttribI4i(i32, i32, i32, i32, i32); vertexAttribI4ui(i32, i32, i32, i32, i32);
    vertexAttribIPointer(i32, i32, i32, i32, isize); vertexAttribDivisor(i32, i32); drawArraysInstanced(i32, i32, i32, i32); drawElementsInstanced(i32, i32, i32, isize, i32);
    drawRangeElements(i32, i32, i32, i32, i32, isize); clearBufferfi(i32, i32, f32, i32); beginQuery(i32, Name); endQuery(i32); bindSampler(i32, Name);
    samplerParameteri(Name, i32, i32); samplerParameterf(Name, i32, f32); bindTransformFeedback(i32, Name); beginTransformFeedback(i32); endTransformFeedback();
    pauseTransformFeedback(); resumeTransformFeedback(); bindBufferBase(i32, i32, Name); bindBufferRange(i32, i32, Name, isize, isize); uniformBlockBinding(Name, i32, i32);
    bindVertexArray(Name); copyBufferSubData(i32, i32, isize, isize, isize);
    // From here on: only with an extension, and not in every ANGLE.
    queryCounterEXT(Name, i32); enableiOES(i32, i32); disableiOES(i32, i32); blendEquationiOES(i32, i32); blendEquationSeparateiOES(i32, i32, i32); blendFunciOES(i32, i32, i32);
    blendFuncSeparateiOES(i32, i32, i32, i32, i32); colorMaskiOES(i32, i32, i32, i32, i32); clipControlEXT(i32, i32); polygonOffsetClampEXT(f32, f32, f32);
    provokingVertexANGLE(i32); polygonModeANGLE(i32, i32);
}
/// Commands with a list of numbers, after those above: the list stands in the words.
const LISTS: &[&str] = &[
    "Uniform1fv", "Uniform2fv", "Uniform3fv", "Uniform4fv", "Uniform1iv", "Uniform2iv", "Uniform3iv", "Uniform4iv", "Uniform1uiv", "Uniform2uiv", "Uniform3uiv", "Uniform4uiv",
    "UniformMatrix2fv", "UniformMatrix3fv", "UniformMatrix4fv", "UniformMatrix2x3fv", "UniformMatrix2x4fv", "UniformMatrix3x2fv", "UniformMatrix3x4fv", "UniformMatrix4x2fv", "UniformMatrix4x3fv",
    "ClearBufferfv", "ClearBufferiv", "ClearBufferuiv", "DrawBuffers", "InvalidateFramebuffer", "InvalidateSubFramebuffer",
    "MultiDrawArraysANGLE", "MultiDrawArraysInstancedANGLE", "MultiDrawElementsANGLE", "MultiDrawElementsInstancedANGLE",
];
/// The same functions have other names in a context for WebGL 1.
const FIRST: &[(&str, &str)] = &[
    ("VertexAttribDivisor", "ANGLE"), ("DrawArraysInstanced", "ANGLE"), ("DrawElementsInstanced", "ANGLE"), ("BindVertexArray", "OES"), ("DrawBuffers", "EXT"), ("BeginQuery", "EXT"), ("EndQuery", "EXT"),
];
const KINDS: &[&str] = &["Buffers", "Textures", "Framebuffers", "Renderbuffers", "VertexArrays", "Samplers", "Queries", "TransformFeedbacks"];

/// Whether the samples of a canvas need no memory: so it is on Metal. The part of ANGLE for Vulkan has the same extension, but it took new
/// memory for every picture and gave none back: 10 GB in a few seconds, with ANGLE of Chrome 131. There a canvas has samples in memory, and what
/// is read from it is made from them first: see `settle`.
const TILED: bool = cfg!(target_os = "macos");

struct Context {
    context: *mut c_void,
    version: i32,
    alpha: bool,
    /// What the page draws into when it has bound no framebuffer of its own: our framebuffer, its colours, its depth and stencil.
    ///
    /// ANGLE could give us a surface with a framebuffer 0. But then all samples of each point lie in memory. In a framebuffer of ours
    /// (GL_EXT_multisampled_render_to_texture) they exist only in the small memory of the graphics chip while it draws. Chrome and
    /// Safari do the same. So wherever OpenGL says 0 for the canvas, it must be exchanged: see `canvas_command`.
    canvas: [u32; 3],
    /// Where its samples lie in memory: a framebuffer for the finished colours, and the samples.
    finished: [u32; 2],
    depth: bool,
    stencil: bool,
    /// Whether the colours in it are multiplied with alpha.
    multiplied: bool,
    samples: u64,
    size: (i32, i32),
    /// Errors that we found, or took from ANGLE to see how a call went. The page gets them when it asks.
    errors: Vec<u32>,
    /// Bytes of every buffer (0), texture (1) and renderbuffer (3), by name; for textures by face and level.
    sizes: HashMap<(u8, u32), HashMap<u32, u64>>,
}
impl Context {
    /// Whether its samples lie in memory.
    fn many(&self) -> bool {
        !TILED && self.samples > 1
    }
    /// What the canvas takes in this size.
    fn bytes(&self, size: (i32, i32)) -> u64 {
        let n = if self.many() { self.samples } else { 1 };
        size.0 as u64 * size.1 as u64 * (4 + if self.many() { 4 * n } else { 0 } + n * if self.stencil { 5 } else if self.depth { 4 } else { 0 })
    }
}
pub struct Gl {
    lib: *mut c_void,
    find: extern "C" fn(*const c_char) -> Function,
    /// Taken once: asking for a function clears the error.
    error: Function,
    display: *mut c_void,
    contexts: Vec<Context>,
    current: usize,
    /// For WebGL 1 and 2.
    functions: [Vec<Function>; 2],
    lists: [Vec<Function>; 2],
    /// The others, once they were needed.
    others: std::cell::RefCell<HashMap<String, Function>>,
    fences: HashMap<u32, usize>,
    last_fence: u32,
    /// How many points a canvas may have.
    pub points: u64,
    /// The end of the last picture of each context, and of the one before.
    marks: Vec<[usize; 2]>,
    /// When `pace` was called last, the context that got commands since the last look, and what `watch` waits for.
    paced: Option<std::time::Instant>,
    ran: Option<usize>,
    watched: Option<(usize, usize, std::time::Instant)>,
    /// Nothing was drawn yet, so there is nothing to wait for: a mark for it would wake the driver. See held.js.
    pub asleep: bool,
    /// Contexts whose canvas has a size but no memory yet.
    unmade: Vec<usize>,
}

/// Where the bytes for a buffer or a texture are.
pub enum Source<'a> {
    None,
    Bytes(&'a [u8]),
    /// An offset in the buffer that is bound for it.
    At(usize),
}

const SYSTEM: &str = "/System/Library/Frameworks/WebKit.framework/Versions/A/Frameworks/WebCore.framework/Versions/A/Frameworks/libANGLE-shared.dylib";
const NONE: i32 = 0x3038;
const OUT_OF_MEMORY: u32 = 0x505;
const INVALID_ENUM: u32 = 0x500;
const INVALID_OPERATION: u32 = 0x502;

/// What is counted for all pages and threads of this program together.
pub static BUDGET: std::sync::Mutex<Budget> = std::sync::Mutex::new(Budget { used: 0, most: u64::MAX });

/// Bytes of one point in a format with a size. Compressed ones are counted by their data.
fn point_bytes(format: i32) -> u64 {
    match format {
        // One channel of 8 bits
        0x8229 | 0x8F94 | 0x8231 | 0x8232 | 0x1909 | 0x1906 | 0x1903 | 0x8D48 => 1,
        // Two of 8, one of 16, and the packed ones
        0x822B | 0x8F95 | 0x8237 | 0x8238 | 0x822D | 0x8233 | 0x8234 | 0x822A | 0x8D62 | 0x8056 | 0x8057 | 0x81A5 | 0x190A => 2,
        // Three or four of 16, two of 32
        0x881A | 0x881B | 0x8230 | 0x823B | 0x823C | 0x8D88 | 0x8D76 | 0x8D89 | 0x8D77 | 0x805B | 0x8054 | 0x8CAD | 0x8F9B => 8,
        // Three or four of 32
        0x8814 | 0x8815 | 0x8D82 | 0x8D70 | 0x8D83 | 0x8D71 => 16,
        _ => 4,
    }
}
/// The same for a format without a size, which gets one from the type of the data.
fn loose_bytes(inner: i32, kind: i32) -> u64 {
    let channels = match inner { 0x1908 | 0x1907 => 4, 0x190A | 0x8227 => 2, 0x1909 | 0x1906 | 0x1903 => 1, _ => return point_bytes(inner) };
    channels * match kind { 0x1406 => 4, 0x140B | 0x8D61 => 2, _ => 1 }
}
/// Which question gives the texture, and which face of a cube it is.
fn texture_target(target: i32) -> Option<(i32, u32)> {
    Some(match target {
        0x0DE1 => (0x8069, 0),
        0x8513 => (0x8514, 0),
        0x8515..=0x851A => (0x8514, (target - 0x8515) as u32),
        0x806F => (0x806A, 0),
        0x8C1A => (0x8C1D, 0),
        _ => return None,
    })
}
/// Which question gives the buffer that is bound there, by the version of WebGL.
fn buffer_target(target: i32, version: i32) -> Option<i32> {
    Some(match target {
        0x8892 => 0x8894,
        0x8893 => 0x8895,
        _ if version == 1 => return None,
        0x8F36 | 0x8F37 => target,
        0x88EB => 0x88ED,
        0x88EC => 0x88EF,
        0x8C8E => 0x8C8F,
        0x8A11 => 0x8A28,
        _ => return None,
    })
}

impl Gl {
    /// `folder` holds libEGL.dylib and libGLESv2.dylib. Without one: the ANGLE that macOS has for Safari, which Apple does not document.
    pub fn new(folder: &str) -> Answer<Gl> {
        unsafe {
            let path = if cfg!(target_os = "macos") {
                if folder.is_empty() { SYSTEM.to_string() } else { format!("{folder}/libEGL.dylib") }
            } else if folder.is_empty() {
                return Err("ANGLE is not there".into());
            } else {
                format!("{folder}/libEGL.so")
            };
            let path = CString::new(path).map_err(|_| "bad path")?;
            let lib = dlopen(path.as_ptr(), 2);
            if lib.is_null() {
                return Err(CStr::from_ptr(dlerror()).to_string_lossy().into());
            }
            let either = |a: &CStr, b: &CStr| {
                let f = dlsym(lib, a.as_ptr());
                let f = if f.is_null() { dlsym(lib, b.as_ptr()) } else { f };
                if f.is_null() { Err("this is not ANGLE") } else { Ok(f) }
            };
            let find: extern "C" fn(*const c_char) -> Function = std::mem::transmute(either(c"eglGetProcAddress", c"EGL_GetProcAddress")?);
            let mut g = Gl {
                lib, find, error: either(c"eglGetError", c"EGL_GetError")?, display: null_mut(), contexts: vec![], current: usize::MAX, functions: [vec![], vec![]], lists: [vec![], vec![]],
                others: Default::default(), fences: HashMap::new(), last_fence: 0, points: 1 << 27, marks: vec![], paced: None, asleep: false, unmade: vec![], ran: None, watched: None,
            };
            // ANGLE's platform, on Metal or on Vulkan without a screen.
            g.display = if cfg!(target_os = "macos") {
                let open: extern "C" fn(i32, *mut c_void, *const i32) -> *mut c_void = std::mem::transmute(g.function("eglGetPlatformDisplayEXT")?);
                open(0x3202, null_mut(), [0x3203, 0x3489, NONE].as_ptr())
            } else {
                let open: extern "C" fn(i32, *mut c_void, *const isize) -> *mut c_void = std::mem::transmute(g.function("eglGetPlatformDisplay")?);
                // Over Vulkan it leaves clip distances out as soon as there are shaders for geometry, which WebGL does not have.
                // ANGLE reads this list again later, so it stays.
                let more = Box::leak(Box::new([c"supportsClipCullDistanceInGSAndTS".as_ptr(), null()]));
                open(0x3202, null_mut(), [0x3203, 0x3450, 0x348F, 0x34A5, 0x3466, more.as_ptr() as isize, NONE as isize].as_ptr())
            };
            let start: extern "C" fn(*mut c_void, *mut i32, *mut i32) -> u32 = std::mem::transmute(g.function("eglInitialize")?);
            if g.display.is_null() || start(g.display, null_mut(), null_mut()) == 0 {
                return Err("ANGLE did not start".into());
            }
            let optional = Op::queryCounterEXT as usize;
            for version in [1, 2] {
                let real = |n: &str| match FIRST.iter().find(|x| version == 1 && x.0 == n) { Some(x) => format!("gl{}{}", x.0, x.1), None => format!("gl{n}") };
                for (i, n) in NAMES.iter().enumerate() {
                    let f = g.function(&real(&format!("{}{}", n[..1].to_uppercase(), &n[1..])));
                    g.functions[version - 1].push(if i < optional { f? } else { f.unwrap_or(null()) });
                }
                for n in LISTS {
                    let f = g.function(&real(n));
                    g.lists[version - 1].push(if n.ends_with("ANGLE") { f.unwrap_or(null()) } else { f? });
                }
            }
            Ok(g)
        }
    }
    fn function(&self, name: &str) -> Answer<Function> {
        if let Some(f) = self.others.borrow().get(name) {
            return Ok(*f);
        }
        let n = CString::new(name).map_err(|_| "bad name")?;
        let mut f = (self.find)(n.as_ptr());
        if f.is_null() {
            f = unsafe { dlsym(self.lib, n.as_ptr()) };
        }
        // The one of macOS gives some functions only under their inner names.
        if f.is_null() {
            let inner = if let Some(n) = name.strip_prefix("egl") { format!("EGL_{n}") } else { format!("GL_{}", &name[2..]) };
            f = unsafe { dlsym(self.lib, CString::new(inner).unwrap().as_ptr()) };
        }
        if f.is_null() {
            return Err(format!("ANGLE has no {name}"));
        }
        self.others.borrow_mut().insert(name.into(), f);
        Ok(f)
    }
    fn egl_error(&self, what: &str) -> String {
        let f: extern "C" fn() -> i32 = unsafe { std::mem::transmute(self.error) };
        format!("{what}: EGL error {:#x}", f())
    }

    pub fn open(&mut self, j: &Json, width: u32, height: u32) -> Answer<usize> {
        let on = |n: &str| j[n].as_bool().unwrap_or(false);
        let version = if j["version"] == 1 { 1 } else { 2 };
        unsafe {
            let choose: extern "C" fn(*mut c_void, *const i32, *mut *mut c_void, i32, *mut i32) -> u32 = std::mem::transmute(self.function("eglChooseConfig")?);
            let (mut config, mut n) = (null_mut(), 0);
            let attributes = [0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3021, 8, 0x3033, 1, 0x3040, if version == 2 { 0x40 } else { 4 }, NONE];
            choose(self.display, attributes.as_ptr(), &mut config, 1, &mut n);
            if n == 0 {
                return Err(self.egl_error("no such kind of context"));
            }
            let create: extern "C" fn(*mut c_void, *mut c_void, *mut c_void, *const i32) -> *mut c_void = std::mem::transmute(self.function("eglCreateContext")?);
            // EGL_EXT_create_context_robustness is not there on Metal: a reset of the graphics card is not told to us.
            let attributes = [
                0x3098, version + 1, 0x30FB, 0, // WebGL 2 is OpenGL ES 3
                0x33AC, 1, // behaves as WebGL: its checks, its limits, its shader language
                0x3453, 1, // new buffers and textures are empty
                0x33AD, 0, // only names that were made
                0x3452, 0, // no data from the memory of the program
                0x345F, 0, // extensions only when asked for
                0x3483, 0, // exactly this version
                NONE,
            ];
            let context = create(self.display, config, null_mut(), attributes.as_ptr());
            if context.is_null() {
                return Err(self.egl_error("no context"));
            }
            self.contexts.push(Context {
                context, version, alpha: on("alpha"), canvas: [0; 3], finished: [0; 2], depth: on("depth"), stencil: on("stencil"), multiplied: on("premultipliedAlpha"), samples: if on("antialias") { 4 } else { 1 },
                size: (0, 0), errors: vec![], sizes: HashMap::new(),
            });
        }
        let id = self.contexts.len() - 1;
        if let Err(e) = self.make_canvas(id).and_then(|_| self.size(id, width, height)) {
            self.close(id);
            return Err(e);
        }
        Ok(id)
    }
    /// The size the canvas really gets: a smaller one when the page asks for too much, as the standard allows.
    pub fn drawing_size(&self, id: usize) -> (i32, i32) {
        self.contexts.get(id).map_or((0, 0), |c| c.size)
    }
    fn make_canvas(&mut self, id: usize) -> Answer<()> {
        self.current = usize::MAX;
        self.select(id)?;
        for e in ["GL_EXT_multisampled_render_to_texture", "GL_OES_packed_depth_stencil", "GL_OES_depth24", "GL_EXT_discard_framebuffer", "GL_EXT_texture_storage", "GL_OES_rgb8_rgba8"] {
            self.request(e);
        }
        if !TILED {
            // WebGL 1 has these only as extensions.
            self.request("GL_ANGLE_framebuffer_blit");
            self.request("GL_ANGLE_framebuffer_multisample");
        }
        let mut names = [0u32; 3];
        for (n, f) in names.iter_mut().zip(["glGenFramebuffers", "glGenTextures", "glGenRenderbuffers"]) {
            let f: extern "C" fn(i32, *mut u32) = unsafe { std::mem::transmute(self.function(f)?) };
            f(1, n);
        }
        self.contexts[id].canvas = names;
        if self.contexts[id].many() {
            for (n, f) in ["glGenFramebuffers", "glGenRenderbuffers"].iter().enumerate() {
                let f: extern "C" fn(i32, *mut u32) = unsafe { std::mem::transmute(self.function(f)?) };
                f(1, &mut self.contexts[id].finished[n]);
            }
        }
        self.bind_frame(0x8D40, names[0])?;
        // Not every version of OpenGL has each extension, and then asking is a mistake. That is not the page's.
        self.take_errors(id);
        self.contexts[id].errors.clear();
        Ok(())
    }
    /// Before something is read from the framebuffer in use. When it is a canvas with samples in memory, its colours are made from them, and the
    /// reading goes there. Gives whether it did, and then `unsettle` must follow.
    fn settle(&self, id: usize) -> Answer<bool> {
        let c = &self.contexts[id];
        let second = c.version == 2;
        // The page may have set `readBuffer(NONE)`: then reading is an error, which ANGLE finds.
        if !c.many() || self.int(0x8CAA) as u32 != c.canvas[0] || second && self.int(0x0C02) == 0 {
            return Ok(false);
        }
        let (draw, cut) = (self.int(0x8CA6), self.int(0x0C11));
        self.bind_frame(0x8CA9, c.finished[0])?;
        let blit: extern "C" fn(i32, i32, i32, i32, i32, i32, i32, i32, i32, i32) = unsafe { std::mem::transmute(self.function(if second { "glBlitFramebuffer" } else { "glBlitFramebufferANGLE" })?) };
        let (on, off): (extern "C" fn(i32), extern "C" fn(i32)) = unsafe { (std::mem::transmute(self.function("glEnable")?), std::mem::transmute(self.function("glDisable")?)) };
        off(0x0C11);
        let (w, h) = c.size;
        blit(0, 0, w, h, 0, 0, w, h, 0x4000, 0x2600);
        if cut != 0 {
            on(0x0C11);
        }
        self.bind_frame(0x8CA9, draw as u32)?;
        self.bind_frame(0x8CA8, c.finished[0])?;
        Ok(true)
    }
    fn unsettle(&self, id: usize) -> Answer<()> {
        self.bind_frame(0x8CA8, self.contexts[id].canvas[0])
    }
    fn bind_frame(&self, target: i32, name: u32) -> Answer<()> {
        let f: extern "C" fn(i32, u32) = unsafe { std::mem::transmute(self.function("glBindFramebuffer")?) };
        f(target, name);
        Ok(())
    }
    /// Another size: the contents are gone, as the standard wants.
    pub fn size(&mut self, id: usize, width: u32, height: u32) -> Answer<()> {
        self.select(id)?;
        let c = &self.contexts[id];
        let (mut w, mut h) = (width.clamp(1, 16384), height.clamp(1, 16384));
        while w as u64 * h as u64 > self.points {
            (w, h) = ((w / 2).max(1), (h / 2).max(1));
        }
        let ((w, h), old, samples) = ((w as i32, h as i32), c.size, c.samples as i32);
        if !BUDGET.lock().unwrap().change(c.bytes(old), c.bytes((w, h))) {
            return Err("the page has no memory left for this canvas".into());
        }
        if self.asleep {
            // Its textures and the first clearing would wake the driver.
            self.contexts[id].size = (w, h);
            self.unmade.retain(|i| *i != id);
            self.unmade.push(id);
            return Ok(());
        }
        let ([frame, colors, depths], second, alpha, depth, stencil) = (c.canvas, c.version == 2, c.alpha, c.depth, c.stencil);
        self.contexts[id].size = (w, h);
        macro_rules! call {
            ($name:expr, ($($v:expr),*) as fn($($t:ty),*) $(-> $r:ty)?) => {{
                let f: extern "C" fn($($t),*) $(-> $r)? = unsafe { std::mem::transmute(self.function($name)?) };
                f($($v),*)
            }};
        }
        let store_many = match (TILED, second) { (true, _) => "glRenderbufferStorageMultisampleEXT", (_, true) => "glRenderbufferStorageMultisample", _ => "glRenderbufferStorageMultisampleANGLE" };
        self.take_errors(id);
        // What the page has bound is bound again afterwards.
        let (texture, render, draw) = (self.int(0x8069), self.int(0x8CA7), self.int(0x8CA6));
        self.bind_frame(if second { 0x8CA9 } else { 0x8D40 }, frame)?;
        let target = if second { 0x8CA9 } else { 0x8D40 };
        // A texture with a fixed size: in WebGL 1 ANGLE does not draw several samples into another kind.
        call!("glDeleteTextures", (1, &colors) as fn(i32, *const u32));
        let mut colors = 0u32;
        call!("glGenTextures", (1, &mut colors) as fn(i32, *mut u32));
        self.contexts[id].canvas[1] = colors;
        call!("glBindTexture", (0x0DE1, colors) as fn(i32, u32));
        call!(if second { "glTexStorage2D" } else { "glTexStorage2DEXT" }, (0x0DE1, 1, if alpha { 0x8058 } else { 0x8051 }, w, h) as fn(i32, i32, i32, i32, i32));
        if self.contexts[id].many() {
            let [finished, many] = self.contexts[id].finished;
            self.bind_frame(target, finished)?;
            call!("glFramebufferTexture2D", (target, 0x8CE0, 0x0DE1, colors, 0) as fn(i32, i32, i32, u32, i32));
            self.bind_frame(target, frame)?;
            call!("glBindRenderbuffer", (0x8D41, many) as fn(i32, u32));
            call!(store_many, (0x8D41, samples, if alpha { 0x8058 } else { 0x8051 }, w, h) as fn(i32, i32, i32, i32, i32));
            call!("glFramebufferRenderbuffer", (target, 0x8CE0, 0x8D41, many) as fn(i32, i32, i32, u32));
            call!("glBindRenderbuffer", (0x8D41, render) as fn(i32, i32));
        } else if samples > 1 {
            call!("glFramebufferTexture2DMultisampleEXT", (target, 0x8CE0, 0x0DE1, colors, 0, samples) as fn(i32, i32, i32, u32, i32, i32));
        } else {
            call!("glFramebufferTexture2D", (target, 0x8CE0, 0x0DE1, colors, 0) as fn(i32, i32, i32, u32, i32));
        }
        if depth || stencil {
            call!("glBindRenderbuffer", (0x8D41, depths) as fn(i32, u32));
            // Never more than the page asked for: a test of depth must pass where there is none.
            let (format, place) = match (depth, stencil) { (true, true) => (0x88F0, 0x821A), (true, false) => (0x81A6, 0x8D00), _ => (0x8D48, 0x8D20) };
            if samples > 1 {
                call!(store_many, (0x8D41, samples, format, w, h) as fn(i32, i32, i32, i32, i32));
            } else {
                call!("glRenderbufferStorage", (0x8D41, format, w, h) as fn(i32, i32, i32, i32));
            }
            // In WebGL 1 both at once, not one after the other.
            call!("glFramebufferRenderbuffer", (target, place, 0x8D41, depths) as fn(i32, i32, i32, u32));
            call!("glBindRenderbuffer", (0x8D41, render) as fn(i32, i32));
        }
        let status = call!("glCheckFramebufferStatus", (target) as fn(i32) -> u32);
        call!("glBindTexture", (0x0DE1, texture) as fn(i32, i32));
        self.bind_frame(target, draw as u32)?;
        if status != 0x8CD5 {
            self.take_errors(id);
            return Err(format!("ANGLE cannot draw into this canvas ({status:#x}, {:?})", self.contexts[id].errors));
        }
        self.wipe(id)
    }
    /// Somebody wants to see something: new canvases get their memory now.
    pub fn wake(&mut self) -> Answer<()> {
        self.asleep = false;
        for id in std::mem::take(&mut self.unmade) {
            if self.contexts.get(id).is_some_and(|c| !c.context.is_null()) {
                let (w, h) = self.contexts[id].size;
                self.size(id, w as u32, h as u32)?;
            }
        }
        Ok(())
    }
    /// The picture was shown: depth and stencil are not needed any more. Then they are not written to memory at all.
    pub fn shown(&mut self, id: usize) -> Answer<()> {
        self.select(id)?;
        let c = &self.contexts[id];
        let (second, frame, any) = (c.version == 2, c.canvas[0], c.depth || c.stencil);
        if any {
            let (target, bound) = (if second { 0x8CA9 } else { 0x8D40 }, self.int(0x8CA6) as u32);
            self.bind_frame(target, frame)?;
            let f: extern "C" fn(i32, i32, *const i32) = unsafe { std::mem::transmute(self.function(if second { "glInvalidateFramebuffer" } else { "glDiscardFramebufferEXT" })?) };
            f(target, 2, [0x8D00, 0x8D20].as_ptr());
            self.bind_frame(target, bound)?;
        }
        Ok(())
    }

    /// Whether the canvas is bound at a target for framebuffers.
    fn on_canvas(&self, id: usize, target: i32) -> bool {
        self.int(if target == 0x8CA8 && self.contexts[id].version == 2 { 0x8CAA } else { 0x8CA6 }) as u32 == self.contexts[id].canvas[0]
    }
    /// Commands that mean something else for the canvas than for a framebuffer of the page. `None`: this one does not.
    fn canvas_command(&mut self, id: usize, op: u32, w: &mut Words) -> Option<Answer<()>> {
        const BIND: u32 = Op::bindFramebuffer as u32;
        const ATTACH: u32 = Op::framebufferRenderbuffer as u32;
        const ATTACH_TEXTURE: u32 = Op::framebufferTexture2D as u32;
        const ATTACH_LAYER: u32 = Op::framebufferTextureLayer as u32;
        const READ: u32 = Op::readBuffer as u32;
        const DRAW: u32 = Op::Count as u32 + 24;
        const DROP: u32 = DRAW + 1;
        const DROP_PART: u32 = DRAW + 2;
        let mut look = *w;
        let first = look.int();
        let target = match op { BIND | ATTACH | ATTACH_TEXTURE | ATTACH_LAYER | DROP | DROP_PART => first, READ => 0x8CA8, DRAW => 0x8CA9, _ => return None };
        if self.contexts[id].version == 2 && matches!(op, ATTACH | ATTACH_TEXTURE | ATTACH_LAYER) && (0x8CE0 + self.int(0x8CDF)..0x8D00).contains(&look.int()) {
            (0..WIDTHS[op as usize]).for_each(|_| _ = w.next());
            self.fault(id, INVALID_ENUM);
            return Some(Ok(()));
        }
        let mut look = *w;
        look.next();
        if op == BIND {
            if look.next() != 0 {
                return None;
            }
            *w = look;
            return Some(self.bind_frame(target, self.contexts[id].canvas[0]));
        }
        if !self.on_canvas(id, target) {
            return None;
        }
        let version = self.contexts[id].version as usize - 1;
        let place = |n: i32| match n { 0x0405 => Ok(0x8CE0), 0 => Ok(0), 0x8CE0..=0x8CFF => Err(INVALID_OPERATION), _ => Err(INVALID_ENUM) };
        let mut out: Vec<u32> = vec![];
        let new = match op {
            READ => place(first).map(|n| out.push(n as u32)),
            DRAW => {
                let list = match look.list(first, 1) { Ok(l) => l, Err(e) => return Some(Err(e)) };
                out.push(1);
                match list {
                    [n] => place(*n as i32).map(|n| out.push(n as u32)),
                    l => Err(if l.iter().any(|n| place(*n as i32) == Err(INVALID_ENUM)) { INVALID_ENUM } else { INVALID_OPERATION }),
                }
            }
            DROP | DROP_PART => {
                let n = look.int();
                let list = match look.list(n, 1) { Ok(l) => l, Err(e) => return Some(Err(e)) };
                out.extend([target as u32, n as u32]);
                let r = list.iter().try_for_each(|n| { out.push(match n { 0x1800 => 0x8CE0, 0x1801 => 0x8D00, 0x1802 => 0x8D20, _ => return Err(INVALID_ENUM) }); Ok(()) });
                if op == DROP_PART {
                    out.extend((0..4).map(|_| look.next()));
                }
                r
            }
            _ => {
                (1..WIDTHS[op as usize]).for_each(|_| _ = look.next());
                Err(INVALID_OPERATION)
            }
        };
        *w = look;
        if let Err(code) = new {
            self.fault(id, code);
            return Some(Ok(()));
        }
        let mut words = Words::new(&out);
        Some(if op == READ { one(op, &self.functions[version], &mut words) } else { self.run_list(op as usize - Op::Count as usize, version, &mut words) })
    }
    /// A number of the state of OpenGL as the page should see it.
    fn state(&self, id: usize, n: i32) -> i32 {
        let v = self.int(n);
        match n {
            0x8CA6 | 0x8CAA if v as u32 == self.contexts[id].canvas[0] => 0,
            0x0C02 if v == 0x8CE0 && self.on_canvas(id, 0x8CA8) => 0x0405,
            0x8825 if v == 0x8CE0 && self.on_canvas(id, 0x8CA9) => 0x0405,
            _ => v,
        }
    }
    pub fn close(&mut self, id: usize) {
        let (Ok(b), Ok(make)) = (self.function("eglDestroyContext"), self.function("eglMakeCurrent")) else { return };
        let Some(c) = self.contexts.get_mut(id).filter(|c| !c.context.is_null()) else { return };
        unsafe {
            let destroy_context: extern "C" fn(*mut c_void, *mut c_void) -> u32 = std::mem::transmute(b);
            let make: extern "C" fn(*mut c_void, *mut c_void, *mut c_void, *mut c_void) -> u32 = std::mem::transmute(make);
            make(self.display, null_mut(), null_mut(), null_mut());
            self.current = usize::MAX;
            destroy_context(self.display, c.context);
            c.context = null_mut();
        }
        let things: u64 = std::mem::take(&mut c.sizes).values().flat_map(|m| m.values()).sum();
        let canvas = c.bytes(c.size);
        c.size = (0, 0);
        BUDGET.lock().unwrap().change(things + canvas, 0);
    }
    /// No context is current on this thread any more: another one may use them.
    fn leave_thread(&mut self) {
        let Ok(make) = self.function("eglMakeCurrent") else { return };
        let make: extern "C" fn(*mut c_void, *mut c_void, *mut c_void, *mut c_void) -> u32 = unsafe { std::mem::transmute(make) };
        make(self.display, null_mut(), null_mut(), null_mut());
        self.current = usize::MAX;
    }
    fn select(&mut self, id: usize) -> Answer<()> {
        if id != self.current {
            let c = self.contexts.get(id).filter(|c| !c.context.is_null()).ok_or("no such context")?;
            let f: extern "C" fn(*mut c_void, *mut c_void, *mut c_void, *mut c_void) -> u32 = unsafe { std::mem::transmute(self.function("eglMakeCurrent")?) };
            if f(self.display, null_mut(), null_mut(), c.context) == 0 {
                return Err(self.egl_error("cannot use the context"));
            }
            self.current = id;
        }
        Ok(())
    }
    fn int(&self, n: i32) -> i32 {
        let Ok(f) = self.function("glGetIntegervRobustANGLE") else { return 0 };
        let f: extern "C" fn(i32, i32, *mut i32, *mut i32) = unsafe { std::mem::transmute(f) };
        // Some questions have four answers, and the list of compressed formats has 42: the function without `Robust` would write them all.
        let (mut v, mut count) = ([0; 4], 0);
        f(n, 4, &mut count, v.as_mut_ptr());
        v[0]
    }
    /// Notes an error for the page. As in OpenGL, each kind is kept once.
    fn fault(&mut self, id: usize, code: u32) {
        let l = &mut self.contexts[id].errors;
        if !l.contains(&code) {
            l.push(code);
        }
    }
    /// Takes what ANGLE has to say about the calls so far. Whether there was something.
    fn take_errors(&mut self, id: usize) -> bool {
        let Ok(f) = self.function("glGetError") else { return true };
        let f: extern "C" fn() -> u32 = unsafe { std::mem::transmute(f) };
        let mut any = false;
        for _ in 0..10 {
            match f() {
                0 => break,
                e => {
                    self.fault(id, e);
                    any = true;
                }
            }
        }
        any
    }
    /// Makes something of `bytes` bytes with `f`, if the page may have so much. Counted only when it worked.
    fn within(&mut self, id: usize, thing: (u8, u32), part: u32, bytes: u64, f: impl FnOnce(&mut Gl) -> Answer<()>) -> Answer<()> {
        let old = self.contexts[id].sizes.get(&thing).and_then(|m| m.get(&part)).copied().unwrap_or(0);
        if !BUDGET.lock().unwrap().change(old, bytes) {
            self.fault(id, OUT_OF_MEMORY);
            return Ok(());
        }
        self.take_errors(id);
        let r = f(self);
        if self.take_errors(id) || r.is_err() {
            BUDGET.lock().unwrap().change(bytes, old);
        } else {
            self.contexts[id].sizes.entry(thing).or_default().insert(part, bytes);
        }
        r
    }
    fn texture_at(&self, target: i32) -> (u32, u32) {
        texture_target(target).map_or((0, 0), |(n, face)| (self.int(n) as u32, face << 8))
    }

    /// Runs commands that take memory: counts it first. `None`: it is another command.
    fn run_counted(&mut self, id: usize, op: u32, w: &mut Words, version: usize) -> Option<Answer<()>> {
        const STORE2: u32 = Op::texStorage2D as u32;
        const STORE3: u32 = Op::texStorage3D as u32;
        const COPY: u32 = Op::copyTexImage2D as u32;
        const RENDER: u32 = Op::renderbufferStorage as u32;
        const RENDER_MANY: u32 = Op::renderbufferStorageMultisample as u32;
        const MIPS: u32 = Op::generateMipmap as u32;
        let mut look = *w;
        let mut n = |i: usize| -> [i64; 9] {
            let mut a = [0; 9];
            a[..i].iter_mut().for_each(|x| *x = look.int() as i64);
            a
        };
        let sized = |list: &[i64]| list.iter().map(|x| (*x).clamp(0, 1 << 20) as u64).fold(1u64, u64::saturating_mul);
        let (thing, part, bytes) = match op {
            STORE2 | STORE3 => {
                let a = n(if op == STORE2 { 5 } else { 6 });
                let faces = if a[0] == 0x8513 { 6 } else { 1 };
                let all = sized(&a[3..if op == STORE2 { 5 } else { 6 }]).saturating_mul(faces * point_bytes(a[2] as i32));
                ((1, self.texture_at(a[0] as i32).0), 0, if a[1] > 1 { all.saturating_mul(4) / 3 } else { all })
            }
            COPY => {
                let a = n(8);
                let (name, face) = self.texture_at(a[0] as i32);
                ((1, name), face | (a[1] as u32 & 255), sized(&a[5..7]).saturating_mul(4))
            }
            RENDER => {
                let a = n(4);
                ((3, self.int(0x8CA7) as u32), 0, sized(&a[2..4]).saturating_mul(point_bytes(a[1] as i32)))
            }
            RENDER_MANY => {
                let a = n(5);
                ((3, self.int(0x8CA7) as u32), 0, sized(&a[3..5]).saturating_mul(point_bytes(a[2] as i32) * (a[1].clamp(1, 16) as u64)))
            }
            MIPS => {
                let name = self.texture_at(n(1)[0] as i32).0;
                let all: u64 = self.contexts[id].sizes.get(&(1, name)).map_or(0, |m| m.iter().filter(|(k, _)| **k & 255 == 0).map(|(_, v)| *v).sum());
                ((1, name), 255, all / 3)
            }
            _ => return None,
        };
        let mut after = *w;
        let r = self.within(id, thing, part, bytes, |g| one(op, &g.functions[version], &mut after));
        // The words are used up, also when the page got an error.
        let used = WIDTHS[op as usize];
        for _ in 0..used {
            w.next();
        }
        Some(r)
    }

    pub fn run(&mut self, id: usize, words: &[u32]) -> Answer<()> {
        self.select(id)?;
        self.ran = Some(id);
        let version = self.contexts[id].version as usize - 1;
        let mut w = Words::new(words);
        while w.more() {
            let op = w.next();
            const READING: [u32; 4] = [Op::copyTexImage2D as u32, Op::copyTexSubImage2D as u32, Op::copyTexSubImage3D as u32, Op::blitFramebuffer as u32];
            let settled = READING.contains(&op) && self.settle(id)?;
            if let Some(r) = self.canvas_command(id, op, &mut w) {
                r?;
            } else if op < Op::Count as u32 {
                if let Some(r) = self.run_counted(id, op, &mut w, version) {
                    r?;
                } else {
                    one(op, &self.functions[version], &mut w)?;
                }
            } else {
                self.run_list(op as usize - Op::Count as usize, version, &mut w)?;
            }
            if settled {
                self.unsettle(id)?;
            }
            if w.short {
                return Err("the list of commands is too short".into());
            }
        }
        Ok(())
    }
    /// The commands with a list of numbers.
    fn run_list(&mut self, i: usize, version: usize, w: &mut Words) -> Answer<()> {
        let f = *self.lists[version].get(i).filter(|f| !f.is_null()).ok_or("unknown command")?;
        let raw = |l: &[u32]| l.as_ptr() as *const c_void;
        // SAFETY: every list is as long as the count that goes with it says; `Words::list` checked that.
        unsafe {
            match i {
                0..=11 => {
                    let (place, count) = (w.int(), w.int());
                    let f: extern "C" fn(i32, i32, *const c_void) = std::mem::transmute(f);
                    f(place, count, raw(w.list(count, i as i32 % 4 + 1)?));
                }
                12..=20 => {
                    const EACH: [i32; 9] = [4, 9, 16, 6, 8, 6, 12, 8, 12];
                    let (place, count, transpose) = (w.int(), w.int(), (w.next() != 0) as u8);
                    let f: extern "C" fn(i32, i32, u8, *const c_void) = std::mem::transmute(f);
                    f(place, count, transpose, raw(w.list(count, EACH[i - 12])?));
                }
                21..=23 => {
                    let (kind, index) = (w.next(), w.int());
                    let f: extern "C" fn(u32, i32, *const c_void) = std::mem::transmute(f);
                    // Always four words: whatever `kind` is, no more than that is read.
                    f(kind, index, raw(w.list(4, 1)?));
                }
                24 => {
                    let n = w.int();
                    let f: extern "C" fn(i32, *const c_void) = std::mem::transmute(f);
                    f(n, raw(w.list(n, 1)?));
                }
                25 | 26 => {
                    let (target, n) = (w.next(), w.int());
                    let list = raw(w.list(n, 1)?);
                    if i == 25 {
                        let f: extern "C" fn(u32, i32, *const c_void) = std::mem::transmute(f);
                        f(target, n, list);
                    } else {
                        let f: extern "C" fn(u32, i32, *const c_void, i32, i32, i32, i32) = std::mem::transmute(f);
                        f(target, n, list, w.int(), w.int(), w.int(), w.int());
                    }
                }
                27 | 28 => {
                    // mode, count, firsts, counts (, instances)
                    let (mode, n) = (w.int(), w.int());
                    let (a, b) = (raw(w.list(n, 1)?), raw(w.list(n, 1)?));
                    if i == 27 {
                        let f: extern "C" fn(i32, *const c_void, *const c_void, i32) = std::mem::transmute(f);
                        f(mode, a, b, n);
                    } else {
                        let f: extern "C" fn(i32, *const c_void, *const c_void, *const c_void, i32) = std::mem::transmute(f);
                        f(mode, a, b, raw(w.list(n, 1)?), n);
                    }
                }
                _ => {
                    // mode, type, count, counts, offsets (, instances). The offsets are as wide as an address in C.
                    let (mode, kind, n) = (w.int(), w.int(), w.int());
                    let counts = raw(w.list(n, 1)?);
                    let offsets: Vec<usize> = w.list(n, 1)?.iter().map(|x| *x as usize).collect();
                    let p = offsets.as_ptr() as *const c_void;
                    if i == 29 {
                        let f: extern "C" fn(i32, *const c_void, i32, *const c_void, i32) = std::mem::transmute(f);
                        f(mode, counts, kind, p, n);
                    } else {
                        let f: extern "C" fn(i32, *const c_void, i32, *const c_void, *const c_void, i32) = std::mem::transmute(f);
                        f(mode, counts, kind, p, raw(w.list(n, 1)?), n);
                    }
                }
            }
        }
        Ok(())
    }

    pub fn request(&self, extension: &str) {
        let Ok(f) = self.function("glRequestExtensionANGLE") else { return };
        let f: extern "C" fn(*const c_char) = unsafe { std::mem::transmute(f) };
        if let Ok(e) = CString::new(extension) {
            f(e.as_ptr());
        }
    }

    /// Everything that gives an answer and moves no large data.
    pub fn ask(&mut self, id: usize, name: &str, a: &[i32; 5], text: &str) -> Answer<Json> {
        self.select(id)?;
        let c_text = CString::new(text.replace('\0', " ")).map_err(|_| "bad text")?;
        macro_rules! call {
            ($name:expr, ($($v:expr),*) as fn($($t:ty),*) $(-> $r:ty)?) => {{
                let f: extern "C" fn($($t),*) $(-> $r)? = unsafe { std::mem::transmute(self.function($name)?) };
                f($($v),*)
            }};
        }
        let string = |f: Function, max: usize, id: i32| {
            let f: extern "C" fn(i32, i32, *mut i32, *mut u8) = unsafe { std::mem::transmute(f) };
            let (mut room, mut n) = (vec![0u8; max.max(1)], 0);
            f(id, max as i32, &mut n, room.as_mut_ptr());
            room.truncate(n.max(0) as usize);
            String::from_utf8_lossy(&room).to_string()
        };
        // The values of something, and how many there are.
        macro_rules! values {
            ($name:expr, $t:ty, [$($v:expr),*]) => {{
                let f: extern "C" fn($(values!(@ $v),)* i32, *mut i32, *mut $t) = unsafe { std::mem::transmute(self.function($name)?) };
                let (mut room, mut n) = (vec![<$t>::default(); 1024], 0i32);
                f($($v,)* 1024, &mut n, room.as_mut_ptr());
                json!(&room[..n.clamp(0, 1024) as usize])
            }};
            (@ $v:expr) => { i32 };
        }
        Ok(match name {
            "error" => {
                self.take_errors(id);
                let l = &mut self.contexts[id].errors;
                json!(if l.is_empty() { 0 } else { l.remove(0) })
            }
            "fault" => {
                self.take_errors(id);
                self.fault(id, a[0] as u32);
                Json::Null
            }
            "int" => json!(self.state(id, a[0])),
            "flag" => json!((self.int(a[0]) != 0) as i32),
            "reset" => json!(call!("glGetGraphicsResetStatusEXT", () as fn() -> u32)),
            "status" => json!(call!("glCheckFramebufferStatus", (a[0]) as fn(i32) -> u32)),
            "shader" => json!(call!("glCreateShader", (a[0]) as fn(i32) -> u32)),
            "program" => json!(call!("glCreateProgram", () as fn() -> u32)),
            "make" => {
                let mut n = 0u32;
                call!(&self.object_name("Gen", a[0], id)?, (1, &mut n) as fn(i32, *mut u32));
                json!(n)
            }
            "delete" => {
                match a[0] {
                    100 => call!("glDeleteShader", (a[1]) as fn(i32)),
                    101 => call!("glDeleteProgram", (a[1]) as fn(i32)),
                    k => {
                        call!(&self.object_name("Delete", k, id)?, (1, &a[1]) as fn(i32, *const i32));
                        if let Some(m) = self.contexts[id].sizes.remove(&(k as u8, a[1] as u32)) {
                            BUDGET.lock().unwrap().change(m.values().sum(), 0);
                        }
                        // Where it was bound, the canvas is now.
                        if k == 2 {
                            let canvas = self.contexts[id].canvas[0];
                            for (what, target) in [(0x8CA6, 0x8CA9), (0x8CAA, 0x8CA8)] {
                                let second = self.contexts[id].version == 2;
                                if (second || what == 0x8CA6) && self.int(what) == 0 {
                                    self.bind_frame(if second { target } else { 0x8D40 }, canvas)?;
                                }
                            }
                        }
                    }
                }
                Json::Null
            }
            "is" => json!(call!(&self.object_name("Is", a[1], id)?.trim_end_matches('s').replace("Querie", "Query"), (a[0]) as fn(i32) -> u8) != 0),
            "source" => {
                let p = c_text.as_ptr();
                call!("glShaderSource", (a[0], 1, &p, null()) as fn(i32, i32, *const *const c_char, *const i32));
                Json::Null
            }
            "shaderLog" => json!(string(self.function("glGetShaderInfoLog")?, 65536, a[0])),
            "programLog" => json!(string(self.function("glGetProgramInfoLog")?, 65536, a[0])),
            "translated" => json!(string(self.function("glGetTranslatedShaderSourceANGLE")?, 1 << 20, a[0])),
            "shaderValue" => values!("glGetShaderivRobustANGLE", i32, [a[0], a[1]]),
            "programValue" => values!("glGetProgramivRobustANGLE", i32, [a[0], a[1]]),
            "ints" if matches!(a[0], 0x8CA6 | 0x8CAA | 0x0C02 | 0x8825) && !(self.contexts[id].version == 1 && a[0] != 0x8CA6) => json!([self.state(id, a[0])]),
            "ints" => values!("glGetIntegervRobustANGLE", i32, [a[0]]),
            "longs" => values!("glGetInteger64vRobustANGLE", i64, [a[0]]),
            "floats" => values!("glGetFloatvRobustANGLE", f32, [a[0]]),
            "flags" => values!("glGetBooleanvRobustANGLE", u8, [a[0]]),
            "indexed" => values!("glGetIntegeri_vRobustANGLE", i32, [a[0], a[1]]),
            "indexedLong" => values!("glGetInteger64i_vRobustANGLE", i64, [a[0], a[1]]),
            "buffer" => values!("glGetBufferParameterivRobustANGLE", i32, [a[0], a[1]]),
            "texture" => values!("glGetTexParameterivRobustANGLE", i32, [a[0], a[1]]),
            "textureFloat" => values!("glGetTexParameterfvRobustANGLE", f32, [a[0], a[1]]),
            "sampler" => values!("glGetSamplerParameterivRobustANGLE", i32, [a[0], a[1]]),
            "samplerFloat" => values!("glGetSamplerParameterfvRobustANGLE", f32, [a[0], a[1]]),
            "renderbuffer" => values!("glGetRenderbufferParameterivRobustANGLE", i32, [a[0], a[1]]),
            "attachment" if self.on_canvas(id, a[0]) => {
                let c = &self.contexts[id];
                let (there, place) = match a[1] { 0x0405 => (true, 0x8CE0), 0x1801 => (c.depth, 0x8D00), 0x1802 => (c.stencil, 0x8D20), _ => (false, 0) };
                if c.version == 1 {
                    self.fault(id, INVALID_OPERATION);
                    json!([])
                } else if place == 0 || !matches!(a[0], 0x8D40 | 0x8CA8 | 0x8CA9) || a[2] == 0x8CD1 && there {
                    self.fault(id, INVALID_ENUM);
                    json!([])
                } else if a[2] == 0x8CD0 {
                    json!([if there { 0x8218 } else { 0 }])
                } else if !there {
                    self.fault(id, INVALID_OPERATION);
                    json!([])
                } else {
                    values!("glGetFramebufferAttachmentParameterivRobustANGLE", i32, [a[0], place, a[2]])
                }
            }
            "attachment" => values!("glGetFramebufferAttachmentParameterivRobustANGLE", i32, [a[0], a[1], a[2]]),
            "attribute" => values!("glGetVertexAttribivRobustANGLE", i32, [a[0], a[1]]),
            "attributeFloat" => values!("glGetVertexAttribfvRobustANGLE", f32, [a[0], a[1]]),
            "attributeInt" => values!("glGetVertexAttribIivRobustANGLE", i32, [a[0], a[1]]),
            "attributeUint" => values!("glGetVertexAttribIuivRobustANGLE", u32, [a[0], a[1]]),
            "attributeOffset" => {
                let mut p = 0isize;
                call!("glGetVertexAttribPointerv", (a[0], a[1], &mut p) as fn(i32, i32, *mut isize));
                json!(p)
            }
            "uniformFloat" => values!("glGetUniformfvRobustANGLE", f32, [a[0], a[1]]),
            "uniformInt" => values!("glGetUniformivRobustANGLE", i32, [a[0], a[1]]),
            "uniformUint" => values!("glGetUniformuivRobustANGLE", u32, [a[0], a[1]]),
            "query" => values!("glGetQueryivRobustANGLE", i32, [a[0], a[1]]),
            "queryResult" => values!("glGetQueryObjectuivRobustANGLE", u32, [a[0], a[1]]),
            "queryTime" => values!("glGetQueryObjectui64vRobustANGLE", u64, [a[0], a[1]]),
            "block" => values!("glGetActiveUniformBlockivRobustANGLE", i32, [a[0], a[1], a[2]]),
            "samples" => {
                // The first number says how many there are.
                let f: extern "C" fn(i32, i32, i32, i32, *mut i32, *mut i32) = unsafe { std::mem::transmute(self.function("glGetInternalformativRobustANGLE")?) };
                let (mut room, mut n) = ([0i32; 16], 0);
                f(a[0], a[1], a[2], 16, &mut n, room.as_mut_ptr());
                json!(room[..n.clamp(0, 16) as usize])
            }
            "precision" => {
                let (mut range, mut p) = ([0i32; 2], 0);
                call!("glGetShaderPrecisionFormat", (a[0], a[1], range.as_mut_ptr(), &mut p) as fn(i32, i32, *mut i32, *mut i32));
                json!([range[0], range[1], p])
            }
            "string" => {
                let p = call!("glGetString", (a[0]) as fn(i32) -> *const c_char);
                if p.is_null() { Json::Null } else { json!(unsafe { CStr::from_ptr(p) }.to_string_lossy()) }
            }
            "request" => {
                // One that is not there leaves an error, and that is not the page's.
                self.take_errors(id);
                let before = self.contexts[id].errors.clone();
                self.request(text);
                self.take_errors(id);
                self.contexts[id].errors = before;
                Json::Null
            }
            "active" => {
                // 0: a uniform, 1: an attribute, 2: a varying of transform feedback.
                let (mut room, mut n, mut size, mut kind) = (vec![0u8; 4096], 0, 0, 0);
                let f = ["glGetActiveUniform", "glGetActiveAttrib", "glGetTransformFeedbackVarying"][a[2].clamp(0, 2) as usize];
                call!(f, (a[0], a[1], 4096, &mut n, &mut size, &mut kind, room.as_mut_ptr()) as fn(i32, i32, i32, *mut i32, *mut i32, *mut i32, *mut u8));
                if n == 0 { Json::Null } else { json!([String::from_utf8_lossy(&room[..n as usize]), size, kind]) }
            }
            "blockName" => {
                let (mut room, mut n) = (vec![0u8; 1024], 0);
                call!("glGetActiveUniformBlockName", (a[0], a[1], 1024, &mut n, room.as_mut_ptr()) as fn(i32, i32, i32, *mut i32, *mut u8));
                if n == 0 { Json::Null } else { json!(String::from_utf8_lossy(&room[..n as usize])) }
            }
            "place" => json!(call!("glGetUniformLocation", (a[0], c_text.as_ptr()) as fn(i32, *const c_char) -> i32)),
            "attributePlace" => json!(call!("glGetAttribLocation", (a[0], c_text.as_ptr()) as fn(i32, *const c_char) -> i32)),
            "outputPlace" => json!(call!("glGetFragDataLocation", (a[0], c_text.as_ptr()) as fn(i32, *const c_char) -> i32)),
            "blockIndex" => json!(call!("glGetUniformBlockIndex", (a[0], c_text.as_ptr()) as fn(i32, *const c_char) -> u32)),
            "bindAttribute" => {
                call!("glBindAttribLocation", (a[0], a[1], c_text.as_ptr()) as fn(i32, i32, *const c_char));
                Json::Null
            }
            "uniformIndices" | "varyings" => {
                let names: Vec<CString> = serde_json::from_str::<Vec<String>>(text).map_err(|e| e.to_string())?.into_iter().filter_map(|s| CString::new(s).ok()).collect();
                let list: Vec<_> = names.iter().map(|n| n.as_ptr()).collect();
                if name == "varyings" {
                    call!("glTransformFeedbackVaryings", (a[0], list.len() as i32, list.as_ptr(), a[1]) as fn(i32, i32, *const *const c_char, i32));
                    Json::Null
                } else {
                    let mut out = vec![0u32; list.len()];
                    call!("glGetUniformIndices", (a[0], list.len() as i32, list.as_ptr(), out.as_mut_ptr()) as fn(i32, i32, *const *const c_char, *mut u32));
                    json!(out)
                }
            }
            "uniforms" => {
                let which: Vec<u32> = serde_json::from_str(text).map_err(|e| e.to_string())?;
                let mut out = vec![0i32; which.len()];
                call!("glGetActiveUniformsiv", (a[0], which.len() as i32, which.as_ptr(), a[1], out.as_mut_ptr()) as fn(i32, i32, *const u32, i32, *mut i32));
                json!(out)
            }
            // Fences are addresses in C: scripts only get numbers.
            "fence" => {
                let f = call!("glFenceSync", (a[0], a[1]) as fn(i32, i32) -> usize);
                if f == 0 { json!(0) } else {
                    if self.fences.len() > 10_000 {
                        call!("glDeleteSync", (f) as fn(usize));
                        return Err("too many fences".into());
                    }
                    self.last_fence += 1;
                    self.fences.insert(self.last_fence, f);
                    json!(self.last_fence)
                }
            }
            "fenceWait" => json!(call!("glClientWaitSync", (self.fence(a[0])?, a[1], 0) as fn(usize, i32, u64) -> u32)),
            "fenceDelete" => {
                call!("glDeleteSync", (self.fence(a[0])?) as fn(usize));
                self.fences.remove(&(a[0] as u32));
                Json::Null
            }
            "fenceValue" => {
                let (mut n, mut v) = (0, 0);
                call!("glGetSynciv", (self.fence(a[0])?, a[1], 1, &mut n, &mut v) as fn(usize, i32, i32, *mut i32, *mut i32));
                json!(v)
            }
            _ => return Err(format!("unknown question {name}")),
        })
    }

    /// Waits until each context is no more than one picture behind. `finish` of a page waits inside ANGLE without an end; this does not.
    pub fn pace(&mut self, seconds: f64) -> Answer<()> {
        if self.asleep {
            return Ok(());
        }
        self.paced = Some(std::time::Instant::now());
        self.marks.resize(self.contexts.len(), [0; 2]);
        for id in 0..self.contexts.len() {
            if self.contexts[id].context.is_null() {
                continue;
            }
            self.select(id)?;
            let [older, old] = self.marks[id];
            if older != 0 && !self.reached(older, seconds)? {
                return Err(crate::gpu::TOO_LONG.into());
            }
            self.marks[id] = [old, self.mark()?];
        }
        Ok(())
    }
    /// A point in the work of the context in use, which can be waited for. Those of EGL, because WebGL 1 has none of OpenGL.
    fn mark(&self) -> Answer<usize> {
        let f: extern "C" fn(*mut c_void, i32, *const i32) -> usize = unsafe { std::mem::transmute(self.function("eglCreateSyncKHR")?) };
        Ok(f(self.display, 0x30F9, null()))
    }
    /// Whether the card got there in this time. Then the mark is used up.
    fn reached(&self, mark: usize, seconds: f64) -> Answer<bool> {
        let wait: extern "C" fn(*mut c_void, usize, i32, u64) -> i32 = unsafe { std::mem::transmute(self.function("eglClientWaitSyncKHR")?) };
        // 1: what was written so far goes to the card first.
        let there = wait(self.display, mark, 1, (seconds * 1e9) as u64) != 0x30F5;
        if there {
            let free: extern "C" fn(*mut c_void, usize) -> u32 = unsafe { std::mem::transmute(self.function("eglDestroySyncKHR")?) };
            free(self.display, mark);
        }
        Ok(there)
    }
    /// For pages that draw without `requestAnimationFrame`: an error when the card has worked longer than that on something.
    pub fn watch(&mut self, seconds: f64) -> Answer<()> {
        if self.asleep {
            return Ok(());
        }
        if let Some((id, mark, since)) = self.watched {
            if self.contexts[id].context.is_null() {
                self.watched = None;
            } else {
                self.select(id)?;
                if self.reached(mark, 0.0)? {
                    self.watched = None;
                } else if since.elapsed().as_secs_f64() > seconds {
                    return Err(crate::gpu::TOO_LONG.into());
                }
            }
        } else if let Some(id) = self.ran && self.paced.is_none_or(|t| t.elapsed().as_secs_f64() > 0.25) {
            self.ran = None;
            if self.contexts.get(id).is_some_and(|c| !c.context.is_null()) {
                self.select(id)?;
                self.watched = Some((id, self.mark()?, std::time::Instant::now()));
            }
        }
        Ok(())
    }
    /// Gives back what ANGLE keeps to be used again, if this one can.
    pub fn rest(&mut self) -> Answer<()> {
        let Ok(f) = self.function("glTrimMemoryANGLE") else { return Ok(()) };
        for id in 0..self.contexts.len() {
            if !self.contexts[id].context.is_null() {
                self.select(id)?;
                self.request("GL_ANGLE_trim_memory");
                let f: extern "C" fn(i32) = unsafe { std::mem::transmute(f) };
                // The strongest of three levels.
                f(0x96C2);
                self.take_errors(id);
            }
        }
        Ok(())
    }
    fn fence(&self, n: i32) -> Answer<usize> {
        self.fences.get(&(n as u32)).copied().ok_or("no such fence".into())
    }
    /// The function that makes, frees or knows things of a kind.
    fn object_name(&self, what: &str, kind: i32, id: usize) -> Answer<String> {
        let k = KINDS.get(kind as usize).ok_or("no such kind")?;
        let end = match (self.contexts[id].version, *k) { (1, "VertexArrays") => "OES", (1, "Queries") => "EXT", _ => "" };
        if !end.is_empty() && what == "Is" {
            return Ok(format!("glIs{}{end}", if *k == "Queries" { "Query" } else { "VertexArray" }));
        }
        Ok(format!("gl{what}{k}{end}"))
    }
    /// Bytes in the buffer that is bound there, or `None` when there is none.
    fn bound(&self, id: usize, target: i32) -> Option<u64> {
        let version = self.contexts[id].version;
        let name = self.int(buffer_target(target, version)?);
        if name == 0 {
            return None;
        }
        let f: extern "C" fn(i32, i32, *mut i64) = unsafe { std::mem::transmute(self.function("glGetBufferParameteri64v").ok()?) };
        let mut n = 0i64;
        f(target, 0x8764, &mut n);
        Some(n.max(0) as u64)
    }

    /// Bytes for a buffer or a texture.
    pub fn upload(&mut self, id: usize, name: &str, a: &[i64; 11], data: Source) -> Answer<()> {
        self.select(id)?;
        // A number instead of bytes is an offset in the buffer that is bound for it. Without such a buffer it would be an address in
        // this program. And with one, an address would be read as an offset.
        let there = if name.starts_with("buffer") { None } else { self.bound(id, 0x88EC) };
        let texture = name.starts_with("tex") || name.starts_with("compressed");
        let wrong = match (&data, there) { (Source::At(_), None) => texture, (Source::Bytes(_), Some(_)) => true, _ => false };
        if wrong {
            self.fault(id, INVALID_OPERATION);
            return Ok(());
        }
        let i = |k: usize| a[k] as i32;
        let (p, n) = match &data { Source::Bytes(d) => (d.as_ptr() as *const c_void, d.len()), Source::At(n) => (*n as *const c_void, 0), Source::None => (null(), 0) };
        let from_buffer = matches!(data, Source::At(_));
        macro_rules! call {
            ($g:expr, $name:expr, ($($v:expr),*) as fn($($t:ty),*)) => {{
                let f: extern "C" fn($($t),*) = unsafe { std::mem::transmute($g.function($name)?) };
                f($($v),*);
                Ok(())
            }};
        }
        let n32 = i32::try_from(n).map_err(|_| "too many bytes at once")?;
        // How much of a compressed one lies in the buffer: ANGLE compares it with what the format needs, but not with the buffer.
        let packed = if from_buffer {
            let all = there.unwrap_or(0);
            if name.starts_with("compressed") && (a[10] < 0 || (p as u64).checked_add(a[10] as u64).is_none_or(|end| end > all)) {
                self.fault(id, INVALID_OPERATION);
                return Ok(());
            }
            i(10)
        } else { n32 };
        // What is made, and how large it is.
        let count = |l: &[i64]| l.iter().map(|x| (*x).clamp(0, 1 << 20) as u64).fold(1u64, u64::saturating_mul);
        let (key, face) = if texture { let (t, face) = self.texture_at(i(0)); ((1, t), face) } else { ((0, self.int(buffer_target(i(0), self.contexts[id].version).unwrap_or(0x8894)) as u32), 0) };
        let place = face | (a[1].clamp(0, 200) as u32);
        // ANGLE compares the bytes with what the size, the format and the settings for rows need. When they lie in a buffer, it does that
        // in the usual functions; those with `Robust` in their name are for bytes of this program.
        match name {
            "bufferData" => {
                let size = match data { Source::Bytes(_) => n as isize, Source::At(n) => isize::try_from(n).map_err(|_| "too large")?, Source::None => 0 };
                let p = if from_buffer { null() } else { p };
                self.within(id, key, 0, size as u64, |g| call!(g, "glBufferData", (i(0), size, p, i(1)) as fn(i32, isize, *const c_void, i32)))
            }
            "bufferSubData" => match data {
                Source::Bytes(_) => call!(self, "glBufferSubData", (i(0), a[1] as isize, n as isize, p) as fn(i32, isize, isize, *const c_void)),
                _ => Err("no bytes".into()),
            },
            "texImage2D" => self.within(id, key, place, count(&a[3..5]).saturating_mul(loose_bytes(i(2), i(7))), |g| if from_buffer {
                call!(g, "glTexImage2D", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), i(7), p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, *const c_void))
            } else {
                call!(g, "glTexImage2DRobustANGLE", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), i(7), n32, p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, i32, *const c_void))
            }),
            "texSubImage2D" if from_buffer => call!(self, "glTexSubImage2D", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), i(7), p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, *const c_void)),
            "texSubImage2D" => call!(self, "glTexSubImage2DRobustANGLE", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), i(7), n32, p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, i32, *const c_void)),
            "texImage3D" => self.within(id, key, place, count(&a[3..6]).saturating_mul(loose_bytes(i(2), i(8))), |g| if from_buffer {
                call!(g, "glTexImage3D", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), i(7), i(8), p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, i32, *const c_void))
            } else {
                call!(g, "glTexImage3DRobustANGLE", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), i(7), i(8), n32, p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, i32, i32, *const c_void))
            }),
            "texSubImage3D" if from_buffer => call!(self, "glTexSubImage3D", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), i(7), i(8), i(9), p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, i32, i32, *const c_void)),
            "texSubImage3D" => call!(self, "glTexSubImage3DRobustANGLE", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), i(7), i(8), i(9), n32, p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, i32, i32, i32, *const c_void)),
            "compressedTexImage2D" => self.within(id, key, place, packed.max(0) as u64, |g| call!(g, "glCompressedTexImage2D", (i(0), i(1), i(2), i(3), i(4), i(5), packed, p) as fn(i32, i32, i32, i32, i32, i32, i32, *const c_void))),
            "compressedTexSubImage2D" => call!(self, "glCompressedTexSubImage2D", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), packed, p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, *const c_void)),
            "compressedTexImage3D" => self.within(id, key, place, packed.max(0) as u64, |g| call!(g, "glCompressedTexImage3D", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), packed, p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, *const c_void))),
            "compressedTexSubImage3D" => call!(self, "glCompressedTexSubImage3D", (i(0), i(1), i(2), i(3), i(4), i(5), i(6), i(7), i(8), packed, p) as fn(i32, i32, i32, i32, i32, i32, i32, i32, i32, i32, *const c_void)),
            _ => Err(format!("unknown upload {name}")),
        }
    }

    /// A picture or a canvas into the texture that is bound. `size` is -1 for the whole picture. The settings of the page for rows and
    /// skipped points choose a part of the picture; then the points lie close together, so ANGLE must not use them a second time.
    pub fn picture(&mut self, id: usize, name: &str, a: &[i64; 11], format: u32, kind: u32, p: &Picture, how: How) -> Answer<()> {
        self.select(id)?;
        let flat = !name.ends_with("3D");
        let (first, sub) = if name.contains("Sub") { (if flat { 4 } else { 5 }, true) } else { (3, false) };
        let whole = a[first] < 0;
        let mut a = *a;
        if whole {
            (a[first], a[first + 1]) = (p.width as i64, p.height as i64);
        }
        const STORE: [i32; 6] = [0x0CF5, 0x0CF2, 0x806E, 0x0CF4, 0x0CF3, 0x806D]; // alignment, row length, image height, skip pixels, rows, images
        let store = &STORE[..if self.contexts[id].version == 2 { 6 } else { 1 }];
        let old: Vec<i32> = store.iter().map(|n| self.int(*n)).collect();
        let set = |i: usize| old.get(i).copied().unwrap_or(0).max(0) as u32;
        let side = |x: i64| u32::try_from(x).map_err(|_| "a size is out of range");
        let (width, height, depth) = (side(a[first])?, side(a[first + 1])?, if flat { 1 } else { side(a[first + 2])? });
        let rows = if set(2) > 0 { set(2) } else { height };
        let skipped = set(5).checked_mul(rows).and_then(|n| n.checked_add(set(4)));
        let part = Part { x: set(3), y: skipped.ok_or("out of range")?, width, height, depth, rows };
        let Ok(data) = p.convert(part, how, format, kind) else {
            self.fault(id, INVALID_OPERATION);
            return Ok(());
        };
        let end = match (flat, sub) { (true, _) => 6, (false, false) => 7, _ => 8 };
        (a[end], a[end + 1]) = (format as i64, kind as i64);
        let f: extern "C" fn(i32, i32) = unsafe { std::mem::transmute(self.function("glPixelStorei")?) };
        store.iter().enumerate().for_each(|(i, n)| f(*n, (i == 0) as i32));
        let r = self.upload(id, name, &a, Source::Bytes(&data));
        store.iter().zip(&old).for_each(|(n, v)| f(*n, *v));
        r
    }

    /// Points of the picture that is bound for reading, into `room`, or at an offset of the buffer that is bound for it.
    pub fn read(&mut self, id: usize, a: &[i32; 6], room: Result<&mut [u8], usize>) -> Answer<()> {
        self.select(id)?;
        let there = self.bound(id, 0x88EB);
        if there.is_some() != room.is_err() {
            self.fault(id, INVALID_OPERATION);
            return Ok(());
        }
        let settled = self.settle(id)?;
        match room {
            Ok(r) => {
                let f: extern "C" fn(i32, i32, i32, i32, i32, i32, i32, *mut i32, *mut i32, *mut i32, *mut c_void) = unsafe { std::mem::transmute(self.function("glReadPixelsRobustANGLE")?) };
                let (mut n, mut w, mut h) = (0, 0, 0);
                f(a[0], a[1], a[2], a[3], a[4], a[5], i32::try_from(r.len()).unwrap_or(i32::MAX), &mut n, &mut w, &mut h, r.as_mut_ptr() as *mut c_void);
            }
            Err(at) => {
                let f: extern "C" fn(i32, i32, i32, i32, i32, i32, *mut c_void) = unsafe { std::mem::transmute(self.function("glReadPixels")?) };
                f(a[0], a[1], a[2], a[3], a[4], a[5], at as *mut c_void);
            }
        }
        if settled {
            self.unsettle(id)?;
        }
        Ok(())
    }
    pub fn read_buffer(&mut self, id: usize, target: i32, offset: isize, room: &mut [u8]) -> Answer<()> {
        self.select(id)?;
        if room.is_empty() {
            return Ok(());
        }
        unsafe {
            let map: extern "C" fn(i32, isize, isize, u32) -> *const u8 = std::mem::transmute(self.function("glMapBufferRange")?);
            let p = map(target, offset, room.len() as isize, 1);
            if !p.is_null() {
                std::ptr::copy_nonoverlapping(p, room.as_mut_ptr(), room.len());
                let unmap: extern "C" fn(i32) -> u8 = std::mem::transmute(self.function("glUnmapBuffer")?);
                unmap(target);
            }
        }
        Ok(())
    }

    /// Makes the canvas empty, whatever the page has set. Its settings are the same afterwards.
    pub fn wipe(&mut self, id: usize) -> Answer<()> {
        self.select(id)?;
        let (second, alpha) = (self.contexts[id].version == 2, self.contexts[id].alpha);
        unsafe {
            let ints: extern "C" fn(i32, *mut i32) = std::mem::transmute(self.function("glGetIntegerv")?);
            let floats: extern "C" fn(i32, *mut f32) = std::mem::transmute(self.function("glGetFloatv")?);
            let get = |n: i32| {
                let mut v = [0i32; 4];
                ints(n, v.as_mut_ptr());
                v
            };
            let real = |n: i32| {
                let mut v = [0f32; 4];
                floats(n, v.as_mut_ptr());
                v
            };
            let bind: extern "C" fn(i32, i32) = std::mem::transmute(self.function("glBindFramebuffer")?);
            let on: extern "C" fn(i32) = std::mem::transmute(self.function("glEnable")?);
            let off: extern "C" fn(i32) = std::mem::transmute(self.function("glDisable")?);
            let mask: extern "C" fn(u8, u8, u8, u8) = std::mem::transmute(self.function("glColorMask")?);
            let depth: extern "C" fn(u8) = std::mem::transmute(self.function("glDepthMask")?);
            let stencil: extern "C" fn(i32, i32) = std::mem::transmute(self.function("glStencilMaskSeparate")?);
            let color: extern "C" fn(f32, f32, f32, f32) = std::mem::transmute(self.function("glClearColor")?);
            let clear_depth: extern "C" fn(f32) = std::mem::transmute(self.function("glClearDepthf")?);
            let clear_stencil: extern "C" fn(i32) = std::mem::transmute(self.function("glClearStencil")?);
            let clear: extern "C" fn(i32) = std::mem::transmute(self.function("glClear")?);
            // DRAW_FRAMEBUFFER is a word of WebGL 2 only.
            let target = if second { 0x8CA9 } else { 0x8D40 };
            let canvas = self.contexts[id].canvas[0] as i32;
            let (frame, cut, discard) = (get(0x8CA6)[0], get(0x0C11)[0], if second { get(0x8C89)[0] } else { 0 });
            let (c, d, front, back) = (get(0x0C23), get(0x0B72)[0], get(0x0B98)[0], get(0x8CA5)[0]);
            let (cc, cd, cs) = (real(0x0C22), real(0x0B73)[0], get(0x0B91)[0]);
            bind(target, canvas);
            // The page may have set `drawBuffers([NONE])` for the canvas.
            let draw = if second { get(0x8825)[0] } else { 0x8CE0 };
            let set_draw: Option<extern "C" fn(i32, *const i32)> = if draw == 0x8CE0 { None } else { Some(std::mem::transmute::<Function, extern "C" fn(i32, *const i32)>(self.function("glDrawBuffers")?)) };
            if let Some(f) = set_draw {
                f(1, &0x8CE0);
            }
            off(0x0C11);
            if discard != 0 { off(0x8C89) }
            mask(1, 1, 1, 1);
            depth(1);
            stencil(0x0408, -1);
            color(0.0, 0.0, 0.0, if alpha { 0.0 } else { 1.0 });
            clear_depth(1.0);
            clear_stencil(0);
            clear(0x4000 | 0x0100 | 0x0400);
            if let Some(f) = set_draw {
                f(1, &draw);
            }
            bind(target, frame);
            if cut != 0 { on(0x0C11) }
            if discard != 0 { on(0x8C89) }
            mask(c[0] as u8, c[1] as u8, c[2] as u8, c[3] as u8);
            depth(d as u8);
            stencil(0x0404, front);
            stencil(0x0405, back);
            color(cc[0], cc[1], cc[2], cc[3]);
            clear_depth(cd);
            clear_stencil(cs);
        }
        Ok(())
    }

    /// The canvas, as a picture from top to bottom.
    pub fn canvas(&mut self, id: usize) -> Answer<Picture> {
        self.select(id)?;
        let ((width, height), multiplied, second) = (self.contexts[id].size, self.contexts[id].multiplied, self.contexts[id].version == 2);
        // What the page has bound for reading, and its settings for rows: put back afterwards.
        let rows: Vec<(i32, i32)> = [0x0D05, 0x0D02, 0x0D03, 0x0D04][..if second { 4 } else { 1 }].iter().map(|n| (*n, self.int(*n))).collect();
        let bind_frame: extern "C" fn(i32, i32) = unsafe { std::mem::transmute(self.function("glBindFramebuffer")?) };
        let bind_buffer: extern "C" fn(i32, i32) = unsafe { std::mem::transmute(self.function("glBindBuffer")?) };
        let store: extern "C" fn(i32, i32) = unsafe { std::mem::transmute(self.function("glPixelStorei")?) };
        let target = if second { 0x8CA8 } else { 0x8D40 };
        let (frame, pack) = if second { (self.int(0x8CAA), self.int(0x88ED)) } else { (self.int(0x8CA6), 0) };
        bind_frame(target, self.contexts[id].canvas[0] as i32);
        // The page may have set `readBuffer(NONE)` for the canvas.
        let read_buffer: Option<extern "C" fn(i32)> = if second { Some(unsafe { std::mem::transmute::<Function, extern "C" fn(i32)>(self.function("glReadBuffer")?) }) } else { None };
        let from = if second { self.int(0x0C02) } else { 0 };
        if let Some(f) = read_buffer {
            f(0x8CE0);
            bind_buffer(0x88EB, 0);
        }
        for (n, _) in &rows {
            store(*n, if *n == 0x0D05 { 1 } else { 0 });
        }
        let row = width as usize * 4;
        let mut data = vec![0u8; row * height as usize];
        let r = self.read(id, &[0, 0, width, height, 0x1908, 0x1401], Ok(&mut data));
        for (n, v) in rows {
            store(n, v);
        }
        if let Some(f) = read_buffer {
            f(from);
            bind_buffer(0x88EB, pack);
        }
        bind_frame(target, frame);
        r?;
        // OpenGL begins at the bottom.
        let (top, bottom) = data.split_at_mut(row * (height as usize / 2));
        for (a, b) in top.chunks_exact_mut(row).zip(bottom.chunks_exact_mut(row).rev()) {
            a.swap_with_slice(b);
        }
        Ok(Picture { width: width as u32, height: height as u32, data, multiplied, p3: false })
    }
}
/// A list of commands for a context.
impl crate::lane::Driver for Gl {
    const NAME: &'static str = "WebGL";
    type Job = (usize, Vec<u32>);
    fn work(&mut self, (id, words): Self::Job) -> Answer<()> {
        self.run(id, &words)
    }
    fn leave(&mut self) {
        self.leave_thread();
    }
}
impl Drop for Gl {
    fn drop(&mut self) {
        for id in 0..self.contexts.len() {
            self.close(id);
        }
    }
}

#[cfg(test)]
mod tests {
    /// On Linux the page has this list as a file, as nobody can ask for it before the card is there.
    #[test]
    fn the_page_has_the_same_list() {
        assert_eq!(super::spec(), include_str!("../js/spec.txt").trim_end());
    }
}
