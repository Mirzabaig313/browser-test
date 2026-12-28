//! Draws on the processor: boxes with round corners, frames, paths, gradients, pictures, letters,
//! shadows, cuts and groups. First everything goes into a [`List`]; [`draw`] makes points of it, one
//! narrow band after the other. Colours mix in the numbers of sRGB, as browsers do it.
//!
//! No input makes it panic, and what a picture may cost has limits.

#![forbid(unsafe_code)]

mod band;
mod blend;
mod blur;
mod cover;
mod geom;
mod ink;
mod list;
mod path;
mod pixels;

pub use band::{Error, MOST_WORK, draw};
pub use blur::MOST_SIGMA;
pub use cover::Mask;
pub use geom::{Affine, IRect, Rect};
pub use ink::{Gradient, Ink, Rgba, Way};
pub use list::{Blend, Effect, Group, List, MOST_CUTS, MOST_GROUPS, MOST_MARKS};
pub use path::{Flat, Path, Radii, Step};
pub use pixels::{MOST_POINTS, Pixels, Px};
