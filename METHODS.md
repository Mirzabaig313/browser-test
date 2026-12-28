# How it is measured

## Rounds and order

A run has rounds, a round has seven blocks (`read`, `act`, `pictures`, `webgl`, `webgpu`, `load`, `memory`), and in each block every program is started once, does its tasks and is ended. Never two programs at the same time. A second benchmark on the same computer refuses to start.

- **Order.** In each round and block the order is another one: a Williams square. In as many rounds as there are programs, everybody is the first once and follows each of the others once. Five rounds are fewer than there are programs, so this is only partly reached.
- **Warm-up.** Before its first measured start in a run, each program is started once without counting. The time is in the raw data as `warm-up`. So the numbers are for programs that the system has already read from the disk.
- **Clean start.** Each start gets an empty home folder, which is deleted afterwards. After the end, remaining processes are ended and noted as `left over`.
- **Noise.** Before each start the benchmark looks for half a second at how much the processors are used. Above 25 % it warns, and the table says how often that happened. It does not see what begins later.
- **Values.** The table shows the middle value (median), the lowest and the highest. Only right results have a time.

## Time

The clock starts with the first command of a task and stops when the answer has arrived. It contains the loading of the page, the work of the browser and the work of its driver. The check comes afterwards. The limit is 20 seconds for a task; single steps have up to 15.

- **The same beginning.** Each task begins on a small page, which is opened while the clock is off. Otherwise a task would pay for leaving the large page before it: Chromium needs about 0.1 s for that.
- **Three times.** The short tasks are done three times in each start of a program. Some things are loaded only once, for example fonts when something is drawn for the first time. That is in the highest value and in the raw data (`visit` 0), and mostly not in the middle.
- **Start**: from starting the program until the text of a small page has been read.
- **Waiting.** When a page builds itself, the benchmark asks every 10 ms whether it is ready. agent-browser has a command for waiting, which its documentation recommends, so that is used.
- **3D**: until the first picture is drawn. Pictures per second are then counted for 1.5 s with the clock of the benchmark, not that of the page. Each picture is really finished before the next one starts: the page reads one point back, or waits for the graphics queue.
- **24 changes**: the time for all 24. The time for each is in the raw data.

## The checks

Contents, colours and passwords are made from a token, a random word that is new for every visit. The page and the check both calculate from it what must be there. The token is in the raw data, so every picture can be checked again.

- **Lists** must be the same to the last letter and in the same order.
- **Form, sign-in, requests**: the server of the benchmark is a second witness.
- **Pictures** must have the exact size and, at chosen points, the right colour, with a tolerance of 16 of 255 steps. Of the text only the amount of ink is checked, not the letters. A result has parts, for example `canvas` or `image`; it is right when all parts are. Which parts were wrong is in the table.
- **PDF**: three sheets, and their text must be found in the file. A PDF made of pictures has no such text.
- **3D** is checked twice: `inside` is what the page reads back from its own drawing, the others are looked up in the screenshot. A browser can draw correctly and still give a black picture. A result is right only when both are.
- **Card or software** comes from the name that the renderer gives itself. When the name says neither, the table says “not said”.

`test.mjs` gives the checks right and wrong results without any browser, for example a screenshot in which one thing is missing.

## Many pages at once

1, 4 and 8 pages take jobs for three seconds each. A job is a page with 300 rows and a small script; all rows are compared. Pages per second are the right pages divided by the real time, including the last jobs.

What “at once” means depends on how a program is meant to be used:

| Program | Each further page is |
| --- | --- |
| Blood Browser, Lightpanda, Moli, Obscura | another connection to the same server |
| Playwright, Puppeteer, Bloodwright, Owl Headless as library | another context of the same browser |
| agent-browser | another session, with its own browser |
| Owl Headless over MCP | another server, with its own browser |

The benchmark, its server and the tested program share the processors. At several hundred pages per second the benchmark is itself a part of the limit, so differences between the fastest programs are smaller here than they are in reality.

## Memory and processor time

`lib/meter.py` adds up the program and all processes it started, about 20 times a second when the highest value is wanted.

- **macOS**: the footprint, as in Activity Monitor. It contains graphics memory.
- **Linux**: the PSS, where shared memory is divided between the processes that share it. A process in a sandbox may hide its PSS. Since the evening of 28 December it is then read with `sudo`, where that needs no password, as on the computers of GitHub. Otherwise its whole resident memory counts, which is too much rather than too little; the tables name the programs where that happened.
- **What is contained.** The part of Playwright, Puppeteer and Owl Headless as a library that runs inside the benchmark is not measured; what a tool starts as a process of its own is. That is a disadvantage for agent-browser and for Owl Headless over MCP.
- **Memory** starts with a fresh program. *One page* is one second after the products page. *Highest* is over six pages that are only read. *Idle* is 8 seconds after the last one, which stays open. Some programs load fonts and other things only when they have to draw; therefore there is also the memory after the picture tasks.
- **Processor time** includes all processors. Processes that live shorter than the meter looks can be missed; for commands started directly by the benchmark the system gives the exact sum.

## Settings

The usual settings of each program, or what its documentation recommends for the task. The exact command of every start is in the raw data as `settings`.

| Program | Settings that differ from the usual ones, and why |
| --- | --- |
| Lightpanda | `--load-resources iframe` and `stylesheet`: the pages have a frame and styles. Telemetry off with its switch |
| Moli | `--layout` for clicking, pictures and websites, `--resource` for pictures with images, as its documentation says. Plain for reading, load and memory |
| Obscura | `--allow-private-network`, because the pages are on the same computer. For WebGL on Linux x64 its separate WebGL preview |
| Puppeteer, agent-browser, Owl Headless, Bloodwright | On Linux without Chromium's sandbox where they have a switch for it. Playwright does so by itself |
| Owl engine | On Macs, and since 28 December on Linux. Used over MCP like an agent does: it finds what it clicks by the name that a person sees. `JSC_useJIT=0`: on a person's Mac the system does not let it compile scripts while they run, but on the Macs of GitHub that protection is off, and it would be faster there than it really is. On Linux its closed page process does not allow it either |
| All with Chromium | Only for 3D: the same switches for all, see [`drivers/chromium.mjs`](drivers/chromium.mjs). On a Mac they turn on the graphics card. |

Pages have 1280 x 720 points.

The Linux switches for WebGPU are those that agent-browser documents, and since 28 December also `--enable-unsafe-swiftshader`, which Playwright gives by itself. The same documentation says that Chromium without a window can draw WebGPU on Linux but does not show it in screenshots. The two are therefore reported apart.

## Real websites

`--web` opens a fixed list of 20 pages, one after the other, each once with each program. Playwright with the full Chromium goes first; its words are the measure for the others, which follow within minutes. The share is: how many of the different words that Chrome showed were also found. It says nothing about words that are too many, about order or about looks. The program waits for `load` and then until the text stays the same for a second, at most 8 seconds. Robot checks are not avoided. The texts are not kept, only the title and the number of words.

## The raw data

| File | Contents |
| --- | --- |
| `about.json` | Computer, versions, checksums, options, what was left out |
| `observations.jsonl` | One line for each observation. `unit` is round, block and program, `attempt` one start of it. Lines without an `end` of the same attempt were cut off by a stop and do not count |
| `pictures/` | Every screenshot, PDF and picture of a sequence, as the program gave it: program, round, task, visit (rounds and visits start at 0) |
| `results.md`, `results.csv` | The tables, made from the above. `node table.mjs FOLDER` makes them again |
| `web.jsonl`, `about-web.json`, `web.md` | The same for real websites |

## Owl Headless

It has no entry in `programs.json` yet, because it was not public when the benchmark was written. Its makers can test it from a folder, with `OWL_DIR=/path/to/it`; the version and a checksum of its source are then in the results. With its next version it gets an entry `owl` in `programs.json` like the others, with `server.mjs` as `main`, and the workflow fetches it.

## Failures

A program that does not start, or ends on the way, fails all tasks it did not get to.
