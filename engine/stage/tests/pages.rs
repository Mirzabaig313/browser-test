//! Runs small pages in the test program. A page puts its findings into `done`: a list of [what, whether it is right].
//! Pages with a picture in pictures/ are compared with it, point by point. The limits are what was measured, see NOTES.md.
//!
//! OWL_STAGE_JIT=PROGRAM uses another program, for example one that may compile scripts. OWL_STAGE_THREE=FOLDER, with three.js, adds its scenes.
//! OWL_STAGE_HERE=FOLDER is this folder when it lies elsewhere than where the test was built.
//!
//! What compares pictures needs a real graphics card, and is left out unless `--ignored` asks for it: the virtual one of a rented Mac did no work in
//! some runs. `checks/cards.sh` runs it with programs that were built elsewhere.
use std::path::{Path, PathBuf};
use std::process::Command;

fn program() -> String {
    std::env::var("OWL_STAGE_JIT").unwrap_or(env!("CARGO_BIN_EXE_owl-stage").into())
}
fn here() -> PathBuf {
    std::env::var_os("OWL_STAGE_HERE").map_or_else(|| env!("CARGO_MANIFEST_DIR").into(), PathBuf::from)
}
fn run(root: &Path, page: &Path, shot: &Path, more: &[&str]) -> serde_json::Value {
    let o = Command::new(program()).args(more).arg("--root").arg(root).arg("--shot").arg(shot).args(["--seconds", "30"]).arg(page).output().unwrap();
    let (out, err) = (String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr));
    serde_json::from_str(out.trim().lines().last().unwrap_or("")).unwrap_or_else(|_| panic!("{}: no answer\n{err}", page.display()))
}
/// How many of 100 points must be the same, and how far the others may be off.
fn compare(shot: &Path, wanted: &Path, same: f64, most: u8) {
    let open = |p: &Path| image::open(p).unwrap_or_else(|e| panic!("{}: {e}", p.display())).into_rgba8();
    let (a, b) = (open(shot), open(wanted));
    assert_eq!(a.dimensions(), b.dimensions(), "{}", wanted.display());
    let (mut equal, mut far) = (0u64, 0u8);
    for (x, y) in a.pixels().zip(b.pixels()) {
        let d = (0..4).map(|i| x[i].abs_diff(y[i])).max().unwrap();
        equal += (d == 0) as u64;
        far = far.max(d);
    }
    let share = 100.0 * equal as f64 / (a.width() * a.height()) as f64;
    assert!(share >= same && far <= most, "{}: {share:.3} % are the same, the others up to {far} of 255 away", wanted.display());
}

#[test]
#[ignore = "needs a real graphics card"]
fn small_pages() {
    let (pages, out) = (here().join("tests/pages"), std::env::temp_dir());
    let mut faults = vec![];
    let mut list: Vec<_> = std::fs::read_dir(&pages).unwrap().filter_map(|f| Some(f.ok()?.path())).filter(|p| p.extension().is_some_and(|e| e == "html")).collect();
    list.sort();
    for page in list {
        let name = page.file_stem().unwrap().to_str().unwrap().to_string();
        let shot = out.join(format!("owl-stage-{}-{name}.png", std::process::id()));
        let done = run(&pages, &page, &shot, &[]);
        let checks = done["checks"].as_array().unwrap_or_else(|| panic!("{name}: {done}"));
        assert!(!checks.is_empty(), "{name} checked nothing");
        faults.extend(checks.iter().filter(|c| c[1] != true).map(|c| format!("{name}: {c}")));
        let wanted = here().join(format!("pictures/{name}.png"));
        if wanted.exists() {
            compare(&shot, &wanted, 99.9, 1);
        }
        let _ = std::fs::remove_file(shot);
    }
    assert!(faults.is_empty(), "{}", faults.join("\n"));
}

/// Random orders of passes, copies and writes must leave the same in all textures with and without the saving of memory in lean.rs, and with the driver in its own thread.
#[test]
#[ignore = "needs a real graphics card"]
fn attachments_without_memory() {
    let dir = std::env::temp_dir().join(format!("owl-stage-random-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let pages = here().join("tests/pages");
    std::fs::copy(pages.join("check.js"), dir.join("check.js")).unwrap();
    let text = std::fs::read_to_string(pages.join("random.html")).unwrap();
    for start in 1..=20 {
        let page = dir.join("random.html");
        std::fs::write(&page, text.replace("start = 1,", &format!("start = {},", start * 7919))).unwrap();
        let sums = |how: &str| {
            let mut c = Command::new(program());
            if !how.is_empty() {
                c.env(how, "1");
            }
            let o = c.arg("--root").arg(&dir).args(["--seconds", "30"]).arg(&page).output().unwrap();
            (String::from_utf8_lossy(&o.stdout).into_owned(), String::from_utf8_lossy(&o.stderr).into_owned())
        };
        let ((a, said), (b, plain), (far, _)) = (sums(""), sums("OWL_STAGE_PLAIN"), sums("OWL_STAGE_FAR"));
        assert!(a.contains("sums"), "{start}: {a}{said}");
        assert_eq!(a, b, "{start}: {said}{plain}");
        assert_eq!(a, far, "{start}, in the other thread");
    }
    let _ = std::fs::remove_dir_all(dir);
}

/// A few rounds with wrong lists and numbers. Many more, with the address checker, are run by hand: see Safety in NOTES.md.
#[test]
fn wrong_lists() {
    for kind in ["gl", "gpu", "worker"] {
        for more in [&["1", "4"][..], &["5", "8", "--cut"]] {
            let o = Command::new("python3").arg(here().join("checks/fuzz.py")).arg(program()).arg(kind).args(more).args(["--seconds", "0.7"]).output().unwrap();
            assert!(o.status.success(), "{}{}", String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr));
        }
    }
}

/// Our scenes with three.js against the pictures of Chrome for Testing 145.
#[test]
#[ignore = "needs a real graphics card"]
fn scenes() {
    let Ok(three) = std::env::var("OWL_STAGE_THREE") else {
        eprintln!("not run: OWL_STAGE_THREE is not set");
        return;
    };
    let three = PathBuf::from(three);
    for (name, same, most) in [("cube", 100.0, 0), ("many", 99.98, 11), ("helmet", 99.98, 1), ("cube-gl", 99.96, 1), ("many-gl", 95.8, 1), ("helmet-gl", 99.6, 1), ("plain", 100.0, 0)] {
        let shot = std::env::temp_dir().join(format!("owl-stage-{}-{name}.png", std::process::id()));
        run(&three, &three.join(format!("scenes/{name}.html")), &shot, &[]);
        compare(&shot, &here().join(format!("pictures/{name}.png")), same, most);
        let _ = std::fs::remove_file(shot);
    }
}
