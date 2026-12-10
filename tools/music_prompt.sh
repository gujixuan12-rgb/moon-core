#!/usr/bin/env bash
# 用 ElevenLabs Music API 按文字提示生成配乐（本片配乐 music/score.mp3 即由 music/prompt.txt 生成，约 116 秒）
# Generate music from a text prompt with the ElevenLabs Music API.
# 用法 / Usage: ELEVENLABS_API_KEY=... tools/music_prompt.sh music/prompt.txt out.mp3 116000
# 注意：按 prompt 写的时间点模型不一定听，建议多生成几版挑结构最合适的。
set -euo pipefail
: "${ELEVENLABS_API_KEY:?请设置环境变量 ELEVENLABS_API_KEY / set ELEVENLABS_API_KEY}"
body=$(python3 -c "import json,sys;print(json.dumps({'prompt':open(sys.argv[1]).read(),'music_length_ms':int(sys.argv[2])}))" "$1" "$3")
printf 'xi-api-key: %s' "$ELEVENLABS_API_KEY" | curl -s -H @- -H 'Content-Type: application/json' \
  "https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192" --data-binary "$body" -o "$2" -w '%{http_code}\n'
