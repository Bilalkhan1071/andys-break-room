#!/bin/bash
# Hidden browser checks that do not measure speed, side by side.
cd "$(dirname "$0")/.." && mkdir -p artifacts
T="swings laser rooms play tour inventory touch soak"
# Four at a time: more than that and they starve each other, which looks like bugs that are not there.
set -- $T; while [ $# -gt 0 ]; do for t in $1 $2 $3 $4; do node tools/$t.mjs > artifacts/$t.log 2>&1 & done; wait; shift $(( $# < 4 ? $# : 4 )); done
for t in $T; do echo "== $t"; grep -vE "^(PASS|ok )" artifacts/$t.log; done
