#!/usr/bin/env bash
# Makes the intro background clip: 720p, muted, seamless loop, WebM + MP4 (< 3 MB each) + poster.
# Usage: scripts/encode-intro-video.sh <source-video> <start-seconds> <length-seconds 6-12>
# Then set INTRO_VIDEO in src/features/intro/introMedia.ts and record the clip in ASSETS.md.
set -euo pipefail
src="$1"; start="${2:-0}"; len="${3:-8}"
out="$(dirname "$0")/../public/intro"
mkdir -p "$out"
fade=0.5
# Cross-fade the end into the start so the loop has no visible jump.
loop="[0:v]trim=start=${start}:duration=${len},setpts=PTS-STARTPTS,scale=-2:720,crop='min(iw,1280)':720,fps=30,split[a][b];\
[b]trim=start=0:duration=${fade},setpts=PTS-STARTPTS[head];\
[a]trim=start=${fade},setpts=PTS-STARTPTS[body];\
[body][head]xfade=transition=fade:duration=${fade}:offset=$(echo "$len - 2*$fade" | bc)[v]"
ffmpeg -y -i "$src" -filter_complex "$loop" -map '[v]' -an -c:v libvpx-vp9 -b:v 0 -crf 40 -row-mt 1 -deadline good "$out/intro-720.webm"
ffmpeg -y -i "$src" -filter_complex "$loop" -map '[v]' -an -c:v libx264 -preset slow -crf 28 -pix_fmt yuv420p -movflags +faststart "$out/intro-720.mp4"
ffmpeg -y -i "$out/intro-720.mp4" -frames:v 1 -update 1 -q:v 5 "$out/intro-poster.jpg"
ls -lh "$out"
for f in "$out"/intro-720.*; do [ "$(stat -c%s "$f")" -lt 3145728 ] || echo "WARNING: $f is over 3 MB; raise -crf"; done
