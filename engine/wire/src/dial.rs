//! Where a connection may go, how it is opened, and TLS on it.

use std::collections::HashMap;
use std::io::{self, Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::mpsc::{RecvTimeoutError, channel};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{CertificateError, ClientConfig, ClientConnection, DigitallySignedStruct, SignatureScheme};

use crate::fetch::{Failure, Why};
use crate::lock;

/// Where a name may lead. A name can lead to a stranger now and to this computer a moment later, so whoever has something for one side says
/// so, and is refused before anything is sent when the name leads to the other one.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Side {
    Any,
    /// Only the internet.
    Far,
    /// Only this computer and the local network.
    Near,
}

impl Side {
    pub fn without_local(refuse: bool) -> Side {
        if refuse { Side::Far } else { Side::Any }
    }

    /// The number of a caller. One that is unknown gets the side that can do the least harm.
    pub fn of(n: u32) -> Side {
        match n {
            0 => Side::Any,
            2 => Side::Near,
            _ => Side::Far,
        }
    }

    pub fn takes(self, local: bool) -> bool {
        self == Side::Any || (self == Side::Near) == local
    }
}

/// The addresses of a name that may be dialled, and whether they are of this computer or the local network.
///
/// This may block for longer than the request has. Then the caller has given up on this thread already.
pub fn look_up(host: &str, port: u16, side: Side) -> Result<(Vec<SocketAddr>, bool), Failure> {
    #[cfg(feature = "for-tests")]
    let named = named_for_tests(host);
    #[cfg(not(feature = "for-tests"))]
    let named: Option<String> = None;
    let host = bare(named.as_deref().unwrap_or(host));
    let mut found: Vec<SocketAddr> = (host, port).to_socket_addrs().map_err(|_| Failure::of(Why::Name, "no such name"))?.collect();
    // macOS also gives the address by which others reach this computer. The firewall may drop what comes there, and then a program that does not
    // run costs the whole time instead of a refusal at once.
    if host == "localhost" || host.ends_with(".localhost") {
        found.retain(|a| a.ip().is_loopback());
    }
    if found.is_empty() {
        return Err(Failure::of(Why::Name, "no such name"));
    }
    let nets = near();
    choose(found, side, |a| is_refused(a, nets.as_deref()))
}

/// A name with both a public and a local address belongs to the internet: only its public addresses are used. Otherwise
/// its pages would count as local ones, and might lead to this computer.
pub fn choose(found: Vec<SocketAddr>, side: Side, is_local: impl Fn(SocketAddr) -> bool) -> Result<(Vec<SocketAddr>, bool), Failure> {
    let (local, public): (Vec<_>, Vec<_>) = found.into_iter().partition(|a| is_local(*a));
    let (mut out, local) = if public.is_empty() { (local, true) } else { (public, false) };
    if !side.takes(local) {
        return Err(if local { Failure::of(Why::Local, "an address of this computer or the local network") } else { Failure::of(Why::Far, "no address of this computer or the local network") });
    }
    out.truncate(16);
    Ok((out, local))
}

/// Names for tests that no server for names knows: `OWL_WIRE_TEST_HOSTS=web-platform.test=127.0.0.1,...`, also for what is below them.
/// `name=@FILE`: the address is in a file, so that it can change.
#[cfg(feature = "for-tests")]
fn named_for_tests(host: &str) -> Option<String> {
    let all = std::env::var("OWL_WIRE_TEST_HOSTS").ok()?;
    let is = |name: &str| host == name || host.strip_suffix(name).is_some_and(|h| h.ends_with('.'));
    all.split(',').filter_map(|p| p.split_once('=')).find(|(name, _)| is(name)).and_then(|(_, to)| match to.strip_prefix('@') {
        Some(file) => std::fs::read_to_string(file).ok(),
        None => Some(to.into()),
    })
}

/// A host without the brackets that an IPv6 address has in a web address.
pub fn bare(host: &str) -> &str {
    host.strip_prefix('[').and_then(|h| h.strip_suffix(']')).unwrap_or(host)
}

fn is_refused(a: SocketAddr, nets: Option<&[Net]>) -> bool {
    // A redirect from a public server to a local one can only be tested when a local one counts as public.
    #[cfg(feature = "for-tests")]
    if std::env::var("OWL_WIRE_TEST_PUBLIC").is_ok_and(|p| p.split(',').any(|p| p == a.to_string())) {
        return false;
    }
    // When the system does not say which networks it is in, nothing can be told to be far away.
    is_local(a.ip()) || nets.is_none_or(|n| n.iter().any(|n| n.has(a.ip())))
}

/// Is this an address that is not in the public internet?
pub fn is_local(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(a) => is_local4(a),
        IpAddr::V6(a) => is_local6(a),
    }
}

fn is_local4(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    match a {
        // This network, private, this computer.
        0 | 10 | 127 => true,
        // Shared by the customers of a provider, also used by VPNs.
        100 => (64..128).contains(&b),
        // Given without a server; also where clouds keep their secrets.
        169 => b == 254,
        172 => (16..32).contains(&b),
        // Private, for protocols, for examples, and an old way to IPv6.
        192 => b == 168 || (b == 0 && (c == 0 || c == 2)) || (b == 88 && c == 99),
        // For measurements and examples.
        198 => b == 18 || b == 19 || (b == 51 && c == 100),
        203 => b == 0 && c == 113,
        // To many at once, reserved, to all.
        224.. => true,
        _ => false,
    }
}

fn is_local6(ip: Ipv6Addr) -> bool {
    let s = ip.segments();
    let last4 = Ipv4Addr::from((u32::from(s[6]) << 16) | u32::from(s[7]));
    // An IPv4 address written as IPv6, and one behind a translator for networks without IPv4.
    if s[..6] == [0, 0, 0, 0, 0, 0xffff] || s[..6] == [0x64, 0xff9b, 0, 0, 0, 0] {
        return is_local4(last4);
    }
    // Only 2000::/3 is public. Of that, not: for protocols and tunnels (2001::/23), examples (2001:db8::/32 and
    // 3fff::/20), and 6to4 (2002::/16), which hides an IPv4 address.
    s[0] & 0xe000 != 0x2000
        || (s[0] == 0x2001 && (s[1] < 0x200 || s[1] == 0xdb8))
        || s[0] == 0x2002
        || (s[0] == 0x3fff && s[1] < 0x1000)
}

/// An address of this computer and how many of its bits all in its network share.
#[derive(Clone, Copy, Debug)]
pub struct Net {
    pub own: IpAddr,
    pub bits: u32,
}

impl Net {
    /// Neighbours in a network with public addresses are near, too.
    pub fn has(&self, ip: IpAddr) -> bool {
        match (self.own, ip.to_canonical()) {
            (IpAddr::V4(own), IpAddr::V4(ip)) => {
                // A mask of nothing would make the whole internet a neighbour. Then only the address itself counts.
                let bits = if self.bits == 0 { 32 } else { self.bits.min(32) };
                (u32::from(own) ^ u32::from(ip)).checked_shr(32 - bits).unwrap_or(0) == 0
            }
            (IpAddr::V6(own), IpAddr::V6(ip)) => {
                // A network has 64 bits, also where an interface says that it is alone in it.
                let bits = if self.bits == 0 { 64 } else { self.bits.min(64) };
                (u128::from(own) ^ u128::from(ip)).checked_shr(128 - bits).unwrap_or(0) == 0
            }
            _ => false,
        }
    }
}

/// The networks that this computer is in. `None` when the system does not say.
fn near() -> Option<Vec<Net>> {
    let mut first = std::ptr::null_mut();
    // SAFETY: the system writes the start of a list there, or fails.
    if unsafe { libc::getifaddrs(&mut first) } != 0 {
        return None;
    }
    let mut out = Vec::new();
    let mut at = first;
    while !at.is_null() {
        // SAFETY: `at` comes from the list, which stays until `freeifaddrs`, and is not null.
        let one = unsafe { &*at };
        // SAFETY: both are null or addresses of the system, which are as long as their family says.
        if let (Some(own), mask) = unsafe { (address(one.ifa_addr), bits(one.ifa_netmask, one.ifa_addr)) } {
            out.push(Net { own, bits: mask });
        }
        at = one.ifa_next;
    }
    // SAFETY: the list from above, and nothing points into it any more.
    unsafe { libc::freeifaddrs(first) };
    Some(out)
}

/// # Safety
/// `a` must be null or point to an address of the system.
unsafe fn address(a: *const libc::sockaddr) -> Option<IpAddr> {
    if a.is_null() {
        return None;
    }
    // SAFETY: not null; the family says which of the two forms it has. Read without a rule for where it lies.
    unsafe {
        match i32::from((*a).sa_family) {
            libc::AF_INET => Some(Ipv4Addr::from(u32::from_be(a.cast::<libc::sockaddr_in>().read_unaligned().sin_addr.s_addr)).into()),
            libc::AF_INET6 => Some(Ipv6Addr::from(a.cast::<libc::sockaddr_in6>().read_unaligned().sin6_addr.s6_addr).into()),
            _ => None,
        }
    }
}

/// Bits that a mask keeps. macOS may leave out the family of a mask and the zeros at its end, so the family is that of the address.
///
/// # Safety
/// Both must be null or point to addresses of the system, the first with its length at its beginning.
unsafe fn bits(mask: *const libc::sockaddr, of: *const libc::sockaddr) -> u32 {
    if mask.is_null() || of.is_null() {
        return 0;
    }
    // SAFETY: not null. No more is read than the mask says that it has.
    unsafe {
        let (from, most) = match i32::from((*of).sa_family) {
            libc::AF_INET => (4, 4),
            libc::AF_INET6 => (8, 16),
            _ => return 0,
        };
        #[cfg(target_vendor = "apple")]
        let len = usize::from((*mask).sa_len);
        #[cfg(not(target_vendor = "apple"))]
        let len = from + most;
        let bytes = mask.cast::<u8>();
        (from..len.min(from + most)).map(|i| bytes.add(i).read().count_ones()).sum()
    }
}

/// How long one address may keep the next one waiting. IPv6 is often set up and yet leads nowhere.
const STAGGER: Duration = Duration::from_millis(250);

/// Opens a connection to the first address that answers.
pub fn dial(all: &[SocketAddr], until: Instant) -> Result<TcpStream, Failure> {
    let late = || Failure::of(Why::Late, "no answer in time");
    let left = |until: Instant| until.checked_duration_since(Instant::now()).filter(|d| !d.is_zero());
    let ready = |s: TcpStream| {
        let _ = s.set_nodelay(true);
        s
    };
    // First one of the kind that the system prefers, then one of the other.
    let (six, four): (Vec<SocketAddr>, Vec<SocketAddr>) = all.iter().copied().partition(|a| a.is_ipv6());
    let (one, other) = if all.first().is_some_and(|a| a.is_ipv6()) { (six, four) } else { (four, six) };
    let mut order = Vec::new();
    for i in 0..one.len().max(other.len()) {
        order.extend(one.get(i));
        order.extend(other.get(i));
    }
    if let [only] = order[..] {
        return TcpStream::connect_timeout(&only, left(until).ok_or_else(late)?).map(ready).map_err(|e| Failure::from_io(&e));
    }
    let (tell, news) = channel();
    let (mut next, mut open) = (order.into_iter(), 0);
    let mut last = Failure::of(Why::Dead, "nobody answers there");
    loop {
        if let Some(a) = next.next() {
            let (tell, time) = (tell.clone(), left(until).ok_or_else(late)?);
            let run = move || drop(tell.send(TcpStream::connect_timeout(&a, time)));
            std::thread::Builder::new().name("owl-dial".into()).stack_size(64 << 10).spawn(run).map_err(|e| Failure::of(Why::Broken, &e.to_string()))?;
            open += 1;
        } else if open == 0 {
            return Err(last);
        }
        let wait = left(until).ok_or_else(late)?;
        match news.recv_timeout(if next.len() > 0 { wait.min(STAGGER) } else { wait }) {
            Ok(Ok(s)) => return Ok(ready(s)),
            Ok(Err(e)) => {
                last = Failure::from_io(&e);
                open -= 1;
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return Err(last),
        }
    }
}

/// A connection, with TLS or without.
pub enum Line {
    Plain(TcpStream),
    Safe(Box<ClientConnection>, TcpStream),
}

impl Line {
    pub fn socket(&self) -> &TcpStream {
        match self {
            Line::Plain(s) | Line::Safe(_, s) => s,
        }
    }

    pub fn is_tls(&self) -> bool {
        matches!(self, Line::Safe(..))
    }

    /// Reads what is there, for a socket that does not block. 0 is the end.
    pub fn pull(&mut self, to: &mut [u8]) -> io::Result<usize> {
        loop {
            let got = match self {
                Line::Plain(s) => s.read(to),
                Line::Safe(tls, s) => match tls.reader().read(to) {
                    Err(e) if e.kind() == io::ErrorKind::WouldBlock => match tls.read_tls(s) {
                        Ok(_) => {
                            tls.process_new_packets().map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
                            // At the end of the connection, `reader` says so.
                            continue;
                        }
                        Err(e) => Err(e),
                    },
                    other => other,
                },
            };
            match got {
                Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
                other => return other,
            }
        }
    }

    /// Writes as much as there is room for, for a socket that does not block.
    pub fn push(&mut self, from: &[u8]) -> io::Result<usize> {
        // What TLS has ready goes first, so it never keeps more than one piece back.
        self.drain()?;
        let n = match self {
            Line::Plain(s) => s.write(from)?,
            Line::Safe(tls, _) => tls.writer().write(from)?,
        };
        match self.drain() {
            Err(e) if e.kind() != io::ErrorKind::WouldBlock => Err(e),
            _ => Ok(n),
        }
    }

    /// Sends what TLS has ready. `WouldBlock` when the socket is full.
    pub fn drain(&mut self) -> io::Result<()> {
        if let Line::Safe(tls, s) = self {
            while tls.wants_write() {
                match tls.write_tls(s) {
                    Ok(0) => return Err(io::ErrorKind::WriteZero.into()),
                    Ok(_) => {}
                    Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
                    Err(e) => return Err(e),
                }
            }
        }
        Ok(())
    }

    /// Is a connection that nobody uses still good? Bytes that nobody asked for are no good sign.
    pub fn is_open(&mut self) -> bool {
        let _ = self.socket().set_nonblocking(true);
        let quiet = |e: &io::Error| e.kind() == io::ErrorKind::WouldBlock;
        let good = match self {
            Line::Plain(s) => s.peek(&mut [0]).is_err_and(|e| quiet(&e)),
            Line::Safe(tls, s) => loop {
                // Servers send tickets for the next connection when they like.
                match tls.read_tls(s) {
                    Ok(0) => break false,
                    Ok(_) => {}
                    Err(e) => break quiet(&e),
                }
                if !tls.process_new_packets().is_ok_and(|s| s.plaintext_bytes_to_read() == 0 && !s.peer_has_closed()) {
                    break false;
                }
            },
        };
        self.socket().set_nonblocking(false).is_ok() && good
    }
}

/// Reads and writes with a limit that nobody can stretch by sending a byte now and then.
struct Timed<'a>(&'a TcpStream, Instant);

impl Timed<'_> {
    fn left(&self) -> io::Result<Option<Duration>> {
        let left = self.1.saturating_duration_since(Instant::now());
        if left.is_zero() { Err(io::ErrorKind::TimedOut.into()) } else { Ok(Some(left)) }
    }
}
impl Read for Timed<'_> {
    fn read(&mut self, to: &mut [u8]) -> io::Result<usize> {
        self.0.set_read_timeout(self.left()?)?;
        let mut s = self.0;
        s.read(to)
    }
}
impl Write for Timed<'_> {
    fn write(&mut self, from: &[u8]) -> io::Result<usize> {
        self.0.set_write_timeout(self.left()?)?;
        let mut s = self.0;
        s.write(from)
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

/// Puts TLS on a connection. `two`: HTTP/2 is offered. The second value says that the server took it.
pub fn secure(socket: TcpStream, host: &str, user: u32, two: bool, until: Instant) -> Result<(Line, bool), Failure> {
    let bad = |e: &dyn std::fmt::Display| Failure::of(Why::Tls, &e.to_string());
    let name = ServerName::try_from(bare(host)).map_err(|e| bad(&e))?.to_owned();
    let alpn: Vec<Vec<u8>> = if two { vec![b"h2".into(), b"http/1.1".into()] } else { vec![b"http/1.1".into()] };
    let mut tls = ClientConnection::new_with_alpn(tls_config(user).map_err(|e| tls_error(&e))?, name, alpn).map_err(|e| tls_error(&e))?;
    while tls.is_handshaking() {
        tls.complete_io(&mut Timed(&socket, until)).map_err(|e| handshake_error(&e))?;
    }
    let took = tls.alpn_protocol() == Some(b"h2");
    for r in [socket.set_read_timeout(None), socket.set_write_timeout(None)] {
        r.map_err(|e| Failure::from_io(&e))?;
    }
    Ok((Line::Safe(Box::new(tls), socket), took))
}

fn tls_error(e: &rustls::Error) -> Failure {
    match e {
        // What the system says, without the names of types around it.
        rustls::Error::InvalidCertificate(CertificateError::Other(o)) => Failure::of(Why::Certificate, &unnamed(&o.0.to_string())),
        rustls::Error::InvalidCertificate(_) | rustls::Error::NoCertificatesPresented => Failure::of(Why::Certificate, &e.to_string()),
        // Linux: a small container often has none.
        rustls::Error::General(t) if t.starts_with("No CA certificates") => {
            Failure::of(Why::Certificate, "this computer has no root certificates, so no website can be checked. Install the package ca-certificates, or name a file with SSL_CERT_FILE")
        }
        _ => Failure::of(Why::Tls, &e.to_string()),
    }
}

/// The system puts the name in the certificate between quotes, and a stranger wrote that name. It is left out.
fn unnamed(text: &str) -> String {
    let quote = |c: char| "\"“”„‟«»‘’‚‹›「」".contains(c);
    match (text.find(quote), text.rfind(quote)) {
        (Some(a), Some(b)) if a < b => {
            let after = text[b..].trim_start_matches(quote);
            format!("{} {}", text[..a].trim(), after.trim()).trim().into()
        }
        _ => text.into(),
    }
}

fn handshake_error(e: &io::Error) -> Failure {
    if let Some(t) = e.get_ref().and_then(|x| x.downcast_ref::<rustls::Error>()) {
        return tls_error(t);
    }
    match e.kind() {
        io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock => Failure::of(Why::Late, "no answer in time"),
        // Old servers just hang up when they are asked for a TLS that they do not know.
        _ => Failure::of(Why::Tls, &e.to_string()),
    }
}

/// The rules for a user, with the tickets by which a server greets them faster the next time. A server can tell by a ticket who comes back, so
/// no two users share them.
fn tls_config(user: u32) -> Result<Arc<ClientConfig>, rustls::Error> {
    static KEPT: Mutex<Vec<(u32, Arc<ClientConfig>)>> = Mutex::new(Vec::new());
    let base = tls_rules()?;
    let mut all = crate::lock(&KEPT);
    if let Some((_, c)) = all.iter().find(|x| x.0 == user) {
        return Ok(c.clone());
    }
    if all.len() >= USERS {
        all.remove(0);
    }
    let mut own = (*base).clone();
    own.resumption = rustls::client::Resumption::in_memory_sessions(TICKETS);
    let own = Arc::new(own);
    all.push((user, own.clone()));
    Ok(own)
}

/// Users whose tickets are kept, and websites with tickets for each.
const USERS: usize = 32;
const TICKETS: usize = 256;

/// TLS 1.2 and 1.3, with certificates checked by the rules of the system. There is no way to turn that off.
fn tls_rules() -> Result<Arc<ClientConfig>, rustls::Error> {
    static KEPT: OnceLock<Arc<ClientConfig>> = OnceLock::new();
    if let Some(c) = KEPT.get() {
        return Ok(c.clone());
    }
    let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
    #[cfg(not(feature = "for-tests"))]
    let system = rustls_platform_verifier::Verifier::new(provider.clone())?;
    #[cfg(feature = "for-tests")]
    let system = rustls_platform_verifier::Verifier::new_with_extra_roots(test_root(), provider.clone())?;
    let made = ClientConfig::builder_with_provider(provider)
        .with_protocol_versions(&[&rustls::version::TLS13, &rustls::version::TLS12])?
        // rustls calls every verifier but its own dangerous. This one asks the system.
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(Once { system, good: Mutex::default() }))
        .with_no_client_auth();
    Ok(KEPT.get_or_init(|| Arc::new(made)).clone())
}

/// How long the word of the system about a certificate is good, and how many are remembered.
const GOOD: Duration = Duration::from_secs(600);
const MOST_GOOD: usize = 200;

/// Asks the system once for each website and certificate, not for each connection. Only a yes is remembered, for exactly the same
/// bytes: name, certificate, those above it, and what the server says about revocation.
#[derive(Debug)]
struct Once {
    system: rustls_platform_verifier::Verifier,
    good: Mutex<HashMap<[u8; 32], Instant>>,
}

impl Once {
    fn mark(end: &CertificateDer, above: &[CertificateDer], name: &ServerName, ocsp: &[u8]) -> [u8; 32] {
        use aws_lc_rs::digest::{Context, SHA256};
        let mut c = Context::new(&SHA256);
        let name = name.to_str();
        for part in [name.as_bytes(), ocsp, end.as_ref()].into_iter().chain(above.iter().map(AsRef::as_ref)) {
            // With its length, so that no part can pass for a piece of another.
            c.update(&(part.len() as u64).to_le_bytes());
            c.update(part);
        }
        let mut out = [0; 32];
        out.copy_from_slice(c.finish().as_ref());
        out
    }
}

impl ServerCertVerifier for Once {
    fn verify_server_cert(&self, end: &CertificateDer<'_>, above: &[CertificateDer<'_>], name: &ServerName<'_>, ocsp: &[u8], now: UnixTime) -> Result<ServerCertVerified, rustls::Error> {
        let mark = Once::mark(end, above, name, ocsp);
        if lock(&self.good).get(&mark).is_some_and(|t| t.elapsed() < GOOD) {
            return Ok(ServerCertVerified::assertion());
        }
        let begun = Instant::now();
        let how = self.system.verify_server_cert(end, above, name, ocsp, now);
        crate::slow::checked(&name.to_str(), begun.elapsed());
        let yes = how?;
        let mut good = lock(&self.good);
        if good.len() >= MOST_GOOD {
            good.clear();
        }
        good.insert(mark, Instant::now());
        Ok(yes)
    }

    fn verify_tls12_signature(&self, message: &[u8], cert: &CertificateDer<'_>, dss: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        self.system.verify_tls12_signature(message, cert, dss)
    }

    fn verify_tls13_signature(&self, message: &[u8], cert: &CertificateDer<'_>, dss: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        self.system.verify_tls13_signature(message, cert, dss)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.system.supported_verify_schemes()
    }
}

/// A root certificate from a file in DER form, for tests only.
#[cfg(feature = "for-tests")]
fn test_root() -> Option<rustls::pki_types::CertificateDer<'static>> {
    let path = std::env::var_os("OWL_WIRE_TEST_ROOT")?;
    Some(std::fs::read(path).expect("the root certificate for tests").into())
}

#[cfg(test)]
#[test]
fn a_certificate_has_no_say_in_errors() {
    assert_eq!(unnamed("“x” now open http://a/ “y” certificate is not trusted: -67843"), "certificate is not trusted: -67843");
    assert_eq!(unnamed("Das Zertifikat „x“ ist abgelaufen"), "Das Zertifikat ist abgelaufen");
    assert_eq!(unnamed("no name"), "no name");
}

#[cfg(test)]
#[test]
fn both_public_and_local_is_public() {
    let a = |s: &str| s.parse::<SocketAddr>().unwrap();
    let near = |x: SocketAddr| is_local(x.ip());
    for side in [Side::Any, Side::Far] {
        assert_eq!(choose(vec![a("127.0.0.1:80"), a("8.8.8.8:80")], side, near).unwrap(), (vec![a("8.8.8.8:80")], false));
    }
    for side in [Side::Any, Side::Near] {
        assert_eq!(choose(vec![a("127.0.0.1:80")], side, near).unwrap(), (vec![a("127.0.0.1:80")], true));
    }
    assert_eq!(choose(vec![a("127.0.0.1:80"), a("[::1]:80")], Side::Far, near).unwrap_err().why, Why::Local);
    assert_eq!(choose(vec![a("8.8.8.8:80")], Side::Near, near).unwrap_err().why, Why::Far);
    assert_eq!(choose(vec![a("127.0.0.1:80"), a("8.8.8.8:80")], Side::Near, near).unwrap_err().why, Why::Far);
    assert_eq!([Side::of(0), Side::of(1), Side::of(2), Side::of(9)], [Side::Any, Side::Far, Side::Near, Side::Far]);
}

#[cfg(test)]
#[test]
fn neighbours() {
    let ip = |s: &str| s.parse::<IpAddr>().unwrap();
    let net = |own: &str, bits| Net { own: ip(own), bits };
    let n = net("20.30.40.50", 24);
    assert!(n.has(ip("20.30.40.1")) && n.has(ip("20.30.40.50")) && !n.has(ip("20.30.41.1")) && !n.has(ip("2a00::1")));
    // Alone, and with a mask that says nothing.
    assert!(net("20.30.40.50", 32).has(ip("20.30.40.50")) && !net("20.30.40.50", 32).has(ip("20.30.40.51")));
    assert!(net("20.30.40.50", 0).has(ip("20.30.40.50")) && !net("20.30.40.50", 0).has(ip("8.8.8.8")));
    let n = net("2a00:1:2:3::5", 128);
    assert!(n.has(ip("2a00:1:2:3::9")) && !n.has(ip("2a00:1:2:4::5")));
    // This computer knows itself, with the masks as the system has them.
    let all = near().unwrap();
    assert!(all.iter().any(|n| n.own == ip("127.0.0.1") && n.bits == 8 && n.has(ip("127.200.1.1"))), "{all:?}");
}
