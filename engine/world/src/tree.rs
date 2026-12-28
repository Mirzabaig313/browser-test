//! HTML to a compact piece that the document in JavaScript is built from.
//!
//! html5ever makes the tree here, in one list. Then it is written down in document order, as numbers and two long texts: one with
//! only ASCII, which JavaScriptCore keeps in one byte for each letter, and one for the rest. JavaScript cuts its texts out of these
//! two without copying. The order also means that a script sees only what stands before it, as in browsers.
use std::borrow::Cow;
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;

use html5ever::interface::{ElementFlags, NodeOrText, QuirksMode, TreeSink};
use html5ever::tendril::{StrTendril, TendrilSink};
use html5ever::tokenizer::TokenizerOpts;
use html5ever::tree_builder::TreeBuilderOpts;
use html5ever::{Attribute, LocalName, Namespace, ParseOpts, QualName, expanded_name, local_name, ns, parse_document, parse_fragment};

/// Nodes in one page. Pages of strangers can have as many as they like.
pub const MOST_NODES: usize = 1_000_000;

pub mod op {
    pub const END: i32 = 0;
    pub const ELEMENT: i32 = 1;
    pub const TEXT: i32 = 2;
    pub const COMMENT: i32 = 3;
    pub const DOCTYPE: i32 = 4;
    pub const INSTRUCTION: i32 = 6;
    pub const CONTENT: i32 = 7;
}

/// `names`: names of elements (`h:div`, `s:svg`, `m:math`) and of attributes (`@href`, or `@prefix:local name-of-namespace`).
pub struct Piece {
    pub names: Vec<String>,
    pub plain: String,
    pub wide: Vec<u16>,
    pub ops: Vec<i32>,
    pub quirks: bool,
}

enum Kind {
    Document,
    Element { name: QualName, attrs: Vec<Attribute>, content: Option<usize> },
    Text(StrTendril),
    Comment(StrTendril),
    Doctype(StrTendril, StrTendril, StrTendril),
    Instruction(StrTendril, StrTendril),
}
struct Node {
    kind: Kind,
    parent: usize,
    children: Vec<usize>,
}
#[derive(Clone)]
struct Handle {
    id: usize,
    name: Option<Rc<QualName>>,
}
const NONE: usize = usize::MAX;

struct Sink {
    nodes: RefCell<Vec<Node>>,
    quirks: Cell<bool>,
    full: Cell<bool>,
}

impl Sink {
    fn new() -> Sink {
        Sink { nodes: RefCell::new(vec![Node { kind: Kind::Document, parent: NONE, children: vec![] }]), quirks: Cell::new(false), full: Cell::new(false) }
    }
    fn add(&self, kind: Kind) -> usize {
        let mut n = self.nodes.borrow_mut();
        n.push(Node { kind, parent: NONE, children: vec![] });
        if n.len() > MOST_NODES {
            self.full.set(true);
        }
        n.len() - 1
    }
    fn detach(&self, id: usize) {
        let mut n = self.nodes.borrow_mut();
        let p = n[id].parent;
        if p != NONE {
            // What is moved away is nearly always one of the last.
            if let Some(at) = n[p].children.iter().rposition(|c| *c == id) {
                n[p].children.remove(at);
            }
            n[id].parent = NONE;
        }
    }
    /// Puts something at a place among the children. Text joins the text before it.
    fn put(&self, parent: usize, at: usize, child: NodeOrText<Handle>) {
        match child {
            NodeOrText::AppendNode(h) => {
                let before = self.nodes.borrow()[h.id].parent;
                let mut at = at;
                if before == parent {
                    let was = self.nodes.borrow()[parent].children.iter().position(|c| *c == h.id);
                    if was.is_some_and(|w| w < at) {
                        at -= 1;
                    }
                }
                self.detach(h.id);
                let mut n = self.nodes.borrow_mut();
                n[h.id].parent = parent;
                n[parent].children.insert(at, h.id);
            }
            NodeOrText::AppendText(t) => {
                {
                    let mut n = self.nodes.borrow_mut();
                    if at > 0 {
                        let before = n[parent].children[at - 1];
                        if let Kind::Text(s) = &mut n[before].kind {
                            s.push_tendril(&t);
                            return;
                        }
                    }
                }
                let id = self.add(Kind::Text(t));
                let mut n = self.nodes.borrow_mut();
                n[id].parent = parent;
                n[parent].children.insert(at, id);
            }
        }
    }
}

impl TreeSink for Sink {
    type Handle = Handle;
    type Output = Sink;
    type ElemName<'a> = html5ever::ExpandedName<'a>;

    fn finish(self) -> Sink {
        self
    }
    fn parse_error(&self, _: Cow<'static, str>) {}
    fn get_document(&self) -> Handle {
        Handle { id: 0, name: None }
    }
    fn elem_name<'a>(&'a self, h: &'a Handle) -> Self::ElemName<'a> {
        h.name.as_ref().expect("an element").expanded()
    }
    fn create_element(&self, name: QualName, attrs: Vec<Attribute>, flags: ElementFlags) -> Handle {
        let shared = Rc::new(name.clone());
        let content = flags.template.then(|| self.add(Kind::Document));
        Handle { id: self.add(Kind::Element { name, attrs, content }), name: Some(shared) }
    }
    fn create_comment(&self, t: StrTendril) -> Handle {
        Handle { id: self.add(Kind::Comment(t)), name: None }
    }
    fn create_pi(&self, t: StrTendril, d: StrTendril) -> Handle {
        Handle { id: self.add(Kind::Instruction(t, d)), name: None }
    }
    fn append(&self, parent: &Handle, child: NodeOrText<Handle>) {
        let end = self.nodes.borrow()[parent.id].children.len();
        self.put(parent.id, end, child);
    }
    fn append_based_on_parent_node(&self, element: &Handle, before: &Handle, child: NodeOrText<Handle>) {
        if self.nodes.borrow()[element.id].parent != NONE { self.append_before_sibling(element, child) } else { self.append(before, child) }
    }
    fn append_doctype_to_document(&self, name: StrTendril, public: StrTendril, system: StrTendril) {
        let id = self.add(Kind::Doctype(name, public, system));
        let mut n = self.nodes.borrow_mut();
        n[id].parent = 0;
        n[0].children.push(id);
    }
    fn get_template_contents(&self, h: &Handle) -> Handle {
        match self.nodes.borrow()[h.id].kind {
            Kind::Element { content: Some(id), .. } => Handle { id, name: None },
            _ => h.clone(),
        }
    }
    fn same_node(&self, a: &Handle, b: &Handle) -> bool {
        a.id == b.id
    }
    fn set_quirks_mode(&self, m: QuirksMode) {
        self.quirks.set(m == QuirksMode::Quirks);
    }
    fn append_before_sibling(&self, sibling: &Handle, child: NodeOrText<Handle>) {
        let (parent, at) = {
            let n = self.nodes.borrow();
            let p = n[sibling.id].parent;
            if p == NONE {
                return;
            }
            (p, n[p].children.iter().rposition(|c| *c == sibling.id).unwrap_or(0))
        };
        self.put(parent, at, child);
    }
    fn add_attrs_if_missing(&self, h: &Handle, more: Vec<Attribute>) {
        if let Kind::Element { attrs, .. } = &mut self.nodes.borrow_mut()[h.id].kind {
            for a in more {
                if !attrs.iter().any(|b| b.name == a.name) {
                    attrs.push(a);
                }
            }
        }
    }
    fn remove_from_parent(&self, h: &Handle) {
        self.detach(h.id);
    }
    fn reparent_children(&self, from: &Handle, to: &Handle) {
        let mut n = self.nodes.borrow_mut();
        let moved = std::mem::take(&mut n[from.id].children);
        for c in &moved {
            n[*c].parent = to.id;
        }
        n[to.id].children.extend(moved);
    }
    /// JavaScript makes the shadow roots, from the templates that stay in the tree.
    fn allow_declarative_shadow_roots(&self, _: &Handle) -> bool {
        false
    }
}

struct Writer {
    p: Piece,
    known: HashMap<String, i32>,
    wide_at: usize,
}
impl Writer {
    fn name(&mut self, key: String) -> i32 {
        if let Some(i) = self.known.get(&key) {
            return *i;
        }
        let i = self.p.names.len() as i32;
        self.p.names.push(key.clone());
        self.known.insert(key, i);
        i
    }
    /// The place of a text: at or above zero in `plain`, below zero in `wide`.
    fn text(&mut self, s: &str) {
        if s.is_ascii() {
            self.p.ops.extend([self.p.plain.len() as i32, s.len() as i32]);
            self.p.plain.push_str(s);
        } else {
            self.p.wide.extend(s.encode_utf16());
            self.p.ops.extend([-(self.wide_at as i32) - 1, (self.p.wide.len() - self.wide_at) as i32]);
            self.wide_at = self.p.wide.len();
        }
    }
}

fn element_key(n: &QualName) -> String {
    let kind = match n.ns {
        ns!(html) => 'h',
        ns!(svg) => 's',
        ns!(mathml) => 'm',
        _ => 'x',
    };
    format!("{kind}:{}", n.local)
}
fn attribute_key(n: &QualName) -> String {
    match &n.prefix {
        _ if n.ns == ns!() => format!("@{}", n.local),
        Some(p) if !p.is_empty() => format!("@{p}:{} {}", n.local, n.ns),
        _ => format!("@{} {}", n.local, n.ns),
    }
}

fn write(sink: Sink, top: usize) -> Result<Piece, String> {
    if sink.full.get() {
        return Err(format!("more than {MOST_NODES} nodes"));
    }
    let nodes = sink.nodes.into_inner();
    let mut w = Writer { p: Piece { names: vec![], plain: String::new(), wide: vec![], ops: vec![], quirks: sink.quirks.get() }, known: HashMap::new(), wide_at: 0 };
    // What is still to do, last first. `None` ends an element. No recursion: pages can be as deep as they like.
    let mut todo: Vec<Option<usize>> = nodes[top].children.iter().rev().map(|c| Some(*c)).collect();
    while let Some(next) = todo.pop() {
        let Some(id) = next else {
            w.p.ops.push(op::END);
            continue;
        };
        match &nodes[id].kind {
            Kind::Element { name, attrs, content } => {
                let n = w.name(element_key(name));
                w.p.ops.extend([op::ELEMENT, n, attrs.len() as i32]);
                for a in attrs {
                    let n = w.name(attribute_key(&a.name));
                    w.p.ops.push(n);
                    w.text(&a.value);
                }
                todo.push(None);
                todo.extend(nodes[id].children.iter().rev().map(|c| Some(*c)));
                if let Some(c) = content {
                    w.p.ops.push(op::CONTENT);
                    todo.push(None);
                    todo.extend(nodes[*c].children.iter().rev().map(|c| Some(*c)));
                }
            }
            Kind::Text(t) => {
                w.p.ops.push(op::TEXT);
                w.text(t);
            }
            Kind::Comment(t) => {
                w.p.ops.push(op::COMMENT);
                w.text(t);
            }
            Kind::Doctype(a, b, c) => {
                w.p.ops.push(op::DOCTYPE);
                w.text(a);
                w.text(b);
                w.text(c);
            }
            Kind::Instruction(a, b) => {
                w.p.ops.push(op::INSTRUCTION);
                w.text(a);
                w.text(b);
            }
            Kind::Document => {}
        }
    }
    if w.p.plain.len() > i32::MAX as usize || w.p.wide.len() > i32::MAX as usize {
        return Err("too much text".into());
    }
    Ok(w.p)
}

fn options(scripts: bool, quirks: bool) -> ParseOpts {
    ParseOpts {
        tokenizer: TokenizerOpts::default(),
        tree_builder: TreeBuilderOpts { scripting_enabled: scripts, quirks_mode: if quirks { QuirksMode::Quirks } else { QuirksMode::NoQuirks }, ..Default::default() },
    }
}

/// A whole page. `scripts`: whether what is in `noscript` is only text.
pub fn document(html: &str, scripts: bool) -> Result<Piece, String> {
    let sink = parse_document(Sink::new(), options(scripts, false)).one(html);
    write(sink, 0)
}

/// What is inside of an element, for `innerHTML`. `context` as in `Piece::names`.
pub fn fragment(html: &str, context: &str, scripts: bool, quirks: bool) -> Result<Piece, String> {
    let (kind, local) = context.split_once(':').unwrap_or(("h", context));
    let ns: Namespace = match kind {
        "s" => ns!(svg),
        "m" => ns!(mathml),
        "h" => ns!(html),
        _ => ns!(),
    };
    let name = QualName::new(None, ns, LocalName::from(local));
    let sink = parse_fragment(Sink::new(), options(scripts, quirks), name, vec![], scripts).one(html);
    // The root is an `html` element that the parser makes for itself.
    let top = {
        let n = sink.nodes.borrow();
        let is_root = |c: &&usize| matches!(&n[**c].kind, Kind::Element { name, .. } if name.expanded() == expanded_name!(html "html"));
        n[0].children.iter().find(is_root).copied().unwrap_or(0)
    };
    write(sink, top)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The piece as text again, to see that nothing is lost on the way.
    fn show(p: &Piece) -> String {
        let (mut out, mut i, mut open) = (String::new(), 0, vec![]);
        let text = |at: i32, n: i32| {
            if at >= 0 { p.plain[at as usize..(at + n) as usize].to_string() } else { String::from_utf16_lossy(&p.wide[(-at - 1) as usize..][..n as usize]) }
        };
        while i < p.ops.len() {
            let o = &p.ops[i..];
            match o[0] {
                op::END => {
                    out.push_str(&format!("</{}>", open.pop().unwrap_or("content".into())));
                    i += 1;
                }
                op::CONTENT => {
                    out.push_str("<content>");
                    open.push("content".to_string());
                    i += 1;
                }
                op::ELEMENT => {
                    let name = p.names[o[1] as usize].clone();
                    out.push_str(&format!("<{name}"));
                    for a in 0..o[2] as usize {
                        let x = &o[3 + a * 3..];
                        out.push_str(&format!(" {}={}", p.names[x[0] as usize], text(x[1], x[2])));
                    }
                    out.push('>');
                    open.push(name);
                    i += 3 + o[2] as usize * 3;
                }
                op::TEXT | op::COMMENT => {
                    out.push_str(&text(o[1], o[2]));
                    i += 3;
                }
                op::DOCTYPE => {
                    out.push_str(&format!("<!{}>", text(o[1], o[2])));
                    i += 7;
                }
                _ => unreachable!(),
            }
        }
        out
    }

    #[test]
    fn a_page() {
        let p = document("<!doctype html><title>Ü</title><p class=a>x<b>y<p>z", true).unwrap();
        assert_eq!(show(&p), "<!html><h:html><h:head><h:title>Ü</h:title></h:head><h:body><h:p @class=a>x<h:b>y</h:b></h:p><h:p><h:b>z</h:b></h:p></h:body></h:html>");
        assert!(!p.quirks);
    }
    #[test]
    fn text_in_a_table_moves_before_it() {
        assert_eq!(show(&fragment("<table>a<tr><td>b</table>", "h:div", true, false).unwrap()), "a<h:table><h:tbody><h:tr><h:td>b</h:td></h:tr></h:tbody></h:table>");
    }
    #[test]
    fn templates_and_other_worlds() {
        assert_eq!(show(&fragment("<template><td>x</template>", "h:div", true, false).unwrap()), "<h:template><content><h:td>x</h:td></content></h:template>");
        assert_eq!(show(&fragment("<svg viewbox=1 xlink:href=a><lineargradient>", "h:div", true, false).unwrap()),
            "<s:svg @viewBox=1 @xlink:href http://www.w3.org/1999/xlink=a><s:linearGradient></s:linearGradient></s:svg>");
        assert_eq!(show(&fragment("<td>x", "h:tr", true, false).unwrap()), "<h:td>x</h:td>");
    }
    #[test]
    fn very_deep() {
        assert!(document(&"<div>".repeat(50_000), true).is_ok());
    }
    #[test]
    fn local_names() {
        assert_eq!(local_name!("a").to_string(), "a");
    }
}
