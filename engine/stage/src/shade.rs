//! Shaders that get one more output, for what Metal and wgpu do not do as the standard has it. Works on what naga read, not on the text.
//!
//! - `multisample.mask`: wgpu gives it to Metal nowhere, so the fragment shader says it, together with its own mask if it has one.
//! - A depth from the fragment shader has to end in the range of the viewport. Metal does that only when it does not clip at the near
//!   and the far plane either. So it does not, and the vertex shader clips there with two distances.
use wgpu::naga::{ArraySize, BinaryOperator, Binding, Block, BuiltIn, Expression, Function, FunctionResult, Handle, Literal, Module, Range, Scalar, ShaderStage, Span, Statement, StructMember, Type, TypeInner, front::wgsl::parse_str};

#[derive(Clone, Copy, PartialEq)]
pub enum More {
    Mask(u32),
    Planes,
}

/// `None` when nothing is to be changed: the shader is wrong (wgpu says why), or it does this itself.
/// `most`: how many outputs a vertex shader may have; the distances count as one.
pub fn with(code: &str, entry: Option<&str>, more: More, most: usize) -> Option<Module> {
    let mut m = parse_str(code).ok()?;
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
