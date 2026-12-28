# web-platform-tests in light browsers

[web-platform-tests](https://web-platform-tests.org/) (WPT) are the tests that the makers of browsers share. Here they run in the light browsers of this benchmark and in Chromium, on computers of GitHub.

- **Everything of WPT is as its makers wrote it:** the pages, the server with its small programs, and the list of tests. One file is replaced, `resources/testharnessreport.js`, which WPT keeps free for this. All browsers get the same.
- **One fixed commit**, named in `run.mjs`.
- **The measure is Chromium.** For each page, the tests are counted that Chromium has there. When another browser stops in the middle, the rest counts as not passed.
- **A page has 10 seconds, or 60 when WPT says that it is a long one**, and a few more for loading. After a page without a result the browser is started anew.

- **The same kind of computer for all:** Linux, on GitHub.
- **The Owl engine** is made by the people who made this benchmark, and its source is in [`engine/`](../engine). It has no DevTools protocol, so [`owl-engine.mjs`](owl-engine.mjs) drives it in its own way: one start of the program for each page. The others stay open from page to page. It runs without its compiler for scripts, as it has to on a person's Mac. It has the same tests, the same server, the same time and the same table.

## Results

27 and 28 December 2026, 4,214 pages with 1,323,915 tests, the same commit and the same pages for all. The last row is the fairest single number: every folder has the same weight there, however many tests it has.

**Tests passed**, of those that Chromium has on the same page

| Folder | Tests | Blood Browser 0.1.12 | Bloodwright (raihankhan-rk) 0.1.0-alpha.3 | Lightpanda 1.0.11 | Moli 1.1.37 | Obscura 0.3.0 | Owl engine, 28 December | Playwright, headless shell 1.66.1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dom | 65864 | 93.3 % | 99.4 % | 93.3 % | 98.3 % | 79.0 % | 96.5 % | 99.4 % |
| html/dom | 64500 | 99.6 % | 99.5 % | 97.9 % | 99.6 % | 68.8 % | 98.9 % | 99.5 % |
| html/semantics/scripting-1 | 4662 | 57.7 % | 96.7 % | 50.2 % | 82.0 % | 27.5 % | 81.6 % | 96.7 % |
| custom-elements | 4901 | 89.3 % | 96.7 % | 82.2 % | 96.3 % | 56.4 % | 96.9 % | 96.8 % |
| shadow-dom | 8809 | 99.4 % | 97.0 % | 98.4 % | 87.6 % | 21.0 % | 98.7 % | 97.0 % |
| url | 13183 | 100.0 % | 94.8 % | 68.3 % | 92.4 % | 59.4 % | 89.4 % | 95.1 % |
| encoding | 1152141 | 98.8 % | 100.0 % | 98.9 % | 100.0 % | 19.9 % | 100.0 % | 100.0 % |
| fetch/api | 5960 | 98.4 % | 96.2 % | 35.4 % | 91.0 % | 17.1 % | 97.9 % | 96.3 % |
| FileAPI | 1608 | 95.0 % | 98.8 % | 53.0 % | 98.6 % | 33.1 % | 92.7 % | 99.1 % |
| xhr | 2287 | 97.1 % | 98.5 % | 53.3 % | 93.2 % | 25.8 % | 98.8 % | 98.4 % |
| **All** | 1323915 | 98.4 % | 99.8 % | 97.6 % | 99.6 % | 25.8 % | 99.6 % | 99.8 % |

**Pages where every test passed**, and what went wrong with whole pages

|  | Blood Browser | Bloodwright (raihankhan-rk) | Lightpanda | Moli | Obscura | Owl engine | Playwright, headless shell |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Every test passed | 3574 (84.8 %) | 3928 (93.2 %) | 2764 (65.6 %) | 3716 (88.2 %) | 1000 (23.7 %) | 3706 (87.9 %) | 3928 (93.2 %) |
| The page broke off | 29 | 6 | 23 | 11 | 51 | 14 | 4 |
| Not finished in time | 49 | 8 | 626 | 32 | 746 | 61 | 5 |
| No result at all | 1 | 3 | 17 | 5 | 16 | 2 | 3 |
| The browser ended or did not answer | 0 | 0 | 0 | 20 | 0 | 0 | 0 |
| Middle of the folders, each the same weight | 92.9 % | 97.8 % | 73.1 % | 93.9 % | 40.8 % | 95.1 % | 97.8 % |

- **Who is judging.** The Owl engine is ours, and so is the choice of folders. We also use these tests to find our own mistakes. So take a good number of ours with care, and look at the raw results in the runs of GitHub: [Lightpanda, Moli, the headless shell](https://github.com/Mirzabaig313/browser-test/actions/runs/52173012772), [Blood Browser, Bloodwright, Obscura](https://github.com/Mirzabaig313/browser-test/actions/runs/52277333428), [the Owl engine](https://github.com/Mirzabaig313/browser-test/actions/runs/52272525230).
- **One difference.** The Owl engine was started anew for each page, while the others stay open and are started anew only after a page without a result. Its numbers are of commit 727b04c, in [this run](https://github.com/Mirzabaig313/browser-test/actions/runs/52295922526). On a Mac it had 93.0 % earlier on the same day, with an older state.
- **Bloodwright** starts Chromium, so it has Chromium's results. One of its four parts ran twice: the first time every page after the 48th had no result, with fresh browsers too, so we took the fault to be in the test's server. The runner now notices that by itself.
- **What the Owl engine still lacks most:** parts of pages that are sent later (`template-for`) and several registries for own elements. And one page with 1,387 tests, `url/failure.html`, ends without a result on Linux; that alone costs it 10 points in the folder `url`.

## Which tests

`dom`, `html/dom`, `html/semantics/scripting-1`, `custom-elements`, `shadow-dom`, `url`, `encoding`, `fetch/api`, `FileAPI` and `xhr`: what a program needs that reads pages and runs their scripts. This choice was made by the people who make Owl Headless. Layout, pictures, sound, devices and 3D are not in it, so **this is no score for a whole browser**, and other folders can be given when a run is started.

Left out for all, and counted in the table: pages that need https, pages that need a hand on the mouse or the keys (`testdriver`), and tests that the makers of browsers have not agreed on yet (`tentative`).

`encoding` alone has most of all tests, very many small ones for old character sets. So look at the folders one by one, or at the last line of the table, where every folder has the same weight.

## Run it

    node fetch.mjs playwright lightpanda
    node wpt/fetch.mjs ../wpt
    node wpt/run.mjs --wpt ../wpt --browser lightpanda --out results/lightpanda.jsonl --host localhost
    node wpt/table.mjs results/*.jsonl

With `all` in place of folders (`node wpt/fetch.mjs ../wpt all`, `--folders all`) every folder is run. That is still not all of WPT: the kinds that are left out above stay out, and so do tests that compare pictures. The table counts them.

`--host localhost` is for computers whose `/etc/hosts` you do not want to change; some tests with several websites then fail for every browser.
