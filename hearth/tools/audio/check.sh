#!/bin/sh
# check.sh <base-url> <workDir> <python> scene... : render scenes and print the metrics that matter
u=$1; w=$2; py=$3; shift 3; d=$(dirname "$0"); mkdir -p $w/wav $w/shots
node $d/render.mjs $u $w/wav "$@" | grep -v "s$"
for s in "$@"; do $py $d/analyse.py $w/wav/$s.wav --png $w/shots 2>/dev/null; done | $py -c "
import sys,json
for l in sys.stdin:
    o=json.loads(l); print(o['file'],'LUFS',o['lufs'],o['short_term_range'],'pk',o['peak_db'],'crest',o['crest_db'],'corr',o['stereo_corr'],'clip',o['clipped']); print('  bands',list(o['bands_db'].values())); print('  bed  ',list(o['bed_bands_db'].values())); print('  onsets',list(o['onsets_per_s'].values()),'cv',o.get('gap_cv'),o.get('pops'),'lowcv',o['low_env_cv'])"
