#!/bin/bash
# build.sh WORK OUT   makes ANGLE for Linux (x86-64), which is WebGL over Vulkan: only that part, at one fixed commit. OUT gets angle.tar.xz with
# libEGL.so, libGLESv2.so and ANGLE's licence, and SHA256SUMS. It needs 20 GB, and some 10 minutes on 4 processors. ../NOTES.md tells when to do it again.
set -euo pipefail
commit=a7c669049dfa4981aa817c3132148d7e765645e2   # the ANGLE of Chrome 159.0.8154.112
tools=f16280dcfa3b87960a46ddd57f019f0f6a66c683   # what fetches and builds it, fixed too
mkdir -p "$1" "$2"; W=$(cd "$1" && pwd); O=$(cd "$2" && pwd); cd "$W"
fetch() { git init -q "$1"; git -C "$1" fetch -q --depth 1 "$2" "$3"; git -C "$1" checkout -q FETCH_HEAD; [ "$(git -C "$1" rev-parse HEAD)" = "$3" ]; }
fetch depot_tools https://chromium.googlesource.com/chromium/tools/depot_tools $tools
export PATH=$W/depot_tools:$PATH DEPOT_TOOLS_UPDATE=0 DEPOT_TOOLS_METRICS=0; ensure_bootstrap > "$W/tools.txt" 2>&1 || { tail -30 "$W/tools.txt"; exit 1; }
fetch angle https://chromium.googlesource.com/angle/angle $commit; cd angle
python3 scripts/bootstrap.py > /dev/null; gclient sync --no-history --shallow -j8 > "$W/sync.txt" 2>&1 || { tail -30 "$W/sync.txt"; exit 1; }
# The Vulkan of the system is used, as our own part for WebGPU does; no windows, nothing for tests and debuggers.
gn gen out/r --args='is_debug=false is_component_build=false symbol_level=0 is_clang=true treat_warnings_as_errors=false
  angle_enable_vulkan=true angle_enable_gl=false angle_enable_null=false angle_enable_wgpu=false angle_enable_swiftshader=false angle_enable_cl=false
  angle_enable_essl=false angle_enable_glsl=false angle_build_tests=false angle_has_frame_capture=false angle_enable_vulkan_validation_layers=false
  angle_use_x11=false angle_use_wayland=false angle_use_custom_libvulkan=false' > "$W/gn.txt" || { cat "$W/gn.txt"; exit 1; }
autoninja -C out/r libEGL libGLESv2 > "$W/ninja.txt" 2>&1 || { tail -40 "$W/ninja.txt"; exit 1; }
mkdir -p "$W/a"; cp out/r/libEGL.so out/r/libGLESv2.so LICENSE "$W/a/"; strip "$W"/a/*.so
# The same files give the same archive.
tar c -C "$W/a" --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 LICENSE libEGL.so libGLESv2.so | xz -9e > "$O/angle.tar.xz"
cd "$O"; { sha256sum angle.tar.xz; (cd "$W/a"; sha256sum libEGL.so libGLESv2.so LICENSE); } | tee SHA256SUMS; ls -la "$W/a" "$O"
