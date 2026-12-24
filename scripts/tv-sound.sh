#!/usr/bin/env bash
# Gives the videos of a finished build a silent sound track. The picture is copied, not encoded again.
# iPhone sends a video without sound to a TV as sound only.
# Usage: scripts/tv-sound.sh dist
set -euo pipefail
dir=${1:?Usage: scripts/tv-sound.sh <build folder>}
dirs=()
for d in media tv; do [ -d "$dir/$d" ] && dirs+=("$dir/$d"); done
add() {
  [ -z "$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$1")" ] || return 0
  ffmpeg -nostdin -v error -y -i "$1" -f lavfi -i anullsrc=r=44100:cl=mono -map 0:v:0 -map 1:a -c:v copy -c:a aac -b:a 8k -shortest -movflags +faststart "$1.tmp.mp4"
  mv "$1.tmp.mp4" "$1"
}
export -f add
find "${dirs[@]}" -name '*.mp4' ! -name '*.tmp.mp4' -print0 | xargs -0 -P 4 -I{} bash -euo pipefail -c 'add "$1"' _ {}
echo "Videos with a sound track: $(find "${dirs[@]}" -name '*.mp4' | wc -l)"
