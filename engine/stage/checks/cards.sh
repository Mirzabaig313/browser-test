#!/bin/bash
# cards.sh FOLDER [NAME ...]   runs the tests of stage that need a real graphics card, one after the other. FOLDER has `pages` and `owl-stage`, as the group `unit` of
# checks/group.sh leaves them in cards/. NAME: only these tests. `scenes` runs only with OWL_STAGE_THREE, see tests/pages.rs.
P=$(cd "$1" && pwd) || exit 2; shift; chmod +x "$P/pages" "$P/owl-stage"
OWL_STAGE_HERE=$(cd "$(dirname "$0")/.." && pwd) OWL_STAGE_JIT="$P/owl-stage" "$P/pages" --ignored --test-threads=1 "$@"
