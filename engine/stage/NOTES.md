# Stage: 3D and 2D drawing for our engine, without Chrome

A Rust library (`owl_stage`) that gives a page `canvas.getContext('webgl' | 'webgl2' | 'webgpu' | '2d')`, `navigator.gpu`, `OffscreenCanvas`,
`ImageBitmap`, `Path2D`, `FontFace` and copies of values between threads, and a small program (`owl-stage`) with a host of its own for tests. It began as
the trial in `experiments/stage`. The interface is `src/host.rs`: read that first.

    cargo build --release
    owl-stage --root FOLDER --shot picture.png FOLDER/page.html      (--help tells the rest)
    OWL_STAGE_THREE=folder/of/three cargo test --profile quick       (without the variable the scenes are left out)

WebGPU goes through `wgpu` 31 (it translates and checks the shaders). WebGL goes through the ANGLE that is part of macOS. The scripts run in
JavaScriptCore of macOS. Without the JIT entitlement they are interpreted; with `checks/jit.plist` the JIT works.

## What works, with numbers

| | before (trial) | now | Chrome 161 |
| --- | --- | --- | --- |
| Khronos tests for WebGL 2, files without a fault | 246 of 307 | 298 of 307 | 306 |
| the same for WebGL 1, every third file | none | 230 of 252 | 223 of the 235 that ended |
| web-platform-tests `html/canvas/element`, without those that compare pictures | none | 976 of 1054 | 1027 |

In all three lists the tests that need a video, SVG pictures or the network fail here. The folders for layers, filters, wide colours and video, and 74 tests
that compare two pictures, were not run.

Memory from outside (`footprint`, all processes), MB at the end of drawing / 3 s later, middle of three runs, 1280x800:

| | trial | now | trial, JIT | now, JIT | Chrome |
| --- | --- | --- | --- | --- | --- |
| cube, WebGPU | 206 / 116 | 156 / 66 | 241 / 141 | 191 / 88 | 394 / 284 |
| helmet, WebGPU | 511 / 308 | 469 / 262 | 572 / 344 | 526 / 299 | 916 / 692 |
| scene of the checks, WebGPU | 238 / 183 | 231 / 142 | 281 / 225 | 276 / 186 | 441 / 406 |
| 5,000 meshes, WebGPU | 391 / 292 | 377 / 265 | 578 / 385 | 596 / 374 | 667 / 555 |
| cube, WebGL | 162 / 74 | 130 / 42 | 197 / 91 | 169 / 57 | 395 / 279 |
| helmet, WebGL | 323 / 229 | 289 / 195 | 405 / 250 | 363 / 216 | 704 / 592 |
| scene of the checks, WebGL | 180 / 133 | 145 / 98 | 200 / 152 | 166 / 117 | 403 / 360 |
| 5,000 meshes, WebGL | 250 / 184 | 216 / 149 | 355 / 214 | 359 / 178 | 563 / 414 |

Pictures a second with 5,000 meshes, measured while other programs kept the Mac busy (so lower than in the trial's notes; compare only within a row):

| | trial | now | trial, JIT | now, JIT | Chrome |
| --- | --- | --- | --- | --- | --- |
| WebGL | 9.3 | 9.7 | 53.0 | 89.9 | 102.9 (another evening) |
| WebGPU | 3.9 | 3.8 | 19.6 | 34.2 | 33.1 (an hour before, when we had 29.9) |
| WebGPU without shadows: the same work in all (see "Speed with many objects") | 5.9 | 6.3 | 32.6 | 41.9 | |
| WebGPU in a render bundle | 20.3 | 21.1 | 55.5 | 54.0 | 63.5 |

The other scenes run at more than 1,000 pictures a second everywhere. 

In the scene with render bundles 8 points of the picture are off by more than 2, up to 63. That is one of the four samples for smooth edges (255 / 4), always at the same places; without bundles there are 4 such
points, up to 11. So it is how the edges are rounded and not a fault of the bundles.

Pictures against Chrome, points that are the same: cube 100 %, helmet 99.99, 5,000 meshes 99.99; WebGL: 99.97, 99.66, 95.82. The rest is off by 1 of 255, with 5,000 meshes in WebGPU by up to 11. Render bundle: 99.98 %, single points by up to 63.

Loaders in workers (`three.js`: a Draco model of 34,834 points and two KTX2 textures, Basis in WebAssembly): 1.0 s without the JIT, 0.23 s with it,
0.17 s in Chrome; 151, 207 and 387 MB. The picture is the same as Chrome's within 1 of 255. WebAssembly works without the JIT, interpreted. A worker takes 5 MB before it loads anything (8 workers: 51 MB instead of 10).

## How it is built

| file | |
| --- | --- |
| `src/host.rs` | the interface, with all that a host must do |
| `src/check.rs`, `src/memory.rs` | sizes and offsets that a page gives; what all threads together may use |
| `src/gpu.rs`, `src/lean.rs`, `src/shade.rs`, `js/webgpu.js` | WebGPU; the second saves the memory of attachments, the third gives shaders an output that Metal needs, and functions their storage textures |
| `src/gl.rs`, `src/lane.rs`, `js/webgl*.js` | WebGL; the second is the thread for long lists |
| `src/flat.rs`, `src/letters.rs`, `src/quartz.rs`, `js/flat.js`, `js/colors.js` | 2D and text, on Core Graphics and Core Text |
| `src/picture.rs`, `js/pictures.js` | picture files, `ImageBitmap` |
| `src/parcel.rs`, `js/clone.js` | `structuredClone`, also between threads; canvases that a worker draws |
| `program/` | the test host: a document that only remembers, workers, sandbox |

Calls of WebGL, WebGPU passes and 2D are written into a list of 32-bit words in the script and given to Rust in one call. Rust reads the list as something
a stranger wrote: every number in it may be wrong.

**2D stays as it is.** It is finished and tested, but new work goes into the painter in `looks/` (Blood), which will take its place. What a canvas needs from that painter:
a matrix, clip and all of the state saved and restored (the page may do so 20,000 times deep); fill and stroke with both fill rules, dashes, joins, caps; solid
colours, linear, radial (two circles) and conic gradients, patterns with their own matrix and four ways to repeat; all 26 `globalCompositeOperation`, of which
`copy`, `source-in`, `source-out`, `destination-in`, `destination-atop` also change what lies outside of the shape; `globalAlpha`; shadows with a blur of half the
`shadowBlur`, not changed by the matrix; pictures with and without smoothing; reading and writing points that are not multiplied with alpha, exactly; whether a
point is in a path or a stroke; the measures of a text (width, ink box, ascent and descent of the font, base lines), alignment, direction, letter and word
spacing, small capitals; the outline of a text for `strokeText`. `src/flat.rs` lists its 17 commands at the top: a painter that takes the same list needs no change in `js/flat.js`.
Core Graphics was taken because it adds nothing to the program, has the fonts of the system with fallback and colour emoji, and a page with a 2D canvas takes 18 MB.

## Less graphics memory

* **WebGPU attachments without memory** (`lean.rs`). A multisampled or depth texture that every pass clears and none reads has no memory of its own. When a later
  command does need what was in it, the passes since the last clear run again from kept commands, now with memory. 370 random pages gave the same points in
  all textures with and without it. `OWL_STAGE_PLAIN=1` turns it off. A page that writes every picture into a texture that the passes read makes the attachments
  ordinary ones: replaying would see the new content.
* **WebGL**: the multisampled canvas uses `GL_EXT_multisampled_render_to_texture`.
* **`Stage::rest`** gives back what can be made again.

Middle of two runs, no JIT, MB at the end / at most / 3 s later:

| | before | after |
| --- | --- | --- |
| cube | 204 / 212 / 113 | 157 / 164 / 66 |
| helmet | 511 / 586 / 306 | 468 / 550 / 260 |
| scene of the checks | 271 / 367 / 182 | 228 / 331 / 139 |
| 5,000 meshes | 429 / 437 / 324 | 379 / 397 / 266 |
| cube, WebGL (one run) | 160 / 167 | 129 / 140 |
| helmet, WebGL (one run) | 319 / 388 | 290 / 358 |
| 5,000 meshes, WebGL (one run) | 251 / 288 | 207 / 242 |

Standing still for 6 s, without and with `rest`: cube 67 and 64, scene of the checks 143 and 118, helmet 263 and 241, cube WebGL 42 and 42, helmet WebGL 196 and 199.

## Speed with many objects

The profile of 5,000 meshes in WebGL with the JIT: 43 % of the main thread was ANGLE and Metal, the rest scripts. So lists of more than 16,384 words go to a thread
(`lane.rs`); any call that needs an answer waits for it. 54 became 86 pictures a second, Chrome had 94 on the same busy evening. It costs about 10 MB, and only in such pages.
Without the JIT 90 % is three.js itself, interpreted: 8 became 10. No work on our side changes that.

WebGPU:

* **The trial was not faster.** three.js draws its shadows again only when `requestAnimationFrame` has been called since. The trial called it half as often, so it left out
  the shadows of every second picture: 386,000 draws in the measured time, where Chrome and we make 480,202. The saving of attachments costs nothing (the same number of instructions with
  `OWL_STAGE_PLAIN=1`). When comparing speeds, compare the draws too, and instructions (`/usr/bin/time -l`), which do not depend on what else the Mac does.
* `Gpu` goes to a thread of its own (`lane.rs`) when a list is long: `finish`, `submit` and writes run there while the script makes the next picture. With an open error scope it stays here,
  because wgpu keeps those for each thread. `OWL_STAGE_FAR=1` sends everything there, for the tests: the random pages must give the same.
* Small `writeBuffer`s (three.js: 14,000 in a picture, of 12 to 16 bytes) wait in one list for each device. Everything that could notice sends the list first.
* `createView` gives the same view again for the same description. three.js makes them for each pass, and each had to wait for the other thread: 55 % of the time with render bundles.
* Memory at the end of a short run with the JIT differs by 20 MB from run to run: it is what the scripts left and the collector has not yet taken. After 160 pictures it is the same as in the trial.
* Without the JIT the write list is no gain (1 % more instructions); with it 30 % fewer. Only views made without an error are shared: a page must hear of a wrong one each time.
* Next: with the JIT the thread of wgpu is now the slower one (20 ms a picture): half is `finish`, which sets every group again, a quarter the single copies of the small writes.

Where our own scripts spend time in one picture of the 5,000 meshes in WebGPU without the JIT (259 ms; 1,736 samples): `writeBuffer` 4.7 % (about 12 ms, a third of it in `List.room`, which since then is only called when the list is full: 15,000 writes of 16 bytes take 8.5 ms instead of 10.1, best of 60, five runs each), `setBindGroup` 1.0 %, `setVertexBuffer` 0.8 %; all our scripts
together 8.6 %. The library's side takes 4 % on the same thread, and its own thread, which draws at the same time, is busy for 6 %. The rest is three.js in the interpreter.

## Safety

* Sizes, offsets and counts from pages are checked in Rust with whole numbers that cannot overflow; ANGLE runs in its WebGL mode with robust access, wgpu with its
  checks on. Limits for memory (all threads together), things, contexts and points: `Limits`.
* **Passes count as memory too.** Metal takes about 125 KB for a command buffer, and wgpu makes two for each pass. Before, a page could take half a GB for each device without being asked,
  and wgpu gave up the device at 4,096. Now a list that has too many (about 2,000 passes that were not sent) is refused with an out-of-memory error, and the device stays. Chrome takes longer lists.
* **Compiled shaders are kept** with `--shaders NAME`: one folder that Metal may write, made for this name. First picture of the helmet, WebGPU: 7.7 s in the sandbox without
  it, 0.8 s with it from the second start, 1.9 s without a sandbox. Scripts cannot reach files at all. A page that broke into the process could change only the shaders of its own name:
  give each site its own, and none to private windows.
  `owl-keeper` deletes these folders when it ends, on purpose: no trace of a website stays on the disk. So the first picture of a page costs its compiling once in each keeper (threejs.org: 1.8 s, then 0.12 s).

### Wrong lists (`checks/fuzz.py`, `tests/fuzz/`)

The page gets the functions of Rust that pages never see, and calls them with changed lists, wrong lengths, huge numbers and things that are gone; two devices and a third without pipelines, both
threads, workers that are stopped, and with `--cut` pages that end in the middle. `cargo test` runs a few. Many, with the address checker of the compiler (it needs a nightly Rust):

    RUSTFLAGS="-Zsanitizer=address" CARGO_PROFILE_QUICK_OVERFLOW_CHECKS=true CARGO_PROFILE_QUICK_DEBUG_ASSERTIONS=true \
      cargo +nightly build --profile quick --target aarch64-apple-darwin --bin owl-stage
    python3 checks/fuzz.py target/aarch64-apple-darwin/quick/owl-stage gpu 1 40

Found and mended: a page that ended with an open error scope made the program panic; `glGetIntegerv` could write 168 bytes into 16 (only with a number that our scripts never send); negative
offsets were taken as 0; the memory of passes, above. The checker sees only our Rust code. ANGLE, JavaScriptCore and Metal belong to macOS and are not checked inside.
Changed lists are not *sent* where a device has pipelines, because a changed number could keep the card busy without an end. So wrong draws that reach the card are not covered.

### The sandbox (`program/sandbox.rs`), attacked with `checks/attack.py`

108 of the things tried are refused. A process with the graphics card can reach **one thing more** than the same process without: the driver of the card (and the compiler for shaders).

| Open | Needed for | Tried | Result |
|---|---|---|---|
| driver `AGXDeviceUserClient` | all drawing | the types 0 to 8 of every driver with a telling name | only type 5 of the card opens; `IOSurfaceRoot` and type 7 were open before and are closed now |
| service `MTLCompilerService` | shaders | 43 services: pasteboard, screen, sound, camera, keychain, preferences, launching, ... | all others refused, `com.apple.fonts` and the list of users too since text does not need them |
| 9 properties in the registry of drivers | Metal chooses its driver by them | serial number, hardware UUID, MAC address | refused. The names of the kinds of drivers can be listed, without the card too |
| `/System`, `/usr/lib`, `/usr/share` | libraries, fonts | home folder, `/etc`, other volumes, the same by `/System/Volumes/Data`, whether a file exists | refused |
| the page's folder, the program's own | the page; emoji need the second | writing there | refused |
| the folder for shaders of this name | first picture 7.7 s -> 0.8 s | the folder of another name | refused |
| `hw.*`, `kern.os*`, a few more | libraries | host name, `kern.uuid`, names of the users, list of programs, their arguments | refused. The model of the Mac can be read |
| nothing of the network | | TCP, UDP, listening, names | refused |
| nothing of other programs | | starting, `fork`, signals, memory, paths | refused |
| graphics memory of others | | 256 MB of new memory looked through; textures and events to share | all zero; refused |

Open and not wanted: System V shared memory can still be made (macOS does not refuse it with `ipc-sysv*`): two processes that were both broken into could talk through it.
Memory can be made executable; whether that works is decided by how the program is signed.

**The driver is the weak place.** It is large, runs in the kernel and is not ours. A page that breaks into the process can talk to it directly. So only pages that ask for 3D should have it.
All was tried on one Mac (M4, macOS 27.3). Other cards may need another class or property: then there is no picture, not less safety.

### Work that takes long on the card

Tried only with shaders that end, up to 1 s, one at a time.

* It is noticed after `Limits::seconds` (5): at 0.3 s after 0.30 s with WebGPU and 0.6 s with WebGL, also when the page does not wait for the card. Then `turn` or `before_picture` give
  `Stage::TOO_LONG`, and the host must leave **at once with `_exit`**: tidying up would wait for the card.
* The process is gone 2 ms after it is killed.
* Another process that draws 60 pictures a second meanwhile: with 0.8 s of compute work its slowest picture took 43 ms and none was lost; with 1 s of pixel work up to 142 ms, and 9 of 181 were lost.
* **Not tried: work without an end.** What macOS does then with the card and the screen is not known from us.

**Not safe yet**
* **There is no second process that ends a page which hangs in the driver.** If a call into Metal never comes back (or `gl.finish` waits for long work), nothing here helps. The process that starts
  the page should want a sign of life every few seconds and else end it.
* ANGLE and Metal run in the process of the scripts. In Chrome they are in one of their own. A fault in ANGLE is a fault in the page's process, so there must be one process for each site.
* The limit for the memory of the whole process is looked at every 20 ms while scripts run. A page can be some hundred MB over it before it is ended.
* `sandbox_init`, `_set_user_dir_suffix`, the module loader and the time limit of JavaScriptCore are not documented by Apple.

## Workers

Each has a thread, a script context and a `Stage`. `program/worker.rs` shows what a host does. `Parcel` carries the copy: a text, bytes, pictures and the canvas that was moved. The picture of such
a canvas is copied only when somebody looks at it, in the next `turn` of the worker.
Missing: `MessagePort` and `SharedArrayBuffer` in a parcel, `SharedWorker`.

## Frames

A frame of the same website that has scripts has a script context of its own, so it needs classes of its own: `gl instanceof WebGL2RenderingContext` must be true there, and arrays that we give must be those of the frame.
So the scripts of the stage run once more in that context (`stage('more', page)`), when the frame first asks for a canvas. Behind them is the one `Stage` of the page: one graphics card, one set of numbers, one sum for all limits (memory,
16 devices, 16 contexts of WebGL). Only the stage of the page hears from Rust, and hands on what it hears (`js/frames.js`); a page without such frames has none of this. Canvases and pictures can be handed from one frame to another. When the
frame goes, its contexts are lost, its fonts go, and its devices end as soon as the card has done their work; then nothing holds its script context any more. Measured (Apple M4, middle of three): a page with a small frame 14 MB,
the first canvas in a frame 1 to 6 MB more. Frames of another website have no scripts here, so no 3D. Fonts that scripts add are known in all frames, which is wrong, but harms nothing. `join/frames.py DIR` tests it.

## Learned

* JavaScriptCore can never move a buffer whose bytes were once given to native code: `transfer()` then copies and the old one stays usable. So `clone.js` gives Rust a buffer of its own. A buffer that was uploaded with `bufferData` and then transferred is not emptied, unlike in Chrome.
* WebAssembly's promises come through the run loop of the thread: a host must let it run (`CFRunLoopRunInMode` with 0 s) also in workers.
* wgpu 31 notes discarded contents when commands are written, not when they are submitted. A page that submits in another order than it wrote may see zeros where Chrome shows content.
* `wgpu-hal` ignores `MemoryHints` on Metal. Nearly all memory beyond the textures belongs to Apple's driver, and it gives it back about 3 s after the last picture.
* Vertex attributes and more: macOS's ANGLE is older than Chrome's. `shader-with-double-underscore` and `gl-uniform-unused-array-elements` fail because of it.

## What is missing

1. For real pages: video as a texture, SVG pictures (also with `foreignObject`, as three.js uses for HTML in a scene: that stays black), pictures from the network: they come from the document (`page.picture`).
2. WebGPU with many objects is slower than Chrome (above), and three.js without the JIT is slow whatever we do.
3. WebGL: 9 files of WebGL 2 (3 need video, 1 the network, `tex-image-10bpc`, reading a framebuffer that is written, multisampled sRGB copies, two that end early), `getContext` with `xrCompatible`; WebGL 1: writing into depth textures should be refused.
4. 2D: `filter`, layers, `color-mix()` and relative colours, Display P3 and float16, `lang`, `drawFocusIfNeeded`. Not to be added here.
5. Other systems than macOS on Apple chips.

## Linux, so far

It draws there with Vulkan in software: Mesa's llvmpipe and SwiftShader. No real card was tried. These drivers write code and run it, which the page process may never
do, so the card has a process of its own there, `owl-card`. A 2D canvas is missing (`src/without.rs` says so).

- The keeper starts `owl-card` when a page first draws, one for each page process, and stops both together. A page without 3D has none.
- Both sides share a piece of memory that the keeper made and sealed, so neither can change its size, and a socket that only says whether the other one lives
  (`../box/src/line.rs`). The page's half is `js/far.js` with `../page/card.blood`, the card's half `src/far.rs`. All lengths are copied out of the shared memory before they
  are looked at.
- The page and each of its workers that draws have a part of that memory, and a thread in `owl-card`: at most 9.
- Most calls get no answer and nobody waits for them; what was wrong comes with the next turn. Buffers and bind groups of WebGPU get numbers that the card gave before,
  many at once. Known difference: a mistake in the description of a bind group, which a Mac throws at once as
  a `TypeError`, is a `GPUValidationError` there and goes to the page's open error scope.
- What a script waits for the card is not its time: up to 20 s are taken off for each script, so one that asks the card without an end still ends. A single answer may
  take 20 s; after that the card counts as gone.
- On Linux a file of three.js opens no page a second time: the card can come at any time.
- When `owl-card` ends for any reason, contexts and devices are lost as the standard says, and the page goes on. It is not started again for that page.
- Page and `owl-card` have one limit together: 500 MB, and 512 more once the page has a card (`--memory` changes both). `owl-card` writes down what it takes after each
  piece of work, at most every 2 ms, and the page adds that to its own when it looks at its memory. Over the limit the page ends and `owl-card` with it; the next page
  gets new processes. While the page waits for one long call it cannot look, so the keeper looks too, five times a second, and ends both when they are more than a quarter over
  the limit twice in a row. A single buffer or texture that is larger than what the page still has on the card (512 MB in all) is refused before it is made. Until 28 December 2026 only the page's own memory counted there, so a scene could take more on Linux than on a Mac. With the common limit
  40 examples of three.js were tried on Linux: none is ended for its memory, the most was 786 MB for all processes (`webgpu_mrt`), and 39 draw their scene. `webgpu_lightprobes_complex` stays black
  there, as its script runs for more than 5 s on that machine. `join/card.py` tests the limit.
- What `owl-card` cannot do any more when it reads the first byte of a page: `owl-card --check`. It may run memory that it has written, and the page process may not.
- The cube of WebGPU: all points as on a Mac with llvmpipe, 99.99 % with SwiftShader. The same with WebGL: 99.96 % and 99.89 %.
- On a Mac several samples for each point live in the card's fast memory only (`EXT_multisampled_render_to_texture`). ANGLE over Vulkan took new memory for that with
  every picture: 10 GB in a short run. So there we keep the samples in an ordinary buffer and make points of them ourselves (`TILED`, `settle` in `gl.rs`): 79 MB.
- `angle/build.sh` makes ANGLE for Linux from one fixed commit, a7c66904, the one of Chrome 159.0.8154.112. When Chrome repairs a hole in ANGLE, this needs a new commit
  and a new build. Two builds on two computers gave the same bytes. The archive, its checksum and the link to its run are in `angle/`.
- The large scene `plain`, 13 passes with 14,000 things, comes out right, but not within the 5 seconds that the card may work on one thing: with 60 it does.

## The process for the card on a Mac

It is built, but switched off: `owl-keeper --card-beside` uses it. Without the switch a page that draws in 3D does it itself, as before, and is opened a second time for that.

- `owl-card` is the same program and the line the same as on Linux. The page process then never touches the graphics card, so its own rules stay those of a page that only reads.
- The 2D canvas is drawn by Core Graphics in `owl-card` too (`src/flat.rs`), not in the page.
- 3D can come at any time, also after a click or in a frame. No page is opened a second time.
- Waiting for the card, making shaders included, is not time of the script, up to 20 s for each script. That is so in both ways, with the card in the process of the page too (`src/clock.rs`). With 256 shaders one after the other (`compile_async` of three.js) that decides whether the scene appears: 8.5 s on an Apple M4, of which the driver takes nearly all.
- Page and card have one limit together, as on Linux.
- `join/check.py`, `join/frames.py` and `join/limits.py` take `--card-beside` behind the folder and then ask for what is right there; `join/card.py` tests the process itself.
- The start writes `sandbox_extension_issue_file failed` once to the error output. Nothing is missing because of it.

## A 2D canvas on Linux: what our own painter lacks

On a Mac Core Graphics draws the 2D canvas (`src/flat.rs`). On Linux there is none yet, and `getContext('2d')` gives `null`. The painter in
Blood (`looks/`) draws pages there already, so it is the natural base. The scripts (`js/flat.js`) can stay as they are: they send lists of
words, 17 commands in all, which `Flat::run` reads. A new reader in Blood would take the same lists. Read from the code of both, not tried:

| | There in `looks/` | Missing for a canvas |
| --- | --- | --- |
| Where it draws | a new picture over one colour, in bands | going on with the points of the last list; saved states with their cuts over several lists |
| Paths | lines, both kinds of curves, both rules for the inside | asking whether a point lies in a path or on its line |
| Lines | width, ends, corners, dashes, closed or open | a path of the page tells by a mark which parts are closed; must be passed on |
| Colours, gradients | along a line, around a middle, from a middle outwards | the gradient between two circles that are not in each other's middle; colours in display-p3 |
| Pictures, patterns | placed freely, repeated across and down, smooth | no smoothing (`imageSmoothingEnabled = false`); nothing outside of the picture, where now its edge goes on; only a part of a picture |
| Compositing | the 16 blends, `lighter`, and one like `destination-in` (for masks) | `source-in`, `source-out`, `source-atop`, `destination-over`, `-out`, `-atop`, `xor`, `copy`; five of them also change what lies outside of the shape |
| Shadows | in the shape of a group, blurred | one for each shape, which costs a group each time |
| Text | shaping, fonts of the page, fallback, both directions, `letter-spacing` in the layout | one line without a layout: alignment, the baselines, `maxWidth`, `measureText`, the outline of letters for `strokeText`, letters turned or made larger |
| Points | multiplied with their cover, as a canvas keeps them | `getImageData` and `putImageData` with points that are not multiplied; making pictures larger and smaller for `createImageBitmap` |

The order that brings most first: points and rectangles, paths with colours and gradients, `drawImage`, text, then compositing. three.js uses a
2D canvas mostly to turn pictures and text into textures.

## Public pages (`checks/public/`)

40 public 3D pages chosen by a rule, beside Chrome with its graphics card, on an Apple M4, 28 December 2026. First look, before any repair: all 40 open; on 25 the scene is there (three.js 23 of 24, Babylon.js 0 of 6, PlayCanvas 1 of 4,
other websites 1 of 6); 24 passed (what that means is in the README there). 8 ended at a limit: 7 at the size of files, 1 at the time to open. Middle of the most memory: 207 MB, Chrome 509.
Repaired after it: `getGamepads`, `ImageData` in workers, light that is added on a canvas with cover (`../looks`), `offsetWidth` with `transform`, and pages whose animation never let them rest (`../world`).
Second count after these repairs, same day: 30 of 40 passed, the scene is there on 32, all open; middle of the most memory 197 MB, Chrome 599. The 10 others: 7 end at the size of files, one draws SVG with `foreignObject`
on a canvas, and on two (MapLibre, plotly) the page around the scene lies differently.

**Time until a page rests.** Five three.js and PlayCanvas pages, six times each, Chrome first in three of them: middle 3.3 s, Chrome 2.4 s. (3.9 and 1.9 s in the count above are of one round in which Chrome mostly came second and found the files
closer by.) Of a page of 2.5 s the page process works about 0.5 s (aurora 1.0 to 1.4 s, there the missing JIT shows); the rest is waiting for the network. With all files on this Mac the same pages rest after 1.0 to 2.3 s, Chrome after about 1.2 s.
In `webgpu_tsl_earth` with files from here: 0.3 s building of shaders by Metal, 0.15 s pictures, 0.66 s waiting. What was ours: pictures asked for before the first canvas was there were loaded one after the other, with the page standing still.
They now load at the same time on every page that has the card (`join/pictures.py`, `/early`): 2.23 s before, 1.84 s after, with files from here and 0.1 s delay for each. On the real network single rounds differ by seconds, so the gain cannot be shown there.

**A card that does nothing.** The virtual card of a computer at GitHub gave pictures of zeros and no error. So behind each picture that is read back the card also copies four known bytes; if they are missing, the error says that the card did not
do its work. `mapAsync` of a page is not covered. Tests that need a real card are `ignored` in cargo and run with `checks/cards.sh`.

**What the JIT would change.** Scripts that compute something for each of many points in each picture. Point cloud of PlayCanvas: `open` takes 4.2 s without, 1.8 s with it. `webgpu_lod_transition` of three.js: 50 to 60 ms for a picture without,
18 ms with it, Chrome 17 ms. Both can be used without. In the second about 29 % of the time of the main thread is spent waiting for the other thread in `destroy`, for the canvas texture of the last picture. That is ours, and open.

**Examples of three.js with WebGPU.** All 225 were looked at, by eye, on one Mac, 28 December 2026: the scene of 207 is the one Chrome shows. The other 18 are in the three tables and the texts below.
`tsl_test` is one of them: it cannot be judged. The tables say what happened on that day. Seen again a day later on the same Mac, with Chrome's scene: `compile_async` and `vxgi_sponza`. `demo_hall` and `renderer_pathtracer` got further and are still ended at a limit.

The first 80 (`--kind gpu`, numbers 0 to 79 of 225, chosen by the rule in run.py, r188, Apple M4, 28 December 2026, beside Chrome with its card). The scene of 75 is the one Chrome shows,
judged by eye (the rule is in checks/public/README.md); 17 of those that differed were tried again with the same number of pictures: movement, or texts and panels of the page, are the cause in 16. In `compute_particles_rain` the drops fall in other places; why is not proved. The other five:

| Example | What happens | Cause |
|---|---|---|
| `struct_drawindirect` | draws nothing | It asks for more instances in an indirect draw than its buffers have. The WebGPU library draws nothing then, Chrome draws. The check cannot be switched off alone: it also guards indices. |
| `impostors` | black | needs more than the 500 MB of graphics memory a page may have (Chrome: 1.45 GB for all) |
| `generator_city`, `postprocessing_ssr_stochastic`, `meshlets_instanced` | the page is ended | more than the 1012 MB a page may have in all (Chrome: 1.2, 2.4 and 1.7 GB); the first also makes shaders for longer than 5 s |

Numbers 80 to 159, same day, same rule: the scene of 73 is the one Chrome shows. The other seven:

| Example | What happens | Cause |
|---|---|---|
| `vxgi_sponza` | the page is ended | more than the 1012 MB a page may have in all (Chrome: 2.0 GB). 275 MB of it were decoded pictures that the card had already; these are let go now, it takes 860 MB and the scene is Chrome's. On Linux with the software driver it still takes too much |
| `lightprobes_sponza` | not known | after 300 pictures the picture is still black in both browsers; nothing is reported as missing or wrong |
| `compile_async` | a script was ended after 5 s | 256 shaders were made in one script, and that counted as its time; repaired since, and the scene is Chrome's |
| `renderer_pathtracer` | black | its shader hands a storage texture to a function that writes to it; naga refuses that ("Not a global variable"). Repaired since. With 50 pictures it draws on Linux with 746 MB; on a Mac with 300 pictures the page is ended with more than 1012 MB, why is not looked at yet |
| `compute_reduce` | draws nothing | wants `subgroups`, which naga 31 does not read |
| `meshlets_meshes`, `performance` | the page is ended | more than the 1012 MB a page may have in all |

Numbers 160 to 224, same day, same rule: the scene of 59 is the one Chrome shows. `tsl_test` could not be judged, as its files are not in the package. The other five:

| Example | What happens | Cause |
|---|---|---|
| `custom_fog` | a script is ended after 5 s | its terrain is computed in the script (`ImprovedNoise`, `thermalErode`, `ForestGenerator`): 13 s without the JIT. With 40 s allowed the scene is Chrome's |
| `demo_hall` | a script is ended after 5 s | with 40 s allowed the scene is Chrome's, but one shader was refused, as naga does not work out `mix` of plain numbers; repaired. Then its 18 s of making pipelines and 5 s of script were one script without a pause; they have pauses now. What is left is the baking of its light, over 5 s of script in one go |
| `meshlets_dag` | a script is ended after 5 s | with 40 s allowed also: meshopt's `simplifyAttr` and `buildMeshlets`, in WebAssembly without the JIT, take over a minute |
| `meshlets_impostors` | a script is ended after 5 s | over 30 s without the JIT: meshopt's `buildMeshlets` in WebAssembly, and the noise of its terrain (Chrome takes 5.1 GB for it) |
| `materials_texture_html` | the texture is black | needs an SVG picture with `foreignObject`, which is missing |

Modules of WebAssembly in real pages, each with the picture of Chrome: Draco, Basis and KTX2, meshopt, Rapier, Ammo, Jolt. Without the JIT the physics is slow. One step of a heap of 800
bodies, ms for each picture, one run of 100 pictures on an Apple M4, same steps, and the one body compared is at the same height at the end as in Chrome:

| | in WebAssembly | matrices, 800 bodies | three.js and the calls | waiting for the card |
|---|---|---|---|---|
| Rapier, ours | 113.8 | 2.8 | 0.4 | 5.0 |
| Rapier, Chrome | 5.6 | 0.2 | 0.2 | 5.5 |
| Jolt, ours | 222.3 | 2.9 | 6.9 | not measured |
| Jolt, Chrome | 9.7 | 0.2 | 0.2 | not measured |

So 93 and 96 % is the interpreter of WebAssembly itself, one call for each step. A call from a script into WebAssembly takes 35 ns, each heap is one draw, and the two settings of JavaScriptCore that could be tried without the JIT made no difference.

## Licences

`owl-stage` itself is under MIT or Apache-2.0, as you like, as the rest of the engine. Everything it is built from may be used with it: MIT, Apache-2.0, or a choice with one of them (wgpu, naga, image, png, gif, zune-jpeg, serde, half, objc2 …);
Zlib only: foldhash, zlib-rs; ISC: libloading; Apache-2.0 only: codespan-reporting; BSD-3-Clause or Apache-2.0: moxcms, pxfm; Unicode-3.0 beside MIT: unicode-ident (only while building).
`cargo metadata` gives the whole list. ANGLE (BSD) and JavaScriptCore come with macOS and are not shipped.

Only in the build for Linux: ash, gpu-allocator, presser, allocator-api2 (MIT or Apache-2.0), ordered-float (MIT), spirv (Apache-2.0). The lock file also names
crates for Windows and Android, which are never built.

## Joining with the page process

The page process is in Blood (`../page`), and Blood cannot call an address. So `src/border.rs` exports **one** C function, `owl_stage`, in the form in which JavaScriptCore calls functions. Blood loads the library, wraps the address with `CFn.from_raw`, makes a script function of it, and our own scripts call it. No address, length or thing of Rust crosses the border; faults are exceptions. The page's side is in `../page/stage.blood` and `../world/js/draw.js`, the keeper's in `../keeper` (its README tells how a page gets the card). `join/check.py DIR`, `join/pictures.py DIR`, `join/frames.py DIR` and `join/limits.py DIR` (the lines that tell an agent which limit ended something) test all three together.

`cargo build --release --lib`, then `strip -x` and `codesign -f -s -` on `libowl_stage.dylib`, and lay it beside the page process.

Measured on an Apple M4, middle values, page process without the JIT:

| | without `stage` | loaded at first use | static |
| --- | --- | --- | --- |
| page process on disk | 1.72 MB | 1.72 MB and a library of 5.70 MB | 7.86 MB |
| empty page, 21 runs | 25.8 ms, 8.83 MB | 25.2 ms, 8.95 MB | 26.2 ms, 9.06 MB |
| page with a 2D canvas, 9 runs | | 38.1 ms, 13 MB | 38.6 ms, 13 MB |

**Shaders.** A triangle, from the start of the process until the page is finished, five runs:

| folder for shaders | WebGL | WebGPU |
| --- | --- | --- |
| none | 0.80 s | 2.4 s |
| a new, empty one | 0.13 s | 0.27 s |
| with this shader in it | 0.06 s | 0.06 s |

So always give a folder. There is nothing of ours to build in beforehand.

**The card only for pages that use it.** The page process starts without it (`page.card === false`). `js/closed.js` then answers what WebGL and WebGPU say of themselves from `js/known.js`, which `checks/known.py` writes down from the real thing: run it again after a change of `webgl.js`, wgpu, or on a computer with another card (the table is of an Apple M4; on another one the answers before and after could differ). The first use that needs the card calls `page.needs3d()`: the process ends and the keeper opens the page again from the same bytes, with `--with-card NAME`. After the page was finished once (`page.isLate()`) it stays, and its context is lost.

**What the card costs in safety**, `checks/attack.c` with the rules of the joined process: with the card it reaches one thing more, the driver of the graphics card (`AGXAcceleratorG16G`), besides Metal's compiler service and its own folder for shaders. Home folder, network, other programs and folders of other websites stay closed in both.

A fault (panic) in here arrives as an exception, also twice in a row: `cargo build --features for-tests` has a word for it at the border.

**What the card costs in memory** is mostly the driver's, once for each process and not to be avoided: a bare Metal program takes 47 MB with its first
drawing and 35 MB more with its first copying on the card, which every texture needs. ANGLE and wgpu are the same: 64 MB for a page with one
WebGL canvas, 105 MB when its shader reads a texture. More canvases cost almost nothing.

**Nobody looks, nothing is drawn** (`js/held.js`, `js/old.js`, on with `page.hold`; `owl-stage --wait` for tests). Whoever only reads the text of a page
never sees its canvas. So commands are kept until somebody looks: a picture of the canvas, `readPixels`, `mapAsync`, `toDataURL`, or a question that
only the card can answer. Then all is played back in the same order, one piece at a time: each waits until the card is done with the one before and is then freed, because all at once took five times the memory.
Shaders are still checked and linked at once, so errors come when they should. WebGPU runs on wgpu's `noop` back end until then: it checks everything,
gives the same numbers to things and has no driver. A canvas gets its memory on the card only then too: with two WebGL contexts ANGLE sends its
open work off at each change between them, which woke the driver (47 MB).
More than 24 MB that is kept, or 2 MB of commands alone, is drawn. Before that, `old.js` takes out pictures that the newest whole one covers: in WebGL the drawings into the
canvas, in WebGPU commands that only draw into targets which the newest picture empties first; of settings and bytes for the same place the last ones stay.
Drawings into textures stay, as a later picture may use them. `tests/pages/old.html` has 90 pictures in which old ones still count in several ways.
A fence says at once that the card is done, and `onSubmittedWorkDone` too: a page that waited for them would wait for ever. So a page that measures
its own speed while nobody looks measures only its scripts.

Where a picture is taken after all it costs no memory: at most 142 MB instead of 151 for the cube (WebGPU), 129 and 131 (WebGL), helmet 439 and 518,
300 and 333, 5,000 meshes 377 and 372, 246 and 252 (middle of three runs). Pictures and speed of drawing are the same. `perSecond` of the table below was measured before this; now such
a page counts its scripts only, until somebody looks.

| page that is only read, MB at the end / 3 s later | drawn at once | held back |
| --- | --- | --- |
| stripe.com | 173 / 98 | 117 / 89 |
| threejs.org | 78 / 49 | 26 / 26 |
| maplibre.org | 81 / 55 | 32 / 32 |
| get.webgl.org | 69 / 39 | 17 / 17 |

**Fonts of scripts**: `document.fonts` with `FontFace` for canvases; not the fonts of `@font-face`. Asking for `document.fonts` loads this library: 3.4 MB.

**Pictures of the page** (`<img>`) are fetched when a canvas wants one or a script asks for its size, and ahead when a script makes one in a page that has a canvas.
Of another website only with `crossorigin` and its consent; without that nothing is drawn, where a browser draws it and then forbids reading the canvas.
`stage.points(e)` gives a canvas as points for a picture of the page, also one that scripts may not read: it is for the painter of the engine only.
SVG pictures, videos and web fonts on a canvas are missing; `font`, `color` and `direction` of the element are not asked for.

**Whole pages through `owl-keeper`**, three.js, 1280x800, no JIT, an empty folder for shaders, middle of three runs; Chrome 161 beside it. MB: all processes, at most / 3 s after the end.

| | until the scene is done | first picture | pictures a second | MB | Chrome: first picture | a second | MB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| cube, WebGPU | 1.1 s | 0.57 s | 2,126 | 151 / 78 | 0.07 s | 2,828 | 393 / 300 |
| helmet, WebGPU | 3.2 s | 2.14 s | 1,926 | 518 / 253 | 0.24 s | 2,031 | 918 / 708 |
| 5,000 meshes, WebGPU | 15.5 s | 3.52 s | 4.9 | 372 / 257 | 0.43 s | 31 | 672 / 570 |
| cube, WebGL | 0.5 s | 0.18 s | 1,957 | 131 / 56 | 0.07 s | 1,656 | 425 / 295 |
| helmet, WebGL | 1.8 s | 1.51 s | 1,798 | 333 / 208 | 0.25 s | 1,627 | 705 / 600 |
| 5,000 meshes, WebGL | 6.5 s | 0.74 s | 9.8 | 250 / 162 | 0.14 s | 98 | 578 / 437 |

The same picture as Chrome's: cube 100 %, helmet 99.99, 5,000 meshes 99.99 (when the scene stands still: three.js renews shadows only with `requestAnimationFrame`); WebGL 99.97, 99.66, 95.82; nothing is off by more than 1 of 255 but 4 points of the 5,000 meshes in WebGPU.
At the second visit while the keeper runs the shaders are there: first picture of the helmet 0.87 s instead of 2.1 s in WebGPU and 0.88 instead of 1.5 s in WebGL.

**The conformance tests of WebGPU** (gpuweb/cts, commit 4bb3570b, BSD-3-Clause; not part of this folder). `checks/cts/build.mjs` turns them into plain modules, `list.mjs` lists 3,268 tests
that are finished, `choose.py` takes 60 from each of five areas at equal distances in the order of their names, `run.js` runs up to 8 cases of each, also at equal distances, and `conformance.py` with
`--most 30` counts. Left out before choosing: compatibility mode, video, and what asks for all memory, for the largest sizes or for a lost device. "Second sample" is chosen the same way from the rest,
after the faults of the first had been mended, so it says more about what is still wrong. A test counts when none of its cases fails. No JIT.

| tests without a fault | first count | after mending | Chrome 161 | second sample | Chrome 161 |
| --- | --- | --- | --- | --- | --- |
| api, operation | 46 of 60 | 54 | 60 | 46 of 60 | 50 |
| api, validation | 40 of 60 | 54 | 57 | 52 of 60 | 58 |
| shader, execution | 36 of 60 | 37 | 60 | 38 of 60 | 60 |
| shader, validation | 46 of 60 | 46 | 60 | 45 of 60 | 60 |
| canvas, pictures, objects of the script | 44 of 60 | 47 | 59 | 17 of 24 | 23 |
| all | 212 of 300 | 238 | 296 | 198 of 264 | 251 |

18 and 16 more are not run because a feature is missing here. In the second sample Chrome lost its device in one test, which cost it eight more.
Mended: limits of a device above the usual ones were promised but not given (textures wider than 8192), a buffer mapped for writing did not show what was in it, mapping of 0 bytes, things of another device were
taken for ours when they had the same number, debug groups and passes that do not end, formats without their feature, the settings of a canvas.
Mended later, so that the "second sample" is no longer unseen: 243 of 300 and 204 of 264.

* **A function that gets a storage texture** may write to it by the standard, and naga refuses it ("Not a global variable"). Each such call gets a copy of the function with the texture itself in it (`direct` in `shade.rs`), at most 200 more functions
  for a shader. Errors in such a shader come without the line of its text.
* **`create…PipelineAsync`** answers in a task of its own. The pipeline itself is made at once, on the thread of the page or in the process of the card.
* **Decoded pictures** can be read again from their files. When 32 MB of them were read or went to the card, their points are let go at once, not only when the task ends: three.js keeps each picture for ever.
* **`multisample.mask`** was without any effect: wgpu 31 gives it to Metal nowhere. A pipeline that has one gets a fragment shader with one more output (`shade.rs`). Without a fragment shader the mask still does nothing, as in Chrome on a Mac.
* **A depth from the fragment shader** is held in the range of the viewport, with one and with several samples. Metal does that only when it does not clip at the near and the far plane, so for these pipelines
  the vertex shader clips there itself (`shade.rs`). Such a vertex shader has room for one output less.
* **Each picture has its own texture**, empty at first, as in Chrome; the one before is gone. The last picture stays readable until then (`drawImage` of such a canvas is empty in Chrome after the picture, and full here).
* **display-p3**: canvases of WebGPU and 2D, `ImageData`, and `copyExternalImageToTexture`. Pictures that leave the page (files, screenshots) are sRGB: colours outside of it are cut, because our PNGs name no profile. Two tests fail for that.
* **`Object.keys`** shows none of our fields; they are on the prototype as getters. `Object.getOwnPropertyNames` still finds ours, which are named with `_`. That stays on purpose: without the JIT a plain property is the fastest
  thing to read, and pages look for such names much more seldom than they draw. `../world` does the same with its `o$`.

* **An animation goes on after its first picture was taken.** Until the page is looked at, a device without a card stands in for the real one. The end of its work was asked of the real one then, which is an error,
  and the functions of `requestAnimationFrame` were lost with it: a page with WebGPU stood still from the first screenshot on. `tests/pages/goes-on.html`.

Pictures a second have to be measured by a script that asks often: between two calls of a tool a page comes to rest when nothing in it is waited for, and it goes on with the next call. One that asks every 0.3 s sees a pause of 0.3 s.

What is left lies mostly in the translator of shaders (naga 31): many functions cannot be computed while translating (`pack4x8unorm`, `transpose`, `modf` and others in a `const`), abstract numbers in results,
no check of uniformity and of pointers to the same thing, no subgroups, no `texture_external`. Of real pages one has met the first, with `mix` of plain numbers (three.js, `demo_hall`); that and `smoothstep` are worked out before naga since then. Otherwise the WGSL of Babylon.js 9.40 and PlayCanvas 2.25 (all files) and three.js uses these
functions only on values of the running shader, and there they work, also with plain numbers in a `let`. No newer naga than 31.0.1 was out on 28 December 2026, and nothing about them is among its unreleased changes.
PlayCanvas has shaders with subgroups, but asks for the feature first. Also: 4 to 5 tests of each sample compute too long without the JIT.
