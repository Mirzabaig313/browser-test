#!/bin/bash
# group.sh GROUP PROGRAMS RESULTS   runs one group of checks (page, look, net, 3d, unit, hostile, speed), all of it, and ends with 1 when one was bad.
# Two more groups compare with Chrome for Testing, whose program is in CHROME: sites:small or sites:FILE.txt (looks/checks/sites, layout of
# recorded websites), drawn or drawn:WORD,WORD (looks/checks/drawn, the official tests that compare pictures), web:0-10 (world/checks/websites.py, real websites, beside Lightpanda when its program is in LIGHTPANDA), and public:0-3 or public:17,20:pictures=90 (stage/checks/public, 3D pages; numbers and then options without their --).
# PROGRAMS has owl-keeper, owl-world and libowl_stage.dylib, and in test/ the keeper that is built for tests.
group=${1%%:*}; more=${1#"$group"}; more=${more#:}; R=$(cd "$2" && pwd); mkdir -p "$3"; X=$(cd "$3" && pwd); cd "$(dirname "$0")/.."; K=$R/owl-keeper; T=$R/test/owl-keeper; W=world/checks; code=0
export PYTHONDONTWRITEBYTECODE=1
g() { # NAME SECONDS COMMAND…
  n=$1; s=$2; shift 2; from=$SECONDS
  perl -e 'alarm shift; exec @ARGV' "$s" "$@" > "$X/$n.txt" 2>&1; r=$?; [ $r = 0 ] || code=1
  echo "== $n: exit $r, $((SECONDS - from)) s, $(grep -ciE '^ *(ok|good)' "$X/$n.txt") ok, $(grep -cE '^ *(BAD|FAIL)|^ *bad  ' "$X/$n.txt") bad; $(grep -v '^ *$' "$X/$n.txt" | tail -1 | cut -c1-200)"
  [ $r = 0 ] || grep -E '^ *(BAD|FAIL)|^ *bad  |Error:|error' "$X/$n.txt" | head -25 | cut -c1-400
}
# The same beside others, for checks that mostly wait; `beside` waits for all of them and tells what each said.
b() { ( code=0; g "$@"; exit $code ) > "$X/$1.said" & many+=("$!:$1"); }
beside() { for x in "${many[@]}"; do wait "${x%%:*}" || code=1; cat "$X/${x#*:}.said"; rm "$X/${x#*:}.said"; done; many=(); }
many=()
case $group in
  page) g pages 300 python3 -I $W/pages.py "$K"; [ ! -f $W/read.py ] || g read 300 python3 -I $W/read.py "$K"; g frames 300 python3 -I $W/frames.py "$K"; [ ! -f $W/scripts.py ] || g scripts 300 python3 -I $W/scripts.py "$K"; g ended 300 python3 -I $W/ended.py "$K"; g policy 300 python3 -I $W/policy.py "$K"; [ ! -f $W/later.py ] || g later 300 python3 -I $W/later.py "$K"; [ ! -f $W/elements.py ] || g elements 300 python3 -I $W/elements.py "$K"; g workers 300 python3 -I $W/workers.py "$K"
        [ ! -f $W/wasm.py ] || g wasm 60 python3 -I $W/wasm.py "$R"; g threads 300 python3 -I $W/threads.py "$K"; g early 300 python3 -I $W/early.py "$R/owl-world" 40; g closed 120 python3 -I page/checks/closed.py "$R/owl-world" "$R/libowl_stage.dylib"
        [ "$(uname)" != Linux ] || { g cost 120 python3 -I page/checks/cost.py "$K" https://github.com/ https://en.wikipedia.org/wiki/Web_browser; cat "$X/cost.txt"; }
        sh $W/frameworks-fetch.sh "$X/../frameworks" > "$X/fetch.txt" 2>&1; g frameworks 400 python3 -I $W/frameworks.py "$X/../frameworks" "$K" ;;
  look) g sizes 300 python3 -I $W/sizes.py "$K"; g view 300 python3 -I $W/view.py "$K"; g picture 400 python3 -I $W/picture.py "$K"; g pdf 200 python3 -I $W/pdf.py "$K" "$X/pdf"; g hand 300 python3 -I $W/hand.py "$K"; [ ! -f $W/canvas.py ] || g canvas 300 python3 -I $W/canvas.py "$K" ;;
  net)  for p in 1 2 3; do b keeper$p 400 python3 -I wire/checks/keeper.py "$T" --part $p/3; done; b cuts 400 python3 -I wire/checks/cuts.py "$T"; b large-many 300 python3 -I wire/checks/large.py "$T" many; b ask 400 python3 -I wire/checks/ask.py "$T"; beside
        # These measure memory or are quick, so nothing runs beside them.
        g tabs 300 python3 -I wire/checks/tabs.py "$T"; for p in counted page; do g large-$p 300 python3 -I wire/checks/large.py "$T" $p; done ;;
  3d)   if [ "$(uname)" = Linux ]; then
          # The process for the card, with Vulkan in software: Mesa's llvmpipe. three.js comes from npm.
          sudo apt-get update -q > "$X/apt.txt" 2>&1; sudo apt-get install -y -q --no-install-recommends libvulkan1 mesa-vulkan-drivers >> "$X/apt.txt" 2>&1 || tail -3 "$X/apt.txt"
          VK_ICD_FILENAMES=$(ls /usr/share/vulkan/icd.d/lvp*.json | head -1); export VK_ICD_FILENAMES; F=$(mktemp -d); mkdir "$F/scenes"
          curl -fsSL https://registry.npmjs.org/three/-/three-0.188.0.tgz | tar xz -C "$F" --strip-components=1; cp stage/scenes/* "$F/scenes/"
          g scene 300 python3 stage/join/scene.py "$R" "$F" "$X/scenes"; g card 400 python3 stage/join/card.py "$R"; g textures 400 python3 stage/join/textures.py "$R"; exit $code
        fi
        g check 300 python3 stage/join/check.py "$R"; g pictures3d 100 python3 stage/join/pictures.py "$R"; g frames3d 400 python3 stage/join/frames.py "$R"; g limits 400 python3 stage/join/limits.py "$R"
        log show --last 15m --style compact --predicate 'eventMessage CONTAINS "deny" AND eventMessage CONTAINS "owl"' 2>/dev/null | cut -c1-300 | sort | uniq -c | sort -rn | head -40 > "$X/refused.txt"; echo "refused by the sandbox:"; head -20 "$X/refused.txt" ;;
  unit) g letters 400 sh looks/build.sh; g looks 600 bash -c 'cd looks && blood test .'; g keeper 600 bash -c "sh keeper/build.sh '$X/../k' && cd '$X/../k/src' && blood test keeper/tests.blood --release"; g page 600 bash -c "python3 page/build.py '$X/../w' && cd page && blood test ."
        mkdir -p wire/lib; g wire 600 bash -c 'cargo test --release --manifest-path wire/Cargo.toml'
        if [ "$(uname)" = Linux ]; then
          # On Linux nothing of the engine comes with JavaScriptCore as a library: these tests take the one of the system.
          sudo apt-get update -q > "$X/apt.txt" 2>&1; sudo apt-get install -y -q --no-install-recommends libjavascriptcoregtk-6.0-dev >> "$X/apt.txt" 2>&1 || tail -3 "$X/apt.txt"
          g stage 900 env RUSTFLAGS=-ljavascriptcoregtk-6.0 cargo test --release --lib --bins --manifest-path stage/Cargo.toml
          echo "stage on Linux: built, and its own tests run. Left out: tests/pages.rs, as all of it draws and there is no graphics driver here, and what is only for Macs (2D canvas, letters, Metal)"; exit $code
        fi
        g stage 900 bash -c 'cargo test --release --manifest-path stage/Cargo.toml'
        # What needs a real graphics card is only built here: stage/checks/cards.sh runs it on a Mac that has one.
        g cards 900 bash -c "cargo test --release --no-run --message-format=json --manifest-path stage/Cargo.toml > '$X/cards.json' && python3 -I stage/checks/cards.py '$X/cards.json' '$X/cards'"; rm -f "$X/cards.json"; echo "not counted here: the tests of stage that need a real graphics card (small_pages, attachments_without_memory, scenes)"
        perl -e 'alarm shift; exec @ARGV' 300 bash stage/checks/cards.sh "$X/cards" > "$X/cards-virtual.txt" 2>&1; echo "how they do on this card, only to know it:"; grep -E '^test |did not do' "$X/cards-virtual.txt" | head ;;
  hostile) command -v blood > /dev/null || { bash checks/blood.sh; PATH="$HOME/.blood/bin:$PATH"; }
        g letters 400 sh looks/build.sh; g build 600 python3 page/build.py -t "$X/../owl-world-t"   # what a page could do that has broken out of JavaScript; only this program shows its functions
        for p in "0 180" "180 360" "360 540" "540 720"; do g "hostile-${p% *}" 900 python3 -I $W/hostile.py "$X/../owl-world-t" world/js $p; done ;;
  speed) command -v blood > /dev/null || { bash checks/blood.sh; PATH="$HOME/.blood/bin:$PATH"; }
        g letters 400 sh looks/build.sh; g build 600 python3 page/build.py -t "$X/../owl-world-t"   # where the time of an agent's work goes; the one for tests tells what the scripts were doing
        g speed 1200 python3 -I $W/speed.py "$K" --marks --sample "$X/../owl-world-t"; cat "$X/speed.txt" ;;
  sites) case $more in *[!a-z0-9.]*|"") echo "sites:small or sites:FILE.txt"; exit 2 ;; esac
        g letters 400 sh looks/build.sh; echo "paths of this computer in the library: $(strings looks/letters/lib/libowl_letters.a | grep -c "$HOME")"
        g viewer 600 sh looks/checks/sites/build.sh "$R/viewer"; export VIEW="$R/viewer" WORK; WORK=$(mktemp -d)
        l=$more; [ "$l" = small ] || l=looks/checks/sites/$l; g sites 2000 python3 looks/checks/sites/sites.py "$l"; g causes 300 python3 looks/checks/sites/causes.py; cat "$X/sites.txt" "$X/causes.txt" ;;
  drawn) case $more in *[!a-z0-9A-Z,/-]*) echo "drawn or drawn:WORD,WORD"; exit 2 ;; esac
        g letters 400 sh looks/build.sh; g viewer 600 sh looks/checks/sites/build.sh "$R/viewer"; export VIEW="$R/viewer" WORK; WORK=$(mktemp -d)
        g drawn 2400 python3 looks/checks/drawn/drawn.py ${more//,/ }; cat "$X/drawn.txt" ;;
  web)  case $more in [0-9]*-[0-9]*) ;; *) echo "web:FROM-TO"; exit 2 ;; esac
        g web 2300 python3 -I world/checks/websites.py "$K" "$CHROME" "$X/web.json" --from "${more%-*}" --to "${more#*-}" ${LIGHTPANDA:+--beside "$LIGHTPANDA"}; cat "$X/web.txt" ;;
  public) n=${more%%:*}; o=${more#"$n"}; case $more in *[!a-z0-9,:=-]*|"") echo "public:NUMBERS or public:NUMBERS:pictures=90"; exit 2 ;; esac
        a=(); for x in ${o//:/ }; do a+=("--${x%%=*}"); [ "$x" = "${x#*=}" ] || a+=("${x#*=}"); done
        # public:three-0-19: examples of three.js that nobody has chosen, from its repository; three-gpu-0-19 or three-gl-0-19: of one kind.
        case $n in three-*) n=${n#three-}; case $n in gl-*|gpu-*) a+=(--kind "${n%%-*}"); n=${n#*-} ;; esac; F=$(mktemp -d); git -c advice.detachedHead=false clone -q --depth 1 --branch r188 --filter=blob:none --sparse https://github.com/mrdoob/three.js "$F/t" && git -C "$F/t" sparse-checkout set build examples || exit 1; a+=(--three "$F/t") ;; esac
        [ "$(uname)" != Linux ] || { sudo apt-get update -q > "$X/apt.txt" 2>&1; sudo apt-get install -y -q --no-install-recommends libvulkan1 mesa-vulkan-drivers >> "$X/apt.txt" 2>&1; VK_ICD_FILENAMES=$(ls /usr/share/vulkan/icd.d/lvp*.json | head -1); export VK_ICD_FILENAMES; }
        g run 2300 python3 stage/checks/public/run.py "$R" "$X/public" "$n" --chrome "$CHROME" "${a[@]}"; g compare 300 node stage/checks/public/look.mjs "$X/public"; cat "$X/run.txt" "$X/compare.txt"
        log show --last 40m --style compact --predicate 'eventMessage CONTAINS "deny" AND eventMessage CONTAINS "owl"' 2>/dev/null | cut -c1-300 | sort | uniq -c | sort -rn | head -40 > "$X/refused.txt"; echo "refused by the sandbox:"; head -20 "$X/refused.txt" ;;
  *) echo "there is no group $group"; exit 2 ;;
esac
exit $code
