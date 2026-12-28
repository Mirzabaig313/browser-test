//! Shaders that get one more output, for what Metal and wgpu do not do as the standard has it. Works on what naga read, not on the text.
//!
//! - `multisample.mask`: wgpu gives it to Metal nowhere, so the fragment shader says it, together with its own mask if it has one.
//! - A depth from the fragment shader has to end in the range of the viewport. Metal does that only when it does not clip at the near
//!   and the far plane either. So it does not, and the vertex shader clips there with two distances.
//!
//! And functions that get a storage texture, see `direct`.
use std::collections::HashMap;

use wgpu::naga::{Arena, ArraySize, BinaryOperator, Binding, Block, BuiltIn, Expression, Function, FunctionResult, GlobalVariable, Handle, ImageClass, Literal, Module, Range, Scalar, ShaderStage, Span, Statement, StructMember, Type, TypeInner, front::wgsl::parse_str};

#[derive(Clone, Copy, PartialEq)]
pub enum More {
    Mask(u32),
    Planes,
}

/// `None` when nothing is to be changed: the shader is wrong (wgpu says why), or it does this itself.
/// `most`: how many outputs a vertex shader may have; the distances count as one.
pub fn with(code: &str, entry: Option<&str>, more: More, most: usize) -> Option<Module> {
    let mut m = parse_str(code).ok()?;
    if let Some(d) = direct(code) {
        m = d;
    }
    let stage = if more == More::Planes { ShaderStage::Vertex } else { ShaderStage::Fragment };
    let at = m.entry_points.iter().position(|e| e.stage == stage && entry.is_none_or(|n| n == e.name))?;
    let old = m.entry_points[at].function.result.clone();
    // A single output is given as it is, several ones in a struct.
    let one = |ty, binding| StructMember { name: Some("one".into()), ty, binding, offset: 0 };
    let (mut members, span, single) = match &old {
        None => (vec![], 0, false),
        Some(FunctionResult { ty, binding: Some(b) }) => (vec![one(*ty, Some(b.clone()))], m.types[*ty].inner.size(m.to_ctx()), true),
        Some(r) => match &m.types[r.ty].inner {
            TypeInner::Struct { members, span } => (members.clone(), *span, false),
            _ => return None,
        },
    };
    let find = |b: fn(&BuiltIn) -> bool| members.iter().position(|x| matches!(&x.binding, Some(Binding::BuiltIn(y)) if b(y)));
    let own = find(|b| matches!(b, BuiltIn::SampleMask));
    let place = find(|b| matches!(b, BuiltIn::Position { .. }));
    if more == More::Planes && (place.is_none() || members.len() >= most || find(|b| matches!(b, BuiltIn::ClipDistances)).is_some()) {
        return None;
    }
    let mut kind = |inner| m.types.insert(Type { name: None, inner }, Span::UNDEFINED);
    let (ty, built_in, size) = if let More::Mask(_) = more {
        (kind(TypeInner::Scalar(Scalar::U32)), BuiltIn::SampleMask, 4)
    } else {
        let base = kind(TypeInner::Scalar(Scalar::F32));
        (kind(TypeInner::Array { base, size: ArraySize::Constant(2.try_into().unwrap()), stride: 4 }), BuiltIn::ClipDistances, 8)
    };
    let count = members.len() as u32;
    if own.is_none() || more == More::Planes {
        let offset = span.next_multiple_of(4);
        members.push(StructMember { name: Some("more".into()), ty, binding: Some(Binding::BuiltIn(built_in)), offset });
        let inner = TypeInner::Struct { members, span: (offset + size).next_multiple_of(16) };
        let ty = m.types.insert(Type { name: Some("More".into()), inner }, Span::UNDEFINED);
        m.entry_points[at].function.result = Some(FunctionResult { ty, binding: None });
    }
    let result = m.entry_points[at].function.result.as_ref()?.ty;
    let f = &mut m.entry_points[at].function;
    let mut body = std::mem::take(&mut f.body);
    returns(&mut body, &mut |v| {
        // What a shader says as it stands must not be in the range that is worked out here.
        let mask = if let More::Mask(n) = more { Some(put(f, Expression::Literal(Literal::U32(n)))) } else { None };
        let from = f.expressions.len();
        let mut parts: Vec<_> = (0..count).map(|index| match v { Some(base) if !single => put(f, Expression::AccessIndex { base, index }), v => v.unwrap() }).collect();
        match (mask, own) {
            (Some(right), Some(i)) => parts[i] = put(f, Expression::Binary { op: BinaryOperator::And, left: parts[i], right }),
            (Some(n), None) => parts.push(n),
            (None, _) => {
                let (z, w) = (put(f, Expression::AccessIndex { base: parts[place.unwrap()], index: 2 }), put(f, Expression::AccessIndex { base: parts[place.unwrap()], index: 3 }));
                let rest = put(f, Expression::Binary { op: BinaryOperator::Subtract, left: w, right: z });
                parts.push(put(f, Expression::Compose { ty, components: vec![z, rest] }));
            }
        }
        let all = put(f, Expression::Compose { ty: result, components: parts });
        (Range::new_from_bounds(f.expressions.iter().nth(from).unwrap().0, all), all)
    });
    m.entry_points[at].function.body = body;
    Some(m)
}
/// The standard lets a function get a storage texture, and naga reads that but refuses to write to it there. So each call gets a function of its own, with
/// the texture itself in the place of the parameter. `None` when no function gets one, or when something is wrong: then naga says what.
pub fn direct(code: &str) -> Option<Module> {
    if !code.contains("texture_storage") {
        return None;
    }
    let mut old = parse_str(code).ok()?;
    let gets: Vec<Vec<bool>> = old.functions.iter().map(|(_, f)| f.arguments.iter().map(|a| matches!(old.types[a.ty].inner, TypeInner::Image { class: ImageClass::Storage { .. }, .. })).collect()).collect();
    if !gets.iter().flatten().any(|x| *x) {
        return None;
    }
    let from = std::mem::take(&mut old.functions);
    let mut d = Direct { from: &from, gets, to: Arena::new(), done: HashMap::new() };
    // The others stay, also when nothing calls them: what is wrong in them has to be found.
    for (h, _) in from.iter() {
        if !d.gets[h.index()].contains(&true) {
            d.copy(h, vec![], 0)?;
        }
    }
    for e in &mut old.entry_points {
        d.calls(&mut e.function, 0)?;
    }
    old.functions = d.to;
    Some(old)
}
/// A page could ask for a copy of each function with each of its textures, and for calls in calls without an end.
const COPIES: usize = 200;
const DEEP: u32 = 60;
struct Direct<'a> {
    from: &'a Arena<Function>,
    /// For each function: which of its parameters are storage textures.
    gets: Vec<Vec<bool>>,
    /// A function has to stand after all that it calls.
    to: Arena<Function>,
    done: HashMap<(Handle<Function>, Vec<Handle<GlobalVariable>>), Handle<Function>>,
}
impl Direct<'_> {
    /// The function with these textures in it.
    fn copy(&mut self, h: Handle<Function>, textures: Vec<Handle<GlobalVariable>>, deep: u32) -> Option<Handle<Function>> {
        if let Some(there) = self.done.get(&(h, textures.clone())) {
            return Some(*there);
        }
        if deep > DEEP || self.to.len() >= self.from.len() + COPIES {
            return None;
        }
        let mut f = self.from[h].clone();
        let gets = self.gets[h.index()].clone();
        for (_, e) in f.expressions.iter_mut() {
            if let Expression::FunctionArgument(n) = e {
                let i = *n as usize;
                let before = gets[..i].iter().filter(|x| **x).count();
                *e = if gets[i] { Expression::GlobalVariable(textures[before]) } else { Expression::FunctionArgument(*n - before as u32) };
            }
        }
        let mut stay = gets.iter().map(|x| !x);
        f.arguments.retain(|_| stay.next().unwrap());
        self.calls(&mut f, deep)?;
        let new = self.to.append(f, self.from.get_span(h));
        self.done.insert((h, textures), new);
        Some(new)
    }
    /// Lets the function call the new ones.
    fn calls(&mut self, f: &mut Function, deep: u32) -> Option<()> {
        let mut body = std::mem::take(&mut f.body);
        self.walk(&mut body, &mut f.expressions, deep)?;
        f.body = body;
        Some(())
    }
    fn walk(&mut self, b: &mut Block, all: &mut Arena<Expression>, deep: u32) -> Option<()> {
        for s in b.iter_mut() {
            match s {
                Statement::Call { function, arguments, result } => {
                    let (gets, mut textures, mut rest) = (&self.gets[function.index()], vec![], vec![]);
                    for (a, is) in arguments.iter().zip(gets) {
                        match all[*a] {
                            Expression::GlobalVariable(g) if *is => textures.push(g),
                            _ if *is => return None,
                            _ => rest.push(*a),
                        }
                    }
                    *function = self.copy(*function, textures, deep + 1)?;
                    *arguments = rest;
                    if let Some(r) = result {
                        *all.get_mut(*r) = Expression::CallResult(*function);
                    }
                }
                Statement::Block(x) => self.walk(x, all, deep)?,
                Statement::If { accept, reject, .. } => {
                    self.walk(accept, all, deep)?;
                    self.walk(reject, all, deep)?;
                }
                Statement::Switch { cases, .. } => cases.iter_mut().try_for_each(|c| self.walk(&mut c.body, all, deep))?,
                Statement::Loop { body, continuing, .. } => {
                    self.walk(body, all, deep)?;
                    self.walk(continuing, all, deep)?;
                }
                _ => {}
            }
        }
        Some(())
    }
}
fn put(f: &mut Function, e: Expression) -> Handle<Expression> {
    f.expressions.append(e, Span::UNDEFINED)
}
/// Every end of the shader gets a new value.
fn returns(b: &mut Block, new: &mut impl FnMut(Option<Handle<Expression>>) -> (Range<Expression>, Handle<Expression>)) {
    for (s, span) in std::mem::take(b).span_into_iter() {
        let s = match s {
            Statement::Return { value } => {
                let (range, all) = new(value);
                b.push(Statement::Emit(range), span);
                Statement::Return { value: Some(all) }
            }
            Statement::Block(mut x) => {
                returns(&mut x, new);
                Statement::Block(x)
            }
            Statement::If { condition, mut accept, mut reject } => {
                returns(&mut accept, new);
                returns(&mut reject, new);
                Statement::If { condition, accept, reject }
            }
            Statement::Switch { selector, mut cases } => {
                cases.iter_mut().for_each(|c| returns(&mut c.body, new));
                Statement::Switch { selector, cases }
            }
            Statement::Loop { mut body, continuing, break_if } => {
                returns(&mut body, new);
                Statement::Loop { body, continuing, break_if }
            }
            s => s,
        };
        b.push(s, span);
    }
}

#[cfg(test)]
mod tests {
    use wgpu::naga::valid::{Capabilities, ValidationFlags, Validator};

    fn good(m: &wgpu::naga::Module) -> Result<(), String> {
        Validator::new(ValidationFlags::all(), Capabilities::all()).validate(m).map(|_| ()).map_err(|e| format!("{e:?}"))
    }
    const HEAD: &str = "@group(0) @binding(0) var a: texture_storage_2d<r32float, read_write>; @group(0) @binding(1) var b: texture_storage_2d<r32float, read_write>;";

    /// Two textures, one function that hands its texture on, values before and after it, a result, and calls inside of loops and branches.
    #[test]
    fn textures_go_into_functions() {
        let code = format!("{HEAD}
            fn unused(t: texture_storage_2d<r32float, read_write>) {{ textureStore(t, vec2u(0), vec4f(1)); }}
            fn put(k: f32, t: texture_storage_2d<r32float, read_write>, at: vec2u) -> f32 {{ textureStore(t, at, vec4f(k)); return k + textureLoad(t, at).r; }}
            fn both(at: vec2u, t: texture_storage_2d<r32float, read_write>, u: texture_storage_2d<r32float, read_write>) -> f32 {{ return put(1, t, at) + put(2, u, at); }}
            fn plain(x: f32) -> f32 {{ return put(x, b, vec2u(1)); }}
            @compute @workgroup_size(1) fn main() {{ var s = 0.0; for (var i = 0u; i < 3; i++) {{ if (i > 0) {{ s += both(vec2u(i), a, b); }} else {{ s = both(vec2u(i), b, a) + plain(s); }} }} textureStore(a, vec2u(5), vec4f(s)); }}");
        assert!(good(&wgpu::naga::front::wgsl::parse_str(&code).unwrap()).is_err(), "naga does it itself now: this file can go");
        let m = super::direct(&code).unwrap();
        good(&m).unwrap();
        let count = |n: &str| m.functions.iter().filter(|(_, f)| f.name.as_deref() == Some(n)).count();
        assert_eq!((count("put"), count("both"), count("plain"), count("unused")), (2, 2, 1, 0));
    }
    /// What needs nothing is left alone, and a chain without an end is refused.
    #[test]
    fn others_stay_as_they_are() {
        assert!(super::direct(&format!("{HEAD} @compute @workgroup_size(1) fn main() {{ textureStore(a, vec2u(0), vec4f(1)); }}")).is_none());
        assert!(super::direct("fn f(").is_none());
        let t = "t: texture_storage_2d<r32float, read_write>";
        let mut code = format!("{HEAD} fn f0({t}) {{ textureStore(t, vec2u(0), vec4f(1)); }}");
        (1..100).for_each(|i| code += &format!("fn f{i}({t}) {{ f{}(t); }}", i - 1));
        assert!(super::direct(&(code + "@compute @workgroup_size(1) fn main() { f99(a); }")).is_none());
    }
}
