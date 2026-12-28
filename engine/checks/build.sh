#!/bin/bash
# build.sh OUT TARGET   builds all programs of the engine into OUT and OUT/test, on a Mac or on Linux. TARGET keeps what Rust has compiled.
set -e
mkdir -p "$1/test" "$2"; out=$(cd "$1" && pwd); T=$(cd "$2" && pwd); cd "$(dirname "$0")/.."
export MACOSX_DEPLOYMENT_TARGET=15.0
say() { echo "== $1: $((SECONDS)) s"; }
TARGET="$T/letters" sh looks/build.sh; say letters
CARGO_TARGET_DIR="$T/wire-test" sh keeper/build.sh "$out/test" test; say "keeper for tests"
CARGO_TARGET_DIR="$T/wire" sh keeper/build.sh "$out"; say keeper
python3 page/build.py "$out/owl-world"; say page
if [ "$(uname)" = Darwin ]; then
  cargo build --release --lib --locked --manifest-path stage/Cargo.toml --target-dir "$T/stage"; say stage
  cp "$T/stage/release/libowl_stage.dylib" "$out/"; strip -x "$out/libowl_stage.dylib"; codesign -f -s - "$out/libowl_stage.dylib"
  ln -sf ../libowl_stage.dylib "$out/test/libowl_stage.dylib"
fi
rm -rf "$out/src" "$out/test/src"; ln -sf ../owl-world "$out/test/owl-world"
ls -la "$out" "$out/test"
