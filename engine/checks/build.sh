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
if [ "$(uname)" = Darwin ]; then part stage stage; fi
rm -rf "$out/src" "$out/test/src"; ln -sf ../owl-world "$out/test/owl-world"
ls -la "$out" "$out/test"
[ -z "$bad" ] || { echo "FAILED:$bad"; exit 1; }
