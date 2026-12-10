#!/usr/bin/env bash
# 一键出片 / One-command build
#   tools/build.sh        → out/moon_core.mp4（1920x1080 60fps，正式版）
#   tools/build.sh lo     → out/prev.mp4（960x540 30fps，快速预览）
# 依赖 / Requires: node + `npm ci` + `npx playwright install chromium`, ffmpeg (libx264), python3 + numpy
# 可选环境变量 / Optional env: PYTHON（默认 python3）, FFMPEG（默认 ffmpeg）, MOON_BROWSER（chromium|chrome|msedge）
set -eo pipefail
cd "$(dirname "$0")/.."
PY=${PYTHON:-python3}
FF=${FFMPEG:-ffmpeg}
mkdir -p out

# 1) 混音：配乐解码成 48 kHz 立体声 → 按 cues.json 叠加代码合成的音效 → out/moon.wav
"$FF" -v error -y -i music/score.mp3 -ar 48000 -ac 2 -c:a pcm_s16le out/score_48k.wav
"$PY" tools/audio.py out/score_48k.wav music/cues.json out/moon.wav

# 2) 逐帧渲染画面（无声）
if [ "$1" = "lo" ]; then
  node tools/render.js src/moon.html out/prev_silent.mp4 --size 960x540 --fps 30 --jpg --crf 20 | { grep -v 404 || true; }
  OUT=out/prev.mp4; V=out/prev_silent.mp4
else
  node tools/render.js src/moon.html out/moon_silent.mp4 --size 1920x1080 --fps 60 --crf 15 | { grep -v 404 || true; }
  OUT=out/moon_core.mp4; V=out/moon_silent.mp4
fi

# 3) 响度标准化（-14 LUFS）并合成音画
"$FF" -v error -y -i out/moon.wav -af "loudnorm=I=-14:TP=-1.5:LRA=11" -ar 48000 out/moon_norm.wav
"$FF" -v error -y -i "$V" -i out/moon_norm.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -movflags +faststart "$OUT"
echo "成片 / Done: $OUT"
