# browserbench.org in light browsers

[browserbench.org](https://browserbench.org/) has the three tests that the makers of browsers use to compare speed: **Speedometer** (websites with the usual frameworks), **JetStream** (scripts and WebAssembly) and **MotionMark** (drawing). Here they run in the light browsers of this benchmark.

**Results:** [28 December 2026](../runs/2026-12-28-browserbench.md).

## How it is done

- **The tests are as their makers wrote them,** from their public source at fixed commits, the versions that are on browserbench.org: Speedometer 3.1, JetStream 3.0, MotionMark 1.3.2. Nothing in them is changed. A small server gives the files, with the headers that browserbench.org sends.
- **Chromium runs first, on the same computer.** GitHub's computers are not equally fast: Chromium alone reached from 22 to 28 points in Speedometer on five of them. So compare the percentages, not the points of two programs from two computers.
- **First the whole test, then its parts.** A whole test gives a score only when every part ends well. When it doesn't, each part runs alone, and the table says how many ran and how fast they were, as a share of Chromium.
- **A percentage counts only the parts that ran.** A program that fails at the hard parts looks better than it is. Read it together with the number of parts.
- **The same limits for all:** 60 seconds for a part (80 in MotionMark), and 1,536 MiB for a page where a program has such a setting. That is the most that Blood Browser can be given.
- **Slow or broken?** When a script of a test throws an error, the test often never says that it is over. The time limit stays the same, but the table then names the error and not only the time (since the evening of 28 December 2026, so not yet in the results of that day).
- **One run.** There are no five rounds as in the main benchmark. Take small differences as a draw.

## What to know before comparing

- **Programs that don't draw do less.** A browser places and paints a page after each step, and Speedometer counts that time. Lightpanda doesn't draw, and others only do it when a picture is asked for. A part of their lead is work that they leave out. That is fine for reading pages, but it is not the same work.
- **MotionMark is about drawing on a screen.** For a program that doesn't draw, its points mean nothing. They are in the table so that nobody has to guess.
- **The Owl engine is ours.** It runs without the compiler for scripts (JIT), as it has to on a person's Mac, and that costs most of all in JetStream. Usually it doesn't wait for timers but moves the clock of the page on; here this is off (`--real-time`), because it would make the times wrong.
- **Blood Browser ends a script after some seconds,** and has no setting for that. Some parts fail for this reason alone.
- **Blood Browser, Lightpanda, Moli and Obscura** run with their usual settings apart from the limit above.

## Is this runner right?

We compared it with [crossbench](https://chromium.googlesource.com/crossbench/), the runner of the Chromium project, which can't drive the light browsers. Both ran the same Google Chrome, in turns on the same computer ([this run](https://github.com/Mirzabaig313/browser-test/actions/runs/52295656874)):

| Test | This runner | crossbench |
| --- | ---: | ---: |
| Speedometer 3.1 | 17.1, 17.8 | 18.3, 18.1 |
| JetStream 3.0 | 148.6, 151.4 | 156.4, 159.2 |

Ours is 4 to 5 % lower both times. That matters for the points, and hardly for the comparison, because every browser here is measured by the same runner.

## Run it

    node fetch.mjs playwright chromium-shell three lightpanda
    node browserbench/run.mjs --test speedometer --browser lightpanda --from ../browserbench-source --out results/speedometer-lightpanda.jsonl
    node browserbench/table.mjs results/speedometer-*.jsonl

`--only TodoMVC-Vue,Charts-chartjs` runs single parts. The whole of one test in one browser takes from a few minutes to more than an hour. The [workflow](../.github/workflows/browserbench.yml) runs all of them side by side, each on a computer of its own.
