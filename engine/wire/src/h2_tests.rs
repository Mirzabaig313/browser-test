//! HTTP/2 against servers that are slow, broken or hostile. The frames are written by hand.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use crate::dial::Line;
use crate::fetch::{Body, Job, Wanted, Why, for_link};
use crate::h2::Link;

const DATA: u8 = 0;
const HEADERS: u8 = 1;
const RESET: u8 = 3;
const SETTINGS: u8 = 4;
const PING: u8 = 6;
const AWAY: u8 = 7;
const MORE: u8 = 9;
/// `:status: 200` in HPACK.
const OK: &[u8] = &[0x88];

fn frame(kind: u8, flags: u8, stream: u32, body: &[u8]) -> Vec<u8> {
    let mut f = (body.len() as u32).to_be_bytes()[1..].to_vec();
    f.extend([kind, flags]);
    f.extend(stream.to_be_bytes());
    f.extend(body);
    f
}

/// Gives back the next frame that is no bookkeeping.
fn hear(s: &mut TcpStream) -> Option<(u8, u8, u32, Vec<u8>)> {
    loop {
        let mut head = [0; 9];
        s.read_exact(&mut head).ok()?;
        let mut body = vec![0; u32::from_be_bytes([0, head[0], head[1], head[2]]) as usize];
        s.read_exact(&mut body).ok()?;
        if head[3] == SETTINGS && head[4] == 0 {
            s.write_all(&frame(SETTINGS, 1, 0, &[])).ok()?;
        }
        if [DATA, HEADERS, RESET, PING].contains(&head[3]) {
            return Some((head[3], head[4], u32::from_be_bytes([head[5], head[6], head[7], head[8]]), body));
        }
    }
}

/// A connection to a server that greets and then does what the test wants.
fn link(talk: impl FnOnce(TcpStream) + Send + 'static) -> Arc<Link> {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let s = TcpStream::connect(l.local_addr().unwrap()).unwrap();
    let (mut c, _) = l.accept().unwrap();
    thread::spawn(move || {
        let mut hello = [0; 24];
        c.read_exact(&mut hello).unwrap();
        assert_eq!(&hello[..14], b"PRI * HTTP/2.0");
        c.write_all(&frame(SETTINGS, 0, 0, &[])).unwrap();
        talk(c);
    });
    Link::start(Line::Plain(s), true).unwrap()
}

fn ask(l: &Link, path: &str, form: Option<&[u8]>, max: u64, ms: u64) -> Arc<Job> {
    let url = format!("https://test.example{path}");
    let t = Duration::from_millis(ms);
    let method = if form.is_some() { "POST" } else { "GET" };
    let o = for_link(Wanted { url: url.as_bytes(), method, head: b"X-Is: here\nConnection: close\n", body: form, side: crate::dial::Side::Any, max_body: max, first: t, total: t });
    let job = o.job.clone();
    assert!(l.give(o).is_ok());
    job
}

fn text(j: &Arc<Job>) -> String {
    let mut out = String::new();
    Body::of(j.clone()).read_to_string(&mut out).unwrap();
    out
}

/// What comes of one request when the server does this.
fn after(ms: u64, talk: impl FnOnce(TcpStream) + Send + 'static) -> (i32, Duration) {
    let l = link(talk);
    let begun = Instant::now();
    let j = ask(&l, "/", None, 100_000, ms);
    let code = j.wait(Duration::from_secs(20));
    (code, begun.elapsed())
}

#[test]
fn many_at_once_and_a_form() {
    let l = link(|mut s| {
        let mut all = Vec::new();
        while all.len() < 40 {
            if let Some((HEADERS, flags, id, _)) = hear(&mut s) {
                assert_eq!(flags & 5, 5);
                all.push(id);
            }
        }
        // The last one first, and in pieces that are mixed.
        for id in all.iter().rev() {
            s.write_all(&frame(HEADERS, 4, *id, OK)).unwrap();
        }
        for part in ["a", "b"] {
            for id in &all {
                s.write_all(&frame(DATA, u8::from(part == "b"), *id, format!("{part}{id}").as_bytes())).unwrap();
            }
        }
        let mut form = Vec::new();
        while let Some((kind, flags, id, body)) = hear(&mut s) {
            if kind == DATA {
                form.extend(body);
                if flags & 1 == 1 {
                    s.write_all(&frame(HEADERS, 4, id, OK)).unwrap();
                    s.write_all(&frame(DATA, 1, id, form.len().to_string().as_bytes())).unwrap();
                }
            }
        }
    });
    let jobs: Vec<_> = (0..40).map(|_| ask(&l, "/", None, 1000, 5000)).collect();
    for j in &jobs {
        assert_eq!(j.head().unwrap().0, 200);
        let t = text(j);
        assert!(t.starts_with('a') && t.contains('b'), "{t}");
    }
    assert!(l.is_open());
    // More than the first window of the server lets through, so it waits for more room: here for ever, and the time ends it.
    let j = ask(&l, "/", Some(&[b'x'; 60_000]), 1000, 5000);
    assert_eq!((j.wait(Duration::from_secs(9)), String::from_utf8(j.take(1)).unwrap()), (200, "60000".into()));
    let j = ask(&l, "/", Some(&[b'x'; 90_000]), 1000, 500);
    assert_eq!(j.wait(Duration::from_secs(9)), Why::Late as i32);
}

#[test]
fn silence_and_half_answers() {
    // Nothing, only headers, half a body, and a drop now and then: each ends in time.
    let (c, t) = after(400, |mut s| while hear(&mut s).is_some() {});
    assert!(c == Why::Late as i32 && t < Duration::from_secs(2), "{c} {t:?}");
    let (c, t) = after(600, |mut s| {
        hear(&mut s);
        s.write_all(&frame(HEADERS, 4, 1, OK)).unwrap();
        while s.write_all(&frame(DATA, 0, 1, b"x")).is_ok() {
            thread::sleep(Duration::from_millis(50));
        }
    });
    assert!(c == Why::Late as i32 && t < Duration::from_secs(2), "{c} {t:?}");
    // As if all bytes were lost: long before the time is up, it is given back to be asked for on a new connection.
    let (c, t) = after(10_000, |mut s| while hear(&mut s).is_some() {});
    assert!(c == Why::Closed as i32 && t < Duration::from_secs(5), "{c} {t:?}");
    // Some other word comes after our ping, but never its answer, and then nothing any more: that is no life either.
    let (c, t) = after(12_000, |mut s| {
        while let Some((kind, ..)) = hear(&mut s) {
            if kind == PING {
                s.write_all(&frame(8, 0, 0, &[0, 0, 0, 1])).unwrap();
            }
        }
    });
    assert!(c == Why::Closed as i32 && t < Duration::from_secs(8), "{c} {t:?}");
    // One that only thinks for long answers the pings, and keeps its connection.
    let (c, t) = after(10_000, |mut s| {
        let begun = std::time::Instant::now();
        while let Some((kind, flags, _, body)) = hear(&mut s) {
            if kind == 6 && flags & 1 == 0 {
                s.write_all(&frame(6, 1, 0, &body)).unwrap();
            }
            if begun.elapsed() > Duration::from_secs(4) {
                s.write_all(&frame(HEADERS, 5, 1, OK)).unwrap();
            }
        }
    });
    assert!(c == 200 && t > Duration::from_secs(4), "{c} {t:?}");
    let (c, _) = after(5000, |mut s| {
        hear(&mut s);
        s.write_all(&frame(HEADERS, 4, 1, OK)).unwrap();
        s.write_all(&frame(DATA, 0, 1, b"half")).unwrap();
    });
    assert_eq!(c, Why::Closed as i32);
}

#[test]
fn what_is_no_http2() {
    let cases: Vec<(&str, Vec<u8>)> = vec![
        ("an answer of HTTP/1.1", b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nhi".to_vec()),
        ("a frame longer than allowed", frame(DATA, 0, 1, &vec![0; 40_000])),
        ("a frame for no request", frame(DATA, 1, 77, b"x")),
        ("headers that are no HPACK", frame(HEADERS, 5, 1, &[0xff; 40])),
        ("an entry of the table that is not there", frame(HEADERS, 5, 1, &[0xfe])),
        ("no status", frame(HEADERS, 5, 1, &[0x40, 1, b'a', 1, b'b'])),
        ("data before headers", frame(DATA, 1, 1, b"x")),
        ("settings of a wrong length", frame(SETTINGS, 0, 0, &[1, 2, 3])),
        ("a pushed page", frame(5, 4, 1, &[0, 0, 0, 2, 0x82])),
        ("padding longer than the frame", frame(DATA, 8, 1, &[200, 1])),
    ];
    for (name, bytes) in cases {
        let (c, t) = after(3000, move |mut s| {
            hear(&mut s);
            let _ = s.write_all(&bytes);
            while hear(&mut s).is_some() {}
        });
        assert!([Why::Garbled as i32, Why::Closed as i32].contains(&c) && t < Duration::from_secs(1), "{name}: {c} {t:?}");
    }
    // A length that is not that of the body.
    for (len, body) in [(b'9', "abc"), (b'1', "abc")] {
        let (c, _) = after(3000, move |mut s| {
            hear(&mut s);
            // `content-length` is entry 28 of the fixed table.
            s.write_all(&frame(HEADERS, 4, 1, &[0x88, 0x0f, 13, 1, len])).unwrap();
            let _ = s.write_all(&frame(DATA, 1, 1, body.as_bytes()));
            while hear(&mut s).is_some() {}
        });
        assert_eq!(c, Why::Garbled as i32, "length {len}");
    }
}

#[test]
fn floods() {
    // Pings, settings, empty frames, headers without an end: the connection ends before the time of the request.
    let flood = |one: Vec<u8>| {
        after(15_000, move |mut s| {
            hear(&mut s);
            let mut r = s.try_clone().unwrap();
            thread::spawn(move || std::io::copy(&mut r, &mut std::io::sink()));
            let many = one.repeat(1000);
            while s.write_all(&many).is_ok() {}
        })
    };
    for (name, one) in [("ping", frame(PING, 0, 0, &[7; 8])), ("settings", frame(SETTINGS, 0, 0, &[0, 3, 0, 0, 0, 100])), ("unknown", frame(200, 0, 0, &[1; 100])), ("window", frame(8, 0, 0, &[0, 0, 0, 1]))] {
        let (c, t) = flood(one);
        assert!((c == Why::Garbled as i32 || c == Why::Closed as i32) && t < Duration::from_secs(10), "{name}: {c} {t:?}");
    }
    let (c, t) = after(15_000, |mut s| {
        hear(&mut s);
        s.write_all(&frame(HEADERS, 0, 1, OK)).unwrap();
        while s.write_all(&frame(MORE, 0, 1, &[0x40, 1, b'a', 1, b'b'].repeat(1000))).is_ok() {}
    });
    assert!(c < 0 && t < Duration::from_secs(5), "headers without an end: {c} {t:?}");
    let (c, t) = after(15_000, |mut s| {
        hear(&mut s);
        s.write_all(&frame(HEADERS, 4, 1, OK)).unwrap();
        let mut r = s.try_clone().unwrap();
        thread::spawn(move || std::io::copy(&mut r, &mut std::io::sink()));
        while s.write_all(&frame(DATA, 0, 1, &[]).repeat(1000)).is_ok() {}
    });
    assert!(c < 0 && t < Duration::from_secs(10), "empty data: {c} {t:?}");
}

/// A short text that becomes 100 MB of headers when it is unpacked: each byte names an entry of 4000 bytes.
#[test]
fn a_bomb_of_headers() {
    let (c, t) = after(5000, |mut s| {
        hear(&mut s);
        let mut b = OK.to_vec();
        b.extend([0x40, 1, b'a', 0x7f, 0x80 + 33, 30]);
        b.extend([b'v'; 4000]);
        b.extend([0xbe; 12_000]);
        let _ = s.write_all(&frame(HEADERS, 5, 1, &b[..16_384.min(b.len())]));
        while hear(&mut s).is_some() {}
    });
    assert!(c < 0 && t < Duration::from_secs(2), "{c} {t:?}");
}

#[test]
fn too_much_and_given_up() {
    let l = link(|mut s| {
        let mut ids = Vec::new();
        while let Some((kind, _, id, body)) = hear(&mut s) {
            match kind {
                HEADERS if ids.is_empty() => {
                    ids.push(id);
                    s.write_all(&frame(HEADERS, 4, id, OK)).unwrap();
                    for _ in 0..8 {
                        s.write_all(&frame(DATA, 0, id, &[b'x'; 16_000])).unwrap();
                    }
                }
                HEADERS if ids.len() == 1 => ids.push(id),
                HEADERS => {
                    s.write_all(&frame(HEADERS, 4, id, OK)).unwrap();
                    s.write_all(&frame(DATA, 1, id, b"still here")).unwrap();
                }
                // The server is told at once: CANCEL.
                RESET => assert_eq!(body, [0, 0, 0, 8]),
                _ => {}
            }
        }
    });
    let j = ask(&l, "/", None, 100_000, 5000);
    assert_eq!(j.wait(Duration::from_secs(9)), Why::Large as i32);
    let j = ask(&l, "/", None, 1000, 5000);
    thread::sleep(Duration::from_millis(50));
    assert_eq!(j.wait(Duration::ZERO), 0);
    j.stop();
    assert_eq!(j.wait(Duration::ZERO), Why::Late as i32);
    // The others on the same connection do not notice.
    let j = ask(&l, "/", None, 1000, 5000);
    assert_eq!((j.wait(Duration::from_secs(9)), text(&j)), (200, "still here".into()));
}

#[test]
fn a_goodbye() {
    // The server ends the connection and names what it has not touched. There is no other way here, so that shows as `Closed`.
    let l = link(|mut s| {
        hear(&mut s);
        s.write_all(&frame(HEADERS, 4, 1, OK)).unwrap();
        s.write_all(&frame(DATA, 0, 1, b"first ")).unwrap();
        s.write_all(&frame(AWAY, 0, 0, &[0, 0, 0, 1, 0, 0, 0, 0])).unwrap();
        thread::sleep(Duration::from_millis(100));
        s.write_all(&frame(DATA, 1, 1, b"and last")).unwrap();
        while hear(&mut s).is_some() {}
    });
    let j = ask(&l, "/", None, 1000, 5000);
    assert_eq!((j.wait(Duration::from_secs(9)), text(&j)), (200, "first and last".into()));
    thread::sleep(Duration::from_millis(100));
    assert!(!l.is_open());
}
