#!/bin/sh
# keeper/build.sh DIR        builds DIR/owl-keeper; owl-world, the page process, has to lie beside it
# keeper/build.sh DIR test   the same for wire/checks/keeper.py: with names of websites for tests, and OWL_WIRE_TRACE=1 for a timeline
# In a copy, as a package has only one program: later the light engine and this are one.
set -eu
mkdir -p "$1"
to=$(cd "$1" && pwd)
cd "$(dirname "$0")/.."
export MACOSX_DEPLOYMENT_TARGET=15.0
CARGO_ENCODED_RUSTFLAGS=$(printf -- '--remap-path-prefix=%s=rust\037--remap-path-prefix=%s=cargo\037--remap-path-prefix=%s=owl-engine' \
    "$(rustc --print sysroot)" "${CARGO_HOME:-$HOME/.cargo}" "$PWD")
export CARGO_ENCODED_RUSTFLAGS
features=
if [ "${2:-}" = test ]; then features=--features=for-tests; fi
cargo build --release --locked --manifest-path wire/Cargo.toml $features --target-dir "${CARGO_TARGET_DIR:-$to/target}"
mkdir -p "$to/src/wire/lib" "$to/src/keeper"
cp ./*.blood package.lock "$to/src/"
echo 'Workspace { toolchain: "0.0.23", members: [".", "page/marrow"] }' > "$to/src/workspace.blood"   # page and looks are not in the copy
mkdir -p "$to/src/page"
cp -R page/marrow "$to/src/page/"
cp keeper/*.blood "$to/src/keeper/"
mv "$to/src/keeper/package.blood" "$to/src/"
cp "${CARGO_TARGET_DIR:-$to/target}/release/libowl_wire.a" "$to/src/wire/lib/"
cd "$to/src"
# The packages of package.lock, by their checksums. Nothing is fetched when they are there.
blood pkg fetch
blood build owl.keeper.program.main -o "$to/owl-keeper"
strip -S "$to/owl-keeper" 2>/dev/null
if [ "$(uname)" = Darwin ]; then codesign --force --sign - "$to/owl-keeper"; fi
