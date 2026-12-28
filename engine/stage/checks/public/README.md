# Public 3D pages, ours beside Chrome

`pages.json` holds 60 pages: 0 to 39 of the first look, 40 to 59 for a second look: do not open them with the engine while it is still being repaired for the first.

**The rule**, written down before any page was opened. The lists are those of the websites, in their order: the examples of three.js (WebGL and WebGPU apart), the demos named on the page of Babylon.js 9, the examples of
PlayCanvas. What needs a camera, a microphone or a headset is left out by its name. Of a list with n pages and k wanted, number `floor((i + 0.5) * n / k)` is taken. First 12, 12, 6, 4 and six other websites; then, without those,
6, 6, 3, 2 and three other websites. The other websites were named by hand.

    run.py KEEPER OUT 0-39 --chrome CHROME        opens each once, one after the other
    look.mjs OUT                                  how far the pictures differ, and sheets with ours on the left

* Both get a window of 1280 x 800, light colours, the same clock (100 ms for each picture, up to 5 s) and the same chance numbers (`first.js`).
* **Passed**: it opens, the scene is there, no limit of the engine stopped it, and at most 3 % of the points differ by more than 16 of 255, or the rest is proven to be movement. The 3 % were set after the first look.
  Whether the scene is there is judged by eye on the sheets.
* **"Shows Chrome's scene", by eye**: the same things are there, in the same shape, place, colour, light and shadow, and nothing is missing or added. Not counted: how far a movement has gone, noise, and texts and panels of the page
  around the canvas. Black, a missing thing or an ended page is a failure, whatever the cause. Keep `ours/` and `chrome/` of a run whose number is told to somebody.
* Chrome needs a graphics card too: look at `card` in its results. Without one the comparison says little.
* Numbers of different machines do not belong beside each other.
* `--pictures 90` stops both after the same number of pictures: what then still differs is not movement. It counts from the first picture that draws.
* Ours and Chrome take turns in who opens a page first: the second one finds the files closer by. `--other-first` turns it round; for times run both ways, several times.
* `--free` is without the fixed clock, for pages that show nothing with it. `--show SELECTOR` scrolls both to one element first.
* Pages change. A result is only good for its day.

`--three FOLDER` takes other examples of three.js, from a copy of its repository that it serves itself: `run.py KEEPER OUT 0-19 --three FOLDER`, or the group `public:three-0-19`. The rule is in `examples` in run.py. On Linux both draw with the
processor, through Vulkan with Mesa's llvmpipe. Chrome loses its WebGPU device there, with SwiftShader and with Mesa: WebGPU has no comparison on Linux, only on a Mac. `--kind gpu` takes only the
examples with WebGPU, `--kind gl` only those with WebGL.
