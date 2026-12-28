# ANGLE for Linux

`angle.tar.xz` has `libEGL.so` and `libGLESv2.so`, which give the process of the graphics card (`../program/card.rs`) WebGL over Vulkan, and ANGLE's licence (BSD).

- From: https://chromium.googlesource.com/angle/angle at commit a7c669049dfa4981aa817c3132148d7e765645e2, the one of Chrome 159.0.8154.112, without changes.
- Made by: `build.sh`, on GitHub, in this run: https://github.com/Mirzabaig313/browser-test/actions/runs/52304695496. Its summary has the same checksums as `SHA256SUMS`.
- Two builds, on two computers of GitHub, gave the same archive, byte for byte. So anybody can check it.
- `../../checks/build.sh` compares the checksum before it takes anything out.

When Chrome repairs a hole in ANGLE: put the new commit into `build.sh`, start the workflow `angle` by hand, and replace the archive, `SHA256SUMS` and the lines above.
