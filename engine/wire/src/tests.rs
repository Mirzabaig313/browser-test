//! The interface as Blood uses it. TLS is tested in `checks/wire.py`, with the whole program.

use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use crate::fetch::Why;
use crate::*;

fn begin(url: &str, head: &str, form: Option<&[u8]>, local: bool, first: u64, total: u64) -> u64 {
    let body = form.unwrap_or(&[]);
    // SAFETY: all three are slices that live until the call returns.
    unsafe {
        owl_wire_start(
            url.as_ptr(), url.len(), head.as_ptr(), head.len(), body.as_ptr(), body.len(),
            form.is_some(), !local, 1000, first, total,
        )
    }
}

fn part(job: u64, n: u32) -> String {
    let mut v = vec![0; owl_wire_size(job, n) as usize];
    // SAFETY: a vector of exactly this length.
    let got = unsafe { owl_wire_take(job, n, v.as_mut_ptr(), v.len()) };
    assert_eq!(got as usize, v.len());
    String::from_utf8(v).unwrap()
}

/// Answers every connection with `say` after the request came, then keeps it open. Gives back what was asked.
fn server(say: &'static str) -> (String, mpsc::Receiver<String>) {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let at = format!("http://{}/", l.local_addr().unwrap());
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        for s in l.incoming() {
            let (mut s, tx) = (s.unwrap(), tx.clone());
            thread::spawn(move || {
                let mut room = [0; 4096];
                while let Ok(n) = s.read(&mut room) {
                    // An empty one says that the engine closed the connection.
                    let _ = tx.send(String::from_utf8_lossy(&room[..n]).into_owned());
                    if n == 0 || s.write_all(say.as_bytes()).is_err() {
                        return;
                    }
                }
            });
        }
    });
    (at, rx)
}

// The tests share one agent, and a stop ends its connections. So they are one test.
#[test]
fn the_interface() {
    // An answer.
    let (at, asked) = server("HTTP/1.1 200 OK\r\nX-A: 1\r\nX-A: 2\r\nContent-Length: 5\r\n\r\nhello");
    let j = begin(&at, "User-Agent: t\nX-B: c: d\n", None, true, 2000, 2000);
    assert_eq!(owl_wire_wait(j, 5000), 200);
    assert_eq!(part(j, 0), "x-a: 1\nx-a: 2\ncontent-length: 5\n");
    // Not with a wrong length, not without a place, and only once.
    let mut small = [0u8; 4];
    // SAFETY: the length is that of the array; null is allowed.
    unsafe {
        assert_eq!(owl_wire_take(j, 1, small.as_mut_ptr(), 4), 0);
        assert_eq!(owl_wire_take(j, 1, std::ptr::null_mut(), 5), 0);
    }
    assert_eq!(part(j, 1), "hello");
    // It came from this computer.
    assert_eq!((owl_wire_size(j, 3), owl_wire_size(99_999, 3)), (1, 0));
    assert_eq!((owl_wire_size(j, 1), owl_wire_size(j, 7)), (0, 0));
    owl_wire_end(j);
    // Exactly what was given, and nothing about ureq.
    let ask = asked.recv().unwrap();
    let mut lines: Vec<&str> = ask.trim_end().split("\r\n").collect();
    lines[1..].sort();
    assert_eq!(lines, ["GET / HTTP/1.1", &format!("Host: {}", &at[7..at.len() - 1]), "User-Agent: t", "X-B: c: d"]);

    // Numbers that are over or never were.
    owl_wire_end(j);
    owl_wire_end(99_999);
    assert_eq!(owl_wire_wait(j, 5000), Why::Broken as i32);
    assert_eq!((owl_wire_size(j, 1), owl_wire_size(0, 0)), (0, 0));

    // What cannot be sent.
    for (url, head) in [("no address", ""), (&at[..], "X: a\rY: b\n"), (&at[..], "no colon\n"), (&at[..], "X: a\0\n"), (&at[..], "a b: c\n")] {
        assert_eq!(begin(url, head, None, true, 100, 100), 0, "{url} {head:?}");
    }
    // SAFETY: null is allowed, and refused when it comes with a length.
    assert_eq!(unsafe { owl_wire_start(std::ptr::null(), 5, at.as_ptr(), 0, at.as_ptr(), 0, false, false, 1, 1, 1) }, 0);

    // A form without fields still has a length.
    let j = begin(&at, "", Some(b""), true, 2000, 2000);
    assert_eq!(owl_wire_wait(j, 5000), 200);
    owl_wire_end(j);
    let ask = asked.recv().unwrap();
    assert!(ask.starts_with("POST") && ask.matches("ontent-").count() == 1 && ask.contains("Content-Length: 0\r\n"), "{ask}");

    // Not yet, then given up: the server sees the connection end at once.
    let (at, asked) = server("HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nhel");
    let j = begin(&at, "", None, true, 60_000, 60_000);
    assert!(asked.recv().unwrap().starts_with("GET"));
    assert_eq!(owl_wire_wait(j, 50), 0);
    owl_wire_end(j);
    assert_eq!(asked.recv_timeout(Duration::from_secs(2)).unwrap(), "");

    // The limit for the headers does not count once they are there; the one for everything does.
    let j = begin(&at, "", None, true, 200, 600);
    let begun = Instant::now();
    assert_eq!(owl_wire_wait(j, 60_000), Why::Late as i32);
    let took = begun.elapsed().as_millis();
    assert!((550..1500).contains(&took), "{took}");
    owl_wire_end(j);

    // After a stop there are connections again. A refused address is never dialled.
    let (at, asked) = server("HTTP/1.1 204 No\r\n\r\n");
    let j = begin(&at, "", None, true, 2000, 2000);
    assert_eq!(owl_wire_wait(j, 5000), 204);
    owl_wire_end(j);
    assert!(asked.recv().unwrap().starts_with("GET"));
    let j = begin(&at, "", None, false, 2000, 2000);
    assert_eq!(owl_wire_wait(j, 5000), Why::Local as i32);
    assert!(part(j, 2).contains("local network"));
    owl_wire_end(j);
    // Not on the kept connection of before either.
    thread::sleep(Duration::from_millis(200));
    assert!(asked.try_iter().all(|a| a.is_empty()));

    // A long head of a request goes out whole.
    let j = begin(&at, &format!("Cookie: {}\n", "x".repeat(60_000)), None, true, 2000, 2000);
    assert_eq!(owl_wire_wait(j, 5000), 204);
    owl_wire_end(j);
}

#[test]
fn a_panic_stays_here() {
    assert_eq!(guarded(7, || panic!("meant to be")), 7);
}

#[test]
fn addresses_that_are_not_public() {
    let is = |s: &str| dial::is_local(s.parse().unwrap());
    for a in [
        "0.0.0.0", "0.1.2.3", "10.0.0.1", "100.64.0.1", "100.127.255.255", "127.0.0.1", "127.9.9.9", "169.254.169.254", "172.16.0.1",
        "172.31.255.255", "192.0.0.8", "192.0.2.1", "192.88.99.1", "192.168.1.1", "198.18.0.1", "198.19.255.255", "198.51.100.1",
        "203.0.113.1", "224.0.0.1", "240.0.0.1", "255.255.255.255", "::", "::1", "::7f00:1", "::ffff:127.0.0.1", "::ffff:10.0.0.1",
        "::ffff:0:127.0.0.1", "64:ff9b::7f00:1", "64:ff9b::a00:1", "64:ff9b:1::1", "100::1", "2001::1", "2001:10::1", "2001:20::1",
        "2001:db8::1", "2002:7f00:1::", "2002:808:808::", "3fff::1", "fc00::1", "fd12::1", "fe80::1", "fec0::1", "ff02::1", "5f00::1",
    ] {
        assert!(is(a), "{a}");
    }
    for a in [
        "1.1.1.1", "8.8.8.8", "100.63.255.255", "100.128.0.1", "169.253.1.1", "172.15.0.1", "172.32.0.1", "192.0.1.1", "192.167.1.1",
        "198.17.0.1", "198.20.0.1", "223.255.255.255", "::ffff:8.8.8.8", "64:ff9b::808:808", "2001:200::1", "2001:4860:4860::8888",
        "2606:4700::1111", "2a00:1450::1", "3ffe::1",
    ] {
        assert!(!is(a), "{a}");
    }
}
