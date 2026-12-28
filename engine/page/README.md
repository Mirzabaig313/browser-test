# The page process in Blood

One page, its document and its scripts, in a closed process. It takes the place of `owl-world --page` (the Rust in `../world/src`: `page`, `jsc`, `tree`, `scan`, `frame`, `sandbox`) and speaks the same messages. The JavaScript is the same: `../world/js`. How a page comes about is told in [`../world/NOTES.md`](../world/NOTES.md).

    python3 build.py FILE         # -t: for tests, with OWL_WORLD_JS=folder and OWL_WORLD_SAMPLE=ms
    blood test .
    FILE --check-sandbox          # all has to be "no", and the library for canvases loads
    python3 -I checks/closed.py FILE LIBRARY    # the same, with controls that show that the check can fail
    owl-world --program FILE …    # the keeper with this page process

`build.py` signs the program with the hardened runtime: macOS then ends it when it runs memory that it wrote itself. `page.plist` has the one exception,
for `libowl_stage.dylib`, which every canvas needs and which has no team in its signature. The sandbox lets it load that file and those of the system,
nothing else. Whoever signs the program anew has to keep both: `codesign --options runtime --entitlements page.plist`.

| File | What is in it |
| --- | --- |
| `page.blood` | The start, the loop, the limits for time and memory, the encoding of a page |
| `natives.blood` | The other functions that the JavaScript calls. Only texts, numbers and bytes cross the border |
| `nodes.blood`, `far.blood` | The tree of the page, and the functions that the JavaScript calls for it, for sizes and for pictures. All numbers are checked there |
| `grow.blood` | Makes nodes from what `marrow` has read |
| `gauge.blood` | True sizes and places for scripts: tells `../looks` what changed, and asks it |
| `still.blood`, `picture.blood`, `marks.blood` | A picture: packs the page into one piece; a second process draws it from there; the numbers on it |
| `world.blood` | More worlds on the thread of the page: frames with scripts |
| `crew.blood` | Workers: their threads, and the letters between them and the page |
| `modules.blood` | Modules, through three classes of Objective-C that Apple does not document |
| `jsc.blood` | The C functions of JavaScriptCore |
| `scan.blood`, `maps.blood` | Finds `import` in scripts, import maps |
| `url.blood` | Addresses: changing a part, and names of websites that are not allowed |
| `state.blood`, `frame.blood`, `sandbox.blood` | What is remembered, messages, the closing |
| `stage.blood` | Loads `libowl_stage.dylib` (`../stage`), which draws canvases, when a page first asks for one. It has to lie beside this program |
| `code.blood` | Written by `build.py`: the JavaScript, as Blood cannot take in a file |
| `linux/order.py`, `order.txt` | The order of the code on Linux: the functions that run at the start stand side by side in the file. An empty page takes 14 MiB less that way. Needs lld-19; without it the build says so and goes on. After large changes: build with `OWL_NAMES=1`, then `order.py make PROGRAM` |
| `marrow/` | Reads HTML. Changed, see its README |

There is no Rust in it.

**What to keep in mind**

- The garbage collector sees values on the stack, not in the memory of Blood. So a `Val` is a local or in an array of fixed size, never in a `Vec`. The three that are kept are protected.
- Functions that C calls get one number and Blood has no variables outside of functions, so the state is numbers in memory from `malloc` (`state.blood`), and tables are objects of JavaScriptCore that no script can reach. Read the state again after each call into JavaScript: the script may have called us.
- An overflow or an index that is too large ends the process, and with it the page. So nothing from a page is used as an index or a length before it was compared.
- A `Vec` that grows is copied, and old and new are in memory together. Give it its size at the beginning. Bytes for scripts come from `malloc` and are given away without a copy (`give`).

## Measured against the Rust one (2026-12-28)

The same 20 recorded websites in turns, three times each: middle 29.4 MB for the Rust one and 29.7 MB here, highest 103.2 and 99.9 MB, processor 11.8 s and 12.0 s, which is within what two runs of one program differ. The first page of a process takes 11.3 MB instead of 11.9. The program has 1.7 MB instead of 5.2 (that one has the keeper in it).

web-platform-tests: the same results in `dom`, `encoding`, `custom-elements`, `shadow-dom`, `fetch/api` and `xhr`; `scripting-1` 2082 instead of 2073, `FileAPI` 531 instead of 525, `url` 10658 of 10691 instead of 9589. `html/dom` differs by about 20 tests from run to run in both (`render-blocking`).

By random input, about 100,000 calls with the same numbers into both: decoding and encoding are the same. Addresses differ where the standard has been changed since (`xn--` names, paths that begin with `//` in `file:`), and `<?a b>` is a processing instruction here.

## Our own JavaScript is compiled ahead (Linux)

- `build.py` writes three texts: the world of a page, what a page has that draws, the world of a worker. `linux/cook.cpp` compiles them to bytecode while
  building, and both, text and bytecode, become a part of the program that nobody can write to.
- The bytecode is bound to the checksum of the JavaScriptCore archive (`OWL_ENGINE`, from `linux/build.sh`) and to that of its text. `cook` reads back all it
  wrote and the build ends with an error when the engine does not take it. If a finished program ever met bytecode that does not fit, it says so and ends;
  there is no quiet way back to the text.
- Scripts of pages never take this way: they are always read as text.
- `show` (`owl_script_show`) is what `expose` in `world/js/base.js` uses on Linux: it makes the members of one of our classes visible to `for in` and
  `Object.keys`, as the standard asks of web interfaces, in one call and not one for each member.

## Raw memory

Blood watches its own lists. These places it cannot watch, and this is what holds each inside its bounds:

| Where | What | Kept right by |
| --- | --- | --- |
| `state.blood` `Home.get`, `put` | the state, by its address | the address comes from our function objects and the module delegate, which scripts never get; `make` checks `malloc`; each read and write looks for `SIGN` first |
| `state.blood` `keep`, `drop` | bytes that stay (the import map) | length and address are made together and never change alone; the one owner puts zeros there before or after it frees |
| `jsc.blood` `room`, `Room.part` | bytes of an ArrayBuffer or a view | address, offset and length from JavaScriptCore in one go; `part` cuts both ends to the length and copies; the place is asked for after all texts, so no script runs between asking and reading |
| `jsc.blood` `letters_to` | letters of a text | the list is as long as the text says, checked again; no address: error |
| `jsc.blood` `utf8` | UTF-8 of a text | the C function gets the room of the list |
| `jsc.blood` `make_buffer`, `give`, `natives.blood` `numbers` | bytes that JavaScript gets | made with the length that is copied; `malloc` is checked; JavaScriptCore frees them once |
| `jsc.blood` `Asked.at`, `throw` | arguments of a call, place of an error | the number is compared with the count of arguments; addresses of JavaScriptCore, used only during the call |
| `frame.blood` `fill`, `send` | bytes of a message | at most 96 MB, `malloc` with the length that is read, never more than what is left |
| `modules.blood` `room` | the address of the state inside of the delegate | made with 8 bytes more, which are these; `assert` that it was made |
| `modules.blood` `deliver` | who waits, three entries each | indexes below count / 3; Foundation checks as well and ends the process |
| `sandbox.blood`, `memory`, `url.blood` | small arrays of fixed size for C | the size that the C function documents, or its length goes along |
| messages kept for later (`e NUMBER`) | indexes, no memory | both counters only grow; what is no object gives `undefined` instead of being read as one |

`checks/early.py` tests the last one. Under Guard Malloc (`DYLD_INSERT_LIBRARIES=/usr/lib/libgmalloc.dylib`, `--memory 3500`: each piece takes two pages)
the recordings and random input ran without a fault; the memory of JavaScriptCore itself is not covered by it.
