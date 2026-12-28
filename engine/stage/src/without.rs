//! Where there is no Quartz: a 2D canvas and its fonts are not there yet, and say so.
use serde_json::Value as Json;

type Answer<T> = Result<T, String>;
const NONE: &str = "a 2D canvas is not there on this system yet";

pub mod flat {
    use super::*;
    use crate::picture::{Held, Picture};
    use std::collections::HashMap;

    /// There is none: nobody can make one.
    pub enum Flat {}
    impl Flat {
        pub fn new(_: u32, _: u32, _: bool, _: bool, _: u64) -> Answer<Flat> {
            Err(NONE.into())
        }
        pub fn resize(&mut self, _: u32, _: u32, _: u64) -> Answer<()> {
            match *self {}
        }
        pub fn fonts_changed(&mut self) {}
        pub fn run(&mut self, _: &[u32], _: &[String], _: &mut HashMap<u32, Held>, _: u64) -> Answer<()> {
            match *self {}
        }
        pub fn ask(&mut self, _: &str, _: &Json) -> Answer<Json> {
            match *self {}
        }
        pub fn get(&mut self, _: i32, _: i32, _: u32, _: u32) -> Answer<Vec<u8>> {
            match *self {}
        }
        pub fn put(&mut self, _: &[u8], _: u32, _: u32, _: i32, _: i32, _: [i32; 4]) -> Answer<()> {
            match *self {}
        }
        pub fn picture(&mut self) -> Answer<Picture> {
            match *self {}
        }
    }
    pub fn scale(_: &Picture, _: u32, _: u32, _: u32, _: u64) -> Answer<Picture> {
        Err("pictures of another size are not there on this system yet".into())
    }
}
pub mod letters {
    use super::*;

    pub fn add(_: &str, _: &str, _: &str, _: &[u8]) -> Answer<()> {
        Err(NONE.into())
    }
    pub fn remove(_: &str) {}
    pub fn clear() {}
    pub fn check(_: &str, _: f64) -> Json {
        Json::Null
    }
}
