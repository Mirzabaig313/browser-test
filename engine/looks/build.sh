#!/bin/sh
# Builds the part in Rust that reads fonts, for the packages that use `looks`. TARGET: where cargo keeps its files.
set -e
cd "$(dirname "$0")"
T="${TARGET:-letters/target}"
# No path of this computer goes into the library.
RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$HOME=/build" cargo build --release --locked --manifest-path letters/Cargo.toml --target-dir "$T"
mkdir -p letters/lib
cp "$T/release/libowl_letters.a" letters/lib/
