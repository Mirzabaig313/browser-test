#!/usr/bin/env python3
"""Makes suffixes.blood from the Public Suffix List.

    curl -o /tmp/list.dat https://publicsuffix.org/list/public_suffix_list.dat
    python3 checks/suffixes.py /tmp/list.dat > suffixes.blood
"""
import re, sys, unicodedata

text = open(sys.argv[1], encoding="utf-8").read()
version, commit = (re.search(rf"^// {w}: (\S+)", text, re.M).group(1) for w in ("VERSION", "COMMIT"))


def ascii_name(rule):
    """As names travel: `公司.cn` is `xn--55qx5d.cn`."""
    parts = unicodedata.normalize("NFC", rule.lower()).split(".")
    return ".".join(p if p.isascii() else "xn--" + p.encode("punycode").decode() for p in parts)


rules = {ascii_name(l.split()[0]) for l in text.splitlines() if l.strip() and not l.startswith("//")}
# An ending of one part is always shared, so those need no line.
rules = sorted((r for r in rules if "." in r), key=str.encode)
assert len(rules) > 8000 and all(re.fullmatch(r"(!|\*\.)?[a-z0-9_-]+(\.[a-z0-9_-]+)*", r) for r in rules), "the list looks different now"
print(f'''// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Made by checks/suffixes.py from https://publicsuffix.org/list/public_suffix_list.dat. Do not change it by hand.
// VERSION: {version}
// COMMIT: {commit}

/// The Public Suffix List: endings under which strangers get names of their own.
namespace owl.suffixes

/// One rule to a line, in the order of their bytes, for a search by halves. Endings of one part are left out.
pub const LIST: str = """
''' + "\n".join(rules) + '\n"""')
