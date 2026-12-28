//! The files of a page: only those under one folder, and its modules with their names from the import map.
use std::collections::HashMap;

pub struct Files {
    pub root: std::path::PathBuf,
    /// Modules that are not files: those written into the page.
    pub inline: HashMap<String, String>,
    /// The import map of the page, with full addresses.
    pub map: Vec<(String, String)>,
}
impl Files {
    /// The file of an address, if the page may read it.
    pub fn path(&self, url: &str) -> Result<std::path::PathBuf, String> {
        let p = url.strip_prefix("file://").ok_or(format!("only files: {url}"))?;
        let p = p.split(['?', '#']).next().unwrap_or("");
        let p = std::fs::canonicalize(p.replace("%20", " ")).map_err(|_| format!("{url} is not there"))?;
        if p.starts_with(&self.root) { Ok(p) } else { Err(format!("{url} is outside of the root")) }
    }
    pub fn module(&self, url: &str) -> Result<String, String> {
        let source = match self.inline.get(url) {
            Some(s) => s.clone(),
            None => std::fs::read_to_string(self.path(url)?).map_err(|e| e.to_string())?,
        };
        Ok(if self.map.is_empty() { source } else { self.full_names(&source) })
    }
    /// JavaScriptCore's loader refuses bare names such as 'three' and has no import map. So those names, and nothing else, are
    /// replaced where they follow `from`, `import` or `import(`. A trial: it does not know whether that place is in a text or a comment.
    fn full_names(&self, source: &str) -> String {
        let mut out = String::with_capacity(source.len() + 1000);
        let (b, mut at, mut done) = (source.as_bytes(), 0, 0);
        while let Some(i) = b[at..].iter().position(|c| *c == b'\'' || *c == b'"') {
            let i = at + i;
            at = i + 1;
            let head = source[done..i].trim_end();
            if !(head.ends_with("from") || head.ends_with("import") || head.trim_end_matches('(').trim_end().ends_with("import")) {
                continue;
            }
            let Some(n) = b[at..].iter().take(500).position(|c| *c == b[i]) else { continue };
            let name = &source[at..at + n];
            let to = self.map.iter().find_map(|(k, v)| if k == name { Some(v.clone()) } else if k.ends_with('/') { name.strip_prefix(k.as_str()).map(|rest| format!("{v}{rest}")) } else { None });
            if let Some(to) = to {
                out += &source[done..at];
                out += &to;
                done = at + n;
            }
            at += n + 1;
        }
        out + &source[done..]
    }
}
