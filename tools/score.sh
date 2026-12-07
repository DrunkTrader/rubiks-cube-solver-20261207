#!/usr/bin/env bash
# usage: tools/score.sh <main file> <label> [input dir]   -> runs the entry, scores with the kit's scorer
set -u
K=${KIT:-$HOME/makefun-work/rubiks-cube-solver-01-run-20261206-kit}
MAIN=$(realpath "$1"); LABEL=$2; IN=${3:-$K/practice/input}
OUT=/tmp/rs_out_$LABEL; SC=/tmp/rs_scores_$LABEL; REF=${REF:-$K/practice/reference}
rm -rf "$OUT" "$SC"; mkdir -p "$OUT" "$SC"
S=$(date +%s.%N)
MAKEFUN_INPUT_DIR=$IN MAKEFUN_OUTPUT_DIR=$OUT node "$MAIN" > /tmp/rs_log_$LABEL 2>&1; RC=$?
E=$(date +%s.%N)
printf "%s: exit=%s wall=%.1fs\n" "$LABEL" "$RC" "$(echo "$E - $S" | bc)"
MAKEFUN_OUTPUT_DIR=$OUT MAKEFUN_REFERENCE_DIR=$REF MAKEFUN_SCORES_DIR=$SC node $K/program/scorer/score.ts > /tmp/rs_sc_$LABEL 2>&1
cat $SC/scores.json 2>/dev/null | head -c 600; echo
node -e "
const fs=require('fs');const o='$OUT';let t=0,n=0;const rows=[];
for(const id of fs.readdirSync(o).sort()){const s=fs.readFileSync(o+'/'+id+'/solution.txt','utf8').trim().split(/\s+/).filter(Boolean);rows.push(id+':'+s.length);t+=s.length;n++}
console.log('moves',rows.join(' '),'avg',(t/n).toFixed(2))"
