#!/bin/bash
# linux/build.sh TARGET   what the page process needs on Linux besides Blood, into linux/lib: JavaScriptCore with its ICU, our file beside it, and the closed box.
# JavaScriptCore is taken ready made from the builds of the Bun project (github.com/oven-sh/WebKit), in one exact version by its checksum. It is LGPL.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p "$1" lib; T=$(cd "$1" && pwd)
[ "$(uname -m)" = x86_64 ] || { echo "the page process is only built for x86-64 on Linux so far"; exit 1; }
version=autobuild-8e45fbef9987e03ebeee8522700658be707492d2; name=bun-webkit-linux-amd64-hardened
sum=70190c7ab070be3d151250166e5f99f2f1be619d1a57f138bfbb2a37daf62c26; W="$T/${sum:0:16}"
if [ ! -f "$W/ready" ]; then
  rm -rf "$W"; mkdir -p "$W"
  curl -fsSL --retry 4 -o "$W/it.tar.gz" "https://github.com/oven-sh/WebKit/releases/download/$version/$name.tar.gz"
  echo "$sum  $W/it.tar.gz" | sha256sum -c -
  tar xzf "$W/it.tar.gz" -C "$W" --strip-components=1 bun-webkit/include bun-webkit/lib; rm "$W/it.tar.gz"; touch "$W/ready"
fi
for a in JavaScriptCore WTF bmalloc icui18n icuuc icudata; do cp -lf "$W/lib/lib$a.a" lib/ 2> /dev/null || cp -f "$W/lib/lib$a.a" lib/; done   # Blood takes no symbolic links
# This part of ICU does not say that it needs no stack that can be run, and then the whole program would get one.
mark=$(ar t lib/libicudata.a | grep '_dat\.o$'); rm -rf "$T/mark"; mkdir "$T/mark"
(cd "$T/mark" && ar x "$W/lib/libicudata.a" && objcopy --add-section .note.GNU-stack=/dev/null "$mark" && ar rcs libicudata.a ./*.o)
rm lib/libicudata.a; mv "$T/mark/libicudata.a" lib/; rm -r "$T/mark"
# The allocator it is built for: mimalloc (MIT), version 3.7.3. Git checks what it gets against the number.
# Without huge pages, which give memory back only in pieces of 2 MB: an empty page takes 7 MB less so, one with 12,000 elements 45 MB, in the same time.
M="$T/mimalloc"; commit=b6d7aea7fb5715860553ed358d8beccab6de7902
if [ "$(git -C "$M" rev-parse HEAD 2> /dev/null)" != $commit ]; then
  rm -rf "$M"; git init -q "$M"; git -C "$M" fetch -q --depth 1 https://github.com/microsoft/mimalloc $commit; git -C "$M" checkout -q $commit
fi
"${CC:-clang-19}" -std=c11 -O2 -fPIC -march=haswell -DNDEBUG -DMI_STATIC_LIB -DMI_DEFAULT_ALLOW_THP=0 -ftls-model=local-exec -fno-builtin-malloc -I"$M/include" -c "$M/src/static.c" -o "$T/mimalloc.o"
# Its headers need clang 19 or newer.
for part in script alone cook; do "${CXX:-clang++-19}" -std=c++23 -O2 -fPIC -fno-exceptions -fno-rtti -fno-strict-aliasing -ffunction-sections -march=haswell -Wno-everything \
  -DNDEBUG -DOWL_ENGINE=0x${sum:0:8} -DSTATICALLY_LINKED_WITH_JavaScriptCore=1 -DSTATICALLY_LINKED_WITH_WTF=1 -DSTATICALLY_LINKED_WITH_BMALLOC=1 -DU_STATIC_IMPLEMENTATION \
  -I"$W/include" -I"$W/include/JavaScriptCore" -I"$W/include/wtf" -I"$M/include" -c $part.cpp -o "$T/$part.o"; done
rm -f lib/libowl_*.a; ar rcs lib/libowl_script.a "$T/script.o"; ar rcs lib/libowl_alone.a "$T/alone.o" "$T/mimalloc.o"
cargo build --release --locked --manifest-path ../../box/Cargo.toml --target-dir "$T/box"
cp "$T/box/release/libowl_box.a" lib/
"${CXX:-clang++-19}" -Wl,--gc-sections,-S -o "$T/cook" "$T/cook.o" "$T/alone.o" "$T/mimalloc.o" -Llib -lJavaScriptCore -lWTF -lbmalloc -licui18n -licuuc -licudata -ldl -lpthread -latomic
# Our own JavaScript, which ../build.py put into lib: compiled, and then a part of the program that cannot be written.
n=0; for name in world drawer worker stage; do
  sum=$(sha256sum "lib/$name.js"); sum=$((16#${sum:0:8})); "$T/cook" $n "lib/$name.js" $sum "$T/$name.code"
  printf '.section .rodata.own,"a",@progbits\n.balign 64\n%s_text: .incbin "lib/%s.js"\n%s_text_end:\n.balign 64\n%s_code: .incbin "%s/%s.code"\n%s_code_end:\n' $name $name $name $name "$T" $name $name
  echo "$n $name $sum" >&3; n=$((n + 1))
done 3> "$T/own.list" > "$T/own.said"; grep '^own' "$T/own.said"; grep -v '^own' "$T/own.said" > "$T/own.S"
{ printf '.section .data.rel.ro.own,"aw",@progbits\n.balign 8\n.globl owl_own\nowl_own:\n'
  while read -r n name sum; do printf '.quad %s_text, %s_text_end - %s_text, %s_code, %s_code_end - %s_code, %s\n' $name $name $name $name $name $name $sum; done < "$T/own.list"
  printf '.section .note.GNU-stack,"",@progbits\n'; } >> "$T/own.S"
"${CC:-clang-19}" -c "$T/own.S" -o "$T/own.o"; ar rs lib/libowl_script.a "$T/own.o"
