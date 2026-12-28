//! Finds `import` and `export` in a script, without reading the rest of the language.
//!
//! JavaScriptCore loads modules, but it knows no import maps and says nothing about where a script asks for something. So the names of
//! modules are replaced by whole addresses before it sees them, `import(` by a function of ours, and `import.meta` by an object of ours.
//! Nothing moves to another line, so the places in errors stay right.
use serde_json::Value as Json;

/// What a page says about the names of modules: https://html.spec.whatwg.org/multipage/webappapis.html#import-maps
#[derive(Default)]
pub struct ImportMap {
    imports: Vec<(String, Option<String>)>,
    scopes: Vec<(String, Vec<(String, Option<String>)>)>,
}

/// Joins an address to a base. The world gives its own function for this.
type Join<'a> = &'a dyn Fn(&str, &str) -> Option<String>;

fn is_path(s: &str) -> bool {
    s.starts_with('/') || s.starts_with("./") || s.starts_with("../")
}
fn as_address(s: &str, base: &str, join: Join) -> Option<String> {
    if is_path(s) { join(s, base) } else { join(s, "") }
}

impl ImportMap {
    /// Adds a map to those that are there. What is there already stays, as the standard says for several maps.
    pub fn add(&mut self, text: &str, base: &str, join: Join) -> Result<(), String> {
        let j: Json = serde_json::from_str(text).map_err(|e| format!("the import map cannot be read: {e}"))?;
        let table = |t: &Json| -> Vec<(String, Option<String>)> {
            let one = |(k, v): (&String, &Json)| {
                let key = as_address(k, base, join).unwrap_or_else(|| k.clone());
                let to = v.as_str().and_then(|v| as_address(v, base, join)).filter(|a| !k.ends_with('/') || a.ends_with('/'));
                (key, to)
            };
            t.as_object().into_iter().flatten().filter(|(k, _)| !k.is_empty()).map(one).collect()
        };
        for (k, v) in table(&j["imports"]) {
            if !self.imports.iter().any(|x| x.0 == k) {
                self.imports.push((k, v));
            }
        }
        for (k, v) in j["scopes"].as_object().into_iter().flatten() {
            if let Some(k) = join(k, base) {
                self.scopes.push((k, table(v)));
            }
        }
        // The longest name counts first.
        self.imports.sort_by(|a, b| b.0.cmp(&a.0));
        self.scopes.sort_by(|a, b| b.0.cmp(&a.0));
        for s in &mut self.scopes {
            s.1.sort_by(|a, b| b.0.cmp(&a.0));
        }
        Ok(())
    }

    pub fn resolve(&self, name: &str, base: &str, join: Join) -> Result<String, String> {
        let whole = as_address(name, base, join);
        let key = whole.as_deref().unwrap_or(name);
        let look = |t: &[(String, Option<String>)]| -> Option<Result<String, String>> {
            for (k, to) in t {
                let blocked = || Err(format!("the import map gives no address for \"{name}\""));
                if k == key {
                    return Some(to.clone().map_or_else(blocked, Ok));
                }
                if k.ends_with('/') && key.starts_with(k.as_str()) {
                    let Some(to) = to else { return Some(blocked()) };
                    return Some(match join(&key[k.len()..], to) {
                        Some(a) if a.starts_with(to.as_str()) => Ok(a),
                        _ => blocked(),
                    });
                }
            }
            None
        };
        for (scope, table) in &self.scopes {
            if (scope == base || (scope.ends_with('/') && base.starts_with(scope.as_str()))) && let Some(r) = look(table) {
                return r;
            }
        }
        if let Some(r) = look(&self.imports) {
            return r;
        }
        whole.ok_or_else(|| format!("Module name \"{name}\" does not lead anywhere: it needs an address or an entry in an import map"))
    }
}

#[derive(Debug, PartialEq)]
pub enum Find {
    /// A name of a module with its quotes, from and to.
    Name(usize, usize),
    /// `with { … }` behind it.
    With(usize, usize),
    /// `import` before `(`: from `import` to after the bracket.
    Call(usize, usize),
    /// `import.meta`.
    Meta(usize, usize),
}

struct Scan<'a> {
    b: &'a [u8],
    i: usize,
    found: Vec<Find>,
    /// Where strings, regular expressions and templates without a function before them lie, for `narrow`.
    texts: Vec<(usize, usize)>,
}

fn is_word(c: u8) -> bool {
    c.is_ascii_alphanumeric() || c == b'_' || c == b'$' || c >= 0x80 || c == b'\\'
}

impl Scan<'_> {
    fn at(&self, i: usize) -> u8 {
        self.b.get(i).copied().unwrap_or(0)
    }
    /// Over space and comments.
    fn space(&mut self) {
        while self.i < self.b.len() {
            match self.at(self.i) {
                b' ' | b'\t' | b'\n' | b'\r' | 0x0b | 0x0c => self.i += 1,
                b'/' if self.at(self.i + 1) == b'/' => {
                    while self.i < self.b.len() && self.at(self.i) != b'\n' {
                        self.i += 1;
                    }
                }
                b'/' if self.at(self.i + 1) == b'*' => {
                    self.i += 2;
                    while self.i < self.b.len() && !(self.at(self.i) == b'*' && self.at(self.i + 1) == b'/') {
                        self.i += 1;
                    }
                    self.i += 2;
                }
                // A space without a break, and the sign at the beginning of some files.
                0xc2 if self.at(self.i + 1) == 0xa0 => self.i += 2,
                0xef if self.at(self.i + 1) == 0xbb && self.at(self.i + 2) == 0xbf => self.i += 3,
                _ => return,
            }
        }
    }
    fn string(&mut self) {
        let q = self.at(self.i);
        let from = self.i;
        self.i += 1;
        while self.i < self.b.len() && self.at(self.i) != q && self.at(self.i) != b'\n' {
            self.i += if self.at(self.i) == b'\\' { 2 } else { 1 };
        }
        self.i += 1;
        self.texts.push((from, self.i));
    }
    fn regex(&mut self) {
        let from = self.i;
        self.i += 1;
        let mut class = false;
        while self.i < self.b.len() {
            match self.at(self.i) {
                b'\\' => self.i += 1,
                b'[' => class = true,
                b']' => class = false,
                b'/' if !class => break,
                b'\n' => return,
                _ => {}
            }
            self.i += 1;
        }
        self.i += 1;
        self.texts.push((from, self.i));
    }
    fn word(&mut self) -> &str {
        let from = self.i;
        while is_word(self.at(self.i)) && self.i < self.b.len() {
            self.i += 1;
        }
        std::str::from_utf8(&self.b[from..self.i]).unwrap_or("")
    }
    /// The name of a module, if one stands here, and what follows it.
    fn name(&mut self) -> bool {
        self.space();
        if !matches!(self.at(self.i), b'"' | b'\'') {
            return false;
        }
        let from = self.i;
        self.string();
        self.found.push(Find::Name(from, self.i.min(self.b.len())));
        let back = self.i;
        self.space();
        let at = self.i;
        let w = self.word();
        if w == "with" || w == "assert" {
            self.space();
            if self.at(self.i) == b'{' {
                while self.i < self.b.len() && self.at(self.i) != b'}' {
                    if matches!(self.at(self.i), b'"' | b'\'') { self.string() } else { self.i += 1 }
                }
                self.i += 1;
                self.found.push(Find::With(at, self.i.min(self.b.len())));
                return true;
            }
        }
        self.i = back;
        true
    }
    /// After `import` or `export … `: over the names up to `from "…"`.
    fn clause(&mut self) {
        let back = self.i;
        for _ in 0..100_000 {
            self.space();
            let c = self.at(self.i);
            if matches!(c, b'"' | b'\'') {
                // A name in a list can be a text, too.
                self.string();
            } else if matches!(c, b'{' | b'}' | b',' | b'*') {
                self.i += 1;
            } else if is_word(c) && self.i < self.b.len() {
                let at = self.i;
                if self.word() == "from" {
                    if self.name() {
                        return;
                    }
                    self.i = at + 4;
                }
            } else {
                break;
            }
        }
        self.i = back;
    }

    fn run(&mut self, module: bool) {
        // For each open bracket: is what follows its end a value, so that `/` divides?
        let mut open: Vec<(u8, bool)> = vec![];
        // The calls of `import` that are open: how deep, and which find.
        let mut calls: Vec<(usize, usize)> = vec![];
        // Is what stands before `/` a value?
        let mut value = false;
        let mut before = String::new();
        let mut dot = false;
        while self.i < self.b.len() {
            self.space();
            if self.i >= self.b.len() {
                return;
            }
            let from = self.i;
            let c = self.at(from);
            match c {
                b'"' | b'\'' => {
                    self.string();
                    value = true;
                    before.clear();
                }
                b'`' => {
                    self.i += 1;
                    // A function before a template can see how it is written.
                    let tagged = value;
                    if self.template(tagged) { open.push((b'`', tagged)); value = false } else { value = true }
                    before.clear();
                }
                b'/' if !value => {
                    self.regex();
                    value = true;
                    before.clear();
                }
                b'(' => {
                    open.push((c, !matches!(before.as_str(), "if" | "while" | "for" | "with")));
                    self.i += 1;
                    value = false;
                    before.clear();
                }
                b'{' => {
                    // After a sign or a word like `return` it is an object, else a block.
                    let object = !value && (matches!(before.as_str(), "return" | "typeof" | "case" | "in" | "of" | "yield" | "await" | "void" | "delete" | "new" | "default" | "sign"));
                    open.push((c, object));
                    self.i += 1;
                    value = false;
                    before.clear();
                }
                b'[' => {
                    open.push((c, true));
                    self.i += 1;
                    value = false;
                    before.clear();
                    before.push_str("sign");
                }
                b')' | b']' | b'}' => {
                    self.i += 1;
                    let (o, v) = open.pop().unwrap_or((0, true));
                    if let Some(&(depth, n)) = calls.last() && depth == open.len() {
                        calls.pop();
                        // `import(a) {` is a method with this name.
                        let back = self.i;
                        self.space();
                        if self.at(self.i) == b'{' && !self.b[back..self.i].contains(&b'\n') {
                            self.found.remove(n);
                        }
                        self.i = back;
                    }
                    if c == b'}' && o == b'`' {
                        if self.template(v) { open.push((b'`', v)); value = false } else { value = true }
                    } else {
                        value = v;
                    }
                    before.clear();
                }
                _ if is_word(c) => {
                    let w = self.word().to_string();
                    if self.i == from {
                        self.i += 1;
                    }
                    if !dot && w == "import" {
                        let back = self.i;
                        self.space();
                        match self.at(self.i) {
                            b'(' => {
                                calls.push((open.len(), self.found.len()));
                                self.found.push(Find::Call(from, self.i + 1));
                                open.push((b'(', true));
                                self.i += 1;
                                value = false;
                                before.clear();
                                continue;
                            }
                            b'.' => {
                                self.i += 1;
                                self.space();
                                if self.word() == "meta" && module {
                                    self.found.push(Find::Meta(from, self.i));
                                }
                                value = true;
                                before.clear();
                                continue;
                            }
                            _ if module && open.is_empty() => {
                                if !self.name() {
                                    self.clause();
                                }
                                value = false;
                                before.clear();
                                continue;
                            }
                            _ => self.i = back,
                        }
                    }
                    if !dot && w == "export" && module && open.is_empty() {
                        self.space();
                        if matches!(self.at(self.i), b'*' | b'{') {
                            self.clause();
                            // A list without `from` is over with its bracket.
                            if self.at(self.i) == b'{' {
                                open.push((b'{', false));
                                self.i += 1;
                            }
                        }
                        value = false;
                        before.clear();
                        continue;
                    }
                    value = dot || !matches!(w.as_str(), "return" | "typeof" | "case" | "in" | "of" | "yield" | "await" | "void" | "delete" | "new" | "instanceof" | "do" | "else" | "throw" | "default" | "extends");
                    before = if dot { String::new() } else { w };
                }
                b'+' | b'-' if self.at(from + 1) == c => {
                    // `a++ / b` divides, `++/x/` nobody writes.
                    self.i += 2;
                }
                _ => {
                    self.i += 1;
                    value = false;
                    before.clear();
                    // `=>` opens the body of a function, and `;` ends a statement.
                    if !(c == b';' || (c == b'>' && from > 0 && self.at(from - 1) == b'=')) {
                        before.push_str("sign");
                    }
                    dot = c == b'.' && self.at(from + 1) != b'.' && !(from > 0 && self.at(from - 1) == b'.');
                    continue;
                }
            }
            dot = false;
        }
    }
    /// The text of a template. True when it stopped at `${`.
    fn template(&mut self, tagged: bool) -> bool {
        let from = self.i;
        let more = self.template_end();
        if !tagged {
            self.texts.push((from, self.i));
        }
        more
    }
    fn template_end(&mut self) -> bool {
        while self.i < self.b.len() {
            match self.at(self.i) {
                b'\\' => self.i += 1,
                b'`' => {
                    self.i += 1;
                    return false;
                }
                b'$' if self.at(self.i + 1) == b'{' => {
                    self.i += 2;
                    return true;
                }
                _ => {}
            }
            self.i += 1;
        }
        false
    }
}

pub fn scan(source: &str, module: bool) -> Vec<Find> {
    if !source.contains("import") && !(module && source.contains("export")) {
        return vec![];
    }
    let mut s = Scan { b: source.as_bytes(), i: 0, found: vec![], texts: vec![] };
    s.run(module);
    s.found
}

/// A script in one byte for each letter, which takes half the memory. JavaScriptCore keeps a whole script in two bytes for each letter when
/// one of them is above 255. Those are nearly always in texts, where `\u2026` says the same as the letter itself. `None`: it stays as it is.
pub fn narrow(source: &str) -> Option<Vec<u8>> {
    if source.is_ascii() {
        return Some(source.into());
    }
    let mut texts = vec![];
    if source.chars().any(|c| c > '\u{ff}') {
        let mut s = Scan { b: source.as_bytes(), i: 0, found: vec![], texts: vec![] };
        s.run(false);
        texts = s.texts;
    }
    let (mut out, mut t) = (Vec::with_capacity(source.len() + 1024), texts.iter().peekable());
    let mut slash = false;
    for (i, c) in source.char_indices() {
        if c <= '\u{ff}' {
            out.push(c as u8);
            slash = c == '\\' && !slash;
            continue;
        }
        while t.peek().is_some_and(|x| x.1 <= i) {
            t.next();
        }
        // The two that end a line, a letter behind a backslash, and all that is outside of texts: not worth the trouble.
        if slash || matches!(c, '\u{2028}' | '\u{2029}') || !t.peek().is_some_and(|x| x.0 <= i) {
            return None;
        }
        for u in c.encode_utf16(&mut [0; 2]) {
            out.extend(format!("\\u{u:04x}").bytes());
        }
    }
    Some(out)
}

/// The text between quotes. Names of modules with signs of escape in them are rare.
fn unquote(s: &str) -> String {
    let inner = s.get(1..s.len().saturating_sub(1)).unwrap_or("");
    if !inner.contains('\\') {
        return inner.into();
    }
    let json = format!("\"{}\"", inner.replace("\\'", "'"));
    serde_json::from_str(&json).unwrap_or_else(|_| inner.replace('\\', ""))
}
fn quote(s: &str) -> String {
    Json::from(s).to_string()
}

/// The script with whole addresses, or `None` when nothing is to be changed, and which modules it needs. An unknown name stops the module, as in browsers.
pub fn rewrite(source: &str, module: bool, base: &str, map: &ImportMap, join: Join) -> Result<(Option<String>, Vec<String>), String> {
    let found = scan(source, module);
    if found.is_empty() {
        return Ok((None, vec![]));
    }
    let (mut out, mut from, mut needs) = (String::with_capacity(source.len() + 200), 0, vec![]);
    for f in found {
        let (a, b, new) = match f {
            Find::Name(a, b) => {
                let url = map.resolve(&unquote(&source[a..b]), base, join)?;
                needs.push(url.clone());
                (a, b, quote(&url))
            }
            Find::With(a, b) => (a, b, String::new()),
            Find::Call(a, b) => (a, b, format!("__owl_import({},", quote(base))),
            Find::Meta(a, b) => (a, b, format!("__owl_meta({})", quote(base))),
        };
        out.push_str(&source[from..a]);
        out.push_str(&new);
        out.extend(source[a..b].chars().filter(|c| *c == '\n'));
        from = b;
    }
    out.push_str(&source[from..]);
    Ok((Some(out), needs))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn join(a: &str, b: &str) -> Option<String> {
        if b.is_empty() { url::Url::parse(a).ok() } else { url::Url::parse(b).ok()?.join(a).ok() }.map(Into::into)
    }
    fn names(s: &str) -> Vec<String> {
        scan(s, true).iter().map(|f| match f {
            Find::Name(a, b) => s[*a..*b].to_string(),
            Find::With(..) => "with".into(),
            Find::Call(..) => "call".into(),
            Find::Meta(..) => "meta".into(),
        }).collect()
    }

    #[test]
    fn finds_what_is_there() {
        assert_eq!(names("import a from 'a';import{b as c}from\"b\";import*as d from'd';import 'e'\nexport*from'f';export{g}from'g';export * as h from 'h'"),
            ["'a'", "\"b\"", "'d'", "'e'", "'f'", "'g'", "'h'"]);
        assert_eq!(names("import x, { default as y } from './x.js' with { type: 'json' };"), ["'./x.js'", "with"]);
        assert_eq!(names("const m = await import('./a.js'); import.meta.url"), ["call", "meta"]);
        assert_eq!(names("const from=1;export{from};export{from as default};import{from as q}from 'q'"), ["'q'"]);
        assert_eq!(names("export { a, b };\nfoo('from', \"x\"); import('y')"), ["call"]);
    }
    #[test]
    fn leaves_the_rest() {
        assert_eq!(names("'import \"a\"'; `import \"b\" ${ `import(\"c\")` } import \"d\"`; // import 'e'\n/* import 'f' */"), [] as [&str; 0]);
        assert_eq!(names("x = /import 'a'/; y = a / 2; z = b / import('c') / 3"), ["call"]);
        assert_eq!(names("if (x) /'/.test(y); import('a')"), ["call"]);
        assert_eq!(names("a = {} / 1; b = '/'; import('a')"), ["call"]);
        assert_eq!(names("function f() {} /'/.test(y); import('a')"), ["call"]);
        assert_eq!(names("f(a)/2+'/'; g[1]/2+\"/\"; import('a')"), ["call"]);
        assert_eq!(names("class A { import(a, b = import('x')) { return import(a) } static import() {} }"), ["call", "call"]);
        assert_eq!(names("obj.import('a'); obj.import; ({ import: 1 })"), [] as [&str; 0]);
        assert_eq!(names("x = `${ {a:1}.a }'`; import 'b'"), ["'b'"]);
        assert_eq!(names("x = a ? /[/']/ : `\\``; import 'b'"), ["'b'"]);
        assert_eq!(names("return{a:1}/2; import('a')"), ["call"]);
    }
    #[test]
    fn narrows() {
        let n = |s: &str| narrow(s).map(|b| b.iter().map(|c| *c as char).collect::<String>());
        assert_eq!(n("a='é'").unwrap(), "a='é'");
        assert_eq!(n("a='é…'+`…${b}…`+/[…]/.test('😀')").unwrap(), r"a='é\u2026'+`\u2026${b}\u2026`+/[\u2026]/.test('\ud83d\ude00')");
        assert_eq!(n(r"a='\\…'").unwrap(), r"a='\\\u2026'");
        // A function can ask how a template is written, a name is no text, and the sign at the beginning of a file is a space.
        for s in ["css`…`", "f(a)`x${1}…`", "…=1", "// …", r"'\…'", "'\u{2028}'", "\u{feff}a='x'"] {
            assert_eq!(n(s), None, "{s}");
        }
    }
    #[test]
    fn maps() {
        let mut m = ImportMap::default();
        m.add(r#"{"imports":{"vue":"/v/vue.js","lib/":"./lib/","no":null,"three":"https://c.example/three.js","three/addons/":"https://c.example/jsm/"},"scopes":{"/old/":{"vue":"/v/old.js"}}}"#, "https://a.example/x/p.html", &join).unwrap();
        let r = |n: &str, b: &str| m.resolve(n, b, &join);
        assert_eq!(r("vue", "https://a.example/m.js").unwrap(), "https://a.example/v/vue.js");
        assert_eq!(r("vue", "https://a.example/old/m.js").unwrap(), "https://a.example/v/old.js");
        assert_eq!(r("lib/a.js", "https://b.example/").unwrap(), "https://a.example/x/lib/a.js");
        assert_eq!(r("three/addons/a.js", "https://b.example/").unwrap(), "https://c.example/jsm/a.js");
        assert_eq!(r("./b.js", "https://a.example/d/a.js").unwrap(), "https://a.example/d/b.js");
        assert!(r("no", "https://a.example/").is_err() && r("react", "https://a.example/").is_err() && r("lib/../../a.js", "https://a.example/").is_err());
    }
    #[test]
    fn rewrites_on_the_same_line() {
        let (s, n) = rewrite("import {\n a\n} from './a.js' with {\n type: 'json' };\nimport.meta.url;import('b')", true, "https://a.example/m/x.js", &ImportMap::default(), &join).unwrap();
        assert_eq!(s.unwrap(), "import {\n a\n} from \"https://a.example/m/a.js\" \n;\n__owl_meta(\"https://a.example/m/x.js\").url;__owl_import(\"https://a.example/m/x.js\",'b')");
        assert_eq!(n, ["https://a.example/m/a.js"]);
    }
}
