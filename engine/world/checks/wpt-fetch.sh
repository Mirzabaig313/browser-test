#!/bin/sh
# Fetches the parts of web-platform-tests that `wpt.py` runs, at one fixed commit. Only these folders reach the disk.
#   wpt-fetch.sh DIR
set -e
SHA=4ad746aa56904f76f7ae069c404c66de1e30564d
mkdir -p "$1"
cd "$1"
R="wpt-$SHA"
curl -sSL --retry 3 "https://codeload.github.com/web-platform-tests/wpt/tar.gz/$SHA" | tar xzf - --strip-components 1 \
  "$R/resources" "$R/common" "$R/dom" "$R/html/dom" "$R/html/syntax" "$R/html/webappapis" "$R/html/resources" "$R/html/semantics/scripting-1" "$R/custom-elements" \
  "$R/shadow-dom" "$R/url" "$R/fetch/api" "$R/xhr" "$R/FileAPI" "$R/encoding" "$R/interfaces"
echo "$SHA" > COMMIT
du -sh .
