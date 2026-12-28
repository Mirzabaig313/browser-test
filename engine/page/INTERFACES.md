# Who gives what to whom inside the page process

Three parts live in one process: the scripts and the document (`page/`, `world/js`), style and layout (`looks/`) and
drawing in 2D and 3D (`stage/`). This file says where they meet. What is not here is nobody else's business.

## 1. The tree: one for all

There is one tree, `looks.tree.Tree`, and `page` owns it. The documents of frames of the same website are in it too, each with a root of its own, and so are loose nodes.
Style, layout, selectors and the text output read this tree. None of them keeps a second one.

Everybody goes through the functions of `Tree`, never at its lists, because how links are kept may still change.

| What is read | How |
| --- | --- |
| kind, name of the tag, HTML/SVG/MathML | `node(n)`, `tag(n)`, `svg_tag(n)` |
| parent, first, last, before, next | `node(n)`, `after(n, top)`, `after_all(n, top)` |
| id and classes, as atoms | `node(n).id`, `classes_of(n)` |
| other attributes | `attr(n, atom)`, `has(n, atom)`, `value(n, word)` |
| text | `letters(n)`: UTF-8. Half a surrogate, which scripts can make, is three bytes ED A0..BF xx and drawn as U+FFFD |
| shadow trees | `shadow(n)`: the root in an element or 0; `host(root)`: the element or 0. A root has the kind `Shadow` and parent 0 |
| what stands in a slot | `slotted(slot)`: only when a script chose it by `assign()`; else layout goes by the attribute `slot` |
| state that is no attribute | `state(n)`: bits for checked, chosen, focus, open as dialog, defined; the text of a field: `field_text(n)` |

Numbers of nodes are `u32`; 0 is none, 1 the document. A number stays the same as long as the node lives.

### The links

Five lists of `u32`, one for each link: `parent`, `first`, `last`, `prev`, `next`, as long as `nodes`. They are made once with room
for the most nodes that a page may have (4,000,000; memory that is never touched costs nothing) and never grow past it, so they never
move. Our own JavaScript reads them as `Int32Array`; everything else in `Node` stays where only Blood sees it.

- Only Blood writes links. A script's `appendChild` is one native call, which checks, links and marks.
- The arrays inherit nothing (`null` as prototype), are never an argument, a `this` or a property, and are read only as `P[i]`.
  Scripts of a page can change every prototype, so no method and no `length` of these arrays is ever used.
- The address of an empty list is not an address: each list holds node 0 before anybody asks for it.

### Numbers may be wrong

The links lie beside scripts of strangers, so they count as written by a stranger:

- Every link is an index into a list with a checked border. A wrong one ends the process; it never reads elsewhere.
- Every walk counts its steps. More steps than there are nodes means a ring, and ends the process as well.
- Nothing is read twice and trusted the second time because it was checked the first: read into a local, check, use.
- Kind, atoms, places of attributes and texts, marks and depth lie in memory that JavaScript does not see.

### What changed

Nobody tells `looks` while scripts and the parser change the tree: many pages never ask for a size, and those must not pay. From the first question on,
`page/gauge.blood` compares before each answer the links, the kinds and the slots of all nodes with those of the last one, and tells `looks` with `was_moved`, `was_ordered`
and `was_freed`. Attributes and texts that JavaScript holds are lent to the tree first (`gLend`). `looks` then sets its marks and works out only what they name.
A picture is made in a second process from a copy, so it changes nothing here.

### The life of a node

- A number is given back only by `page`, with `free(n)`, and only between two tasks: never while a script, the cascade or a layout runs.
- A node lives while it hangs in a document, or while scripts can still reach it or any node of the same loose tree.
- `looks` keeps numbers in its boxes and styles until it is told by `was_freed`. A number may have been used again by then: `page` notes which ones are new (`Desk.fresh`).
- A parser that still builds keeps the nodes that it builds in. It takes no node that is gone (`room_in` in `far.blood`).
- `looks` never frees a node, and never calls into JavaScript.

### State that is no attribute

`state(n)` / `set_state(n, bits)`: 1 checked, 2 indeterminate, 4 chosen, 8 focused, 16 focus inside, 32 modal, 64 popover, 128 not defined,
256 changed by the user, 512 target, 1024 default button, 2048 invalid, 4096 will be checked, 8192 out of range, 16384 has min or max,
32768 field empty, 65536 custom states, 1<<17 right to left, 1<<18 direction known.

## 2. Selectors: one machine

`looks/select.blood` reads and matches selectors for the cascade and for scripts (`querySelector`, `matches`, `closest`).

| Function | Use |
| --- | --- |
| `Selectors.of_script(text, atoms) -> list or Wrong` | reads once. Unknown names are an error here, not left out. `page` keeps the result by its text |
| `Selectors.fits_alone(sel, tree, n, scope, search)` | one element; `scope` is what `:scope` means, `n` what is asked |
| `Selectors.keys(sel, out)` | atoms of which one must be there: `page` looks first in its lists by id |

A matching has a limit of steps (`MOST_WORK`). When it is reached, `search.is_over` says so: a script gets an error, never a wrong answer.

## 3. What scripts get back from layout

`looks.lay.Pages` holds a `Page` for each document that is measured, with its styles, fonts and boxes; `turn_to(root)` says which one is meant. `gauge.blood` lends it the tree for each call. All of these first bring style (and, where a place is asked, layout) up to date;
when nothing is marked they cost a look into a list.

| Script | Function in `looks` | Back |
| --- | --- | --- |
| `getComputedStyle(e, part)[name]` | `style_text(n, part, property, out)` | text as CSSOM wants it |
| `getBoundingClientRect` | `rect(n)` | four `f64`, with transforms and scroll |
| `getClientRects` | `frames(n, out)` | four `f64` for each |
| the same of a `Range` | `text_rects(n, from, to, out)` | bytes of a text; one frame for each line |
| `offset*`, `client*` | `box(n)` | border box, borders, inside, `offsetParent` |
| `scroll*` | `scroll(n)`, `set_scroll(n, x, y)` | place and size; the setter gives the place that it took |
| `elementFromPoint` | `at(x, y)` | a number or 0 |

`innerText` and `matchMedia` are answered in JavaScript; `checks/view.py` compares `matchMedia` with what the sheets say.

Values go out as numbers and UTF-8 into lists that `page` owns. `looks` never sees a value of JavaScript.

What `looks` needs and does not have comes from `page` by calls before the layout, never by callbacks: sheets
(`add_sheet(number, text, base)`, `drop_sheet(number)`), sizes of pictures by address (`know_size`) or with their points (`set_picture(n, w, h, pixels)`), fonts by
name (`set_font`), the window and the screen (`set_window`, `Screen`; sheets have to be added again afterwards). After a layout `looks` lists the addresses that it wants (`wanted`), and `page` fetches them.

## 4. Drawing (`stage`)

`stage` is Rust behind few C functions, loaded and called only when a page first asks for a canvas or `navigator.gpu`.

- It gets the script context, a script object with the functions of the page (see `stage/src/host.rs`) and the limits. It gives back one address.
- The functions below. All that return `int` give 0 for good; none unwinds.

      int  owl_stage_make(JSGlobalContextRef, JSObjectRef page, const OwlLimits *, const OwlCalls *, void **stage);
      int  owl_stage_object(void *, JSObjectRef *out);
      int  owl_stage_turn(void *);            // also _before_picture, _after_picture, _rest, _end
      int  owl_stage_waits(void *, double *nap_seconds);
      int  owl_stage_picture(void *, JSValueRef element, OwlPicture *out);
      void owl_stage_picture_free(OwlPicture *);
      size_t owl_stage_error(void *, char *, size_t);
      struct OwlCalls { void *own; double (*now)(void *); void (*log)(void *, int level, const char *, size_t); void (*wake)(void *); };
- From `page` it gets three functions: the clock, a line for the console, wake.
- `stage` never sees numbers of nodes and never the tree. A canvas is the script object of the element; what is drawn hangs on that object, and dies with it.
- As long as a canvas is in the document and has a context, `page` keeps its script object. A canvas that was never touched has none and nothing to draw.
- For a picture of the page, `page` asks `stage` for the points of each canvas that `looks` lists, and gives them to `looks` with `set_picture`. The points
  belong to `stage` until `owl_stage_picture_free`; `looks` copies what it keeps.
- `stage` may call scripts only inside `turn` and by the functions of the page object, never while `looks` works.

## 5. When something breaks

A trap in Blood ends the page process with code 101, a panic in `stage` the same way. The agent gets one line,
and the keeper opens the page once more, not twice.

Open: the sandbox of the page process can't be opened again for the graphics card once it is closed. `stage` measures which way works.
