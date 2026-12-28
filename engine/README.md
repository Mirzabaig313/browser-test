# owl-engine

**Not ready to be used, and nobody outside has looked at its security.** Do not open pages with it where you are signed in.

Two engines are in this folder:

- **The engine with scripts, pictures and 3D**, for Macs with Apple chips and for Linux x64 (there without 3D and the 2D canvas yet): [`keeper/`](keeper/README.md) (network, cookies, tools for agents), [`page/`](page/README.md) and [`world/`](world/NOTES.md) (the page and its scripts, in a closed process), [`looks/`](looks/NOTES.md) (style, layout, drawing), [`stage/`](stage/NOTES.md) (WebGL, WebGPU, canvas), [`wire/`](wire) (HTTP and TLS).
- **The light engine**, without scripts. The rest of this file is about it.

# The light engine

The light engine: it runs no scripts. Owl Headless has a copy of it. It also works alone.

It reads web pages for AI agents without a browser: it fetches a page, parses it and gives it as text with numbered links, buttons and fields.
Written in [Blood](https://github.com/anomalyco/blood) 0.0.23, with the network part in Rust. It runs **no scripts** and draws nothing; when a page needs that, it says so.

    owl-engine                  an MCP server on standard input and output
    owl-engine --read ADDRESS   a page as text

**Blood is a young language, and this program is new.** Expect mistakes. It takes pages of strangers apart, so keep Blood and the crates below current.

`--no-local` refuses addresses on this computer and in the local network, and in every network this computer is in, checked on the address that is really dialled, also after a redirect.
Without it the agent can open such addresses itself, and local pages can lead to others. A page from the internet cannot lead there, neither by a link
or a form nor by sending on. Ports of other programs, such as mail, are refused as in browsers.

`--max-memory MB` ends it when it and the program that started it take more, and also when that program is gone. Owl Headless always gives it.

`--read` ends with 0, with 3 when Chrome would show more, with 1 when nothing came, with 2 for wrong options.

## Tools

The names and the text are those of owl-headless: `open`, `read`, `click`, `type`, `back`, `tabs`, `tab`.
`script`, `screenshot`, `press`, `mouse`, `problems` and `before` answer that they need the Chrome engine.

When Chrome would do better, the answer has `structuredContent` for the program that asked:

    {"needs_chrome": true, "reason": "drawing", "url": "https://…", "status": 200, "from": ""}

`from` is the page that led there, by a link, a form or by itself. Behind a space comes what that page said about naming it, if it did: `https://a.example/x no-referrer`. A program that goes on elsewhere must let the website see that, or a stranger could act with its `Strict` cookies.

| Reason | Meaning |
| --- | --- |
| `drawing` | The page draws, most likely in 3D: a canvas with little text, three.js, Babylon.js and the like, WebGL or WebGPU in its own scripts |
| `scripts` | An empty shell, or a page that asks for JavaScript. The text there is comes along |
| `refused` | The website refuses programs or wants to check for a person. This is not worked around |
| `action` | A button, link or field that works by a script |
| `tool` | A tool this engine does not have |
| `tls`, `connection`, `size`, `file` | No secure connection; nobody there or a broken answer; too large; not a page |

These are guesses from the source of the page alone; nothing more is fetched for them.

A field outside every form is such an `action` when the page has scripts. So is a form without an address that is not sent with POST: what is in it would become part of an address.

Owl Headless also sends lines that are not MCP: `{"owl_cookies": null}` asks for the tabs and cookies, and with a list the engine takes these cookies in place of its own.
`owl_safe` beside it gives a new engine the websites that asked for encryption, and `open` takes `from` for an address that is opened again.
The answer has all cookies in plain text, so give the input and output of this program to nobody else.

## Limits

180 cookies for one website with all names below it, 3300 for all; then the oldest of the website with the most go. 8 MB as sent, 16 MB unpacked, 400,000 tags, 200,000 names that HTML does not know, 700 levels (128 to 512 open elements while it is parsed, fewer on pages with more than 100,000 tags), a million lines of code or plain text, 16,000 letters in an address, 64 KB of headers, 12 KB of cookies in a request, 10 redirects, 20 seconds.
Reading a page ends after 20 million steps, about a second, or 16 million letters; the answer then says that the rest was left out. Pages in tabs that were not used for long are dropped;
their address and typed text stay, passwords do not.

On a Mac, `malloc` keeps the memory of very large pages for the next ones, up to about 300 MB. With `MallocSpaceEfficient=1` in its environment, a setting that Apple does not describe, the program stays below 150 MB and goes back to about 30; Owl Headless starts it so.

A page may stop arriving for 10 seconds at most; the answer to a form may take the whole 20. The 20 seconds include the lookup of the name and the check of the certificate.

A tab whose page had been dropped is only shown again by the next `click` or `type`, because its numbers may be others by then.

## Passwords and forms

- A form that would put a password in the address is not sent. Such forms are meant for a script, so the answer asks for Chrome (`action`).
- A form from a page with TLS is not sent without it. When a server wants a form sent on to another website, that is not done, and the answer names the website.
- The button of a form with a password shows where it leads when that is another website: `[4 button "Sign in" to login.example]`. A form without a button shows it at the password.

## Pages that mean harm

Blood checks every index, slice and sum while the program runs, and ends the program when one is wrong. That is safe, but then all tabs of the engine are gone. So such a mistake that a page can reach counts as a fault here, and so does a page that takes more than 2 seconds of work or 200 MB.

- `checks/fuzz.py` of Owl Headless throws random pages, addresses, headers and messages at it: at its functions, with a network that is only made up, and at the whole program over HTTP. What was found is kept there and in the tests as the smallest page that shows it.
- **A stop cannot be caught inside of the program.** `catch` is only for errors that a function announces. Blood can turn a stop into an empty answer only at the border of a library that another program calls; what was being changed then stays half changed, and memory is lost. Neither is safe for tabs and cookies.
- So the border is the program itself. Owl Headless has all cookies and addresses, too. When the engine ends, it starts a new one and gives them back, and the page that did it opens in Chrome. Used alone, the program is gone and has to be started again.

## Encryption

After `Strict-Transport-Security` in an answer over TLS, a website is only asked with TLS while the program runs; if that fails, nothing is asked without. `max-age` and `includeSubDomains` count. Numbers and `localhost` are left out, as in Chrome.
A website that has set a `Secure` cookie is asked with TLS first at the usual port, unless it leads to an address without TLS itself.

## Known gaps

- No built-in list of websites that always need TLS, as browsers have. The first request to an `http://` address goes without.
- Only HTTP/1.1. TLS 1.2 and 1.3; websites with older TLS cannot be opened.
- No style sheets: what only those hide is shown, and what they show in capitals is not.
- No files to send or download, and no reset buttons. Forms are always sent as UTF-8.
- The question of a link is written in UTF-8, too, also on a page in another encoding.
- A cookie without a name whose value has a `=` in it is not kept, as in Chrome.
- What is filled in is not checked: a form goes off with a `required` field that is empty, or a text that breaks its `pattern`.
- An answer with a control character in a header cannot be read.
- Shared endings such as `co.uk` and `github.io`, under which no cookies are set, are those of the day when `suffixes.blood` was made. It does not renew itself.
- A page without a stated length that is cut off on the way counts as whole, as in browsers.
- Cookies and typed text are in plain memory until the program ends. They are never written to a file.
- Tested on a Mac with Apple silicon only.

## The network part

`wire/` is a small Rust library. It does everything that touches the network: names, connections, TLS and HTTP. Redirects, cookies, unpacking
and everything about pages stay in Blood. It is linked into the program, so there is one file.

Blood calls six functions: `owl_wire_start`, `_wait`, `_size`, `_take`, `_end` and `_watch`. A request is a number, never an address in memory. What goes in is
copied before the call returns, what comes out is copied into memory of the caller when the length is exactly right, and a panic becomes an error.
Each request can be given up at any time.

The engine with scripts uses the same library through more functions, see `keeper/README.md`. HTTP/2, unpacking while a page comes and WebSockets are only for that one.

Certificates are checked by the system with its own rules. No option and no variable turns that off.
A form is never sent twice. A page is asked for again when a kept connection turns out to be dead, or when nothing came for 7 seconds.

| Crate | Version | Licence | Purpose |
| --- | --- | --- | --- |
| ureq | 3.6.0 | MIT or Apache-2.0 | HTTP/1.1, kept connections. Without its cookies, redirects, proxies, unpacking and TLS |
| ureq-proto | 0.7.3 | MIT or Apache-2.0 | HTTP/1.1 rules of ureq |
| http | 1.6.0 | MIT or Apache-2.0 | Types for requests and answers |
| httparse | 1.10.1 | MIT or Apache-2.0 | Reads the headers of answers |
| bytes, itoa | 1.12.2, 1.0.19 | MIT; MIT or Apache-2.0 | Used by http |
| h2, tokio, tokio-util, bytes | 0.4.21, 1.55.0, 0.7.20, 1.12.2 | MIT | HTTP/2. Of tokio only what reads and writes, no runtime |
| atomic-waker, equivalent, fnv, futures-core, futures-sink, hashbrown, indexmap, pin-project-lite, slab, tracing, tracing-core | 1.1.2, 1.0.3, 1.0.7, 0.3.34, 0.3.34, 0.17.2, 2.15.0, 0.2.19, 0.4.12, 0.1.45, 0.1.37 | MIT or Apache-2.0; slab, tracing and tracing-core MIT | Used by h2 and tokio |
| flate2, miniz_oxide, crc32fast, adler2, simd-adler32, cfg-if | 1.1.11, 0.9.1, 1.5.6, 2.0.1, 0.3.10, 1.0.5 | MIT or Apache-2.0; simd-adler32 MIT | Unpacks gzip and deflate |
| brotli-decompressor, alloc-stdlib, alloc-no-stdlib | 6.4.2, 0.3.0, 3.0.0 | BSD-3-Clause; the first also MIT | Unpacks brotli, without its unsafe part |
| base64, percent-encoding, utf8-zero | 0.23.1, 2.3.2, 0.8.1 | MIT or Apache-2.0 | Needed by ureq, not used here |
| log | 0.4.35 | MIT or Apache-2.0 | Needed by ureq; nothing is logged |
| rustls | 0.23.49 | Apache-2.0, ISC or MIT | TLS 1.2 and 1.3 |
| rustls-webpki | 0.103.17 | ISC | Signatures in TLS |
| rustls-pki-types | 1.16.0 | MIT or Apache-2.0 | Types for certificates |
| untrusted | 0.9.0 | ISC | Reads data of strangers without going too far |
| subtle, zeroize, once_cell | 2.6.1, 1.9.2, 1.21.4 | BSD-3-Clause; the others MIT or Apache-2.0 | Used by rustls |
| aws-lc-rs, aws-lc-sys | 1.20.0, 0.48.0 | ISC and Apache-2.0, parts MIT and BSD-3-Clause | Cryptography, the library that rustls recommends; in C and assembler. Also has the key exchange that is safe from quantum computers |
| rustls-platform-verifier | 0.7.1 | MIT or Apache-2.0 | Asks the system about certificates |
| security-framework, security-framework-sys, core-foundation, core-foundation-sys, bitflags, libc | 3.7.0, 2.17.0, 0.10.1, 0.8.7, 2.13.2, 0.2.192 | MIT or Apache-2.0 | The way to that system; `libc` also for the networks of this computer |
| cc, cmake, dunce, jobserver, shlex, pkg-config, find-msvc-tools | 1.16.0, 0.1.58, 1.0.5, 0.1.36, 2.0.1, 0.3.34, 0.1.18 | MIT or Apache-2.0; dunce CC0-1.0, MIT-0 or Apache-2.0 | Only while building |

`suffixes.blood` is the [Public Suffix List](https://publicsuffix.org/) (Mozilla Public License 2.0), version 2026-12-23, made by `checks/suffixes.py`.
It adds about 145 KB to the program, and is searched where it lies, without a copy in memory.

## Build and test

Needs a Mac with macOS 15 or later and the Command Line Tools of Xcode (`xcode-select --install`), Rust, and Blood 0.0.23. The parts of the page process (`keeper`, `wire`, `page`, `world`, `looks`, `box`) are also built on Linux (x86-64, tried on Ubuntu 24.04), with clang 19 beside it:

- Rust: [rustup.rs](https://rustup.rs)
- Blood: [the installer of the project](https://github.com/anomalyco/blood#readme). `package.blood` names the version, and Blood gets that one when another is installed. Put `~/.blood/bin` in your `PATH`.

`rustls` and `aws-lc-rs` are compiled from source, which takes about half a minute. The program is then `bin/owl-engine`, about 4.5 MB.

    blood pkg fetch
    ./build.sh
    blood test address_tests.blood page_tests.blood net_tests.blood cookie_tests.blood --release
    blood test fuzz_tests.blood --fuzz 60s
    cargo test --manifest-path wire/Cargo.toml
    python3 checks/check.py
    ./build.sh test DIR && python3 checks/wire.py DIR/owl-engine


The last line builds a second program in DIR that trusts a root certificate made by the tests. It is only for them, and calls itself `TEST BUILD`.

## Licence

MIT or Apache-2.0, as you like, as the public repository of Owl Headless. Made by Mirza Labs.

**One file is an exception:** `suffixes.blood` is made from Mozilla's Public Suffix List and stays under the Mozilla Public License 2.0 ([LICENSE-MPL-2.0](LICENSE-MPL-2.0)). So is the text that `checks/suffixes.py` writes at its head.

**And one is derived in part from another project:** the lists and rules for roles, names and states in `keeper/find.blood`, some texts of errors there, and the sizes of paper in `keeper/scripts.blood` come from [Playwright](https://github.com/microsoft/playwright), Copyright (c) Microsoft Corporation, under the Apache License 2.0 ([LICENSE-APACHE-2.0](LICENSE-APACHE-2.0)), and were changed. Playwright's own notice: "This software contains code derived from the Puppeteer project (https://github.com/puppeteer/puppeteer), available under the Apache 2.0 license (https://github.com/puppeteer/puppeteer/blob/master/LICENSE)."

What it uses keeps its own licences: the crates in the table above, and these packages of Blood, which get no access outside the program:

| Package | Version | Licence | Purpose |
| --- | --- | --- | --- |
| [marrow](https://github.com/keonik/marrow) | 0.1.1 with [changes](page/marrow/README.md), in `page/marrow` | MIT, tables of the WHATWG BSD-3-Clause | Reads HTML |
| brotli, mcp, jsonrpc | those of Blood 0.0.23 | MIT | Unpacking; the protocol for agents |

On Linux the page process has these in it, see `page/linux/build.sh`. On a Mac it takes the JavaScriptCore of the system.

| Library | Version | Licence | Purpose |
| --- | --- | --- | --- |
| JavaScriptCore, WTF, bmalloc, of [oven-sh/WebKit](https://github.com/oven-sh/WebKit) | commit `8e45fbef`, ready static libraries, fixed by SHA-256 | LGPL-2.1, parts BSD-2-Clause | Runs the scripts of pages |
| ICU, in the same archive | that of the archive | Unicode-3.0 | Languages, dates, numbers |
| [mimalloc](https://github.com/microsoft/mimalloc) | 3.7.3 | MIT | The memory of JavaScriptCore |
| ruzstd | 0.9.1 | MIT | Unpacks the data of ICU, in `box` |
| libc | 0.2.192 | MIT or Apache-2.0 | The calls to the system that close the process in, in `box` |

The licence texts of the first three are in `page/linux/notices`, and `checks/build.sh` puts them beside the program for Linux. The LGPL asks for more than its text when you give away the program for Linux: whoever gets it must be able to put another JavaScriptCore in. All that is needed for that is here: this source, and `page/linux/build.sh`, which names the libraries.

If you give the built program to others, their licence texts must go with it, and it must say where `suffixes.blood` can be had.
