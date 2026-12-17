#!/bin/sh
# Run from workers/hyperframes after building the image in a provisioning environment.
set -eu
for style in faceless flat_cartoon generative; do
    dir=$(mktemp -d "$PWD/.matrix-XXXXXXXX")
    trap 'rm -rf "$dir"' EXIT
    node tests/input.mjs "$style" preview | docker run --rm -i --network none --read-only \
        --cap-drop ALL --security-opt no-new-privileges --pids-limit 200 --cpus 3 --memory 2g \
        -v "$dir:/scratch" studio-hyperframes:0.10.40
    ffprobe -v error -show_entries stream=width,height,codec_name "$dir/out.mp4"
    rm -rf "$dir"
done
