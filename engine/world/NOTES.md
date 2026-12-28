# world: pages with scripts, without a browser

`owl-keeper` opens a page, `owl-world` runs its scripts, and the agent gets it as text. JavaScript runs in the JavaScriptCore of macOS. The document, the events, the network functions and all else that a page expects are ours: about 4900 lines of JavaScript in `js/`, the page process in Rust in `src/` (and in Blood in `../page`), and the keeper in Blood in `../keeper`.

## How it is made

Two processes:

- **The keeper** (`../keeper`, in Blood) talks with the agent (MCP over stdin/stdout: open, read, click, type, press, script and so on). It alone has the network, through the crate `wire`: HTTP/1.1 and HTTP/2, redirects, cookies, CORS with preflight, unpacking (gzip, deflate, brotli), a cache in memory, WebSocket, limits. It asks for the scripts of a page while the page still arrives (`hints.blood`), if the page's own policy allows them. It was in Rust here until 2026-12-28.
- **The page process** (`owl-world --page`: `page.rs`, `jsc.rs`, `tree.rs`, `scan.rs`, `js/`), one for each page. It is closed into a macOS sandbox before it sees a byte of the page.

They speak in frames: `[length of JSON][length of bytes][JSON][bytes]`. From the page: `fetch`, `stop`, `socket`, `say`, `hang`, `cookie`, `store`, `place`, `policy`, `move`, `calm`, `log`, `answer`, `frame`, `unframe`. `frame` (`url`, `method`, `kind`, `sandbox`, and `in` for one inside a frame) is answered with `got` and its number `frame`, `url`, `status`, `head`, `cookies`, `refused` and the document, or with `closed`; `in` with that number goes with `fetch`, `cookie`, `socket`, `place` and `policy` too. A `fetch` for a script says `for: "script"`, `nonce`, `integrity` and `free` (not put there by the parser), or it counts as something that `connect-src` has to allow. An answer to `fetch` with `stream` comes in several `got` with `more`, and so does all that happens on a WebSocket. To the page: `open`, `got`, `text`, `html`, `click`, `type`, `press`, `script`.

`js/` is one closure, joined in this order: base, events, nodes, select, ranges, build, style, html, data, net, window, scripts, agent. Fields of ours on objects of the page begin with `o$`.

The page process exists a second time in Blood, in [`../page`](../page/README.md), with the same JavaScript and the same messages: `owl-keeper --program FILE`. It passes the same checks. The Rust one here goes when the two halves in Blood are one program. **PROGRAM below is always `owl-keeper`**, with one of the two beside it as `owl-world`.

**When is a page finished?** (`step` in `scripts.js`) When no request is on its way, no task waits, and no timer is due that still changes something. The clock of the page is moved on instead of waiting: up to 3 s for one timer and 5 s in all. Then the page stands still until the agent does something. After `load`, a page with text (500 letters) does not wait for everything: how long a request holds it depends on what requests did before, never on names. Not at all: beacons, and addresses that only ever sent nothing or a dot. 0.3 s: `no-cors` and `keepalive`, whose answers no script can use, and addresses whose answers did not change the text. 1 s: other owners. 4 s: the website itself, and hosts whose answers changed the text. All of it ends when the text did not change by a hundredth for 0.7 s, or 2.5 s when the website itself was asked something new; scripts that only go on working are stopped after 1.5 s. `load` waits 0.5 s for scripts of other owners. After an action of the agent every request counts again for 4 s. When the text is there and `load` is over, requests that say themselves that nobody waits for them do not count: `no-cors`, `keepalive`, `priority: 'low'`, and headers such as `Purpose: prefetch`.

**What is in sight?** Without a layout, all that is not hidden is, so that text comes that a page fetches only when it is read. Links of the same website are the exception (`isFarLink` in `window.js`): pages fetch what lies behind a link in sight, so only those on the likely first screen count. One website asked for 253 files before and for 57 after, with the same text.

**Memory.** The page process makes the world before the page is there, so whoever starts it early does not wait. Scripts are kept as they came, one byte for each letter where possible (`narrow` in `scan.rs`: a letter that needs two is written as `\uXXXX` inside of texts, which `Function.toString()` shows). Settings of JavaScriptCore are in `tune` in `jsc.rs`. `MallocSpaceEfficient=1` must be set by the keeper, as it is read before `main`. The files in `js/` must stay ASCII: one other letter doubles the memory of all of them.

**Joining the rest**

- *Canvas and 3D* (`stage/`): give `Stage::object` to the scripts as `owl.stage`, before the page opens. `<canvas>` already calls `canvas`, `canvasData`, `canvasBlob` and `resized` as `stage/src/host.rs` wants. Still to do: `before_picture` and `after_picture` around `runFrame`, `turn` in the loop of `serve`, the object `page` (`later` and `report` exist, `picture` needs images to be fetched), `transfer`, and a sandbox that lets the page process use the graphics card.
- *The Blood engine*: the light engine and the keeper become one program. A page that needs no scripts should stay with the light engine.

## Build and check

    ../keeper/build.sh DIR                      # DIR/owl-keeper; with `test` behind it for ../wire/checks/keeper.py
    cargo build --release                       # owl-world, to lie beside it; for others: RUSTFLAGS="--remap-path-prefix=$HOME=~", or paths of this computer are in it
    cargo test --release
    python3 -I checks/pages.py PROGRAM          # order of scripts, modules, actions, limits
    python3 -I checks/early.py PAGE_PROGRAM     # answers that come while a script waits for another one: each heard once, in order
    python3 -I ../wire/checks/keeper.py PROGRAM # what a page may have from the network, and what never leaves
    checks/frameworks-fetch.sh DIR; python3 -I checks/frameworks.py DIR PROGRAM
    checks/wpt-fetch.sh DIR; python3 -I checks/wpt.py DIR PROGRAM RESULTS.json dom    # goes on where it stopped; --again begins anew
    owl-world --check-sandbox
    python3 -I checks/replay.py record DIR PROGRAM ADDRESS...     # websites as they are now, outside of this project
    python3 -I checks/replay.py play DIR OLD,NEW --runs 3         # two versions of the page process with the same pages, without a network

With `--features for-tests`, `OWL_WORLD_JS=js` takes the scripts from the folder, so a change needs no build, and `OWL_WORLD_SAMPLE=2` prints every 2 ms where the scripts are: a small profiler.

## Numbers (2026-12-27)

web-platform-tests, commit 4ad746aa. "Left out": needs https, a driver, a worker, or is marked as tentative. Tests whose Python handlers would have to run count as failed, which is most of what fails in `fetch/api`, `xhr` and `scripting-1`.

| folder | tests passed | files whole | files left out |
| --- | --- | --- | --- |
| dom | 51260 of 57969 (88 %) | 457 of 630 | 153 |
| html/dom | 61985 of 62823 (99 %) | 112 of 224 | 31 |
| html/semantics/scripting-1 | 2073 of 4051 (51 %) | 209 of 543 | 29 |
| custom-elements | 4747 of 4904 (96 %) | 170 of 217 | 11 |
| shadow-dom | 8617 of 8816 (98 %) | 100 of 148 | 224 |
| url | 9589 of 10691 (90 %) | 19 of 35 | 0 |
| fetch/api | 1506 of 2388 (63 %) | 62 of 162 | 29 |
| xhr | 705 of 1286 (55 %) | 123 of 318 | 20 |
| FileAPI | 525 of 672 (78 %) | 27 of 61 | 25 |
| encoding | 11993 of 229477 (5 %) | 33 of 153 | 2 |

With the tests' own server and its Python handlers, and the keeper in Blood (2026-12-28; before the new network part): fetch/api 2092 of 2388 (1658), xhr 1120 of 1476 (1033), cors 334 of 411 (204), websockets 557 of 604 (16 of 636), eventsource 78 of 91 (0).

`html/dom/render-blocking`: about 20 of its tests pass or fail by chance, as they ask whether a picture is due before the page is read to its end.

`encoding`: 216783 tests are about links and forms in pages with old Asian encodings, which are written as UTF-8 here. Of the other 12609 tests 11991 pass.

Frameworks, each a list, a form and a request, used through click and type: React 18 and 19, Preact, Vue 3 (script and module), Svelte 4, Lit 3, Alpine 3 and htmx 2 all work.

20 websites, a new process for each, text compared with Chrome for Testing in the same hour:

| | text 95 % or more | middle memory | highest | processor, all | time, all |
| --- | --- | --- | --- | --- | --- |
| owl-world, with the keeper in Rust | 18–19 of 20 | 36–38 MB | 108–115 MB | 12.2–12.5 s | 41–60 s |
| the same before, same hour | 19 of 20 | 46–48 MB | 160–182 MB | 16–26 s | 46–65 s |
| Lightpanda, same hour | 16–17 of 20 | 38–40 MB | 119–125 MB | 3.5–5.5 s | 21–30 s |
| Blood Browser, earlier | 15 of 20 | 236 MB | 670 MB | 13.5 s | 96 s |

The one that was missing once: `tailwindcss.com` gave no answer in time (3 of about 60 opens). A connection that stays silent is opened again since then: 90 opens without that.

Empty page: 11.7 MB, 25 ms (Lightpanda 18.5 MB, 2 ms). React application with 200 rows: 17 MB, 43 ms. On pages of news a third to a half of the time goes to scripts of advertising and tracking: refused in a trial, npr.org took 2.8 s instead of 4.3 and 61 MB instead of 101, bbc.com 1.0 s instead of 2.3 and 50 MB instead of 77, with the same text. The keeper in Blood has a switch for that, which is off without `--block-ads` (`../keeper/README.md`). **The JIT stays off**: it doubles or triples the memory (29 MB, 42 MB, websites 38–510 MB), saved about a third of the time (two runs of the websites: 89 and 78 s without, 51 and 53 s with), and one news page ran into the limit of 500 MB with it. `checks/jit.plist` allows it. Only its first stage (`JSC_forceMiniVMMode=1 JSC_useDFGJIT=0`), tried once on five pages: 5.5 s instead of 7.7 and 6 to 11 MB more for each. It would be worth a decision, as it makes an attack easier.

## Workers

`Worker` and `SharedWorker` work in the page process in Blood (`../page`), not in the Rust one. Each worker has a thread of its own with a machine of JavaScriptCore of its own (`page/crew.blood`), so the page goes on while a worker computes. Nothing is shared: between them go letters, a text and bytes, and all of them pass through the page (`crew.js`), also those from one worker to another and what a worker wants from the keeper. So all requests are counted in one place, and only the page speaks with the keeper.

- `loop.js`, `time.js`, `pack.js`, `net.js`, `data.js`, `events.js` and `base.js` are in both worlds. What a worker shares with the page comes to it as `host`; in the page `host` is not defined. `ghost.js` stands for the names of the document, `scope.js` is the global object of a worker.
- `pack.js` makes a message in two halves. The first one leaves nothing of the world it came from but bytes, texts and numbers, and `wire` makes one text and one row of bytes of that. Bytes are copied once on the way, also those that are given away: JavaScriptCore has no way to hand memory to another machine. A module of WebAssembly goes as its bytes and is compiled again; for that a page keeps the bytes of each module, also a page without workers.
- What a worker shares with others is told apart in the page: ends of ports (`ports_`), addresses of blobs, named channels. When the page is busy, two workers that speak with each other wait for it.
- A script that runs too long ends only its worker. Each has `--script-seconds` for itself, and all scripts of workers that run at the same moment may use four times that: beyond it the one that runs longest is ended. Memory counts for the whole process; a worker that is at work when it is used up is ended, and the page when it alone takes too much. Workers are looked at every 5 ms, the page every 50 ms: 16 workers that fill memory together would take 3 GB in 50 ms, and stop at about 580 MB so. At most 16 workers at a time; a 17th gets `error`.
- JavaScriptCore cannot stop a loop of WebAssembly that calls nothing. When a worker does not end within 3 s, the page is ended and says so. On a Mac this is so for all of WebAssembly, and in macOS 15 also for a chain of promises without an end: there the time of each one is counted for itself (measured on 15.8.3).
- A thread stays for the next worker, because what the runtime of Blood keeps for each thread (48 KB) does not come back: 1,000 workers one after the other take 16 MB in all.
- The clock of the page jumps over waiting only when all workers rest, and takes their timers along. When the page is finished, workers get no timers either.
- `hardwareConcurrency` still says 1 in workers. No `SharedArrayBuffer`, so no threads of WebAssembly, see below.
- `checks/threads.py` has pages that mean harm: workers made and dropped in a loop, endless ones, endless and huge messages, workers that start workers.
- A worker from a `data:` address belongs to no website. That is decided in JavaScript, so it is right for ordinary pages but no wall.
- `WebAssembly.compile` and `instantiate` compile at once, as a task: JavaScriptCore would tell the end of its own compiling to the run loop of the main thread, which does not run here.
- `OffscreenCanvas` in workers draws with WebGL and WebGPU.

## WebAssembly

Interpreted, like the scripts. `checks/wasm.py` runs small modules of our own (`checks/wasm/*.wat`), and with the program of Chrome the same ones there.

- There, and run: loading while it streams, exceptions of both kinds, tail calls, 64 bit numbers and memories, several memories, SIMD and relaxed SIMD, references and tables, struct and array (GC), waiting for a promise (JSPI).
- **Missing: threads.** Memory cannot be shared between a page and its workers. JavaScriptCore of a Mac has no public way for it; on Linux it could be built. `crossOriginIsolated` is always false and `SharedArrayBuffer` is not there, also
  when the server asks for them with its headers, so programs with two ways take the one without threads. Tried with ONNX Runtime on Linux: its only module declares shared memory and runs with one thread.
- A module that declares shared memory runs in one thread on Linux, as in Chrome. Such a memory cannot be sent with `postMessage`. **On a Mac such a module is refused** (`CompileError` for the module, `RangeError` for a `WebAssembly.Memory`, and both say why): the JavaScriptCore of
  macOS switches shared memory off when its compiler (JIT) is off, whatever `JSC_useSharedArrayBuffer` says.
- `import()` in code made with `Function` knows the import map. In a direct `eval` it does not on a Mac: a function of ours in its place would no longer see what is around it.
- The sum of 16384 products on an Apple M4, best of 7: as a script 0.71 ms, as WebAssembly 0.14 ms, with SIMD 0.04 ms. Chrome, which compiles: 0.10, 0.011 and 0.003 ms.

## Frames

`js/frame.js`. The document of a frame of the same website is one more root in the page's tree, so other scripts reach its nodes as their own, and it costs what its nodes cost. The keeper gives it (`frame`) and decides alone what is of the same website. All other frames, and those whose `sandbox` lacks `allow-same-origin`, are `shut`: `contentDocument` is null and `contentWindow` shows only what the standard allows.

- `contentWindow` is a stand-in (`Proxy`) that stays while the frame goes from one document to the next. What it does not have itself it takes from the page.
- Links and forms lead into frames by `target`; forms send in the encoding of `accept-charset` or of their document. A document in a frame without an encoding takes that of the page around it.
- The agent reads the text of a frame between `(frame: title address)` and `(end of the frame)`. Of a shut one it gets one line with the address.
- In a picture the page around it draws the document of a frame with its own sheets; one of another website stays empty.
- At most 50 frames with a document from the keeper; others wait until one goes. At most 8 in each other.
- **Scripts in frames.** A frame of the same website gets a world of its own (`js/kin.js`, `page/world.blood`) as soon as something in it can run: a `<script>`, a handler, `javascript:`, or a script that others put there. It is a second context in the same machine of JavaScriptCore, with its own `Array`, `Node` and so on, and all of our code once more, read only once. A frame without scripts has none; about 2 MB and 7 ms for each that has. It ends when the frame goes or shows something else: what speaks with the keeper then refuses, and its nodes stay readable.
- All worlds share one tree, one record (`tally` in `base.js`: versions, what waits, who watches), one row of tasks, one clock and one count of requests. `W` is the raw global of a world, `G` the window as scripts have it, `clan` all worlds of the page or null when there is one, `kin` what a frame gets from the page. `x instanceof Node` is also true for a node of another world, as code of websites that looks into frames counts on it; a true browser says false.
- **Where nothing runs:** frames of other websites, frames whose `sandbox` lacks `allow-scripts` or `allow-same-origin`, and frames in those. Handlers in them are not compiled either. A document whose frame is gone hears no events.
- What a frame still lacks: `this` at the top of a plain script is the raw global and not `window` (`JSEvaluateScript` can be told, but then runs the script in the world where that object was made); scripts in XML documents don't run; its document is read whole and not in pieces; sizes in it are guessed; no `storage` events.
- Check: `python3 -I checks/frames.py PROGRAM`.

### What frames that are gone leave behind

Each frame with scripts has its own context of JavaScriptCore, about 3 MB before any library. One object of it that something else still has keeps all of it.

- What all frames of a page share (`tally`, lists of ranges, of waiting elements, of places) is made with `tally.row()` and `tally.weak()`, so that it has the classes of the page and not of one frame.
  Whoever adds something there: take these two, and forget it in `emptyDoc` (`frame.js`) when it belongs to one document. The focus and the window of the last script were such cases.
- `world/checks/frames.py left` opens 120 documents in one frame with a range, a query for the size of the window and a focus. Each document with a range or such a query left 3 MB behind before; now 120 take 1 to 2 MB more than 20.
- A listener that a frame puts on the window around it, and never takes away, keeps the frame. That is as it should be: the listener can still be called.
- **Not solved:** the whole Speedometer (ten rounds of 20 parts, a new frame each time) still grows by about 40 MB a round, from 192 to between 565 and 611 MB on GitHub's Linux. JavaScriptCore itself counts most of it:
  335 MB after ten rounds, 196 of them outside its cells, such as the text of scripts. React, the news pages, charts and the dashboard alone stay level after two or three rounds. The editor made with CodeMirror
  alone grows by about 10 MB a round: that is the smallest case (`?suites=Editor-CodeMirror&iterationCount=5`).
- What was looked at there: a snapshot of the heap (`GCDebuggingSnapshot`) shows the closed windows only behind objects that were marked by the collector's "Output" step, which is the one for values of
  `WeakMap`s and the like. Whoever has those keys is not named. Next steps: name the `WeakMap` by writing its cell for each value; try the editor's page without `MutationObserver`, `Selection` and `fetch`, one at a time;
  look at functions that still wait for an answer (`AsyncFunctionGenerator` had no holder in the snapshot either).
- Tried without effect on the whole test, and left out: asking the `WeakRef`s of ranges only when their own document changes. One that is asked keeps its object until the task is over, and ranges are asked at each
  change, so the snapshot showed them first. Without them the same windows stay.

## Custom elements

- Each element knows its state (`o$ce`: not looked at, will be upgraded, custom, failed, its constructor runs), and each definition the world that it came from, for errors and callbacks.
- **Registries.** `customElements` and `new CustomElementRegistry()` for a part of a page: `attachShadow`, `createElement`, `importNode` with `customElementRegistry`, the attributes `customelementregistry` and `shadowrootcustomelementregistry`, `initialize`. An element without a word of its own has the registry of its document (`regOf`). Until somebody makes a second registry nothing is looked up.
- What stands in a template or in a document without a window is not constructed. Text for `innerHTML` is parsed first and its elements are upgraded when they are in their place.
- **Parts of a page that come later.** `<?marker name="x">` and `<?start name="x">`…`<?end>` are places; the content of a later `<template for="x">` in the same parent (or below it) goes there while the page is read, and scripts in it run. The parser gives instructions as nodes of their own with `getAttribute` and the like. A map keeps the instructions by name, as a page can have thousands. A template that finds no place stays a template.
- `appendHTMLUnsafe`, `prependHTMLUnsafe`, `beforeHTMLUnsafe`, `afterHTMLUnsafe`, `replaceWithHTMLUnsafe` and their `stream…` forms are there. What is written to a stream is read when the stream is closed, not piece by piece. The versions with a sanitizer are missing.
- **In forms:** `attachInternals` with value, state, validity, labels, `formAssociatedCallback`, `formDisabledCallback`, `formResetCallback`, `:state()`.
- `document.write`, `open` and `close` throw while the parser constructs an element.
- Not done: tasks between the parser and a constructor (`MutationObserver` hears later), errors told to another frame when the class is from there, `execCommand`, the text of a chosen `<option>` copied into a button.
- Check: `python3 -I checks/elements.py PROGRAM`.

## When an animation counts as finished

A page rests when nothing in it is waited for. A page whose animation writes text, or asks the card something, with every picture never got there, and each call of a tool took all the time that was allowed. Now an animation is
taken for endless after 60 pictures, or after 12 when these took more than 2 s (`animates`), and only when nothing new came for a while (`barren`). A new request or a new action begins the count again. When its pictures take longer
than they may, one is always due: then every second time it is asked first whether the page is finished (`asksFirst`). Measured without the JIT: `return 1` on such a page took 20 s, now about 4 s; with it below 1 s.
The cost: what only comes after the 60th picture of an animation, without a timer or a request, is not waited for.

## Policies (Content-Security-Policy)

- The keeper holds a policy against every request. What needs none is refused in the page, by `js/policy.js`: scripts in the page, handlers in attributes, `javascript:` addresses, `eval`, `Function`, timers with text, WebAssembly. It knows nonces, hashes, `strict-dynamic`, `unsafe-inline`, `unsafe-hashes`, `unsafe-eval`, `wasm-unsafe-eval` and `report-sample`, policies from the header, from a `meta` and from the page around an empty or `srcdoc` frame, and those of workers.
- `eval` is ended in JavaScriptCore itself (`JSGlobalContextSetEvalEnabled`), so that no way around our functions leads to it.
- The page hears `securitypolicyviolation`. When a redirect is refused it hears the address that it asked for, never where that led.
- A `style` attribute that a policy refuses stays readable and has no effect: not in `style`, not in sizes, not in pictures (`shut` of the element). What scripts write into `style` is always allowed. The attributes that the parser read are looked through once, in a task of its own or before the first size, and only when a policy forbids them.
- A policy that only reports hears of `Function`, its kin and timers with text. Of `eval` itself it hears nothing: another function in its place would no longer see the variables around it.
- Not done: reports are not sent (`report-uri`, `report-to`), and trusted types are not there.
- Check: `python3 -I checks/policy.py PROGRAM`.

## What the agent takes part in

- **Questions.** `alert`, `confirm` and `prompt` hold up nobody. Each is told with `ask`, at most 20 for an order and then their number. The first `confirm` or `prompt` during an order gets the order's `answer`, and no other ever.
- **First script.** `first` in `open` runs before the scripts of the page and of every frame of its website, under no policy. A frame gets a world for it even without scripts of its own.
- **Waiting.** `wait` looks for a text in what `read` gives when the page has changed, for no more than a fifth of the time. The clock runs ahead until nothing is due soon, and then as the real one.
- **No 3D.** With `no_3d` in `open` WebGL and WebGPU give `null`, and `needs3d` is told once.
- Check: `python3 -I ../wire/checks/ask.py KEEPER`.

## The time limit for scripts

JavaScriptCore ends everything on the stack, our own code too, and runs no `finally`. So `owl.stopped` in `js/scripts.js` lets go on what was in the middle of its work: what builds the page, the steps of a click, later scripts, modules, observers, also in frames. A script of the agent is answered with an error. Check: `python3 -I checks/ended.py PROGRAM`.

## What is missing, the most important first

1. **A canvas.** stripe.com shows 51 % of its text because parts of it fail without 2D canvas, `OffscreenCanvas` and `Path2D`; with stand-ins it was 94 %. `stage/` has them.
2. **Frames of other websites.** They stay closed, so logins and payments in them don't work. `<object>` with a page in it stays empty.
3. **In the network:** HTTP/3, zstd (websites that have it have brotli, too), and `integrity` is only checked by the page itself. One connection for each website with HTTP/2.
4. **Service workers** are not defined, so pages can see that. The policy of a page is held against requests by the keeper, see `../keeper/README.md`.
5. **Layout.** Sizes are stand-ins: hidden is 0, the window is as large as the keeper says (1280 × 800 without a word), all else is what it says or one line high. Files of style sheets are not fetched, so what only they hide is shown to the agent.
6. `transitionend` and `animationend` never come. `DataTransfer`, `TouchEvent`, choosing files, IndexedDB and `crypto.subtle` other than `digest` are missing. Scripts in XHTML run after the whole page.
7. `FinalizationRegistry` never calls back.

## What isn't safe yet

- JavaScriptCore runs code of strangers, without a JIT and with the hardened runtime (`page/build.py`): what a page wrote into memory cannot be run. Apple's own process for pages has more protection, which it gives nobody else. The sandbox is the wall: no files, no programs, no network of its own. `sandbox_init` is old and not documented by Apple for this, but works; the page does not start when it fails.
- The page process can ask the keeper for any public address with the cookies of that website. If a page takes over its process, it can lie about `mode`, and read answers that a browser would keep from it. The keeper checks CORS, preflight and local addresses itself, but it cannot tell a true `no-cors` script from a false one: JSON (also a value on each line), what begins with a guard such as `for(;;);`, pages, and what is named as data or as a text with `nosniff` are not given out as a script. Any other text is, also a secret one: a website that wants to be sure sends `nosniff` or `Cross-Origin-Resource-Policy`.
- How long a failed request takes still tells a page something about names and ports, as in browsers.
- A local page may reach the local network. A public page may not: tested for 127.0.0.1, `localhost`, `::1`, 192.168.x and 169.254.169.254.
- Memory is only looked at every 50 ms and every 64 tasks: a page can go over its limit for a moment.
- Nobody else has reviewed the native functions, and there was no fuzzing.

## The 2D canvas on Linux

- The scripts are those of the Mac (`../stage/js/flat.js`, `pictures.js`). What they write down as words is painted in Blood: `../looks/canvas.blood` (words,
  paths, pictures), `canvas_mix.blood` (mixing, shadows, gradients), `canvas_text.blood` (fonts and lines), on the painter of the pages. `../page/flat.blood` is
  the border; a page has one function of it, `fGet`, and the others only when it wants a canvas.
- Words wait until somebody looks: a picture of the page, `getImageData`, `toDataURL`, `isPointInPath`. How letters are set is followed at once, for `measureText`.
- The snapshot that a texture or another canvas is made from is given back right after it was used (`handed` in `../stage/js/pictures.js`), not when it is collected: one of 1000x1000 has 4 MB.
  What a later `clearRect` over the whole canvas makes empty is never painted. More than a million words, or 64 MB of pictures in them, are painted at once.
- Every list is looked at as a whole before anything of it counts, and every number is held between +-10,000,000.
- No canvas in 2D starts the process of the graphics card. Pictures for WebGL and WebGPU are sent there (`far.js`: `send`, `fetched`).

## Learned

- What is made for JavaScript must lie on the stack or be protected. Strings in a `Vec` were collected and the process crashed much later in another place.
- When the time limit ends a script, JavaScriptCore can tell so only at the next call, and reading a property then gives `undefined`. Calling that crashes. So `owl()` looks before it calls.
- The global object cannot get another prototype, and a context with a class of our own loads no modules. So the names of elements lie on the window itself.
- JavaScriptCore asks its loader also for the module that it was just given.
- `import(` can be a method: `import(a) {`.
- JavaScriptCore copies the text of each `JSStringRef` that is run. Our code is therefore kept as one `JSScript`, which all worlds of the page run: handing it over as a text cost 0.6 MB each time.
- Pages replace functions of the language, some by ones that only throw. Our code uses them everywhere, and copies of all would cost each page something. So nothing happens until our own code fails for the first time: then a clean context gives the functions back (`heal` in `page.blood`, `owl.heal` in `base.js`), and the task runs once more. After 50 such failures the page ends.
- Custom elements hear what is meant for them from a row of their own for each element (`react` in `nodes.js`), as the standard has it. One row for all gives another order as soon as one call leads to the next.
- A window of its own (`open`, `target=_blank`, an unknown name) goes to the keeper as `move` with `new`, and only within 5 s after the agent did something, once for each time. What a page opens by itself is left out, with a line in its log.
- JavaScriptCore can map our code from a file (`memoryMappedFromASCIIFile`), but an empty page then takes 10.5 MB instead of 10.35. Leaving out comments when building saves 0.08 MB.
- `document.write` runs scripts at once, as soon as all elements of what was written have their ends. What is still open waits for the next text or the end of the script. In `<head>` the first thing that does not belong there ends the head and begins the body, as a parser does; what the page still has for its head goes there, too (`place` in `js/build.js`). An element that one script leaves open is closed at the end of that script, unlike in Chrome.
- What a page writes must never look like what this program writes: `[12 button`, or lines such as `(owl-engine: `. `honest` in `agent.js` looks through everything that shows nothing, by its kind in Unicode and not by a list.
- The slowest things were ours, not the pages': `document.styleSheets` and `getComputedStyle` walked the whole page on each call. Measure with `OWL_WORLD_SAMPLE` first.
- Lists that follow the document (`children`, `rows`, `cells`) have fields and share their functions. When each had functions of its own, a script that asked every row of a table with 10,000 rows for its cells took 3.5 MiB more (52.7 to 49.2 MiB for page process and keeper on Linux).
- Each collection of garbage visits the whole heap when the JIT is off, and pages like those of news made 35 of them. How often it runs (`miniVMHeapGrowthFactor`) is the choice between memory and time.
- A collection beside the script (`JSC_useConcurrentGC`, on by default) costs memory here: each call of a function of ours lets go of the lock of JavaScriptCore, the collection goes on for longer, and what is made in the meantime is kept. Without it, 20 recorded pages, 5 runs in turns (2026-12-28): the peaks together 739 -> 721 MB, npr.org 115.8 -> 111.2, bbc.com 103.4 -> 95.7, github.com 44.8 -> 42.2, vercel.com 37.7 -> 38.1 (within its spread); processor 11.2 -> 10.9 s. `JSC_forceMiniVMMode=1` changes nothing (456.1 against 455.8 MB on 17 pages).
- `JSStringCreateWithCharacters` always makes two bytes for each letter. Only `JSStringCreateWithCFString` takes one.
- `JSStringGetUTF8CString` leaves out half a character at the end of a text without a word.
- Making a sandbox costs 5 ms and 2.8 MB whatever its rules are; `malloc` gives that memory back only with `MallocSpaceEfficient`.
- Shorter code of our own brings nothing: with all names and spaces shortened the world started as fast as before.

## Sizes and places

`js/gauge.js`, `../page/gauge.blood`. A page that only runs is not styled and not laid out. The first script that asks `offset*`, `client*`, `scroll*`,
`getBoundingClientRect`, `getClientRects`, `elementFromPoint` or the width or height in `getComputedStyle` starts `looks` in the page process: it fetches
the style sheets, waits for them, and answers what Chrome answers. Any other property starts it, too, when the page has sheets in files that were not fetched yet; `cssRules` of a `<link>` fetches that one file. After that only what has changed is worked out again, at the next question. When the
page is calm, or packs itself for a picture, all of it is given back.

- **Scripts do not wait for the style sheets before them**, as browsers let them, but only when they ask for something that depends on them. To wait always would cost the 21 recorded websites 146 files, 2.0 MB and 18.7 s of waiting in all (0.25 to 1.6 s for most, 8.6 s for Stripe). `load` of a `<link>` comes without the file.
- Observers alone do not start it. `ResizeObserver` measures when an entry is read; `IntersectionObserver` still guesses, so that what loads late is there to be read.
- Limits for one page: 8 s of waiting for sheets, 4 s of work, 20 MB of sheets, 150,000 nodes. After 4 s the last answers stay and new ones are guessed; the log says so.
- Fonts are not fetched for it: letters are those of the system.
- A picture without `width` and `height`, down to three windows from the top, is asked for as `for: "size"`: `../keeper/size.blood` reads PNG, JPEG, GIF, WebP, AVIF, BMP, ICO and
  SVG until it knows both numbers, 256 KB at most, and breaks the load off. The page is told these two and nothing else, and only of what `<img>` could have shown it. No `load` comes from it.
  Nobody waits: until then it is 0, as in a browser that still loads. 200 for one page. Pictures in `data:` are not measured.
- `getScreenCTM` and `getCTM` give the real way from an element of a drawing to the window (`Page.drawn_way`). Charts turn each move of the mouse around with it; with `null` they stopped in the middle. What is not shown has one, too, as in Chrome.
- After a change `Gauge.compare` looks for what was moved only in blocks of 256 nodes that were written to since the last time (`Tree.stir`, `is_stirred`).
- `Range` has the frames of its elements and of all its letters (`rangeFrames` in `js/ranges.js`), also the place between two letters. Unlike Chrome: an inline element gives one frame for each line, not one for each text in it; and a place behind a space that a line swallows is there.
- Frames of the same website are measured, too, each from the first question about something in it, 24 for one page. Their window is as large as the frame, so `@media`, `vw` and `innerWidth` there are those of the frame.
- Of 20 recorded pages 8 never ask. Work: NPR 0.9 s in 572 rounds, Stripe 0.44 s in 74, GitHub 0.1 s in 3, all others less. Together 1,013 -> 1,058 MB and 17.0 -> 19.1 s
  of processor time, of which a part is Stripe's canvas, which is as large as it should be now.
- Check: `python3 -I checks/sizes.py KEEPER`; the right numbers in `sizes.json` are those of Chrome.

## Scrolling and the hand of the agent

`js/scroll.js`: how far something is scrolled is written down at the element, and made right when somebody reads it: only `looks` knows where it ends. A page that only scrolls is not laid out.
A picture shows the window as it is scrolled; one of the whole page or of an item begins at the top.

`js/hand.js`: one mouse with a place. `click` brings the item into the window, looks what is seen at its middle, then at four more points, and sends there what Chrome sends, in Chrome's order.

- Something else lies there: nothing is clicked, and the agent is told what it is. That is looked at once more when the mouse has arrived.
- An item without a place (it takes no room) gets the events without a place, as before.
- `mouse`: hover, a click at a place, a drag, the wheel. Places are those of the last picture, also of an area, of a part and of a large one. A drag goes in steps of 20 points, one for each frame.
  `setPointerCapture` works, so scenes can be turned.
- `double`, `button` (right, middle) and `keys` (Shift, Control, Alt, Meta held down). The second click of two is not done when the first has put something else there. A link opens in a tab of its own
  with Meta, Control, Shift or the middle button. When the page has no menu of its own for the right button, the answer says so. Control is a plain click, as on Windows and Linux: the engine doesn't claim to be a Mac.
- Frames of the same website: the page, its frame and one inside of that each hear what Chrome tells them, with places of their own window. While a button is down only the document where it went down hears of the mouse. The focus is one for all of them.
- A picture has its fonts and its pictures, the page that is measured doesn't, so both can be laid out a little differently. The picture therefore says where links, buttons, fields and drawings are in it, and
  a place on one of them goes as far into the same one in the page. When something else is at that place now, nothing is done.
- Not there: dragging with `draggable` and files, marking text, and frames of other websites.
- On a page that is shown as on a telephone the hand is a finger (`tapAt` in `hand.js`): pointer and touch events first, and then, unless the page keeps the touch, what a mouse would do there.
- Check: `python3 -I checks/hand.py KEEPER`; the lines in `hand.json` are those of Chrome for a real mouse and a real finger.

### The window and the screen

`view` in the messages `open` and `draw`, and the message `view` for an open page: `w`, `h`, `scale`, `touch`, `dark`, `still`. The page checks all six again (`win.set` in `style.js`), and so does Blood (`side_of`, `dots_of`).

- `win` is the one place that knows them. `win.w0`, `win.h0`: the screen. `win.w`, `win.h`: what the page is laid out for. With `touch` that is what `<meta name=viewport>` says, and 980 wide without one, as in Chrome.
- A new view: styles and layout anew, then `resize` for the page and its frames, then `change` of each `matchMedia` whose answer is another one, then a picture frame. Nothing is loaded again.
- A picture has `scale` points for each of the page, fewer when it would get too large. The answer says how many.
- Check: `python3 -I checks/view.py KEEPER`; `view.json` is what Chrome says for the same pages.

## Sound

`sound.js` has `AudioContext` and its nodes without a sound: time goes on, nodes connect, numbers move as they were told to, and `ended` comes when it should. Nothing is computed, played or recorded, so an `AnalyserNode` hears silence. `decodeAudioData` reads uncompressed WAV files; everything else is refused with `EncodingError`. `OfflineAudioContext`, `AudioWorklet`, `ScriptProcessorNode` and microphones are missing, because their result would have to be true. All of it is made when a page first asks for one of the names. `requestPointerLock` refuses with `NotAllowedError` and `pointerlockerror`.
