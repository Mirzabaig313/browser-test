#!/bin/bash
# Installs Blood 0.0.23 on a computer of GitHub, checked by its checksum.
set -e
if [ "$(uname)" = Darwin ]; then f=macos-arm64; s=f211878a859e2c230a952092a10b07979783afc18d68ab321f4ea927c3e34355; else f=linux-x86_64; s=22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a; fi
t=$(mktemp -d); curl -fsSL --retry 4 -o "$t/blood.tar.gz" "https://github.com/anomalyco/blood/releases/download/v0.0.23/blood-0.0.23-$f.tar.gz"
if command -v sha256sum > /dev/null; then echo "$s  $t/blood.tar.gz" | sha256sum -c -; else echo "$s  $t/blood.tar.gz" | shasum -a 256 -c -; fi
to="$HOME/.blood/toolchains/v0.0.23"; mkdir -p "$to" "$HOME/.blood/bin" "$t/x"; tar xzf "$t/blood.tar.gz" -C "$t/x"
cp -R "$(dirname "$(find "$t/x" -type f -name blood | head -1)")/." "$to/"
ln -sf ../toolchains/v0.0.23/blood "$HOME/.blood/bin/blood"; echo "$HOME/.blood/bin" >> "$GITHUB_PATH"; "$HOME/.blood/bin/blood" --version
