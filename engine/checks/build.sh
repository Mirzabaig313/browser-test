#!/bin/bash
# build.sh OUT TARGET   builds all programs of the engine into OUT and OUT/test, on a Mac or on Linux. TARGET keeps what Rust has compiled.
# It goes on after a part that fails, so that one run shows all errors, and then ends with 1.
mkdir -p "$1/test" "$2"; out=$(cd "$1" && pwd); T=$(cd "$2" && pwd); cd "$(dirname "$0")/.." || exit 1; bad=
export MACOSX_DEPLOYMENT_TARGET=15.0
part() { n=$1; from=$SECONDS; shift; if "$@"; then echo "== $n: $((SECONDS - from)) s"; else echo "== $n: FAILED, $((SECONDS - from)) s"; bad="$bad $n"; fi; }
stage() {
  cargo build --release --lib --locked --manifest-path stage/Cargo.toml --target-dir "$T/stage" && cp "$T/stage/release/libowl_stage.dylib" "$out/" &&
    strip -x "$out/libowl_stage.dylib" && codesign -f -s - "$out/libowl_stage.dylib" && ln -sf ../libowl_stage.dylib "$out/test/libowl_stage.dylib"
}
part letters env TARGET="$T/letters" sh looks/build.sh
part keeper-for-tests env CARGO_TARGET_DIR="$T/wire-test" sh keeper/build.sh "$out/test" test
part keeper env CARGO_TARGET_DIR="$T/wire" sh keeper/build.sh "$out"
# JavaScriptCore's headers need clang 19 on Linux; lld puts the code in order, see page/linux/order.py.
if [ "$(uname)" = Linux ] && ! { command -v clang++-19 && command -v ld.lld-19; } > /dev/null; then sudo apt-get update -q > /dev/null; sudo apt-get install -y -q clang-19 lld-19 > /dev/null; fi
part page env TARGET="$T/page" python3 page/build.py "$out/owl-world"
# The process for the graphics card: on Linux the page has no library, see stage/program/card.rs.
card() {
  # WebGL comes from ANGLE, built by us at one commit: stage/angle/README.md. Nothing of it is used when its checksum is another one.
  (cd stage/angle && grep " angle.tar.xz$" SHA256SUMS | sha256sum -c --quiet && tar xJf angle.tar.xz -C "$out" libEGL.so libGLESv2.so) || return 1
  ln -sf ../libEGL.so ../libGLESv2.so "$out/test/"
  cargo build --release --bin owl-card --locked --manifest-path stage/Cargo.toml --target-dir "$T/stage" && cp "$T/stage/release/owl-card" "$out/" &&
    strip "$out/owl-card" && ln -sf ../owl-card "$out/test/owl-card"
}
# On a Mac the page still draws itself, unless the keeper is started with --card-beside. Without JavaScriptCore, of which this program needs nothing.
card_mac() {
  cargo rustc --release --bin owl-card --locked --manifest-path stage/Cargo.toml --target-dir "$T/stage" -- -C link-arg=-Wl,-dead_strip_dylibs && cp "$T/stage/release/owl-card" "$out/" &&
    strip "$out/owl-card" && codesign -f -s - --options runtime "$out/owl-card" && ln -sf ../owl-card "$out/test/owl-card"
}
if [ "$(uname)" = Darwin ]; then part stage stage; part card card_mac; else part card card; fi
# What the programs hold of others asks for its notices beside them.
mkdir -p "$out/notices" && cp LICENSE-* looks/NOTICE.txt "$out/notices/" && cp stage/angle/LICENSE "$out/notices/LICENSE-ANGLE" && { [ "$(uname)" != Linux ] || cp page/linux/notices/*.txt "$out/notices/"; } || bad="$bad notices"
rm -rf "$out/src" "$out/test/src"; ln -sf ../owl-world "$out/test/owl-world"
ls -la "$out" "$out/test"
[ -z "$bad" ] || { echo "FAILED:$bad"; exit 1; }
