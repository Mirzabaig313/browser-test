#!/bin/sh
# build.sh OUT: builds the viewer. First: `sh ../../build.sh`, for the library of letters. BLOOD: the compiler, if it is not in the path.
set -e
H="$(cd "$(dirname "$0")" && pwd)"; L="$(cd "$H/../.." && pwd)"; OUT="$1"; T="$(mktemp -d)"
cp "$H"/view/*.blood "$T/"
mkdir -p "$T/looks/letters/lib" "$T/lib"
cp "$L"/*.blood "$T/looks/"; cp "$L"/letters/lib/libowl_letters.a "$T/looks/letters/lib/"; cp "$L"/letters/lib/libowl_letters.a "$T/lib/"
cp -R "$L/../page/marrow" "$T/marrow"
cd "$T"; "${BLOOD:-blood}" build view.main.main -o "$OUT"
