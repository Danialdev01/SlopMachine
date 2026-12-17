#!/bin/sh
# tools/sheets.sh <video> <prefix> [every_n_frames=15] [from_s=0] [to_s=end]  ->  out/review/<prefix>_NN.jpg, 6x4 tiles
# The label is the exact source time of each tile (drawn before frames are dropped).
v="$1"; p="$2"; n="${3:-15}"; from="${4:-0}"; to="${5:-9999}"
mkdir -p out/review; rm -f out/review/${p}_*.jpg
ffmpeg -v error -y -i "$v" -vf "drawtext=text='%{pts\:flt}':x=8:y=8:fontsize=44:fontcolor=yellow:box=1:boxcolor=black@0.6,select='between(t\,$from\,$to)*not(mod(n\,$n))',scale=240:-1,tile=6x4" -fps_mode vfr -q:v 4 "out/review/${p}_%02d.jpg"
ls out/review/${p}_*.jpg
