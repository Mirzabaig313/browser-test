# Fourth public run on Linux, 28 December 2026, with the Owl engine

Made by [this run](https://github.com/Mirzabaig313/browser-test/actions/runs/52293700296) of the workflow on GitHub, the first on Linux with the Owl engine, which is ours. Everything below was written by the benchmark itself; only this text was added.

The engine was built from the state that is commit 751b9df here. Its version line says "2fdeb66, with a change", because it was tried before it was published. It has no 3D and no 2D canvas on Linux yet, no picture of a full page in one piece and no PDF. Its screenshots are right except for the canvas, and that counts as wrong. Real websites were not part of this run.

The computer had a faster processor than that of the [third run](2026-12-28-new-versions.md). Compare programs within one run.

Computer: GitHub ubuntu24 20261129.29.1, Ubuntu 24.04.5 LTS, Linux 7.0.0-1018-aws, Intel(R) Xeon(R) 6975P-C, 4 processors, 15.3 GiB, Node v24.22.3. Started 2026-12-28T12:22:46.905Z. 5 of 5 rounds.

Made by Mirza Labs, who also make Owl Headless and the Owl engine, two of the programs that can be tested. The programs are in the order of the alphabet, not of their results.

Left out: Owl Headless, MCP, because it is not in programs.json yet, so it is only tested from a folder (OWL_DIR).

Left out: Owl Headless, library, because it is not in programs.json yet, so it is only tested from a folder (OWL_DIR).

**Warning:** before 2 of 350 parts other programs used more than a quarter of the processors. The times are not reliable.

### Right results

Right results of all tries. “not offered”: the program has no function for it.

| Task | agent-browser | Blood Browser | Bloodwright (raihankhan-rk) | Lightpanda | Moli | Obscura | Owl engine | Playwright, full Chromium | Playwright, headless shell | Puppeteer |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Read 60 products | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Read a list of 10,000 rows | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 |
| Data from 30 requests | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| A page built late by scripts | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| A page in a frame | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Fill in and send a form | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Sign in and stay signed in | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Click, sort and filter 2,000 rows | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| Screenshot | 15/15 | 15/15 | 15/15 | 0/15 | 15/15 | 15/15 | 0/15 | 15/15 | 15/15 | 15/15 |
| Picture of a page 4,000 points high | 15/15 | 15/15 | 0/15 | 0/15 | 15/15 | 15/15 | not offered | 15/15 | 15/15 | 15/15 |
| PDF with three sheets | 15/15 | 15/15 | 15/15 | 0/15 | 15/15 | 0/15 | not offered | 15/15 | 15/15 | 15/15 |
| 24 changes, each with a picture | 5/5 | 5/5 | 5/5 | 0/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 | 5/5 |
| WebGL2 triangle | 5/5 | 5/5 | 5/5 | 0/5 | 0/5 | 0/5 | 0/5 | 5/5 | 5/5 | 5/5 |
| three.js scene | 5/5 | 5/5 | 5/5 | 0/5 | 0/5 | 0/5 | 0/5 | 5/5 | 5/5 | 5/5 |
| WebGPU triangle | 0/5 | 0/5 | 0/5 | 0/5 | 0/5 | 0/5 | 0/5 | 0/5 | 5/5 | 0/5 |

### Time in milliseconds

The middle of all right results, and in brackets the lowest and the highest. Wrong results have no time, however fast they came.

| Task | agent-browser | Blood Browser | Bloodwright (raihankhan-rk) | Lightpanda | Moli | Obscura | Owl engine | Playwright, full Chromium | Playwright, headless shell | Puppeteer |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Start, and read a small page | 477 (474–523) | 21.9 (18.0–23.8) | 171 (166–182) | 25.2 (24.3–29.3) | 46.6 (44.5–48.7) | 30.1 (27.5–32.4) | 45.4 (43.4–52.4) | 199 (187–237) | 84.4 (82.1–90.2) | 226 (221–233) |
| Read 60 products | 38.5 (28.2–133) | 4.52 (4.02–8.02) | 25.0 (18.1–34.7) | 9.09 (7.09–12.2) | 16.1 (15.3–23.0) | 10.8 (9.00–15.6) | 49.2 (48.0–55.5) | 23.0 (18.2–48.9) | 18.0 (14.2–26.5) | 18.3 (12.9–29.9) |
| Read a list of 10,000 rows | 425 (402–471) | 293 (284–311) | 452 (424–465) | 145 (141–151) | 546 (544–588) | 143 (138–178) | 459 (454–464) | 434 (425–472) | 407 (398–441) | 361 (351–366) |
| Data from 30 requests | 59.3 (38.5–145) | 17.1 (15.9–21.1) | 41.8 (27.4–47.5) | 19.4 (10.3–22.1) | 47.0 (44.5–52.4) | 22.8 (15.8–26.2) | 67.2 (62.9–82.3) | 34.4 (28.3–41.4) | 33.8 (30.4–37.6) | 33.2 (24.8–52.2) |
| A page built late by scripts | 130 (122–148) | 112 (110–113) | 113 (111–124) | 114 (104–115) | 121 (119–125) | 119 (118–120) | 150 (147–158) | 120 (111–123) | 118 (110–121) | 116 (110–119) |
| A page in a frame | 31.1 (23.9–33.4) | 6.33 (5.46–1668) | 18.3 (17.2–20.8) | 9.41 (8.53–10.1) | 16.1 (14.6–31.1) | 13.2 (12.0–13.8) | 57.5 (55.8–66.8) | 18.0 (16.0–20.9) | 14.2 (12.5–14.8) | 16.3 (14.7–19.8) |
| Fill in and send a form | 237 (227–286) | 72.2 (71.8–89.8) | 122 (117–179) | 52.3 (48.8–65.4) | 140 (137–154) | 121 (115–132) | 97.4 (94.4–107) | 128 (111–161) | 116 (102–136) | 155 (138–198) |
| Sign in and stay signed in | 214 (204–226) | 42.2 (41.5–70.3) | 105 (104–110) | 47.4 (45.3–64.5) | 110 (106–115) | 85.9 (84.1–91.9) | 178 (167–185) | 106 (104–110) | 91.6 (89.3–94.6) | 136 (125–153) |
| Click, sort and filter 2,000 rows | 225 (209–242) | 131 (128–139) | 176 (160–193) | 91.0 (87.6–96.2) | 586 (579–601) | 892 (862–929) | 386 (378–394) | 166 (157–183) | 161 (152–181) | 108 (103–133) |
| Screenshot | 85.8 (62.9–123) | 25.3 (8.59–34.0) | 55.5 (42.2–74.5) | – | 37.5 (35.9–54.7) | 26.5 (23.3–42.0) | – | 63.4 (49.5–70.8) | 41.1 (29.6–76.1) | 77.7 (54.3–86.5) |
| Picture of a page 4,000 points high | 120 (106–143) | 28.0 (15.7–37.3) | – | – | 93.0 (89.3–115) | 46.3 (36.4–57.7) | – | 124 (112–154) | 120 (109–129) | 109 (94.4–146) |
| PDF with three sheets | 34.0 (31.2–38.3) | 2.78 (2.16–16.2) | 24.5 (21.3–45.1) | – | 17.3 (15.4–37.8) | – | – | 22.3 (20.0–27.4) | 8.42 (7.63–16.0) | 26.8 (22.6–29.6) |
| 24 changes, each with a picture | 1215 (1212–1223) | 51.6 (41.4–53.9) | 432 (430–439) | – | 353 (350–361) | 114 (108–121) | 509 (494–538) | 439 (412–825) | 406 (404–409) | 1020 (1008–1083) |
| WebGL2 triangle | 87.1 (81.8–99.4) | 27.7 (27.4–27.9) | 50.1 (45.6–55.5) | – | – | – | – | 49.6 (41.4–52.1) | 43.8 (35.4–49.1) | 46.2 (41.8–50.5) |
| three.js scene | 1173 (440–1180) | 2594 (2554–2836) | 662 (427–670) | – | – | – | – | 425 (420–665) | 665 (425–834) | 434 (426–442) |
| WebGPU triangle | – | – | – | – | – | – | – | – | 67.9 (49.2–102) | – |

### 3D

“Drawn” is what the page itself read back, “in the picture” what the screenshot shows. Pictures per second are counted in the page; browsers do not go above the rate of the display they imitate, mostly 60.

| Program | Scene | Drawn | In the picture | By | Pictures per second |
| --- | ---: | ---: | ---: | ---: | ---: |
| agent-browser | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 59.6 (59.4–60.3) |
| agent-browser | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 4.20 (3.10–4.20) |
| agent-browser | WebGPU triangle | 5/5 | 0/5 | software: google swiftshader (fallback adapter) | 60.2 (59.7–60.3) |
| Blood Browser | WebGL2 triangle | 5/5 | 5/5 | software: Blood software rasterizer | 59.9 (59.9–60.0) |
| Blood Browser | three.js scene | 5/5 | 5/5 | software: Blood software rasterizer | 0.80 (0.70–0.80) |
| Blood Browser | WebGPU triangle | 0/5 | 0/5 | – | – |
| Bloodwright (raihankhan-rk) | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 59.9 (59.9–60.4) |
| Bloodwright (raihankhan-rk) | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 4.10 (4.10–4.20) |
| Bloodwright (raihankhan-rk) | WebGPU triangle | 4/5 | 0/5 | software: google swiftshader (fallback adapter) | 60.6 (60.0–60.6) |
| Lightpanda | WebGL2 triangle | 0/5 | 0/5 | – | – |
| Lightpanda | three.js scene | 0/5 | 0/5 | – | – |
| Lightpanda | WebGPU triangle | 0/5 | 0/5 | – | – |
| Moli | WebGL2 triangle | 0/5 | 0/5 | not said: WebKit WebGL | 59.9 (59.9–59.9) |
| Moli | three.js scene | 0/5 | 0/5 | not said: WebKit WebGL | – |
| Moli | WebGPU triangle | 0/5 | 0/5 | – | – |
| Obscura | WebGL2 triangle | 0/5 | 0/5 | – | – |
| Obscura | three.js scene | 0/5 | 0/5 | – | – |
| Obscura | WebGPU triangle | 0/5 | 0/5 | – | – |
| Owl engine | WebGL2 triangle | 0/5 | 0/5 | – | – |
| Owl engine | three.js scene | 0/5 | 0/5 | – | – |
| Owl engine | WebGPU triangle | 0/5 | 0/5 | – | – |
| Playwright, full Chromium | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 59.9 (59.9–59.9) |
| Playwright, full Chromium | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 4.20 (4.20–4.20) |
| Playwright, full Chromium | WebGPU triangle | 5/5 | 0/5 | software: google swiftshader (fallback adapter) | 59.9 (59.9–60.6) |
| Playwright, headless shell | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 60.0 (59.9–60.5) |
| Playwright, headless shell | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 4.20 (3.10–4.20) |
| Playwright, headless shell | WebGPU triangle | 5/5 | 5/5 | software: google swiftshader (fallback adapter) | 60.6 (60.6–61.3) |
| Puppeteer | WebGL2 triangle | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 59.9 (59.9–59.9) |
| Puppeteer | three.js scene | 5/5 | 5/5 | software: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) | 4.10 (4.10–4.20) |
| Puppeteer | WebGPU triangle | 5/5 | 0/5 | software: google swiftshader (fallback adapter) | 60.6 (60.0–60.6) |

### Many pages at once

Right pages per second with 1, 4 and 8 pages at once, and the processor time for one page with 8. The table has 300 rows on each page.

| Program | 1 page | 4 pages | 8 pages | Processor time per page, ms | Highest memory with 8, MiB | Wrong or failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| agent-browser | 30.2 (25.9–30.9) | 35.8 (32.0–36.7) | 36.7 (33.5–37.8) | 82.9 (80.8–86.4) | 2829 (2794–2850) | 0 of 1537 |
| Blood Browser | 96.4 (93.6–97.9) | 190 (187–195) | 198 (193–206) | 11.1 (10.9–11.2) | 120 (119–121) | 0 of 7340 |
| Bloodwright (raihankhan-rk) | 34.6 (30.0–37.7) | 31.0 (28.6–32.5) | 31.5 (30.1–32.2) | 67.3 (65.5–70.2) | 1099 (937–1122) | 0 of 1489 |
| Lightpanda | 93.2 (91.6–94.8) | 177 (155–179) | 181 (167–184) | 14.0 (13.7–14.2) | 116 (112–118) | 0 of 6706 |
| Moli | 37.8 (36.3–38.1) | 29.0 (28.0–29.3) | 22.6 (22.5–23.1) | 146 (143–147) | 359 (350–379) | 0 of 1365 |
| Obscura | 75.1 (69.7–77.4) | 136 (128–141) | 144 (136–144) | 19.7 (19.5–20.0) | 111 (110–114) | 0 of 5323 |
| Owl engine | 17.3 (17.1–17.8) | 36.5 (35.6–37.6) | 38.9 (38.6–40.6) | 58.0 (54.5–59.5) | 211 (208–212) | 0 of 1438 |
| Playwright, full Chromium | 37.6 (35.4–39.3) | 32.8 (32.2–33.3) | 32.0 (31.9–33.9) | 64.9 (61.8–66.8) | 1480 (1419–1610) | 0 of 1578 |
| Playwright, headless shell | 46.1 (42.9–50.0) | 75.2 (71.9–76.0) | 72.6 (67.0–78.0) | 41.9 (40.7–44.4) | 1365 (1345–1400) | 0 of 2949 |
| Puppeteer | 51.2 (44.9–51.7) | 44.4 (40.4–46.6) | 43.5 (41.2–45.8) | 50.7 (47.7–53.4) | 1333 (1225–1395) | 0 of 2085 |

### Memory and processor

MiB of the program and everything it started, as PSS (Linux). The part of the driver that runs inside the benchmark is not contained. “Idle”: 8 s after the last page, which stays open. These six pages are only read; “after the picture tasks” is another start of the program, in which it had to draw.

| Program | After the start | After one page | Highest, 6 pages | Idle | After the picture tasks | Processor when idle, % of one | Processor time for the 6 pages, s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| agent-browser | 485 (477–485) | 499 (492–500) | 709 (705–713) | 755 (751–759) | 527 (514–530) | 5.60 (5.50–5.90) | 1.22 (1.16–1.26) |
| Blood Browser | 24.3 (23.9–24.6) | 26.7 (26.3–26.8) | 70.6 (66.9–71.1) | 70.6 (66.9–71.1) | 74.9 (74.8–74.9) | 0.00 (0.00–0.10) | 0.50 (0.49–0.50) |
| Bloodwright (raihankhan-rk) | 306 (302–309) | 318 (314–321) | 607 (597–615) | 596 (574–600) | 362 (350–364) | 0.40 (0.10–2.50) | 1.46 (1.41–1.53) |
| Lightpanda | 30.1 (30.1–30.1) | 32.8 (32.7–32.8) | 76.0 (75.9–77.9) | 76.0 (75.9–77.9) | 39.3 (39.3–39.4) | 0.00 (0.00–0.00) | 0.27 (0.26–0.28) |
| Moli | 66.6 (66.6–66.6) | 75.2 (75.2–75.3) | 152 (152–152) | 107 (107–107) | 111 (110–111) | 0.40 (0.30–0.40) | 1.22 (1.19–1.23) |
| Obscura | 37.9 (37.5–37.9) | 43.2 (42.9–43.4) | 81.4 (80.5–81.6) | 79.7 (79.5–81.2) | 56.5 (55.5–57.0) | 0.00 (0.00–0.10) | 0.29 (0.29–0.30) |
| Owl engine | 45.8 (45.4–45.9) | 48.7 (48.6–48.9) | 140 (139–143) | 142 (142–145) | 44.5 (44.4–46.7) | 0.00 (0.00–0.00) | 1.11 (1.07–1.12) |
| Playwright, full Chromium | 350 (342–353) | 362 (355–366) | 644 (639–656) | 617 (615–641) | 399 (390–405) | 2.50 (0.10–2.60) | 1.44 (1.38–1.52) |
| Playwright, headless shell | 189 (189–191) | 203 (202–204) | 470 (439–474) | 462 (425–466) | 245 (241–246) | 0.00 (0.00–0.30) | 1.31 (1.11–1.35) |
| Puppeteer | 340 (336–342) | 352 (348–354) | 565 (562–586) | 564 (561–584) | 385 (384–390) | 0.50 (0.40–0.60) | 1.02 (0.96–1.14) |

Too high rather than too low, because some processes hide their exact memory: Puppeteer.

### What went wrong

| Program | Task | What | Times |
| --- | ---: | ---: | ---: |
| agent-browser | WebGPU triangle | wrong: middle, corners, shape | 5 |
| Blood Browser | WebGPU triangle | nothing drawn: there is no navigator.gpu | 5 |
| Bloodwright (raihankhan-rk) | Picture of a page 4,000 points high | wrong: size | 15 |
| Bloodwright (raihankhan-rk) | WebGPU triangle | nothing drawn: requestAdapter() gives nothing | 1 |
| Bloodwright (raihankhan-rk) | WebGPU triangle | wrong: middle, corners, shape | 4 |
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
| Owl engine | Screenshot | wrong: canvas | 15 |
| Owl engine | WebGL2 triangle | nothing drawn: getContext("webgl2") gives nothing | 5 |
| Owl engine | three.js scene | nothing drawn: THREE.WebGLRenderer: Error creating WebGL context. | 5 |
| Owl engine | WebGPU triangle | nothing drawn: there is no navigator.gpu | 5 |
| Playwright, full Chromium | WebGPU triangle | wrong: middle, corners, shape | 5 |
| Puppeteer | WebGPU triangle | wrong: middle, corners, shape | 5 |

### Versions

| Program | Version | SHA-256 of the file |
| --- | ---: | ---: |
| agent-browser | 0.45.1 | 1ef2edd9df1c5522ccc9b2d68ce3469e17815205025ca41929aee6291a74f7a6 |
| chromium | 161.0.8219.4 | bab3d35844e4db61a3393fef2347fb6c8f41d2e8a5eaafb2aa87e4696684d859 |
| blood | 0.1.12 | b76e4b5da23b403b74a3a136e06e3176807b5d4831d4e7bfdf13dd14611872f1 |
| bloodwright-core | 0.1.0-alpha.3 | f7536aa0c96595dc8dbbb4e325f0f18a7ad16313f1c98516958fa3c3f26b96cf 572dae9215ae554dcb8356ca57ca636766ca7968bf0acee666156c06dc2af1c2 278b23535e0c0047aba3e773dc6733320afcc029d045664ee56b6e0d272ec743 |
| lightpanda | 1.0.11 | 8734662871929c56651670a4ce382d5a08e8aa701db5cff333fff8296a1ec120 |
| moli | 1.1.37 | ed63ac9dcb83c8a0513fa6f3c5e0bf573eaf7e749555c8fe5dc42b9a48fa0203 |
| obscura | 0.3.0 | ec768f4ebe0148c32985e62114397a86974691e9f0364d14b24057aab4df1bdd |
| owl-engine | commit 2fdeb66, with a change that is tried | 8bc5d7eb19b08af36e6eddef4a55817313307d161faf9afaaf9891224c655b21 47692bba3e56a6b262a72f8030f1b2e6c4f41f22ae566bed8f470c48351e6c8f |
| playwright | 1.66.1 | 278b23535e0c0047aba3e773dc6733320afcc029d045664ee56b6e0d272ec743 |
| chromium-shell | 161.0.8219.4 | 5a72bbd73f9031eaca95a604d8e0c2a88286bf35109f2036928ca28c0152a430 |
| puppeteer | 26.3.0 | 18f5b7f5574b916b8a88cf5913682ac928a672a119a80063570cb132aba01fb7 9364b56d1ea0b1d9ca276aca651c4dd697c515632ea08ff51e2d100b08149299 59990f8b4b3109a7ad3ce00796bf5bfc59a87e2897e9d104b799e0517339ac76 |
| three | 0.188.0 | 6a831e501974e52888e996ef7f02dd6e4d964e469717f3171249a14049d8b8d9 |
