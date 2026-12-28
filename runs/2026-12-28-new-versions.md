# Third public run on Linux, 28 December 2026

Made by [this run](https://github.com/Mirzabaig313/browser-test/actions/runs/52277326884) of the workflow on GitHub, the first with Blood Browser 0.1.12 (0.1.8 before), Obscura 0.3.0 (0.2.9) and Bloodwright 0.1.0-alpha.3 of raihankhan-rk (alpha.2). Everything below was written by the benchmark itself. All raw data and pictures are in the artifact of the run, which GitHub keeps for 90 days.

Its computer has the same kind of processor as that of the [second run](2026-12-28.md), so the two can be compared with some care. It is the last run with two programs named Bloodwright; from now on only the one of raihankhan-rk is tested.

Computer: GitHub ubuntu24 20261129.29.1, Ubuntu 24.04.5 LTS, Linux 7.0.0-1020-azure, INTEL(R) XEON(R) PLATINUM 8573C, 4 processors, 15.6 GiB, Node v24.22.3. Started 2026-12-28T10:38:27.529Z. 5 of 5 rounds.

Made by Mirza Labs, who also make Owl Headless and the Owl engine, two of the programs that can be tested. The programs are in the order of the alphabet, not of their results.

Left out: Owl engine, because it runs only on Macs with Apple chips and is built from engine/ (OWL_ENGINE).

Left out: Owl Headless, MCP, because it is not in programs.json yet, so it is only tested from a folder (OWL_DIR).

Left out: Owl Headless, library, because it is not in programs.json yet, so it is only tested from a folder (OWL_DIR).

**Warning:** before 3 of 350 parts other programs used more than a quarter of the processors. The times are not reliable.

### Right results

Right results of all tries. “not offered”: the program has no function for it.

| Task | agent-browser | Blood Browser | Bloodwright (raihankhan-rk) | Bloodwright (Thimorrow) | Lightpanda | Moli | Obscura | Playwright, full Chromium | Playwright, headless shell | Puppeteer |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Read 60 products | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Read a list of 10,000 rows | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 |
| Data from 30 requests | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| A page built late by scripts | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| A page in a frame | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Fill in and send a form | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Sign in and stay signed in | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Click, sort and filter 2,000 rows | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Screenshot | 15/15 | 15/15 | 15/15 | 15/15 | 0/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Picture of a page 4,000 points high | 15/15 | 15/15 | 0/15 | 15/15 | 0/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| PDF with three sheets | 15/15 | 15/15 | 15/15 | 15/15 | 0/15 | 15/15 | 0/15 | 15/15 | 15/15 | 15/15 |
| 24 changes, each with a picture | 5/5 | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 |
| WebGL2 triangle | 5/5 | 5/5 | 5/5 | 5/5 | 0/5 | 0/5 | 0/5 | 5/5 | 5/5 | 5/5 |
| three.js scene | 5/5 | 5/5 | 5/5 | 5/5 | 0/5 | 0/5 | 0/5 | 5/5 | 5/5 | 5/5 |
| WebGPU triangle | 0/5 | 0/5 | 0/5 | 0/5 | 0/5 | 0/5 | 0/5 | 0/5 | 5/5 | 0/5 |

### Time in milliseconds

The middle of all right results, and in brackets the lowest and the highest. Wrong results have no time, however fast they came.

| Task | agent-browser | Blood Browser | Bloodwright (raihankhan-rk) | Bloodwright (Thimorrow) | Lightpanda | Moli | Obscura | Playwright, full Chromium | Playwright, headless shell | Puppeteer |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Start, and read a small page | 650 (617–2456) | 25.1 (23.3–26.5) | 242 (225–249) | 145 (136–147) | 35.6 (29.0–37.9) | 55.6 (54.0–60.7) | 36.7 (34.4–37.9) | 254 (251–277) | 105 (102–109) | 320 (305–401) |
| Read 60 products | 45.8 (26.7–84.0) | 5.42 (5.25–9.55) | 34.6 (23.9–45.8) | 32.6 (26.2–42.0) | 11.0 (8.73–13.7) | 20.6 (20.1–21.9) | 14.7 (11.6–19.7) | 29.9 (25.6–43.4) | 26.2 (21.2–38.8) | 25.4 (16.2–54.3) |
| Read a list of 10,000 rows | 581 (485–591) | 371 (367–409) | 554 (538–595) | 432 (420–456) | 193 (185–227) | 725 (723–761) | 185 (181–191) | 622 (544–652) | 563 (488–578) | 521 (485–527) |
| Data from 30 requests | 151 (57.7–160) | 19.1 (14.6–25.1) | 59.6 (54.1–69.0) | 34.7 (31.3–54.5) | 17.6 (13.4–26.4) | 60.6 (56.5–64.7) | 26.3 (23.6–28.2) | 51.6 (46.1–52.9) | 45.7 (42.4–55.5) | 46.1 (42.4–52.5) |
| A page built late by scripts | 141 (130–166) | 110 (108–112) | 117 (115–119) | 114 (111–121) | 113 (111–116) | 123 (122–125) | 121 (120–123) | 122 (112–125) | 120 (119–123) | 121 (118–123) |
| A page in a frame | 44.2 (35.1–49.7) | 8.42 (7.04–576) | 25.5 (22.9–30.4) | 31.8 (29.6–67.0) | 11.1 (10.2–12.8) | 20.4 (18.8–41.0) | 16.1 (15.2–17.7) | 24.4 (21.7–28.0) | 19.3 (16.6–22.8) | 21.5 (20.1–25.0) |
| Fill in and send a form | 263 (241–310) | 91.2 (89.7–107) | 146 (131–196) | 117 (103–141) | 62.2 (55.5–82.3) | 160 (156–175) | 131 (125–148) | 147 (124–210) | 129 (120–143) | 188 (167–259) |
| Sign in and stay signed in | 256 (234–266) | 62.7 (43.9–63.7) | 135 (130–149) | 112 (98.4–117) | 56.2 (53.8–60.6) | 132 (126–138) | 102 (96.2–122) | 129 (117–138) | 107 (103–111) | 167 (152–188) |
| Click, sort and filter 2,000 rows | 257 (244–281) | 147 (143–175) | 224 (210–264) | 184 (174–200) | 113 (108–122) | 755 (726–792) | 1153 (1106–1253) | 212 (206–261) | 208 (197–242) | 153 (138–176) |
| Screenshot | 111 (83.8–138) | 32.8 (11.4–38.6) | 66.8 (59.6–81.2) | 48.1 (43.3–63.6) | – | 47.1 (45.1–59.8) | 40.7 (31.3–52.1) | 78.0 (55.5–105) | 56.6 (43.2–76.7) | 91.0 (66.9–108) |
| Picture of a page 4,000 points high | 156 (126–176) | 27.0 (18.5–42.8) | – | 121 (103–137) | – | 120 (114–149) | 49.3 (47.8–73.5) | 142 (133–174) | 139 (130–159) | 128 (115–162) |
| PDF with three sheets | 48.1 (40.5–74.6) | 4.69 (2.69–21.7) | 36.4 (31.2–41.4) | 12.2 (11.0–27.4) | – | 22.4 (21.0–46.5) | – | 31.1 (27.7–38.5) | 12.3 (10.6–40.9) | 37.3 (32.2–57.8) |
| 24 changes, each with a picture | 1230 (1223–1259) | 53.3 (51.3–55.1) | 821 (811–871) | 811 (804–817) | – | 441 (431–455) | 157 (145–164) | 856 (805–875) | 806 (780–809) | 1053 (1022–1088) |
| WebGL2 triangle | 102 (99.1–132) | 31.5 (31.1–31.8) | 67.9 (64.6–74.9) | 74.3 (59.8–78.1) | – | – | – | 73.3 (65.9–78.9) | 61.0 (56.0–62.8) | 56.8 (53.5–60.2) |
| three.js scene | 1598 (1577–2014) | 3138 (3098–3263) | 910 (898–913) | 1565 (1556–1596) | – | – | – | 910 (896–920) | 897 (889–904) | 586 (572–596) |
| WebGPU triangle | – | – | – | – | – | – | – | – | 93.7 (79.5–119) | – |

### 3D

“Drawn” is what the page itself read back, “in the picture” what the screenshot shows. Pictures per second are counted in the page; browsers do not go above the rate of the display they imitate, mostly 60.

| Program | Scene | Drawn | In the picture | By | Pictures per second |
| --- | ---: | ---: | ---: | ---: | ---: |
| agent-browser | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 60.3 (60.2–60.3) |
| agent-browser | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 3.00 (2.30–3.00) |
| agent-browser | WebGPU triangle | 5/5 | 0/5 | software: google swiftshader (fallback adapter) | 60.2 (59.6–60.3) |
| Blood Browser | WebGL2 triangle | 5/5 | 5/5 | software: Blood software rasterizer | 60.1 (59.9–60.1) |
| Blood Browser | three.js scene | 5/5 | 5/5 | software: Blood software rasterizer | 0.70 (0.60–0.70) |
| Blood Browser | WebGPU triangle | 0/5 | 0/5 | – | – |
| Bloodwright (raihankhan-rk) | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 59.9 (59.9–60.5) |
| Bloodwright (raihankhan-rk) | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 3.00 (3.00–3.00) |
| Bloodwright (raihankhan-rk) | WebGPU triangle | 4/5 | 0/5 | software: google swiftshader (fallback adapter) | 60.3 (59.9–60.6) |
| Bloodwright (Thimorrow) | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 60.1 (59.7–60.2) |
| Bloodwright (Thimorrow) | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 3.10 (3.00–3.10) |
| Bloodwright (Thimorrow) | WebGPU triangle | 0/5 | 0/5 | – | – |
| Lightpanda | WebGL2 triangle | 0/5 | 0/5 | – | – |
| Lightpanda | three.js scene | 0/5 | 0/5 | – | – |
| Lightpanda | WebGPU triangle | 0/5 | 0/5 | – | – |
| Moli | WebGL2 triangle | 0/5 | 0/5 | not said: WebKit WebGL | 59.9 (59.9–59.9) |
| Moli | three.js scene | 0/5 | 0/5 | not said: WebKit WebGL | – |
| Moli | WebGPU triangle | 0/5 | 0/5 | – | – |
| Obscura | WebGL2 triangle | 0/5 | 0/5 | – | – |
| Obscura | three.js scene | 0/5 | 0/5 | – | – |
| Obscura | WebGPU triangle | 0/5 | 0/5 | – | – |
| Playwright, full Chromium | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 59.9 (59.9–60.0) |
| Playwright, full Chromium | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 3.00 (3.00–3.10) |
| Playwright, full Chromium | WebGPU triangle | 5/5 | 0/5 | software: google swiftshader (fallback adapter) | 60.6 (59.9–60.6) |
| Playwright, headless shell | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 59.9 (59.9–60.5) |
| Playwright, headless shell | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 3.00 (3.00–3.00) |
| Playwright, headless shell | WebGPU triangle | 5/5 | 5/5 | software: google swiftshader (fallback adapter) | 60.3 (59.8–60.6) |
| Puppeteer | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 59.9 (59.9–60.0) |
| Puppeteer | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 3.00 (2.60–3.00) |
| Puppeteer | WebGPU triangle | 5/5 | 0/5 | software: google swiftshader (fallback adapter) | 59.9 (59.9–60.6) |

### Many pages at once

Right pages per second with 1, 4 and 8 pages at once, and the processor time for one page with 8. The table has 300 rows on each page.

| Program | 1 page | 4 pages | 8 pages | Processor time per page, ms | Highest memory with 8, MiB | Wrong or failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| agent-browser | 20.3 (20.1–22.1) | 24.8 (23.8–26.0) | 25.8 (25.5–26.6) | 112 (110–115) | 2711 (2705–2715) | 0 of 1104 |
| Blood Browser | 74.9 (73.2–75.5) | 132 (130–133) | 137 (136–139) | 17.3 (17.2–17.6) | 120 (119–121) | 0 of 5190 |
| Bloodwright (raihankhan-rk) | 25.7 (23.6–26.2) | 22.9 (22.3–23.3) | 23.1 (22.8–24.6) | 91.1 (89.7–92.7) | 1040 (985–1047) | 0 of 1104 |
| Bloodwright (Thimorrow) | 33.7 (33.4–35.0) | 43.4 (36.5–45.1) | 45.0 (37.6–45.2) | 58.6 (57.7–59.3) | 1283 (1209–1305) | 0 of 1837 |
| Lightpanda | 72.9 (71.0–73.5) | 132 (107–136) | 134 (131–138) | 18.7 (18.5–19.0) | 105 (103–107) | 0 of 5053 |
| Moli | 27.8 (27.6–28.4) | 25.6 (24.8–26.5) | 20.6 (20.5–20.8) | 158 (157–158) | 351 (341–356) | 0 of 1153 |
| Obscura | 56.1 (49.8–57.9) | 100 (98.9–104) | 106 (89.6–109) | 26.5 (26.1–26.9) | 110 (109–111) | 0 of 3943 |
| Playwright, full Chromium | 26.9 (25.5–27.4) | 24.0 (23.2–24.9) | 24.6 (23.7–25.8) | 87.3 (82.6–89.1) | 1303 (1287–1427) | 0 of 1161 |
| Playwright, headless shell | 30.3 (29.5–32.2) | 53.8 (52.5–55.7) | 52.6 (51.0–53.9) | 59.6 (59.3–62.1) | 1263 (1223–1355) | 0 of 2093 |
| Puppeteer | 37.0 (36.1–37.8) | 32.5 (31.9–33.3) | 32.0 (31.7–32.8) | 69.8 (68.6–70.6) | 1132 (1123–1144) | 0 of 1565 |

### Memory and processor

MiB of the program and everything it started, as PSS (Linux). The part of the driver that runs inside the benchmark is not contained. “Idle”: 8 s after the last page, which stays open. These six pages are only read; “after the picture tasks” is another start of the program, in which it had to draw.

| Program | After the start | After one page | Highest, 6 pages | Idle | After the picture tasks | Processor when idle, % of one | Processor time for the 6 pages, s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| agent-browser | 483 (482–484) | 496 (495–498) | 728 (725–731) | 772 (769–778) | 523 (515–531) | 7.30 (7.00–7.60) | 1.69 (1.62–1.74) |
| Blood Browser | 24.3 (24.0–24.7) | 26.9 (26.5–27.0) | 71.1 (70.8–77.9) | 71.1 (70.8–77.9) | 74.9 (74.7–76.5) | 0.00 (0.00–0.00) | 0.65 (0.64–0.66) |
| Bloodwright (raihankhan-rk) | 307 (297–308) | 320 (310–321) | 603 (555–616) | 584 (536–593) | 358 (357–358) | 2.20 (0.30–2.60) | 1.97 (1.76–2.02) |
| Bloodwright (Thimorrow) | 197 (196–197) | 209 (209–210) | 423 (343–427) | 416 (332–419) | 246 (242–246) | 0.30 (0.10–0.50) | 1.44 (1.36–1.49) |
| Lightpanda | 30.1 (30.1–30.1) | 32.8 (32.7–32.8) | 75.9 (75.9–76.7) | 75.9 (75.9–76.7) | 39.4 (39.1–39.4) | 0.00 (0.00–0.10) | 0.36 (0.34–0.37) |
| Moli | 66.5 (66.5–66.6) | 75.1 (75.1–75.3) | 130 (130–131) | 113 (113–113) | 110 (110–110) | 0.00 (0.00–0.00) | 1.59 (1.59–1.63) |
| Obscura | 39.1 (38.6–39.2) | 44.9 (44.5–45.2) | 82.5 (82.0–83.7) | 81.3 (80.6–82.3) | 58.5 (57.5–58.7) | 0.00 (0.00–0.10) | 0.39 (0.38–0.41) |
| Playwright, full Chromium | 349 (341–355) | 362 (354–366) | 641 (638–654) | 629 (617–637) | 400 (391–401) | 0.40 (0.10–2.60) | 1.93 (1.85–1.99) |
| Playwright, headless shell | 189 (185–190) | 203 (198–203) | 463 (459–469) | 453 (451–460) | 239 (235–240) | 0.10 (0.00–0.10) | 1.66 (1.64–1.79) |
| Puppeteer | 340 (337–340) | 353 (349–353) | 583 (580–597) | 581 (579–595) | 385 (385–388) | 0.50 (0.40–0.60) | 1.43 (1.34–1.47) |

Too high rather than too low, because some processes hide their exact memory: Puppeteer.

### What went wrong

| Program | Task | What | Times |
| --- | ---: | ---: | ---: |
| agent-browser | WebGPU triangle | wrong: middle, corners, shape | 5 |
| Blood Browser | WebGPU triangle | nothing drawn: there is no navigator.gpu | 5 |
| Bloodwright (raihankhan-rk) | Picture of a page 4,000 points high | wrong: size | 15 |
| Bloodwright (raihankhan-rk) | WebGPU triangle | nothing drawn: requestAdapter() gives nothing | 1 |
| Bloodwright (raihankhan-rk) | WebGPU triangle | wrong: middle, corners, shape | 4 |
| Bloodwright (Thimorrow) | WebGPU triangle | nothing drawn: requestAdapter() gives nothing | 5 |
| Lightpanda | Screenshot | wrong: background, flex, grid, canvas, svg, image, gradient, text, turned, layer | 15 |
| Lightpanda | Picture of a page 4,000 points high | wrong: bands, boxes | 15 |
| Lightpanda | PDF with three sheets | wrong: sheets | 15 |
| Lightpanda | 24 changes, each with a picture | 24 of 24 pictures are wrong: place 0 is … instead of … | 5 |
| Lightpanda | WebGL2 triangle | nothing drawn: getContext("webgl2") gives nothing | 5 |
| Lightpanda | three.js scene | nothing drawn: THREE.WebGLRenderer: Error creating WebGL context. | 5 |
| Lightpanda | WebGPU triangle | nothing drawn: there is no navigator.gpu | 5 |
| Moli | WebGL2 triangle | wrong: inside, middle, corners, shape | 5 |
| Moli | three.js scene | nothing drawn: Uncaught TypeError: gl.activeTexture is not a function | 5 |
| Moli | WebGPU triangle | nothing drawn: requestAdapter() gives nothing | 5 |
| Obscura | PDF with three sheets | wrong: sheets, text | 15 |
| Obscura | WebGL2 triangle | nothing drawn: getContext("webgl2") gives nothing | 5 |
| Obscura | three.js scene | nothing drawn: THREE.WebGLRenderer: Error creating WebGL context. | 5 |
| Obscura | WebGPU triangle | nothing drawn: requestAdapter() gives nothing | 5 |
| Playwright, full Chromium | WebGPU triangle | wrong: middle, corners, shape | 5 |
| Puppeteer | WebGPU triangle | wrong: middle, corners, shape | 5 |

### Versions

| Program | Version | SHA-256 of the file |
| --- | ---: | ---: |
| agent-browser | 0.45.1 | 1ef2edd9df1c5522ccc9b2d68ce3469e17815205025ca41929aee6291a74f7a6 |
| chromium | 161.0.8219.4 | bab3d35844e4db61a3393fef2347fb6c8f41d2e8a5eaafb2aa87e4696684d859 |
| blood | 0.1.12 | b76e4b5da23b403b74a3a136e06e3176807b5d4831d4e7bfdf13dd14611872f1 |
| bloodwright-core | 0.1.0-alpha.3 | f7536aa0c96595dc8dbbb4e325f0f18a7ad16313f1c98516958fa3c3f26b96cf 572dae9215ae554dcb8356ca57ca636766ca7968bf0acee666156c06dc2af1c2 278b23535e0c0047aba3e773dc6733320afcc029d045664ee56b6e0d272ec743 |
| bloodwright | 0.1.2 | 284eae76cd85b60bb968b3849d62f99fb0045380bb76d221dcefd2db8538b5bf |
| chromium-shell | 161.0.8219.4 | 5a72bbd73f9031eaca95a604d8e0c2a88286bf35109f2036928ca28c0152a430 |
| lightpanda | 1.0.11 | 8734662871929c56651670a4ce382d5a08e8aa701db5cff333fff8296a1ec120 |
| moli | 1.1.37 | ed63ac9dcb83c8a0513fa6f3c5e0bf573eaf7e749555c8fe5dc42b9a48fa0203 |
| obscura | 0.3.0 | ec768f4ebe0148c32985e62114397a86974691e9f0364d14b24057aab4df1bdd |
| playwright | 1.66.1 | 278b23535e0c0047aba3e773dc6733320afcc029d045664ee56b6e0d272ec743 |
| puppeteer | 26.3.0 | 18f5b7f5574b916b8a88cf5913682ac928a672a119a80063570cb132aba01fb7 9364b56d1ea0b1d9ca276aca651c4dd697c515632ea08ff51e2d100b08149299 59990f8b4b3109a7ad3ce00796bf5bfc59a87e2897e9d104b799e0517339ac76 |
| three | 0.188.0 | 6a831e501974e52888e996ef7f02dd6e4d964e469717f3171249a14049d8b8d9 |

### Real websites

19 websites, each opened once by each program on 2026-12-28. Not a part of any score. The text is compared with the words that Chrome showed a moment before, which favours programs that use Chromium. A website may refuse a program or show it another page.

| Program | Opened | At least 80 % of the words | Middle share of the words | Seconds, with waiting for the text | Processor time, s | Highest memory, MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| agent-browser | 19/19 | 19/19 | 100 % | 1.67 (1.33–10.2) | 2.58 (1.54–18.1) | 567 (497–1376) |
| Blood Browser | 18/19 | 18/19 | 100 % | 1.52 (1.08–8.72) | 0.46 (0.05–9.05) | 121 (54.6–652) |
| Bloodwright (raihankhan-rk) | 18/19 | 18/19 | 100 % | 1.51 (1.18–10.3) | 1.25 (0.52–18.3) | 385 (322–1176) |
| Bloodwright (Thimorrow) | 19/19 | 19/19 | 100 % | 1.61 (1.19–9.98) | 1.00 (0.25–25.4) | 288 (216–826) |
| Lightpanda | 19/19 | 18/19 | 100 % | 1.36 (1.05–8.37) | 0.31 (0.01–4.61) | 78.4 (31.2–314) |
| Moli | 19/19 | 15/19 | 99 % | 1.82 (1.22–10.9) | 1.05 (0.12–12.8) | 134 (85.6–334) |
| Obscura | 19/19 | 19/19 | 100 % | 2.91 (1.33–19.4) | 2.01 (0.06–19.4) | 162 (49.4–372) |
| Playwright, full Chromium | 19/19 | the measure | – | 1.63 (1.30–12.7) | 1.44 (0.67–19.1) | 437 (373–1277) |
| Playwright, headless shell | 19/19 | 19/19 | 100 % | 1.51 (1.16–14.4) | 0.93 (0.22–13.5) | 276 (209–856) |
| Puppeteer | 19/19 | 19/19 | 100 % | 1.57 (1.18–11.0) | 1.48 (0.71–17.8) | 426 (358–1309) |

Not counted, because Chrome itself did not show enough text: https://threejs.org/examples/webgl_animation_keyframes.html
