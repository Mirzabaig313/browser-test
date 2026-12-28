# web-platform-tests in light browsers

[web-platform-tests](https://web-platform-tests.org/) (WPT) are the tests that the makers of browsers share. Here they run in the light browsers of this benchmark and in Chromium, on computers of GitHub.

- **Everything of WPT is as its makers wrote it:** the pages, the server with its small programs, and the list of tests. One file is replaced, `resources/testharnessreport.js`, which WPT keeps free for this. All browsers get the same.
- **One fixed commit**, named in `run.mjs`.
- **The measure is Chromium.** For each page, the tests are counted that Chromium has there. When another browser stops in the middle, the rest counts as not passed.
- **A page has 10 seconds, or 60 when WPT says that it is a long one**, and a few more for loading. After a page without a result the browser is started anew.

- **Two kinds of computers.** The Owl engine runs only on Macs with Apple chips yet, and GitHub has few of them; the others run on Linux. The tests ask what is right, not how fast it is, so this changes little: only a page that is almost too slow can end differently.
- **The Owl engine** is made by the people who made this benchmark, and its source is in [`engine/`](../engine). It has no DevTools protocol, so [`owl-engine.mjs`](owl-engine.mjs) drives it in its own way: one start of the program for each page. The others stay open from page to page. It runs without its compiler for scripts, as it has to on a person's Mac. It has the same tests, the same server, the same time and the same table.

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
