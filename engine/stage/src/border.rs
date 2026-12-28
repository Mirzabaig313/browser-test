//! The border to the page process, which is written in Blood: one C function, in the form in which JavaScriptCore calls functions of scripts.
//!
//! The page process loads this library, asks for the address of `owl_stage`, and makes a function for its own scripts of it. Those then call it:
//!
//! | | |
//! | --- | --- |
//! | `stage('make', page, { graphics, seconds })` | makes the stage of this thread and gives its object (`Stage::object`, see host.rs) |
//! | `stage('more', page)` | the same for a frame with scripts of its own, called through a function made in the context of the frame. `page.main` is the object of the page's stage. The object for the frame has `end()`, for when it goes |
//! | `stage('turn')` | in every turn of the loop, between two tasks. Gives how many ms the loop may sleep while the card works, or 0 when nothing is waited for |
//! | `stage('before')`, `stage('after')` | around the functions of `requestAnimationFrame` |
//! | `stage('rest')` | nothing happened for a while |
//! | `stage('picture', element)` | `{ width, height, points }`: RGBA from top to bottom as an ArrayBuffer that is not copied, or `null` |
//! | `stage('numbers')` | for measuring: `{ graphics, things }` |
//! | `stage('end')` | everything goes |
//!
//! So no address and no length of the page process comes here, and no thing of Rust goes there: only values of JavaScriptCore, which looks after
//! them. What fails, also a fault in here, is an exception. **Pages must never see this function.**
//!
//! `page` has what host.rs lists, and three more: `now()`, `log(level, text)`, and `over(text)`, which is called when the graphics card worked
//! too long. After it the program ends at once with `_exit(3)`: to tidy up would wait for the card.
use crate::jsc::{self, Arguments, Ctx, Held, Object, Value};
use crate::{Answer, Host, Limits, Stage};
use std::cell::RefCell;

thread_local!(static STAGE: RefCell<Option<Stage>> = const { RefCell::new(None) });

/// The host is the script object `page`.
struct Page {
    c: Ctx,
    now: Held,
    log: Held,
}
impl Host for Page {
    fn now(&self) -> f64 {
        jsc::call(self.c, self.now.v as Object, &[]).map_or(0.0, |v| jsc::number(self.c, v))
    }
    fn log(&self, level: &str, text: &str) {
        let _ = jsc::call(self.c, self.log.v as Object, &[jsc::make_text(self.c, level), jsc::make_text(self.c, text)]);
    }
}

thread_local!(static OVER: RefCell<Option<Held>> = const { RefCell::new(None) });

fn stage<T>(f: impl FnOnce(&mut Stage) -> Answer<T>) -> Answer<T> {
    // Busy: a function of the page that one of these calls has called us again.
    STAGE.with(|s| f(s.try_borrow_mut().map_err(|_| "busy")?.as_mut().ok_or("there is no stage")?))
}
fn answer(c: Ctx, a: &Arguments) -> Answer<Value> {
    let nothing = jsc::undefined(c);
    match a.text(0).as_str() {
        "make" => {
            if STAGE.with(|s| s.try_borrow().map_or(true, |s| s.is_some())) {
                return Err("there is a stage already".into());
            }
            let page = *a.1.get(1).ok_or("no page")?;
            let part = |name| Held::new(c, jsc::get(c, page as Object, name));
            let mut limits = Limits::default();
            if let Some(o) = a.1.get(2) {
                let graphics = jsc::number(c, jsc::get(c, *o as Object, "graphics"));
                let seconds = jsc::number(c, jsc::get(c, *o as Object, "seconds"));
                if graphics >= 1.0 {
                    limits.graphics = graphics as u64;
                }
                if seconds > 0.0 {
                    limits.seconds = seconds;
                }
            }
            OVER.with(|o| *o.borrow_mut() = Some(part("over")));
            // SAFETY: JavaScriptCore calls us with a context that is alive, on its thread. The page process keeps it until it ends.
            let made = unsafe { Stage::new(c, Box::new(Page { c, now: part("now"), log: part("log") }), page, limits)? };
            let o = made.object();
            STAGE.with(|s| *s.borrow_mut() = Some(made));
            Ok(o)
        }
        "more" => {
            let page = *a.1.get(1).ok_or("no page")?;
            // SAFETY: as above. A frame has its context beside that of the page.
            stage(|s| unsafe { s.more(c, page) })
        }
        "turn" => stage(|s| {
            s.turn()?;
            Ok(jsc::make_number(c, if s.waits() { s.nap().as_secs_f64() * 1000.0 } else { 0.0 }))
        }),
        "before" => stage(|s| s.before_picture()).map(|_| nothing),
        "after" => stage(|s| s.after_picture()).map(|_| nothing),
        "rest" => stage(|s| s.rest()).map(|_| nothing),
        "picture" => {
            let element = *a.1.get(1).ok_or("no element")?;
            let Some(p) = stage(|s| s.picture(element))? else { return Ok(nothing) };
            let o = jsc::new_object(c);
            jsc::set(c, o, "width", jsc::make_number(c, p.width as f64));
            jsc::set(c, o, "height", jsc::make_number(c, p.height as f64));
            jsc::set(c, o, "points", jsc::make_buffer(c, p.data));
            Ok(o as Value)
        }
        "numbers" => {
            let o = jsc::new_object(c);
            jsc::set(c, o, "graphics", jsc::make_number(c, Stage::graphics() as f64));
            jsc::set(c, o, "things", jsc::make_number(c, stage(|s| Ok(s.numbers().0))? as f64));
            Ok(o as Value)
        }
        "end" => {
            let old = STAGE.with(|s| s.try_borrow_mut().map(|mut s| s.take())).map_err(|_| "busy")?;
            drop(old);
            OVER.with(|o| *o.borrow_mut() = None);
            Ok(nothing)
        }
        // To see that a fault in here stays in here.
        #[cfg(feature = "for-tests")]
        "fault" => panic!("a fault on purpose"),
        what => Err(format!("the stage cannot {what}")),
    }
}

unsafe extern "C" {
    fn _exit(code: i32) -> !;
}

/// See above.
///
/// # Safety
/// Only JavaScriptCore may call it, with the arguments of a `JSObjectCallAsFunctionCallback`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn owl_stage(c: Ctx, _f: Object, _this: Object, n: usize, a: *const Value, e: *mut Value) -> Value {
    let done = std::panic::catch_unwind(|| {
        // SAFETY: JavaScriptCore gives `n` values there.
        answer(c, &Arguments(c, if n == 0 { &[] } else { unsafe { std::slice::from_raw_parts(a, n) } }))
    });
    let text = match done {
        Ok(Ok(v)) => return v,
        Ok(Err(text)) => text,
        Err(_) => "the stage had a fault".into(),
    };
    if text == Stage::TOO_LONG {
        OVER.with(|o| {
            if let Ok(o) = o.try_borrow() && let Some(f) = &*o {
                let _ = jsc::call(c, f.v as Object, &[jsc::make_text(c, &text)]);
            }
        });
        unsafe { _exit(3) }
    }
    if !e.is_null() {
        unsafe { *e = jsc::error(c, &text) };
    }
    jsc::undefined(c)
}
