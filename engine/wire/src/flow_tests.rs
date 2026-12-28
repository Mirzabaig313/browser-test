//! The C functions for a caller with a single thread, as Blood uses them.
use super::*;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::Instant;

fn server(talk: impl Fn(TcpStream) + Send + 'static) -> String {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let at = format!("http://{}/", l.local_addr().unwrap());
    std::thread::spawn(move || while let Ok((mut s, _)) = l.accept() {
        let mut got = Vec::new();
        let mut b = [0];
        while !got.ends_with(b"\r\n\r\n") && s.read(&mut b).is_ok_and(|n| n > 0) { got.push(b[0]) }
        talk(s);
    });
    at
}
fn flow(url: &str, plain: u64) -> u64 {
    // SAFETY: slices of this test, which live until the call is over.
    unsafe { owl_wire_flow(b"GET".as_ptr(), 3, url.as_ptr(), url.len(), std::ptr::null(), 0, std::ptr::null(), 0, false, 0, 100_000_000, plain, 50_000, 5000, 5000) }
}
fn part(n: u64, which: u32) -> Vec<u8> {
    let mut v = vec![0; owl_wire_size(n, which) as usize];
    // SAFETY: memory of this test with exactly this length.
    assert_eq!(unsafe { owl_wire_take(n, which, v.as_mut_ptr(), v.len()) }, v.len() as u64);
    v
}
/// Waits with the bell alone, and gives the status, the body and how it ended.
fn all(n: u64) -> (i32, Vec<u8>, i64) {
    let end = Instant::now() + Duration::from_secs(5);
    let (mut out, mut room) = (vec![], vec![0; 50_000]);
    loop {
        assert!(Instant::now() < end, "the bell did not ring");
        let mut p = libc::pollfd { fd: owl_wire_bell(), events: libc::POLLIN, revents: 0 };
        // Another test may take the ring away, so this does not wait for long.
        // SAFETY: one entry that lives until the call returns.
        unsafe { libc::poll(&mut p, 1, 20) };
        owl_wire_heard();
        loop {
            // SAFETY: memory of this test with exactly this length.
            match unsafe { owl_wire_read(n, room.as_mut_ptr(), room.len()) } {
                0 => break,
                k if k < 0 => return (owl_wire_state(n), out, k),
                k => out.extend_from_slice(&room[..k as usize]),
            }
        }
    }
}

#[test]
fn the_packing_ends_before_the_answer() {
    // The last chunk, which only says that nothing follows, comes later. Until then the request must not be given up.
    let u = server(|mut s| {
        let mut z = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        z.write_all(b"hello").unwrap();
        let z = z.finish().unwrap();
        write!(s, "HTTP/1.1 200 OK\r\nContent-Encoding: gzip\r\nTransfer-Encoding: chunked\r\n\r\n{:x}\r\n", z.len()).unwrap();
        s.write_all(&z).unwrap();
        s.write_all(b"\r\n").unwrap();
        std::thread::sleep(Duration::from_millis(200));
        s.write_all(b"0\r\n\r\n").unwrap();
    });
    let n = flow(&u, 100);
    assert_eq!(all(n), (200, b"hello".to_vec(), -1));
    assert!(!part(n, 1).is_empty());
    owl_wire_end(n);
}

#[test]
fn an_answer_in_pieces() {
    let u = server(|mut s| {
        let mut z = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        z.write_all(&b"0123456789".repeat(100_000)).unwrap();
        let z = z.finish().unwrap();
        write!(s, "HTTP/1.1 200 OK\r\nContent-Encoding: gzip\r\nX-A: b\r\nContent-Length: {}\r\n\r\n", z.len()).unwrap();
        for c in z.chunks(997) { let _ = s.write_all(c); }
    });
    let n = flow(&u, 2_000_000);
    let (status, body, how) = all(n);
    assert_eq!((status, body.len(), how), (200, 1_000_000, -1));
    assert!(body == b"0123456789".repeat(100_000));
    assert!(String::from_utf8(part(n, 0)).unwrap().to_lowercase().contains("x-a: b\n"));
    assert_eq!(owl_wire_size(n, 3), 1);
    // The same again from what was kept.
    let packed = part(n, 1);
    assert!(!packed.is_empty() && packed.len() < 50_000);
    // SAFETY: slices of this test, which live until the call is over.
    let again = unsafe { owl_wire_unpack(b"gzip".as_ptr(), 4, packed.as_ptr(), packed.len(), 2_000_000) };
    let (status, body, how) = all(again);
    assert_eq!((status, body.len(), how), (200, 1_000_000, -1));
    owl_wire_end(again);
    // SAFETY: as above.
    let bad = unsafe { owl_wire_unpack(b"br".as_ptr(), 2, packed.as_ptr(), packed.len(), 2_000_000) };
    assert_eq!(all(bad).2, -2);
    owl_wire_end(bad);
    owl_wire_end(n);
    assert!(owl_wire_state(n) < 0);
    // More than was allowed.
    let n = flow(&u, 500_000);
    let (why, body, how) = all(n);
    assert_eq!((why, how), (fetch::Why::Large as i32, -2));
    assert!(body.len() <= 500_000);
    assert!(!part(n, 2).is_empty());
    owl_wire_end(n);
}

#[test]
fn who_does_not_take_holds_up_the_server() {
    let (tell, sent) = std::sync::mpsc::channel();
    let u = server(move |mut s| {
        s.write_all(b"HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n").unwrap();
        let mut n = 0u64;
        while n < 90_000_000 && s.write_all(&[7; 65_536]).is_ok() { n += 65_536 }
        tell.send(n).unwrap();
    });
    let n = flow(&u, 100_000_000);
    std::thread::sleep(Duration::from_millis(500));
    assert_eq!(owl_wire_state(n), 200);
    assert!(sent.try_recv().is_err());
    owl_wire_end(n);
    assert!(sent.recv_timeout(Duration::from_secs(5)).unwrap() < 20_000_000);
}

#[test]
fn wrong_numbers() {
    let mut b = [0; 8];
    for n in [0, 1 << 40, u64::MAX] {
        // SAFETY: memory of this test with exactly this length.
        assert_eq!(unsafe { owl_wire_read(n, b.as_mut_ptr(), 8) }, -2);
        assert_eq!((owl_wire_next(n), owl_wire_size(n, 4)), (0, 0));
        owl_wire_end(n);
    }
    // SAFETY: as above, and null with a length is what is tested.
    unsafe {
        assert!(!owl_wire_say(1, true, std::ptr::null(), 5));
        assert_eq!(owl_wire_socket(std::ptr::null(), 5, std::ptr::null(), 0, std::ptr::null(), 0, 0), 0);
        assert_eq!(owl_wire_socket(b"ftp://x/".as_ptr(), 8, std::ptr::null(), 0, std::ptr::null(), 0, 0), 0);
    }
}

/// An answer that breaks off after its headers is the end, also when it was asked for twice: nobody waits for the rest of the time.
#[test]
fn an_answer_that_breaks_off() {
    let half = b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nhalf";
    let at = server(move |mut s| s.write_all(half).unwrap());
    let begun = Instant::now();
    let (_, _, end) = all(flow(&at, 1000));
    assert!(end < -1 && begun.elapsed() < Duration::from_secs(1), "{end} {:?}", begun.elapsed());
    // The first connection says nothing until we hang up, which must be soon after the second one began. That one breaks off.
    let (tell, told) = std::sync::mpsc::channel();
    let first = std::sync::Mutex::new(true);
    let at = server(move |mut s| {
        if std::mem::take(&mut *lock(&first)) {
            let tell = tell.clone();
            std::thread::spawn(move || tell.send(s.read(&mut [0; 1]).is_ok_and(|n| n == 0)));
        } else {
            s.write_all(half).unwrap();
        }
    });
    let begun = Instant::now();
    let j = flow(&at, 1000);
    owl_wire_twice(j, 300);
    let (_, _, end) = all(j);
    assert!(end < -1 && begun.elapsed() < Duration::from_secs(2), "{end} {:?}", begun.elapsed());
    assert_eq!(told.recv_timeout(Duration::from_secs(1)), Ok(true));
}

#[test]
fn the_words_beside_the_status() {
    let at = server(|mut s| {
        for piece in ["HTTP/1.1 103 Early Hints\r\nLink: </a>\r\n\r\nHTTP/1.1 404 No", "t here\r\nContent-Length: 2\r\n\r\nok"] {
            s.write_all(piece.as_bytes()).unwrap();
            std::thread::sleep(Duration::from_millis(30));
        }
    });
    let j = flow(&at, 1000);
    assert_eq!(all(j), (404, b"ok".to_vec(), -1));
    assert_eq!(part(j, 4), b"Not here");
}
