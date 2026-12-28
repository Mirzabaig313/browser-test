#!/bin/bash
# group.sh GROUP PROGRAMS RESULTS   runs one group of checks (page, look, net, 3d, unit), all of it, and ends with 1 when one was bad.
# PROGRAMS has owl-keeper, owl-world and libowl_stage.dylib, and in test/ the keeper that is built for tests.
group=$1; R=$(cd "$2" && pwd); mkdir -p "$3"; X=$(cd "$3" && pwd); cd "$(dirname "$0")/.."; K=$R/owl-keeper; T=$R/test/owl-keeper; W=world/checks; code=0
export PYTHONDONTWRITEBYTECODE=1
g() { # NAME SECONDS COMMAND…
  n=$1; s=$2; shift 2; from=$SECONDS
  perl -e 'alarm shift; exec @ARGV' "$s" "$@" > "$X/$n.txt" 2>&1; r=$?; [ $r = 0 ] || code=1
  echo "== $n: exit $r, $((SECONDS - from)) s, $(grep -ciE '^ *(ok|good)' "$X/$n.txt") ok, $(grep -cE '^ *(BAD|FAIL)|^ *bad  ' "$X/$n.txt") bad; $(grep -v '^ *$' "$X/$n.txt" | tail -1 | cut -c1-200)"
  [ $r = 0 ] || grep -E '^ *(BAD|FAIL)|^ *bad  |Error:|error' "$X/$n.txt" | head -25 | cut -c1-400
}
case $group in
  page) g pages 300 python3 -I $W/pages.py "$K"; g frames 300 python3 -I $W/frames.py "$K"; g ended 300 python3 -I $W/ended.py "$K"; g policy 300 python3 -I $W/policy.py "$K"; g workers 300 python3 -I $W/workers.py "$K"
        g threads 300 python3 -I $W/threads.py "$K"; g early 300 python3 -I $W/early.py "$R/owl-world" 40; g closed 120 python3 -I page/checks/closed.py "$R/owl-world" "$R/libowl_stage.dylib"
        sh $W/frameworks-fetch.sh "$X/../frameworks" > "$X/fetch.txt" 2>&1; g frameworks 400 python3 -I $W/frameworks.py "$X/../frameworks" "$K" ;;
  look) g sizes 300 python3 -I $W/sizes.py "$K"; g view 300 python3 -I $W/view.py "$K"; g picture 400 python3 -I $W/picture.py "$K"; g hand 300 python3 -I $W/hand.py "$K" ;;
  net)  g tabs 300 python3 -I wire/checks/tabs.py "$T"; g ask 400 python3 -I wire/checks/ask.py "$T"; for p in 1 2 3; do g keeper$p 400 python3 -I wire/checks/keeper.py "$T" --part $p/3; done; for p in counted many page; do g large-$p 300 python3 -I wire/checks/large.py "$T" $p; done ;;
  3d)   g check 300 python3 stage/join/check.py "$R"; g frames3d 400 python3 stage/join/frames.py "$R"; g limits 400 python3 stage/join/limits.py "$R"
        log show --last 15m --style compact --predicate 'eventMessage CONTAINS "deny" AND eventMessage CONTAINS "owl"' 2>/dev/null | cut -c1-300 | sort | uniq -c | sort -rn | head -40 > "$X/refused.txt"; echo "refused by the sandbox:"; head -20 "$X/refused.txt" ;;
  unit) g letters 400 sh looks/build.sh; g looks 600 bash -c 'cd looks && blood test .'; g keeper 600 bash -c "sh keeper/build.sh '$X/../k' && cd '$X/../k/src' && blood test keeper/tests.blood --release"; g page 600 bash -c "python3 page/build.py '$X/../w' && cd page && blood test ."
        mkdir -p wire/lib; g wire 600 bash -c 'cargo test --release --manifest-path wire/Cargo.toml'; g stage 900 bash -c 'cargo test --release --manifest-path stage/Cargo.toml' ;;
  *) echo "there is no group $group"; exit 2 ;;
esac
exit $code
