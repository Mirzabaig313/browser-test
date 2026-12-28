# keeper: the trusted side of the engine for pages with scripts, in Blood

`owl-keeper` talks with the agent (MCP, or one address on the command line), fetches everything through `../wire`, and gives it to a page process
that is closed into a sandbox (`../world`, started as `owl-world --page`). It speaks the messages in `world/NOTES.md`.

| File | What it does |
| --- | --- |
| `program.blood` | options, the tools for the agent |
| `view.blood` | phone, tablet, sizes, dark |
| `tabs.blood` | the tabs of an agent and the users that they belong to |
| `keeper.blood` | one loop for the page and the network, and what a page may ask for |
| `load.blood` | one request: redirects, cookies, consent of other websites (CORS), cache |
| `rules.blood`, `place.blood` | the rules between websites, addresses |
| `policy.blood` | the policies of a page (CSP), and who may have it in a frame |
| `hints.blood` | finds the scripts of a page while it still arrives |
| `cache.blood` | answers for a while, only in memory, separate for each website that asks |
| `child.blood` | the page process: starting, pipes, messages, ending |
| `blocker.blood`, `blocked.blood` | refuses advertising and trackers, when that is wanted |
| `cookie.blood` | goes when `../cookie.blood` has the same fields |

There is one thread. It never waits for a page or a server alone, so a page that does not listen holds up nobody.

The page process starts together with the request for the page, not with the answer: it takes some tens of ms until it is ready. It is told nothing before
the answer is there, sees only that one page, and ends at once when none comes (a file, 204, an error).

At its start the program takes its own place once, with `MallocSpaceEfficient=1` in the environment: `malloc` looks there before `main`, and
without it keeps up to three times of what is in use. Most memory on github.com: 7 MB instead of 20, with the same time of the processor. It starts only the file that it runs from (the same device and inode), and only once.

**What the agent has not seen is left alone.** `click`, `type`, `press`, `mouse` and `script` do something only in a page that the agent has read or has a picture of.
When the page went on to another one after a script of the agent or between two calls, they do nothing and say so, until the page was read. Arguments that a tool does not know are refused with the names of those it knows, and every line
gets an answer, also one that is no JSON.

**Tabs and users.** Each tab has a page process of its own, at most 20. Only the active one works: the others are stopped (`SIGSTOP`), so they take no
time of the processor. While all pages together take more than `--close-over` (500 MB) the one unused for longest is closed and loaded again when it is
chosen, never one in which something was typed, clicked or run, nor the answer to a form. Above `--max-memory` (3000 MB) no new tab is opened.
A window that a page opens because of something the agent did becomes a tab of the same user and the active one, one for each step; a page alone
opens none. A page process has a process group of its own, so the system ends the stopped ones, too, when the keeper is killed.
`open` with `user` gives a tab cookies, `localStorage`, cache, consents, shader folders, connections and TLS tickets of its own; at most 8 users, only while the
program runs. What belongs to a user is with a page only while that page works (`Home`, `enter` and `leave`), so a page never sees that of another user.

**Questions of a page** (`alert`, `confirm`, `prompt`) are answered in the page at once, so one that asks ten thousand times holds up nobody. `answer` of `click`, `type`
and `press` is for the first question while that is done: never for a later one, nor for the page that comes after. What was asked, and how it was answered, stands
beside the next answer: 20 questions, 500 letters of each, and the number of the others.

**What a page says is in quotes.** Questions and the lines of `problems` begin with a word of the keeper; the text of the page follows in “ ” on one line, and in it the
marks and brackets are changed, so it cannot look like a line or a number of the keeper. `problems` gives and clears console errors and warnings, faults of scripts
and requests that failed: 60 at most, none twice.

**`before`** sets a script that runs in every page and in the frames of its website, before their own ones, until it is set to nothing. The policy of a page does not stop it.

**Waiting.** `read` with `until`, `gone` or both waits up to `wait` seconds (20, at most 60), also while the page goes on to another one. When it was in vain the answer says so
first, and it comes at once when nothing in the page can change any more.

**A call can be stopped** with `notifications/cancelled`, while it works or before its turn has come. It then gets no answer, and the next one is worked on at once. When it was more than reading, the page may have done half of it:
nothing else is done in it until it was read. A picture that is being drawn is finished first.

**`--idle N`**: after N seconds without a call the pages are closed, but for those in which something was typed or clicked, which are stopped. A closed one is loaded again when it is used,
and the agent is told. When it is not the same as before, `click`, `type`, `press` and `mouse` do nothing until it was read. **`--no-3d`**: no page gets the card.

**Views** (`view.blood`). `open` and `tab` take `view`: `phone` (390x844), `tablet` (820x1180), `desktop` or a size from 200x200 to 4096x4096, `dark`, and `still` for less motion. They stay with the
tab, also when its page is loaded again, and a window that a page opens is shown like it. With `tab` the page that is open changes and is not loaded anew, so typed text stays. Only phone and tablet have touch
and two points of the screen for each of the page; no scale can be asked for, as a large size with a high one would take all memory. `User-Agent` then says `Mobile` and is otherwise the same: no other browser is imitated.
`--size WxH` is what `desktop` means.

**Different from Owl Headless on purpose**, each to be decided on its own:

- `--idle` is off unless it is given; there it is 60 s.
- Text that was typed is never given up: after `--idle` and above `--close-over` a page in which something was typed or clicked is not closed. After `--idle` it is stopped and keeps its memory; there every page goes.
- `about:blank` can be opened.
- A new tab without a page is not listed as a tab of its own.
- Items in frames of the same website have numbers like all others.
- `still` is an argument of `open` and `tab`; there only the library has it.

**Two sides.** A name can lead to a stranger now and to this computer a moment later. So every request goes to one side only, the internet or the
local network, and is refused before anything is sent when the name leads to the other. Cookies for one name, `localStorage` and the cache belong to
the side they came from. A page of the local network asks its own name only there, also when it sends a form. Cookies whose `Domain=` is a name
above that of the server go to both sides, as in browsers.

**Limits.** Each kind of thing has its own (requests, bytes of answers, bodies, WebSockets, cookies, headers), so that an ordinary page gets an
ordinary error. Above them is one for the whole program: with more than 300 MB the page is ended, and also when it says more than 34 MB at once.
That is looked at before something large is taken, not only now and then.
The agent gets at most 500 letters of a title, 4000 of an address and 1000 of a fault, as pages choose all three.

**How large one file may be.** 8 MB as it comes and 16 MB unpacked for a page, a style sheet or a picture. 32 MB and 64 MB for what scripts fetch: scripts, `fetch`,
XHR, models for 3D. Of such a file the keeper never holds more than about 4 MB: above that it goes to the page in pieces, and the wire reads no further
while the page has 4 MB to take. With more than 32 MB in files that are not whole, they wait for each other. A file of over 16 MB that unpacks to more
than a hundred times its size ends there. All files of a page together may have 128 MB, and get 10 MB back
every 10 s. A document may ask 600 times, and a page with all frames that it ever had 2,400 times, never more than 100 at the same time; both get 200 back every 10 s. So a page
can stay open for hours, and one that asks without end is held to 20 requests and 1 MB a second. A refusal by any limit is always told, also without `--log`: on stderr as `Limit: …`, in
`limits` of `--stats`, and in the next answer to an agent or a script. When a limit stops a file, `open` says so, and `problems` says which and why.
60 such files in each of 12 tabs took 167 MB (`large.py`).

**What a page is told.** One and the same text for everything that fails in the network or for the rules between websites. `--log` says the true reason.

**Waits.** A page has 20 s. The look-up of a name, the connection and the greeting with its certificate are each tried again after 3 and after 9 s, because the
system can keep one of these questions for ever. A request on an open connection is not asked again. The message says which of them the time ran out on.

**3D.** A page starts in a process that may not use the graphics card. WebGL and WebGPU tell it there what the real card would tell; at the first
use that needs the card it waits, and the page is opened once more in one that may use it, from the bytes that are here already. The first one ends at once when the page had sent nothing but GET; otherwise when the second one worked. Until the
page is finished the keeper keeps what it sent that was no GET (50 requests, 16 MB): the same request gets the same answer and is not sent again.
When that is not possible (another body, a WebSocket message, an answer in pieces, too much) the second process ends and the first one goes on without 3D: the agent
gets the page, readable, and one line that 3D is missing, why, and that opening the address again gives it from the start. What only the second process had sent
is told to the first as sent, so that nothing goes out twice. A page that was finished before is not opened again. The website is remembered for that while the keeper runs.
`--with-3d` gives the card to every page. A page with the card that says nothing for 10 s hangs, and is ended. Compiled shaders lie in a folder for each
website in the person's caches (`owl-page-NUMBER-NAME`); they go at the end, and those of a keeper that was killed at the next use of 3D.
A page with the card may take 512 MB more than `memory_mb`: that much is what 3D may use on the card. Where the card has a process of its own, page and process count together.
Whoever gives more with `--memory` gives it to 3D as well (`--memory 1500`: 1,000 MB on the card, 2,012 MB in all). Large scenes need that.
On a Mac the keeper also weighs each page from outside, five times a second, and ends it above twice its limit: promises that call each other without end leave the page no moment to do so itself.
Memory is looked at every 50 ms while a script runs, and before each pause. What only waits to be collected does not count. A page with workers loses those first, as a page is never
ended for what its workers do; when it still takes too much 3 s later, it is ended itself. The agent reads which limit it was (`Limit: …`) and which switch allows more.
What the card costs in safety is in `../stage/NOTES.md`. The library `libowl_stage.dylib` has to lie beside the page process; without it there is no canvas.

**The mouse** (tool `mouse`; `click` uses the same one). `item` or `x`, `y` say where to, `dx`, `dy` how far from there; `drag` holds the button down on that way, `click` clicks at the end, `wheel` turns the wheel.
Both take `double`, `button` (`left`, `right`, `middle`) and `keys`, held down meanwhile (`Shift Meta`).
Places are those of the last picture, also when it shows an area, a part or twice the size; a place outside of the window is refused. When something else lies over an item, nothing is clicked and the answer says what lies there.

**Pictures** (`--picture FILE`, tool `screenshot` with `full`, `part`, `whole` and `item`: JPEG, or PNG with `png`; `--picture` always PNG). The page process packs the page as it is into one piece and draws nothing. For
the picture a second page process starts, without the graphics card, gets that piece, and ends with the picture: when it fails, runs into a limit or takes longer than 30 s, the
agent gets one line that says so, and the page goes on. It may ask only for pictures, style sheets and fonts (`file` in `keeper.blood`): with GET, nothing of its
own in the request, by the policy of the page (`img-src`, `style-src`, `font-src`), the blocker and the rules for the local network. Cookies go only to the website of the page
itself. What comes has to be a picture or a sheet by its first bytes or its type, so nothing else of another website gets there. Limits: 300 files,
10 MB each, 60 MB together. A long page comes in parts of 1,568 points, 32 of them also in the next one, or with `whole` as one picture: up to 41 million points, 65,535 rows in a JPEG, and what is longer is cut and said. A frame of the same website is drawn with what is
in it, also in other frames; one of another website stays empty.
The process that draws writes the JPEG itself (`looks/jpeg.blood`), so the keeper never unpacks a picture.

**`save` writes the picture into a file** instead of giving it to the agent, only with `--files FOLDER` and only in that folder (`wire/src/files.rs`). A name is only a name: no folders,
no links, nothing hidden, no signs that cannot be seen, and it ends in .jpg, .jpeg or .png. The file gets its name when it is complete, and nothing is written over without `replace`.
The folder is opened once at the start: when something else lies in its place later, nothing is written. The rules and words are those of Owl Headless. A name that ends in `.pdf` gives the full page as PDF, on sheets of A4 or with `paper` of Letter, by the rules the page has for print; its text can be read and searched. Up to 200 sheets and 30 MB; what is left out is said. Links, page numbers and `@page` are not in it.

**Sheets for a page that measures itself.** When a script asks how large something is, the page process may fetch style sheets, too (`for: "style"`, the same `file`):
only what is a sheet by its type, 10 MB each, 20 MB together, and only for the page itself. It is told whether one came and its text, not why one did not, no headers,
and not where another website led it. Never pictures or fonts.

**A name and a password in an address** (`fetch` and XHR of a page) are sent once, after a 401 that asks for `Basic`, only to the website of the page itself and never to where it leads on to another one. They are not remembered.

**Odd headers.** All control characters in a value but NUL, CR and LF come and go as in browsers (`wire/src/odd.rs`), over HTTP/1.1. The headers of an answer may end with the connection, without TLS and after a whole line.

**Policies of pages (CSP)** are held against every request here, also after each redirect (`policy.blood`): `script-src`, `worker-src`, `connect-src`,
`frame-src` with what stands in for them, and `frame-ancestors`, `X-Frame-Options` and `sandbox` for a document in a frame. They count from the header and
from a `meta` in the head, there from where it stands. A policy that is too long to be read allows nothing. The policy of a page holds for its workers. The page
process is told in `open` which addresses without a network (`blob:`, `data:`) it has to refuse itself. Limits: inline scripts and `eval` are looked at only in the page process (`world/js/policy.js`),
nor styles in the page itself; a `meta` that a script adds later is not seen, nor one in a page in UTF-16; the policy in the header of a worker's own file is not read; and
the page process says itself what a request is for, so one that was taken over can pass `script-src` off as `connect-src`, but not get past both.

**Frames** (`frame`, `unframe`): the page process gets a document for a frame only from the website of the page itself, which is asked before anything goes out and
once more with the last address. A `sandbox` without `allow-same-origin`, a file, 204, or a website that does not want it leave the frame closed: the page is told only that,
the reason is in the log. At most 50 frames, 8 deep. A frame has a number here, which is never given again, and `in` with that number says who asks: address, cookies and
policy are then those of the frame. After a form in a frame or anything but GET from one, the page is not opened a second time for 3D.

**When the page process fails** by itself (a signal, an exit code) before the page is finished, the page is opened once more with GET, and the agent
reads that in one line. Not when it came by a form or has sent
anything but GET or HEAD or a WebSocket message itself, not a third time, and not when the keeper or a limit ended it. After that, an action on a page whose
process is gone says that the page has to be opened again: what the agent had done in it is lost.

    keeper/build.sh DIR                     # DIR/owl-keeper; owl-world has to lie beside it
    blood test keeper/tests.blood --release # in DIR/src, where build.sh laid all together
    keeper/build.sh DIR test; python3 -I wire/checks/keeper.py DIR/owl-keeper; python3 -I wire/checks/tabs.py DIR/owl-keeper; python3 -I wire/checks/ask.py DIR/owl-keeper; python3 -I wire/checks/large.py DIR/owl-keeper; python3 -I wire/checks/cuts.py DIR/owl-keeper; python3 -I world/checks/pages.py DIR/owl-keeper

`cuts.py` sends the same answer cut in 54 ways over thousands of connections, and tries a page whose server never answers: after 5 s it is asked for
once more on a new connection (only a GET, never a third time), the first answer counts, and `--log` says so. The same holds for the files of a
page: scripts, style sheets, pictures and fonts. What a script asks for with `fetch` is not asked for twice, as it may be a line that is held open.

**When a page took over 10 s**, one line `[slow]` on standard error says why, also without `--log`: each request over 5 s with its address (without
what comes after `?`), its connection (new or used, HTTP version), when it was sent, and when the last byte, a ping and its answer came.

**3D from the start.** A page whose own scripts name three.js, `getContext('webgl` or `navigator.gpu` gets the card at once and is not opened a
second time. A wrong guess costs no memory, as the driver is loaded only for a canvas.
When the page asks for a script with the name of a file of three.js (`three.module-SUM.js`), Babylon.js, PlayCanvas, deck.gl, MapLibre, Mapbox or PixiJS while it is opened, it is opened with the card then, and not
when that file has run. Only when it has sent nothing but GET. The words themselves are not looked for in script files: many bundles have them on
pages that draw nothing.
When a page asks for 3D only after it was opened, as trackers on ordinary pages do, the action that was going on has its answer, the page stays as it is
without 3D, and its text says that opening it again gives it 3D.

## When a page is not complete

`open` says so in a line of its own, so that nobody takes a part for the whole: `(owl-engine: 2 files were not loaded, because of their size. The page can be incomplete. The tool "problems" has the names)`, and
`(owl-engine: the page had not come to rest when the time was up, so it can be incomplete)`. The second has not been tried yet.

## Advertising and trackers

    owl-keeper --block-ads                          the list in blocked.blood
    owl-keeper --block-list FILE                    your own: one host on each line, which stands for all below it; `#` begins a remark
    owl-keeper --block-ads --allow-ads example.org  not on the pages of this website

**Off without these options**: then nothing is refused and no list is read. All comparisons with other browsers are made with it off.

Only requests of a page to other websites are refused, before a name is looked up, and at each step of a redirect. The website of the page itself is
never refused, nor a page that the agent opens. The page sees an ordinary network error. The agent reads how many requests were not sent, and the
tool `blocked` names the hosts.

The list was made for this program from what 34 websites asked for (2026-12-28). It leaves out, also in doubt, whatever is about signing in, paying,
consent, checks against robots, video, fonts, shared libraries, and tests that change the text of a page. The tests refuse doubles, names below others,
shared endings such as `co.uk`, and names where many people keep other things. It knows hosts, not addresses: advertising from the website's own host stays.

Lists of others are not in here. Their conditions, looked up on 2026-12-28: EasyList and EasyPrivacy GPL 3 or CC BY-SA 3.0; HaGeZi GPL 3; Disconnect and
DuckDuckGo Tracker Radar CC BY-NC-SA 4.0; StevenBlack/hosts joins lists of which some forbid commercial use; Peter Lowe's list names no licence.
Whoever wants one can give it with `--block-list`, if it has one host on each line.

## For scripts, in the place of Playwright

With `--for-scripts` the program has other tools: for scripts that use pages, not for agents that read them. An agent never sees these, as they can take cookies out of the program and change what a page gets. They speak the same way (JSON-RPC, one message on each line), and each answer is one JSON text.

- Elements are found by selectors as in Playwright: CSS, `text=`, `role=button[name="Save"]`, `label=`, `placeholder=`, `testid=`, `xpath=`, joined with `>>`. When one is needed and several fit, that is an error.
- `click` waits until the element is visible, stands still, is enabled and nothing lies over it; `type` until it can be edited. The limit is 30 s, or `time`. An error that begins with `late:` means that the time was up. One that begins with `never:` came earlier, as nothing went on in the page that could still have changed it.
- `wait` waits for the state of an element, for a script that gives something true, or for a time.
- `route` stops requests, answers them, or sends them changed, by patterns of addresses; with `ask` the script decides each one: the line `owl/decide` asks, and a line `owl/decide` with the same `n` answers.
- `listen` gives requests, answers, whole bodies and what pages write to their console, as lines `owl/…` between the answers. When more than 48 MB of them wait, further ones are dropped, and `owl/dropped` says how many and which.
- `state` gives cookies and `localStorage`, and takes them, in the form of Playwright's `storageState`.
- `pdf` has margins, other sizes and `@page`.
- `script` with `on` gets the element as `e`, and runs in the frame that it stands in; with `many` it gets the list of all.
- `upload` chooses files for a field. `request` sends a request without a page, with the cookies of the user.
- `open` and `look` take `media` (`print` or `screen`), and for the next page on `language`, `zone` (the time zone) and `scripts`: with `false` the page's own scripts do not run. What stands in `noscript` is shown then.
- `pdf` keeps on one sheet what `break-inside`, `break-before` and `break-after: avoid` hold together, and two lines at both ends of a text.
- `live` is for a library that uses pages as it would use those of a browser (`library/door.mjs` of Owl Headless speaks the DevTools protocol on top of it). `tab` opens a tab for a `user` with cookies of its own and `forget` ends the user; in the tab `set` says what is wanted before a page begins, `view` its window, `open` starts a page and comes back at once, `run` lets pages work for up to 10 s, `ask` asks the page something, `picture` draws a part of it, and `clear` takes the cookies away. What happens comes as lines `owl/live`. Nothing waits until a page is at rest, elements are "in sight" only when they are, and `:hover` follows the mouse. The mouse also drags what is `draggable`. An empty page (`about:blank`) belongs to the script, so what the script writes there may load files from this computer. **A script from another website that you write into an empty page can reach addresses on this computer and in the local network; `--no-local` forbids it.**

- `pdf` also has headers and footers (`edges`, `above`, `below`), `scale`, some of the sheets (`sheets`), and with `background: false` no backgrounds, as Chrome prints without them. Headers and footers are a document of their own in the process that draws: no script runs there, and only `data:` is taken for pictures. The date on them is written as in American English.
- `download` gives a file that a page led to: by a click, by `<a download>`, by a script, or in a frame. The line `owl/download` tells its number, address and name, `owl/downloaded` that it is here or why not. The page stays. Up to 100 files and 100 MB lie in the memory of the keeper until they are dropped (`keeper/shelf.blood`). A file is written only where the script says, and what a page or a website calls it is never made into a path.

Not there yet: setting the clock.

`world/checks/scripts.py` does the same steps here and with Playwright, and both must give the same answers.

## Linux

The keeper is the same program there. What the systems do differently is in `wire/src/system/`, one file for each, with the same functions.
Linux: memory is what `/proc/PID/status` counts as anonymous, shared and swapped (24 µs with 400 MB; `smaps_rollup` is exact and takes 5 ms). A page process gets
SIGKILL from the system when the keeper is gone, also when it is stopped. Certificates are checked against the roots of the system
(`/etc/ssl/certs`, or `SSL_CERT_FILE` and `SSL_CERT_DIR`), without asking for revoked ones; without any roots no website opens, and the message says why.
Linux needs the kernel 4.5 or later.
