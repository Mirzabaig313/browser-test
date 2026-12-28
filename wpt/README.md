# web-platform-tests in light browsers

[web-platform-tests](https://web-platform-tests.org/) (WPT) are the tests that the makers of browsers share. Here they run in the light browsers of this benchmark and in Chromium, on computers of GitHub.

- **Everything of WPT is as its makers wrote it:** the pages, the server with its small programs, and the list of tests. One file is replaced, `resources/testharnessreport.js`, which WPT keeps free for this. All browsers get the same.
- **One fixed commit**, named in `run.mjs`.
- **The measure is Chromium.** For each page, the tests are counted that Chromium has there. When another browser stops in the middle, the rest counts as not passed.
- **A page has 10 seconds, or 60 when WPT says that it is a long one**, and a few more for loading. After a page without a result the browser is started anew.

- **Two kinds of computers.** The Owl engine runs only on Macs with Apple chips yet, and GitHub has few of them; the others run on Linux. The tests ask what is right, not how fast it is, so this changes little: only a page that is almost too slow can end differently.
- **The Owl engine** is made by the people who made this benchmark, and its source is in [`engine/`](../engine). It has no DevTools protocol, so [`owl-engine.mjs`](owl-engine.mjs) drives it in its own way: one start of the program for each page. The others stay open from page to page. It runs without its compiler for scripts, as it has to on a person's Mac. It has the same tests, the same server, the same time and the same table.

## Results

27 and 28 December 2026, 4,214 pages with 1,323,915 tests, the same commit and the same pages for all. The last row is the fairest single number: every folder has the same weight there, however many tests it has.

**Tests passed**, of those that Chromium has on the same page

| Folder | Tests | Blood Browser 0.1.8 | Lightpanda 1.0.11 | Moli 1.1.37 | Obscura 0.2.9 | Owl engine, 28 December | Playwright, headless shell 1.66.1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dom | 65864 | 93.2 % | 93.3 % | 98.3 % | 79.0 % | 96.5 % | 99.4 % |
| html/dom | 64500 | 99.6 % | 97.9 % | 99.6 % | 68.8 % | 98.8 % | 99.5 % |
| html/semantics/scripting-1 | 4662 | 57.7 % | 50.2 % | 82.0 % | 27.5 % | 75.4 % | 96.7 % |
| custom-elements | 4901 | 89.3 % | 82.2 % | 96.3 % | 56.4 % | 80.1 % | 96.8 % |
| shadow-dom | 8809 | 99.2 % | 98.4 % | 87.6 % | 20.6 % | 98.7 % | 97.0 % |
| url | 13183 | 100.0 % | 68.3 % | 92.4 % | 59.4 % | 99.8 % | 95.1 % |
| encoding | 1152141 | 100.0 % | 98.9 % | 100.0 % | 19.9 % | 100.0 % | 100.0 % |
| fetch/api | 5960 | 98.4 % | 35.4 % | 91.0 % | 17.1 % | 94.4 % | 96.3 % |
| FileAPI | 1608 | 94.7 % | 53.0 % | 98.6 % | 33.0 % | 92.7 % | 99.1 % |
| xhr | 2287 | 97.1 % | 53.3 % | 93.2 % | 25.4 % | 93.7 % | 98.4 % |
| **All** | 1323915 | 99.4 % | 97.6 % | 99.6 % | 25.8 % | 99.5 % | 99.8 % |

**Pages where every test passed**, and what went wrong with whole pages

|  | Blood Browser | Lightpanda | Moli | Obscura | Owl engine | Playwright, headless shell |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Every test passed | 3584 (85.0 %) | 2764 (65.6 %) | 3716 (88.2 %) | 987 (23.4 %) | 3524 (83.6 %) | 3928 (93.2 %) |
| The page broke off | 22 | 23 | 11 | 51 | 25 | 4 |
| Not finished in time | 33 | 626 | 32 | 751 | 67 | 5 |
| No result at all | 7 | 17 | 5 | 16 | 8 | 3 |
| The browser ended or did not answer | 1 | 0 | 20 | 0 | 0 | 0 |
| Middle of the folders, each the same weight | 92.9 % | 73.1 % | 93.9 % | 40.7 % | 93.0 % | 97.8 % |

- **Who is judging.** The Owl engine is ours, and so is the choice of folders. We also use these tests to find our own mistakes. So take a good number of ours with care, and look at the raw results in the two runs of GitHub: [the others](https://github.com/Mirzabaig313/browser-test/actions/runs/52173012772), [the Owl engine](https://github.com/Mirzabaig313/browser-test/actions/runs/52272525230).
- **Two differences.** The Owl engine ran on a Mac, the others on Linux. And it was started anew for each page, while the others stay open and are started anew only after a page without a result.
- **What it still lacks most:** parts of pages that are sent later (`template-for`), several registries for own elements, forms that send files, and some details of `XMLHttpRequest` and of headers.

## Which tests

`dom`, `html/dom`, `html/semantics/scripting-1`, `custom-elements`, `shadow-dom`, `url`, `encoding`, `fetch/api`, `FileAPI` and `xhr`: what a program needs that reads pages and runs their scripts. This choice was made by the people who make Owl Headless. Layout, pictures, sound, devices and 3D are not in it, so **this is no score for a whole browser**, and other folders can be given when a run is started.

Left out for all, and counted in the table: pages that need https, pages that need a hand on the mouse or the keys (`testdriver`), and tests that the makers of browsers have not agreed on yet (`tentative`).

`encoding` alone has most of all tests, very many small ones for old character sets. So look at the folders one by one, or at the last line of the table, where every folder has the same weight.

## Run it

    node fetch.mjs playwright lightpanda
    node wpt/fetch.mjs ../wpt
    node wpt/run.mjs --wpt ../wpt --browser lightpanda --out results/lightpanda.jsonl --host localhost
    node wpt/table.mjs results/*.jsonl

`--host localhost` is for computers whose `/etc/hosts` you do not want to change; some tests with several websites then fail for every browser.
