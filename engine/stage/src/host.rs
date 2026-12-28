//! What the drawing part needs from the program around it, and what it gives back. This file is the whole interface.
//!
//! # In short
//!
//! ```ignore
//! let stage = Stage::new(c, Box::new(MyHost), page, Limits::default())?;  // c: JSGlobalContextRef, page: a script object, see below
//! // around the functions of `requestAnimationFrame`:
//! stage.before_picture()?;  /* call them */  stage.after_picture()?;
//! // in every turn of the loop, between two tasks:
//! stage.turn()?;            // answers of the graphics card, things nobody uses any more
//! let nap = if stage.waits() { stage.nap() } else { UNTIL_THE_NEXT_TIMER };
//! // when nothing happened for two seconds, or nobody sees the page:
//! stage.rest()?;            // frees what can be made again; the next picture takes a little longer
//! ```
//!
//! `stage.picture(element)` gives the points of a canvas for a screenshot, `Stage::graphics()` the bytes of all stages together.
//! `Stage::with_parts` is for tests: another ANGLE, the scripts from files.
//!
//! One `Stage` for each thread and script context. A worker has its own thread, context and `Stage`.
//! Nothing here starts a loop, reads a file or opens a connection: all that is asked from the `Host`.
//!
//! # `page`: what the scripts of the stage need from the scripts of the document
//!
//! A script object with these functions. All may be missing; what then does not work is said on the right.
//!
//! | | |
//! | --- | --- |
//! | `later(f)` | calls `f` as a task of its own. Missing: `setTimeout(f, 0)` |
//! | `report(e)` | an error that nobody caught. Missing: `Host::log` |
//! | `picture(element)` | for an `<img>`, SVG image or video: `{ picture, clean }` once it is loaded, `{ broken: true }` when it could not be, `null` while it is not here yet, `undefined` when the element is none that can be drawn. `picture` comes from `stage.read` (below), `clean` is false when it came from another site without CORS. Missing: elements cannot be drawn |
//! | `bytes(blob)` | the bytes of a Blob, or a promise for them. Missing: `blob.arrayBuffer()` |
//! | `font(element)` | the computed `font` of a canvas element for `em` and so on, or `null`. Missing: 10px sans-serif |
//! | `color(element)` | the computed `color`, for `currentColor`. Missing: black |
//! | `direction(element)` | `'ltr'` or `'rtl'`. Missing: `'ltr'` |
//! | `load(url)` | a promise for the bytes of a file, by the page's network and its rules: for `FontFace`. Missing: fonts from addresses fail |
//! | `pack(value)`, `unpack(name, parts)` | for `clone`: classes of the document that can be copied, such as Blob. `pack` gives `[name, parts]` or `undefined`, and `parts` is copied like any value. Missing: such values cannot be copied |
//!
//! The classes `Event`, `EventTarget`, `DOMException`, `Blob`, and in a document `HTMLCanvasElement`, must exist before `Stage::new`.
//!
//! # `Stage::object`: what the document's scripts can use
//!
//! | | |
//! | --- | --- |
//! | `canvas(element, kind, options)` | `getContext` of an element: a context or `null` |
//! | `resized(element)` | **must be called** whenever `width` or `height` is set, also to the same value and also by `setAttribute` |
//! | `canvasData(element, type, quality)` | `toDataURL` |
//! | `canvasBlob(element, f, type, quality)` | `toBlob` |
//! | `transfer(element)` | `transferControlToOffscreen` |
//! | `install()` | puts the five things above on `HTMLCanvasElement.prototype` itself, for a document that has nothing of its own |
//! | `read(bytes)` | takes a PNG, JPEG, WebP, GIF or BMP file and gives `{ width, height }`: the picture for `page.picture`. Throws when it is none |
//! | `clone(value, transfer)`, `unclone(number)` | `structuredClone` in two halves, also between threads: see below |
//! | `fonts` | the `FontFaceSet` that must become `document.fonts`. For each `@font-face` of the styles: `new FontFace(family, src, …)`, `fonts.add(face)`, and `face.load()` when it is used |
//!
//! It also defines on `globalThis`: `navigator.gpu` and all of WebGPU and WebGL, `OffscreenCanvas`, `ImageBitmap`, `createImageBitmap`,
//! `ImageData`, `Path2D`, `CanvasRenderingContext2D` and what belongs to it, `FontFace`, and `DOMMatrix` and `DOMPoint` where they are missing.
//!
//! # Workers
//!
//! `postMessage` from one thread to another, as `program/worker.rs` does it:
//!
//! ```ignore
//! // scripts, here:      const n = stage.clone(value, transfer);  native.send(n);
//! let parcel = take_parcel(n)?;     // on the thread of the sender. A `Parcel` has no script context and may go anywhere
//! let n = give_parcel(parcel)?;     // on the thread of the receiver
//! // scripts, there:     const value = stage.unclone(n);
//! ```
//!
//! `Parcel::size` is for a limit on queues. `MessagePort` cannot be in a parcel yet. A canvas of `transfer` shows what the worker drew
//! when somebody looks (`Stage::picture`, `drawImage`): the thread that looks asks, and the worker answers in its next `turn`. So a worker
//! that has such a canvas should call `turn` at least every 20 ms.
use crate::picture::Picture;

/// What the program around the stage does for it. Called on the thread of the stage, never while the stage changes its own state.
pub trait Host {
    /// Milliseconds since the page began: the clock of `performance.now()`.
    fn now(&self) -> f64;
    /// A line for the console: `level` is "warn", "error" or "uncaught".
    fn log(&self, level: &str, text: &str);
    /// The graphics card has an answer, or stopped: `Stage::turn` should be called soon. Not called from another thread; a host that
    /// sleeps for longer must look at `Stage::waits` instead.
    fn wake(&self) {}
}

/// How much one page may have. When something would go beyond, the page gets the error that the standard has for "out of memory".
#[derive(Clone, Copy, Debug)]
pub struct Limits {
    /// All buffers, textures and canvases together, in bytes, as reckoned from their sizes.
    pub graphics: u64,
    /// Buffers, textures, shaders and so on together.
    pub things: usize,
    /// Contexts for WebGL. The oldest is lost when there are more, as in browsers.
    pub contexts: usize,
    /// Points of one canvas or picture.
    pub points: u64,
    /// How long `wait_for_card` waits before it gives up, in seconds.
    pub seconds: f64,
}
impl Default for Limits {
    fn default() -> Limits {
        Limits { graphics: 2 << 30, things: 200_000, contexts: 16, points: 16384 * 16384 / 2, seconds: 5.0 }
    }
}

/// What `Stage::picture` gives for a screenshot: points from top to bottom.
pub type Shot = Picture;
