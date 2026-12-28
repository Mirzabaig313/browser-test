//! Writes pictures into the one folder that the person allows with `--files`, and nowhere else.
//!
//! Names come from an agent that reads pages of strangers, so a name is only ever a name: no folders, no links, nothing hidden. The rules and
//! the words are those of the public Owl Headless. The folder is opened once, and everything is done from there, so that no part of its path
//! can be changed on the way.
use std::ffi::CString;
use std::fs::{File, Metadata, OpenOptions};
use std::io::{self, Write};
use std::os::fd::{AsRawFd, FromRawFd};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU32, Ordering};

/// The largest file, in MB.
const LARGE: usize = 100;
const GONE: &str = "the folder of --files is not there any more, or it is another one now. Nothing was done";

pub struct Folder {
    path: PathBuf,
    open: File,
    /// Which one it is on its disk. Something else may be put in its place later.
    is: (u64, u64),
}

/// The folder of this program. It is given once, at its start.
static OURS: OnceLock<Folder> = OnceLock::new();

/// Allows a folder. In words what is wrong with it.
pub fn allow(path: &Path) -> Result<(), String> {
    let f = Folder::at(path)?;
    OURS.set(f).map_err(|_| "--files can be given only once".into())
}

fn ours() -> Result<&'static Folder, String> {
    OURS.get().ok_or_else(|| "this browser may not use files. The person can allow one folder for it: start the server with --files FOLDER".into())
}

/// Is this name good, and is it free? To be asked before any work is done for the file.
pub fn check(name: &str, replace: bool) -> Result<(), String> {
    ours()?.check(name, replace).map(|_| ())
}

/// Writes the file. Gives its whole path.
pub fn save(name: &str, data: &[u8], replace: bool) -> Result<String, String> {
    ours()?.save(name, data, replace)
}

/// Signs that cannot be seen or that turn the text around would hide what a file is.
fn is_hidden(c: char) -> bool {
    c.is_control()
        || matches!(c as u32,
            0xad | 0x600..=0x605 | 0x61c | 0x6dd | 0x70f | 0x890..=0x891 | 0x8e2 | 0x180e | 0x200b..=0x200f | 0x2028..=0x202e | 0x2060..=0x206f | 0xe000..=0xf8ff | 0xfeff
            | 0xfff0..=0xffff | 0x110bd | 0x110cd | 0x13430..=0x1345f | 0x1bca0..=0x1bca3 | 0x1d173..=0x1d17a | 0xe0000..=0x10ffff)
}

fn good(name: &str) -> Result<CString, String> {
    if name.contains(['/', '\\']) || name == "." || name == ".." {
        return Err("give only the name of a file, without a folder: all files are in the one folder that is allowed".into());
    }
    let odd = name.is_empty() || name.starts_with('.') || name != name.trim() || name.len() > 200 || name.chars().any(|c| c == ':' || is_hidden(c));
    let no = || "that is not a name for a file: use letters, digits, spaces, - and _, and an ending such as .png".to_owned();
    if odd { Err(no()) } else { CString::new(name).map_err(|_| no()) }
}

fn why(e: &io::Error) -> String {
    format!("the file could not be written: {e}")
}
fn taken(name: &str) -> String {
    format!("there is a file {name} already, and it was left as it is: take another name, or say replace")
}

/// 0 is good, all else is the error of the system.
fn done(code: i32) -> io::Result<()> {
    if code == 0 { Ok(()) } else { Err(io::Error::last_os_error()) }
}

impl Folder {
    fn at(path: &Path) -> Result<Folder, String> {
        let no = |e: io::Error| format!("--files: {} cannot be used: {e}", path.display());
        let path = path.canonicalize().map_err(no)?;
        // `O_DIRECTORY`: anything else is refused. `O_NOFOLLOW`: it was no link just now.
        let open = OpenOptions::new().read(true).custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW).open(&path).map_err(no)?;
        let m = open.metadata().map_err(no)?;
        Ok(Folder { path, open, is: (m.dev(), m.ino()) })
    }

    /// Is the folder that was allowed still where the person sees it?
    fn is_here(&self) -> Result<(), String> {
        match self.path.symlink_metadata() {
            Ok(m) if m.is_dir() && (m.dev(), m.ino()) == self.is => Ok(()),
            _ => Err(GONE.into()),
        }
    }

    /// What has this name in the folder. A link is not followed.
    fn there(&self, name: &str) -> Result<Option<Metadata>, String> {
        match self.path.join(name).symlink_metadata() {
            Ok(m) => Ok(Some(m)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(why(&e)),
        }
    }

    fn check(&self, name: &str, replace: bool) -> Result<CString, String> {
        let c = good(name)?;
        self.is_here()?;
        match self.there(name)? {
            Some(_) if !replace => Err(taken(name)),
            Some(m) if !m.is_file() => Err(format!("{name} is not a plain file, so it is not replaced")),
            _ => Ok(c),
        }
    }

    /// The file gets its name only when it is complete, so there is never half of one, and never one written over by chance.
    fn save(&self, name: &str, data: &[u8], replace: bool) -> Result<String, String> {
        let to = self.check(name, replace)?;
        if data.len() > LARGE << 20 {
            return Err(format!("it would be larger than {LARGE} MB, so it was not written"));
        }
        static COUNT: AtomicU32 = AtomicU32::new(0);
        let time = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
        let part = CString::new(format!(".owl-{}-{}-{time:x}.part", std::process::id(), COUNT.fetch_add(1, Ordering::Relaxed))).map_err(|_| GONE.to_owned())?;
        let dir = self.open.as_raw_fd();
        // SAFETY: `dir` is open as long as `self`, and `part` ends with a zero. The number that comes back is owned by nobody else.
        let mut f = unsafe {
            let fd = libc::openat(dir, part.as_ptr(), libc::O_WRONLY | libc::O_CREAT | libc::O_EXCL | libc::O_NOFOLLOW | libc::O_CLOEXEC, 0o644 as libc::c_uint);
            if fd < 0 {
                return Err(why(&io::Error::last_os_error()));
            }
            File::from_raw_fd(fd)
        };
        let went = f.write_all(data).and_then(|()| self.name_it(dir, &part, &to, replace)).map_err(|e| if e.kind() == io::ErrorKind::AlreadyExists { taken(name) } else { why(&e) });
        // SAFETY: as above. After a rename there is nothing with this name any more, which is no harm.
        unsafe { libc::unlinkat(dir, part.as_ptr(), 0) };
        went?;
        // The bytes are in the folder that was allowed in any case. The path is only right when that is still there.
        self.is_here()?;
        Ok(self.path.join(name).display().to_string())
    }

    fn name_it(&self, dir: i32, part: &CString, to: &CString, replace: bool) -> io::Result<()> {
        // SAFETY, for all of it: `dir` is open as long as `self`, and both names end with a zero.
        if replace {
            return done(unsafe { libc::renameat(dir, part.as_ptr(), dir, to.as_ptr()) });
        }
        #[cfg(target_os = "macos")]
        {
            let went = done(unsafe { libc::renameatx_np(dir, part.as_ptr(), dir, to.as_ptr(), libc::RENAME_EXCL) });
            if !went.as_ref().is_err_and(|e| matches!(e.raw_os_error(), Some(libc::ENOTSUP | libc::EINVAL))) {
                return went;
            }
        }
        // A second name for the same file: this fails when the name is taken, also when that happened just now.
        done(unsafe { libc::linkat(dir, part.as_ptr(), dir, to.as_ptr(), 0) })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::os::unix::fs::symlink;

    /// An empty folder of its own, which goes at the end.
    struct Room(PathBuf);
    impl Room {
        fn new(name: &str) -> Room {
            let p = std::env::temp_dir().join(format!("owl-files-{}-{name}", std::process::id()));
            fs::create_dir_all(p.join("ours")).unwrap();
            Room(p)
        }
        fn folder(&self) -> Folder {
            Folder::at(&self.0.join("ours")).unwrap()
        }
        fn list(&self) -> Vec<String> {
            let mut l: Vec<_> = fs::read_dir(self.0.join("ours")).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
            l.sort();
            l
        }
    }
    impl Drop for Room {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_file_is_written_once_and_replaced_only_when_asked() {
        let r = Room::new("once");
        let f = r.folder();
        let path = f.save("Tea shop 1.png", b"one", false).unwrap();
        assert!(path.ends_with("/ours/Tea shop 1.png"));
        assert!(f.save("Tea shop 1.png", b"two", false).unwrap_err().contains("already"));
        assert_eq!(fs::read(&path).unwrap(), b"one");
        f.save("Tea shop 1.png", b"two", true).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"two");
        assert_eq!(r.list(), ["Tea shop 1.png"], "nothing else is left");
    }

    #[test]
    fn a_name_is_only_a_name() {
        let r = Room::new("names");
        let f = r.folder();
        let long = "x".repeat(197) + ".png";
        for n in ["", ".", "..", "../a.png", "/tmp/a.png", "a/b.png", "a\\b.png", ".a.png", " a.png", "a.png ", "a\n.png", "a\0.png", "a:b.png", "a\u{202e}gnp.exe", "a\u{200b}.png", "a\u{2028}.png", "a\u{feff}.png", "a\u{e0041}.png", &long] {
            assert!(f.save(n, b"x", true).is_err(), "{n:?}");
        }
        for n in ["ü.png", "写真.jpg", "a-b_c (1).png"] {
            f.save(n, b"x", false).unwrap();
        }
        assert_eq!(r.list().len(), 3);
        assert_eq!(fs::read_dir(&r.0).unwrap().count(), 1, "nothing beside the folder");
    }

    #[test]
    fn links_and_folders_are_left_alone() {
        let r = Room::new("links");
        let f = r.folder();
        let out = r.0.join("secret");
        fs::write(&out, b"mine").unwrap();
        symlink(&out, r.0.join("ours/a.png")).unwrap();
        symlink(r.0.join("none"), r.0.join("ours/b.png")).unwrap();
        fs::create_dir(r.0.join("ours/c.png")).unwrap();
        for n in ["a.png", "b.png", "c.png"] {
            assert!(f.save(n, b"x", false).is_err() && f.save(n, b"x", true).is_err(), "{n}");
        }
        assert_eq!(fs::read(&out).unwrap(), b"mine");
        assert!(!r.0.join("none").exists());
        assert_eq!(r.list(), ["a.png", "b.png", "c.png"]);
    }

    #[test]
    fn another_folder_in_its_place_is_not_used() {
        let r = Room::new("moved");
        let f = r.folder();
        let (ours, was) = (r.0.join("ours"), r.0.join("was"));
        fs::rename(&ours, &was).unwrap();
        assert_eq!(f.save("a.png", b"x", false).unwrap_err(), GONE);
        fs::create_dir(&ours).unwrap();
        assert_eq!(f.save("a.png", b"x", false).unwrap_err(), GONE);
        fs::remove_dir(&ours).unwrap();
        symlink(&was, &ours).unwrap();
        assert_eq!(f.save("a.png", b"x", false).unwrap_err(), GONE);
        assert_eq!(fs::read_dir(&was).unwrap().count(), 0);
        assert!(Folder::at(&r.0.join("nothing")).is_err());
        fs::write(r.0.join("file"), b"").unwrap();
        assert!(Folder::at(&r.0.join("file")).is_err());
    }
}
