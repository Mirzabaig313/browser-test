# browser-test

An open benchmark for headless browsers: programs that open web pages without a window, for scripts and AI agents.

It measures whether a browser gets the right result, how long that takes, and how much memory and processor time it needs. Every result is checked. A fast wrong answer counts as wrong.

**Who made it.** Made by Mirza Labs, who also make Owl Headless and the Owl engine, two of the browsers that can be tested. So do not trust us, check: all programs get the same pages and the same checks, the source of every task is here, and every run keeps all raw data and pictures. If a browser is treated unfairly, please open an issue.

## Results

The fourth public run, on 28 December 2026 on one of GitHub's own computers (Linux, 4 processors), five rounds. It is the first on Linux with our own engine. The programs are in the order of the alphabet.

| Program | Reading and acting | Pictures and PDF | 3D | Start, ms | Read 60 products, ms | Pages per second, 8 at once | Memory after the start, MiB | Highest memory, MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| agent-browser | 8 of 8 | 4 of 4 | 2 of 3 | 477 | 38.5 | 36.7 | 485 | 709 |
| Blood Browser | 8 of 8 | 4 of 4 | 2 of 3 | 21.9 | 4.52 | 198 | 24.3 | 70.6 |
| Bloodwright (raihankhan-rk) | 8 of 8 | 3 of 4 | 2 of 3 | 171 | 25.0 | 31.5 | 306 | 607 |
| Lightpanda | 8 of 8 | 0 of 4 | 0 of 3 | 25.2 | 9.09 | 181 | 30.1 | 76.0 |
| Moli | 8 of 8 | 4 of 4 | 0 of 3 | 46.6 | 16.1 | 22.6 | 66.6 | 152 |
| Obscura | 8 of 8 | 3 of 4 | 0 of 3 | 30.1 | 10.8 | 144 | 37.9 | 81.4 |
| **Owl engine** (ours, in the making) | 8 of 8 | 1 of 4 | 0 of 3 | 45.4 | 49.2 | 38.9 | 45.8 | 140 |
| Playwright, full Chromium | 8 of 8 | 4 of 4 | 2 of 3 | 199 | 23.0 | 32.0 | 350 | 644 |
| Playwright, headless shell | 8 of 8 | 4 of 4 | 3 of 3 | 84.4 | 18.0 | 72.6 | 189 | 470 |
| Puppeteer | 8 of 8 | 4 of 4 | 2 of 3 | 226 | 18.3 | 43.5 | 340 | 565 |

- **The first three columns** count the tasks that were right on every try. In the columns with times and memory stands the middle value.
- **Memory** is that of the program and everything it started: after the start, and the highest while it reads six pages.
- **Our engine is not in front here.** It reads and acts without a mistake, but it is slower than the other light engines at small pages, because it starts a new closed process for each page, and it takes more memory. On Linux it has no 3D and no 2D canvas yet, and nowhere a picture of a full page in one piece or a PDF. Its screenshots are right except for the canvas, so they count as wrong.
- **WebGPU** is the 3D task that most miss. There is no graphics card in this computer. Full Chromium, Puppeteer, agent-browser and the Bloodwright of raihankhan-rk (on four of five tries) draw it in software, but their screenshots are empty. Only the headless shell shows it, when it gets a switch for it. Three.js scenes run in Blood Browser at less than one picture a second, in Chromium at four.
- **Bloodwright.** Two projects have this name; the one of raihankhan-rk is tested. It starts Chromium, so its speed and memory are those of Chromium and of the way it drives it. It leaves the scroll bar in the picture of a full page, so that the picture is too narrow.
- **Real websites** were not opened in this run. In the [third run](runs/2026-12-28-new-versions.md) each program opened 19 public pages once, and at least 80 % of the words that Chrome had shown were there on 19 pages with agent-browser, Obscura, Puppeteer and the headless shell, on 18 with Blood Browser, Bloodwright and Lightpanda, and on 15 with Moli. The Owl engine was not part of it.
- **Another computer gives other numbers.** The third run had a slower processor, and Blood Browser read 137 pages a second there instead of 198. Compare programs within one run.

[All tables of this run](runs/2026-12-28-owl-engine.md), with the lowest and highest values, what went wrong, and all versions. [The run itself](https://github.com/Mirzabaig313/browser-test/actions/runs/52293700296) has the raw data and pictures. The runs before it: [third](runs/2026-12-28-new-versions.md), [second](runs/2026-12-28.md), [first](runs/2026-12-27.md).

Owl Headless is not in this run yet. It will be added with its next version.

### On a Mac, with the Owl engine

28 December 2026, five rounds, all programs on the same Mac of GitHub (virtual, 3 processors).

| Program | Reading and acting | Pictures and PDF | 3D | Start, ms | Read 60 products, ms | Pages per second, 8 at once | Memory after the start, MiB | Highest memory, MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Blood Browser | 8 of 8 | 4 of 4 | 1 of 3 | 45.7 | 7.46 | 144 | 12.6 | 44.2 |
| Bloodwright (raihankhan-rk) | 8 of 8 | 3 of 4 | 3 of 3 | 1073 | 61.4 | 13.1 | 134 | 416 |
| Lightpanda | 8 of 8 | 0 of 4 | 0 of 3 | 68.3 | 10.7 | 124 | 18.0 | 49.8 |
| Moli | 8 of 8 | 4 of 4 | 0 of 3 | 95.0 | 22.3 | 40.3 | 14.2 | 61.3 |
| Obscura | 8 of 8 | 3 of 4 | 0 of 3 | 70.0 | 12.7 | 112 | 13.9 | 51.0 |
| **Owl engine** (ours, in the making) | 8 of 8 | 2 of 4 | 0 of 3 | 79.3 | 71.9 | 27.1 | 11.0 | 54.4 |
| Playwright, full Chromium | 8 of 8 | 4 of 4 | 3 of 3 | 927 | 83.7 | 12.6 | 153 | 424 |
| Playwright, headless shell | 8 of 8 | 4 of 4 | 3 of 3 | 270 | 20.1 | 47.6 | 49.9 | 281 |

- **Our engine is slow at small pages.** It starts a new closed process for each page, and most of the time goes into that. It has no picture of a full page in one piece and no PDF yet.
- **3D.** This Mac has a virtual graphics card, on which our engine draws nothing. On a real one (M4) it drew all three scenes, in one round that we made ourselves.
- **The Mac was busy** before a third of the parts, so the times vary a lot. Look only at large differences, and don't compare them with the table from Linux: memory is counted in another way there, too.

[All tables of this run](runs/2026-12-28-mac.md), and [the run itself](https://github.com/Mirzabaig313/browser-test/actions/runs/52277368089).

## What is tested

| Program | What it is | Driven through |
| --- | --- | --- |
| [agent-browser](https://github.com/vercel-labs/agent-browser) | Commands for AI agents, with Chromium | its commands |
| [Blood Browser](https://github.com/context-dot-dev/blood-browser) | An engine of its own | Playwright |
| [Bloodwright, raihankhan-rk](https://github.com/raihankhan-rk/bloodwright) | A starter around Playwright, with the full Chromium | Playwright |
| [Lightpanda](https://github.com/lightpanda-io/browser) | An engine of its own | Playwright |
| [Moli](https://github.com/lexmount/moli) | An engine of its own | Playwright |
| [Obscura](https://github.com/h4ckf0r0day/obscura) | An engine of its own | Playwright |
| Owl Headless, library | A library with Playwright's names, with Chromium | itself |
| Owl Headless, MCP | A server for AI agents, with Chromium | MCP |
| [Playwright](https://playwright.dev), headless shell | What Playwright starts by itself: a small Chromium | itself |
| [Playwright](https://playwright.dev), full Chromium | The same Chromium as people use | itself |
| [Puppeteer](https://pptr.dev) | With the full Chromium | itself |

All that use Chromium use the same version of it. The exact versions and checksums are in [`programs.json`](programs.json).

| Task | What counts as right |
| --- | --- |
| Start | The program starts and reads a small page |
| 60 products | Name, price, stars and stock of all, with special letters |
| 10,000 rows | All rows, in order |
| 30 requests | The page loads its data in 30 parts. The list is right, and the server saw 30 requests |
| A page built late | Module, timers, component, observer and template, one waiting for the other |
| A frame | The list inside a frame |
| A form | Text, a box and a button. The server received exactly what was typed |
| Sign in | With a cookie; still signed in after going away and coming back |
| Click and sort | 2,000 rows, sorted and filtered by two clicks |
| Screenshot | Colours at known places of ten things: flex, grid, canvas, SVG, image, gradient, text, a turned box, layers, background |
| Full page | A page of 4,000 points, checked from top to bottom |
| PDF | Three sheets, and text that can be read by a program |
| 24 changes | A mark moves 24 times; each picture shows it at the right place and nowhere else |
| 3D | A WebGL2 triangle, a WebGPU triangle and a [three.js](https://threejs.org) scene with light and shadow: drawn or not, on the graphics card or in software, pictures per second |
| Many pages | 1, 4 and 8 at once: right pages per second |
| Memory | After the start, after one page, the highest, and when idle |
| Processor time | For six pages, for each page under load, and when idle |

Every visit has new contents that cannot be known before. An old or invented answer is wrong.

## The Owl engine

[`engine/`](engine) is a browser engine of our own, in the making: pages with scripts, text, pictures and 3D (WebGL2, WebGPU) without Chromium, for Macs with Apple chips and for Linux (x64), where 3D and the 2D canvas are still missing. It is here so that its tests can run on computers of GitHub.

In [web-platform-tests](wpt/README.md), the tests that the makers of browsers share, it passes 95.1 % in ten folders for reading pages and running their scripts, each folder with the same weight. Chromium passes 97.8 %, both as headless shell and through Bloodwright, Moli 93.9 %, Blood Browser 92.9 %, Lightpanda 73.1 %, Obscura 40.8 %. We chose the folders, and the engine is ours: the page there says what that means.

[browserbench.org](browserbench/README.md), the speed tests of the makers of browsers, runs here in all light browsers too. [Results of 28 December](runs/2026-12-28-browserbench.md): only Lightpanda ends Speedometer with a score, at 92 % of Chromium.

**It is not ready to be used.** Nobody outside has looked at its security. Do not open pages with it where you are signed in. Its licence is in [`engine/README.md`](engine/README.md): MIT or Apache-2.0, and one file under the Mozilla Public License 2.0.

## What it does not tell

- **Not how well a browser shows the real web.** The pages are small and made for this test. A browser can pass all tasks and fail on your website. The separate part with real websites gives a hint, not more.
- **Not which browser is the best.** There is no total score, because it would hide a decision: how much is a screenshot worth against a fast list? Someone who reads text needs no pictures. If you know what you need, give your own weights and get your own score, see below.
- **Not how safe a browser is,** how it behaves for days, or whether websites let it in.
- **Not small differences.** The runners of GitHub are shared computers. Look at the lowest and highest values: when two ranges overlap, call it a draw.
- **Not graphics cards on GitHub.** The runners have none. 3D is drawn in software there, or not at all.
- **Not a comparison between systems.** Memory is measured differently on Linux and macOS.

## Run it on your computer

You need Linux x64 or a Mac with Apple silicon, Node 22.12 or later, Python 3, `tar`, `unzip`, and about 1.5 GB of free disk. There are no packages to install. Close other programs first. `node newest.mjs` says whether one of the tested programs has a newer release by now.

    node test.mjs                            # tests the benchmark itself, without a browser
    node fetch.mjs                           # downloads the programs and compares their checksums
    node run.mjs --out results/mine          # five rounds, about an hour
    node table.mjs results/mine              # makes the tables

Shorter or in parts:

    node run.mjs --out results/short --rounds 1 --only blood,playwright-shell --blocks read,pictures
    node run.mjs --out results/mine --stop-after 600       # stops after ten minutes; the same command goes on from there

Blocks are `read`, `act`, `pictures`, `webgl`, `webgpu`, `load` and `memory`. Eight pages at once can need several GB with programs that start a browser for each. `--max-mib` stops such a test at a limit; if not given, that is 60 % of the memory. On Linux, Chromium needs some libraries and WebGPU needs Vulkan: the [workflow](.github/workflows/bench.yml) shows the commands.

Real websites, about 20, each opened once by each program and never part of a score:

    node run.mjs --web --out results/mine

Your own score:

    echo '{ "long:ms": 2, "load4:rate": 2, "memory:peak": 1 }' > weights.json
    node table.mjs results/mine --weights weights.json

If you write a measure that does not exist, it prints the list of all.

On GitHub: copy the repository, keep it public, and start the workflow *Benchmark* by hand. It also runs once a week.

## Add a browser

1. Add the download with its version and SHA-256 to [`programs.json`](programs.json).
2. Add a file to [`browsers/`](browsers). For a server with the DevTools protocol that is all:

```js
import { served } from '../drivers/playwright.mjs';
export default { title: 'My Browser', needs: ['mine'], start: o => served(o, o.where('mine'), port => ['serve', '--port', `${port}`]) };
```

Other programs need about 20 lines; [`agent-browser.mjs`](browsers/agent-browser.mjs) and [`puppeteer.mjs`](browsers/puppeteer.mjs) are examples. Use the usual settings, or what the program's documentation recommends for such a task, and say in the file where that is written.

## The files

| File | For |
| --- | --- |
| `run.mjs` | Order, rounds, time, memory; writes the raw data |
| `tasks.mjs`, `lib/checks.mjs` | What is to be done, and what counts as right |
| `site/` | The pages and their server |
| `browsers/`, `drivers/` | How each program is started and driven |
| `lib/meter.py` | Memory and processor time |
| `table.mjs`, `web.mjs` | Tables; real websites |
| `test.mjs` | Checks that wrong results are found |

More details: [METHODS.md](METHODS.md).

## Licence

MIT or Apache-2.0, as you like. Made by Mirza Labs. The tested programs are not part of this repository; they have licences of their own and are downloaded from their makers.
