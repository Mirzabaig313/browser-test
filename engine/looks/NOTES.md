# looks: how a page looks

The part of the engine that turns a page into a picture. It is written in Blood: styles, selectors, layout, the order
of the text and the painter. It asks for no files and no network (`caps: []`). One piece is Rust, `letters/`: it reads
fonts and pictures, because these come from strangers. The parser of HTML is not here; `page` fills the tree.

## Files

| File | What it does |
| --- | --- |
| `geom.blood` | places, boxes, moves and turns |
| `depth.blood` | the order of boxes in a space with depth, and the parting of those that cut through each other |
| `path.blood` | outlines, round corners, lines, dashes, letters made bolder; curves into straight pieces |
| `cover.blood` | how much of each point a shape covers, exactly by its area |
| `pixels.blood` | points, colours multiplied by their cover, pictures and making them smaller |
| `blur.blood` | softening: the bell curve below 2 points, three plain means above |
| `ink.blood` | what fills a shape: colour, gradient (line, round, around), picture (repeated or not) |
| `blend.blood` | the 16 blend modes of CSS, adding up, masks, colour matrix |
| `atoms.blood` | texts that are kept once and compared as numbers |
| `tree.blood`, `word.blood` | the tree of the page; known names |
| `css.blood`, `value.blood`, `prop.blood`, `names.blood` | reading CSS: pieces, values, properties |
| `sheet.blood`, `select.blood` | rules, `@media`, `@layer`, `@container`, `@supports`; selectors |
| `plain.blood`, `hints.blood` | the styles that every page has; old attributes such as `bgcolor` |
| `style.blood`, `cascade.blood`, `say.blood` | styles in memory; which rule wins, `var()`, inheritance; styles as text |
| `classes.blood`, `words.blood` | tables of Unicode; where lines break, which way letters run |
| `letters.blood`, `letters/` | which font for which letter; words as rows of letters. The Rust part, with `pictures.rs` for picture files |
| `pick.blood` | which file an `<img>` shows, reading it at the size it is drawn, drawings (SVG) as pictures, letters in colours |
| `boxes.blood` | boxes from styles, also fields, lists, broken pictures |
| `flow.blood`, `lines.blood`, `flex.blood`, `grid.blood`, `table.blood` | where the boxes lie |
| `math.blood`, `signs.blood` | formulas (MathML Core): one box for the page, with the places of all elements in it; the room beside signs |
| `rects.blood`, `change.blood` | places of elements; doing again only what a change touches |
| `spans.blood` | places of letters inside of a text, for `Range` |
| `ask.blood` | what scripts ask: styles as text, sizes, scrolling, what lies under a point, shown text; several documents, frames, pictures by node |
| `draw.blood`, `drawing.blood`, `stroke.blood` | boxes and text into the list; SVG in the page; lines with dashes |
| `wild.blood` | random pages, for tests |
| `list.blood` | the list of marks: the interface to the painter |
| `band.blood` | the painter: draws the list, 64 rows at a time |
| `png.blood` | writes PNG, some rows at a time |
| `anything.blood` | marks by chance, for tests |
| `checks/stress` | draws such marks for as long as asked |
| `model/paint` | the first draft of the painter in Rust; read only, never part of a build |

## The interface

A `List` is filled, then drawn. Nothing is drawn while it is filled, so a second painter (Metal, for windows)
can take the same list later.

    let l = looks.list.List.sized(1280, 800)
    l.fill_box(rect, radii, l.color(c))
    l.cut_box(rect, radii) ... l.uncut()
    l.group(looks.list.Group { alpha: 0.5 }) ... l.end_group()
    let b = looks.band.Brush {}
    b.draw(mut l, mut points, ground)?

- Units are points of the picture; `l.place` moves, scales or turns what is added next.
- Colours are blended in the numbers of sRGB, as CSS asks.
- Letters and pictures get a number (`keep_mask`, `keep_picture`) and stay when the list is emptied, so a second
  picture of the same page needs only the marks.
- `Brush.go_on` paints a list on top of points that are there; `Brush.draw` and `band` fill the ground first.
- Finished points from elsewhere (canvas, WebGL, WebGPU) come in by `Pixels.from_bytes(w, h, bytes, false)`.
- A mask is a group with the mode `.Keep` inside the group that it masks.
- For a long page: `l.finish()`, `b.start()`, then `b.band(...)` for each 64 rows, and each band to
  `png.Writer.add`. The points of the whole page never exist at once.

## A page

    let p = looks.lay.Page.new(move tree, move styles)
    p.set_attr(n, "class", text)    // all changes go through Page: put, take_out, set_text, drop_attr, free
    p.rect(n)                       // brings style and layout up to date first
    p.draw(mut d, 1280, 800, 0.0, 0.0)
    p.f.close()                     // when the page goes: its web fonts are given back

Equal elements share one style. After a change only marked elements are styled again, and only boxes around them are laid
out again. A question about a size with nothing changed since the last one costs nothing.

- `:has()`: for each one is noted which names it asks for and which elements may have it (`Selectors.insides`). A node that comes or
  goes matters only when it or its brothers have such a name; then the elements around it that may have the `:has()` are styled again.
- Counters and quotes: a node whose boxes hang on them (`Page.counting`) makes the whole page anew when something around it changes.
  Changes elsewhere do not. Numbered lists are of this kind.
- A container of type `inline-size` tells what is in it only when its width changes.
- Many changes at once build the whole page anew.

`view DIR 1280 800 change SIZES SEED COUNT` (a tool, not in here) made random changes on recorded pages and compared places and styles
with a page made anew. The same is a small test: "a changed page is as if it were made anew".

### Documents, shadow trees, frames

All documents of a process share one tree. A root is named by the number of its node: a document (`Tree.top`), a fragment, or a
shadow root (`Page.add_shadow(host, by_hand)`). `looks.lay.Pages` holds one `Page` for each document; the tree is always in `now`.

    let w = looks.lay.Pages.new(move page)
    w.open(root, screen); w.turn_to(root)      // `w.now` is that document from here on
    w.set_frame(iframe, root); w.draw(mut d, mut brush, 1280, 800, 0.0, 0.0)
    w.close(root)                              // styles, boxes and fonts go; the nodes stay until `free`

Turn to a document before its nodes are changed or asked about. `turn_to` exchanges a few hundred bytes. A frame is drawn by
itself first and then stands in the page around as a picture; `at` stops at the `<iframe>`.

### Sheets, states, selectors

- `add_sheet(number, text, base, layer)`: a number that is there already gets the new text in its old place. `set_sheets(root, numbers)`
  says what counts in a document or shadow root, and in which order. A document that never said it takes all; a shadow root none.
- After `set_window` ask `is_new_window`, and after many exchanged sheets `wants_sheets`: then `clear_sheets`, and add them again.
  Rules under `@media` that do not fit the window are not kept.
- `set_state(n, bits)`: `HOVER`, `FOCUS_SEEN`, `CHECKED` and so on in `tree.blood`. Until it is called for an element, its attributes count.
- `Selectors.of_script(text, loose, atoms)` fails for what is no selector; `fits_alone(tree, n, scope, search)`; when `search.is_over` is true the
  selector took too many steps and the answer is worth nothing. `keys_alone` gives names of which one must be there, for a list by name.

### Pictures from files

    for a in p.wanted { fetch looks.css.address_of(p.t.atoms.text(a)) }      // empty the list; then for each address
    p.give_picture(a, bytes)                   // PNG, JPEG, WebP, GIF. False: it is none; also for "could not be fetched", with no bytes
    p.give_drawing(a, root)                    // SVG: parse it into this tree below `t.top()`; `root` is that document

- `wanted` is filled by layout (`<img>`, `src`, `srcset`, `sizes`, `<picture>`) and by `draw` (backgrounds, masks, signs of lists: only those
  that would be seen). So after the first drawing ask again, give, and draw once more. Without a drawing no background is ever fetched.
- `give_picture` reads only the head. The points are made in `draw`, at the size at which they stand on the page, and only for what
  is inside of the picture that is drawn. They stay for the next drawing and go when one does not use them.
- A drawing stays lines: it is sharp at every size. Rules of the page do not count in it, and its own do not count in the page. Scripts
  in it never run, and it fetches nothing.
- `looks.png` only writes. AVIF is not read: do not name it in `Accept`. Of a GIF the first picture is shown.

The Rust part gets bytes and gives points; it catches panics at the border. What the formats add to the program: PNG 107 KB, JPEG 195 KB, WebP 149 KB,
GIF 40 KB, together 0.5 MB. This is code that is mapped, not memory: a page that is never drawn does not touch it.
AVIF was measured with `rav1d` 1.1.0: 1.2 MB more, nearly 600 lines with `unsafe`, and the box around the picture would have to be read by our own code.

### Time, frames, single pictures

- `refresh()` comes before `draw`. Nothing here starts by itself: without `Page.new` and `Fonts.new` no part of `looks` runs.
- `tick(now_ms)` moves animations and transitions to this time; true: something still moves. A page that was never told the time is
  shown with its animations at their end. A picture by Chrome's `--screenshot` shows the first moment instead.
- `join_shadow(host, root, by_hand)` hangs a tree that was built elsewhere under a host, `part_shadow(host)` takes it off again.
- `once = true`: the page is drawn a single time. The file of each picture is let go as soon as its points are made.

### What tables, text and lines do

- Shared borders (`border-collapse`) follow the order of the standard. Tables with more than 2,000,000 places for lines have none.
- Text: spaces that hang, tab stops, soft hyphens, `text-align-last`, `line-break`, `word-break`, `text-autospace`, `text-transform` with the rules
  of the language, quotes and counters. A long word is parted into letters only where a line needs it.
- The language of the text chooses the font for Chinese, Japanese and Korean signs.
- `-webkit-font-smoothing: antialiased` draws letters as thin as their outlines; so are bold letters made from a font without bold.
- `line-clamp`, `-webkit-box`, `contain` (what it does to layout and painting), `overflow-clip-margin`, `revert-layer`, `unicode-bidi`, `clip`.
- `inset` and `outset` borders have Chrome's colours: the brightest part of the colour goes up or down by 0.33.
- A canvas can hold more light than cover (light that is added). It is laid over the page as it is and limited to 255 only at the end, as in Chrome (`over_bright`).
- `offset*` and `client*` are without `transform`, as in Chrome; `getBoundingClientRect` is with it.
- Drawings: gradients and clips by name are looked for in the page or, for a file, in that file. `mask` works as an attribute, by light or by cover.

### Places as in Chrome

Lengths are cut to 1/64 point, a line height that is said as a length goes to the nearest 64th, and the text of one
element goes up to the next. Over a page of 165,000 points this is the difference between 234 points and none.

- `Page.draw_at(d, w, h, x, y, k)` draws a part of the page `k` times as large (1 to 4).
- `set_state(n, FOCUS | FOCUS_IN | FOCUS_SEEN)` and `refresh()` show the ring around the element in focus.
- `was_moved(n, old)`, `was_ordered(parent)` and `was_freed(n)` tell the page what a script did to the tree.
- A picture whose address nobody has answered has no size of its own; one that was answered without a picture is a broken one.
- Hyphens (`hyphens: auto`) come from CoreFoundation, which is opened while the program runs. A sandbox that forbids that gives a page without hyphens, not an error.
  Linux has no rules of its own, so there they are part of `letters` (crate `hypher`): English, German, French, Spanish, Italian, Danish, Dutch, Ukrainian. Rules of other
  languages are under licences that ask for more than MIT does, so words of those stay whole. As in Chrome there, every language keeps three letters after the hyphen, a word
  with a sign inside stays whole, and the last word of a paragraph may be parted; on macOS that one stays whole. Where nothing fits, a word parts at its
  first place, and the least width of a text is that of its widest part. `hyphenate-limit-chars` and `hyphenate-character` count.
- Fields take `accent-color`. The letters of a page can have another colour than `color` (`-webkit-text-fill-color`): lines, shadows and frames keep `color`.
- Depth: `perspective`, `transform-style: preserve-3d`, `backface-visibility` and all steps of `transform` that leave the plane count with sixteen numbers and are first drawn flat, as they look at the middle of the box. If a side runs towards the eye, the finished points of the box (borders, text and pictures alike) are then looked up through a matrix with a third row (`Tilt`), so the far side gets narrower; what lies behind the eye is left out. Frames and clicks go the same way. The points are looked up between four neighbours: very near parts are a little softer than in Chrome. Boxes that keep their depth are drawn from the farthest to the nearest, those of boxes in them too; where two cut through each other, both are parted along the line where they meet (`depth.blood`). This holds for up to 64 boxes in one space that are all in front of the eye; else they lie in the order of their middles, one whole above the other. The depth of `translate`, `scale` and `rotate` is not counted.
- `foreignObject` in an inline SVG is a box of its own below the box of the drawing, laid out in the frame that the element says. In a picture file and in a copy by `use` it is not drawn.
- Of a font for formulas at most 64 forms and 32 pieces of a sign are read, and each letter is measured once for each font.
- The fields for dates and times show month, day, year and hours up to 12, whatever the language of the page. Their widths are up to 13 points off with fonts whose letters differ in width.
- When content becomes smaller, what was scrolled further than it goes now is moved back at the next layout.
- A letter that comes closer to the space after it makes its word narrower, not the space: it counts at the end of a line and for the element around the word too.
- An element with `vertical-align: top` or `bottom` takes all that is in it along (`EdgeGroup` in `lines.blood`): the group has a height of its own, and goes to its edge
  when the line is as tall as it will be.
- An inline element without anything to draw has the frame of what stands in it, unless an element in it has other letters, a margin or stands higher or lower.
- The sign of an item (`list-style`) never makes a line taller, but when it stands beside a line with less room above its letters, it pushes that line down.
- Fallback fonts depend on the kind of the first font and on the language, as in Chrome.

### Tests of web-platform-tests

Pages with a reference and without scripts from ten folders of `css/`, both sides drawn here and compared point by point with the
tolerance that the test names; commit 4ad746aa. On Linux 8,663 of 11,097 pass (78.1 %), Chromium 161 on the same pages 8,642.
Left out: tests that need scripts, tests called tentative, and tests of printing.

### Questions

| Function | Back |
| --- | --- |
| `style_text(n, part, property, out)` | false: no such property, or no text for its value yet |
| `rect(n)`, `frames(n, out)`, `box(n)` | place in the window; one for each piece; `offset*` and `client*` |
| `scroll(n)`, `set_scroll(n, x, y)` | place and size; the place that it took. The root scrolls the page |
| `at(x, y)` | the element on top, or 0. Clip paths count by their box, round corners not |
| `shown_text(n, out)` | `innerText` |

Every walk from node to node counts down from the number of nodes and stops the program when it runs out: a ring in the links ends
at once and does not hang. `put` refuses rings, also those through a shadow tree.

### Where time and memory go

Measured on ten saved pages: matching selectors and settling custom properties were nearly all of the time, layout only
2 to 4 ms (Hebrew 14). What helped: the names of all elements above are known exactly while going down, so rules such as `.menu *` are
asked only below `.menu`; custom properties are settled once for each set; tests of selectors take 12 bytes; the text of a sheet is
let go after reading; equal styles are kept once. Rules that fit nothing now are kept, as scripts may add classes.

After a small change (Linux, `viewer PAGE 1280 800 poke`): with 10,000 siblings in one block it takes about 1,040 µs, and only 30 of them go into finding
and styling what changed. The rest is the walk over the finished siblings while laying out, about 100 ns for each. The same elements in groups take 10 to
29 µs, a table of 10,000 rows 4 to 8 ms. So a queue of changed places (arxiv.org/abs/2411.10659) would save about 3 %. The next step for speed is this walk
in `flow.blood` and in the tables: a finished sibling has to be jumped over in runs, with the place, the margins and the floating boxes behind a run kept,
and only moved when what stands above it got higher.

## Limits

| What | Limit | Then |
| --- | --- | --- |
| Points of a picture | 64 million | none is made |
| Marks | 4 million | the rest is left out, `is_cut` is true |
| Places of all outlines | 8 million | as above |
| Groups inside groups | 40 | deeper ones are drawn without their effect |
| Round cuts inside each other | 64 | deeper ones cut only their box |
| Blur | 300 points | drawn with 300 |
| Blur from 4 points on | worked out in a copy 2 to 64 times smaller | differs by 3 of 255 at most |
| Blurs and other effects together | 500 million points of work, `most_effects` | further ones are left out, the page is drawn |
| Side of a picture file | 32,767 | it is no picture |
| Points of a picture file | 200 million by rows, 40 million where the whole is needed (WebP, interlaced PNG) | it is not shown |
| Memory while one is read | 200 MB | it is not shown |
| Time for one file; for all in one drawing | 3 s; 5 s | it is not shown; the rest waits for the next drawing |
| Points of pictures that stay | 32 million (128 MB) | further ones are not shown |
| Elements of all drawings that are shown as pictures | 100,000 in one drawing of the page | further ones are left out, `is_cut` is true |
| Files of a page together | 256 MB | further ones count as broken |
| Shadows together | 64 MB | the rest is left out, `is_cut` is true |
| Pictures made smaller, together | 32 million points | drawn from the large ones |
| Points touched by all marks together | 2 thousand million, `most_work`; gradients, blends and effects count more, by their time | error `TooMuch` |
| Points of all layers at one time | 64 million (256 MB) | error `TooMuch` |

Places that are no numbers or further away than 100 million points are not drawn.

## What is only right for the clock and the window

- Without a clock (`tick`) animations that end stand at their end, endless ones at their beginning; a negative delay counts.
- Animations that follow scrolling (`animation-timeline`) follow `scroll_to` and the window, without a clock.
- `content-visibility: auto` leaves out what lies further away than one and a half windows, or outside of a box around it that hides what reaches out; after `scroll_to` on the page more may be laid out.
  Open: in a small page Chrome left such a box out at one and a half windows if a box around it has `overflow: hidden` or `clip`; on a website it laid one out there. The website counted.
- `Page.set_screen` sets size, points per point, touch, darkness and less motion at once. The page adds its sheets again after it.
- A font with `font-display: optional` counts only if the page itself holds its rule: in a sheet that had to be fetched it would come too late.
- A font is asked for when a line or a length (`ch`, `ex`) needs it, not when a style only names it.
- `Page.text_rects` lets the page keep where its texts begin; the first call makes the boxes once more.
- On this system the heights `sTypo...` of a font count only if it also has the table `STAT`.
- Old pages (`set_quirks`): margins of the browser vanish at the edges of `body` and of cells, the height of a cell holds its borders,
  and a line is as tall as what stands in it, except in items of lists.

## Tests

    sh build.sh                                   # first: the Rust part, for `letters/lib`
    blood test                                    # places of small pages, random pages, points worked out by hand, PNG read back, marks by chance
    blood test paint_tests.blood --fuzz 60s       # search for bad marks; ends early at the 64 MB of the test machine
    blood build stress.main.main -o /tmp/stress && /tmp/stress 60

## Letters

`list.letter` makes the cover of a letter from its outline. Best against Chrome on macOS: places across on
quarters of a point, the base line on whole points, and the cover raised by a curve (power 1.35; 2.0 for nearly
white letters). Measured, not taken from its code.

## What Blood does not do yet, or surprises

- A package that is used by path must be a member of the same workspace; a link to a folder outside is refused.
- Tests with random input run only in Blood's own machine with 64 MB, not in the built program; that is why
  `checks/stress` exists.
- The memory that macOS calls resident counts files that are only read. Fonts of the system were opened for each page, which
  looked like 1 GB after 300 pages; they are opened once now, and the same 300 pages stay at 15 MB.
- A constant list whose entries hold a `str` counts all its texts up and down at each access: `const NAMES: [(str, Prop); 304]` and `NAMES[i].1`
  took 40 % of the time for reading sheets. Two lists, one of them a single text, cost nothing.
- A closure that captures cannot be kept in a variable; a small function takes its place.
- A part of a list cannot be bound to a name and then written to when it comes from a parameter; it is written
  into the call: `f(mut out[a..b])`.

No wrong results of the compiler were found.

## On Linux

- The fonts are those that Chrome takes there: Liberation for the usual names, DejaVu for the system's own font, Noto for other scripts, by the table `LINUX` in `letters.blood`.
- `owl_letters_ready()` lists the folders of fonts and opens what is needed often. Call it before the process gives up its right to open files.
- Fields are as wide as the font says (its average width), and a bar to scroll with takes 15 points where `scrollbar-gutter` asks for it, 10 if it is `thin`. On macOS it lies over the page.
- Sizes of letters are cut to whole 64ths of a point: text of 14.4 points is set at 14.39. Over a line of 80 letters that is half a point, enough for another word.
- `checks/drawn/known.txt` is from a Mac. On Linux about 60 of its tests fail because of other fonts, with the old layout as well as with the new one: compare
  two states of the layout on the same system, not one with that list.

## Not done

- `filter` other than `blur`, and `backdrop-filter`; borders `groove` and `ridge` as two halves, `double` around round corners,
  dashed outlines; copies by `use` that take their colour from where they are used.
- In SVG: `image`, `mask` as a style, `clip-path` as a style with a name, `marker`, `filter`.
- Formulas: signs that grow sideways, `menclose`, `columnalign`, borders and padding of the parts, pieces of HTML in them (their words are shown).
- Pictures: AVIF (its size is read, so the page keeps its shape; the place stays empty), moving GIF and WebP, colour profiles, the small sign for a broken picture, `-webkit-gradient(...)`, a page's fragment (`a.svg#part`).
- Letters in colours: cones between two circles that do not share their middle, and some of the ways to put layers together (`in`, `out`, `atop`, `xor`);
  shadows of emoji.
- Outlines that touch each other and run in opposite directions leave a pale seam in the row that they share: the painter adds up signed areas.
- Outlines of PingFang: Apple keeps them in a table of its own (`hvgl`). Letters are drawn from Hiragino Sans GB at the
  widths of PingFang.
- Upright text and other writing modes, masonry, `flex-wrap: balance`, buttons and marks for scrolling.
- `::first-line` of a block whose first line stands in a block inside of it, its background, and `text-transform` in it; `font-variant-east-asian`; joined letters (ligatures, Arabic) across the borders of elements, kerning does go across.
- `@font-face` files that differ only in `font-stretch` are not told apart; an axis for the width is used.
- `@scope` without a root in brackets, and the rule that the nearer scope wins.
- The places of lines that a clamp hides are not those of Chrome.
- British English parts words by the American rules. A word over several elements counts as whole for the least width, and a word behind a hyphen of its own
  (`one-two`) parts in fewer places than in Chrome.
- Known differences from Chrome on websites, causes open: some words with `hyphens: auto` part one place earlier or later in German and British text; in a font
  with `line-height` below its own height lines come out up to one point lower each; on one website an item in a `column-reverse` box that is too small stands at the other end, small copies of it (`backflex.html`) come out right;
  bold text in a font of the page that has no bold ends some lines elsewhere.
- `transform` on rows of a table, `non-scaling-stroke`, boxes out of the flow in a space with depth.
- `calc-size()`, `border-shape`; custom properties in keyframes, gradients between two steps.
- Style sheets in other codings than UTF-8: whoever fetches them must turn them into UTF-8.

## Licence

Own code. The Rust part uses `read-fonts`, `harfrust`, `wuff` and `memmap2` (MIT or Apache 2.0) in exact versions, and for pictures `png`, `jpeg-decoder`, `image-webp` and
`gif` (MIT or Apache 2.0). On Linux `hypher` (MIT or Apache 2.0) with rules of words under the MIT licence, the English ones under a notice as free. The table in
`signs.blood` is made from the operator dictionary of the W3C document "MathML Core" (W3C Software and Document License). The notices of both are in
`NOTICE.txt`; they belong beside every built program, too. The tables in
`classes.blood` are made from the Unicode Character Database (Unicode licence). The formulas for blending and for the three means of a blur are those of the W3C
documents "Compositing and Blending" and "Filter Effects".
