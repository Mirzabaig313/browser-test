# marrow, with changes

This is [marrow](https://github.com/keonik/marrow) 0.1.1 by its authors, commit `b2fedb787aa583e7c8e52dab8bd91feda8c3033e`, without its tests and tools. MIT, see [LICENSE](LICENSE) and [NOTICE](NOTICE).

It is here and not fetched, because pages could end the engine or hold it up. Changed for owl-engine, each marked with `owl:` in the code:

| File | Before | Now |
| --- | --- | --- |
| `input.blood`, `prescan` | A comment that begins at byte 1023 of a page without a named encoding ended the program | The search ends there |
| `tokenizer.blood`, `tk_text_run` and `tk_raw_token` | For every `&` that begins no letter, all text before it was copied once more: 6 MB of `& ` held the engine up for more than 40 seconds | Copied once |
| `names_table.blood`, `nm_add` | Each name of a tag or attribute that HTML does not know takes about 220 bytes: 18 MB of them took 760 MB | After 200,000 all others count as the same name |
| `live.blood` (new), a line each in `tree.blood`, `modes.blood`, `foreign.blood` | The parser told nobody that a script had ended | It stops there, takes what `document.write` gives and goes on |
| `piece.blood` (new), `dom.blood` | The tree is only for Blood | The same tree as one row of numbers and two texts, which JavaScript builds nodes from; not more than a million nodes |
| `decode.blood`, `input.blood` | Decoding always turned line ends into LF and told nobody of errors | `Decoder.plain` leaves line ends and tells of errors, for `TextDecoder` and scripts |
| `patch.blood` (new), a line or two in `tree.blood`, `modes.blood`, `foreign.blood` | `<template for>` was like any other template | What is in it is read by the rules of the place that it is for |
| `encode.blood` (new) | Only decoding | Encoding too, for forms and addresses in old encodings |

When a newer marrow has these, use it again in `package.blood` and delete this folder.
